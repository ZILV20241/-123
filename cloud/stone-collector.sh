#!/system/bin/sh

umask 077

WORK=/data/local/tmp/stone-collector
XML="$WORK/window.xml"
PARSED="$WORK/parsed.tsv"
SEEN="$WORK/seen.keys"
CYCLE_FILE="$WORK/cycle"
KEYWORD_FILE=/data/local/tmp/stone-keywords.txt
LOG_FILE=/data/local/tmp/stone-collector.log
OUTPUT=/sdcard/Download/stone.json
TEMP_OUTPUT=/sdcard/Download/.stone.json.tmp
COLLECT_INTERVAL_DEFAULT=900
COLLECT_INTERVAL_FILE=/data/local/tmp/stone-collect-interval
MAX_ITEMS=10
PER_PLATFORM=5
CURRENT_DAY=''
CURRENT_DAY_DOT=''
NOW_MINUTES=0

mkdir -p "$WORK"

log() {
  printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" >> "$LOG_FILE"
  if [ -f "$LOG_FILE" ]; then
    size=$(wc -c < "$LOG_FILE" 2>/dev/null | tr -d ' ')
    if [ -n "$size" ] && [ "$size" -gt 131072 ]; then
      tail -n 150 "$LOG_FILE" > "$LOG_FILE.tmp" 2>/dev/null && mv "$LOG_FILE.tmp" "$LOG_FILE"
    fi
  fi
}

dump_ui() {
  mode="$1"
  attempt=1
  while [ "$attempt" -le 2 ]; do
    rm -f "$XML"
    if [ "$mode" = "compressed" ]; then
      /system/bin/timeout 35 /system/bin/uiautomator dump --compressed "$XML" >/dev/null 2>&1
    else
      /system/bin/timeout 28 /system/bin/uiautomator dump "$XML" >/dev/null 2>&1
    fi
    [ -s "$XML" ] && return 0
    attempt=$((attempt+1))
    sleep 2
  done
  return 1
}

probe_ui() {
  rm -f "$XML"
  /system/bin/timeout 15 /system/bin/uiautomator dump --compressed "$XML" >/dev/null 2>&1
  [ -s "$XML" ]
}

blocked_reason() {
  if grep -q -E '请完成下列验证|按住左边按钮拖动|拖动完成上方拼图|验证码' "$XML"; then
    echo 'BLOCKED_VERIFICATION'
    return 0
  fi
  if grep -q -E '登录后，体验完整功能|请输入手机号|验证并登录|扫码登录|密码登录' "$XML"; then
    echo 'BLOCKED_LOGIN'
    return 0
  fi
  return 1
}

select_douyin_video() {
  for x in 285 720 570 410; do
    probe_ui && grep -q 'package="com.ss.android.ugc.aweme"' "$XML" || return 1
    input tap "$x" 270
    sleep 2
    input keyevent KEYCODE_MEDIA_PAUSE
    sleep 1
    if probe_ui && grep -q '喜欢' "$XML"; then
      log "DY_TAB_SELECTED x=$x"
      return 0
    fi
  done
  log 'DY_TAB_NOT_FOUND'
  return 1
}

json_escape() {
  printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'
}

is_today() {
  when="$1"
  [ -z "$when" ] && return 1
  case "$when" in
    刚刚|刚刚*|今天*)
      return 0
      ;;
  esac
  case "$when" in
    "$CURRENT_DAY"|"$CURRENT_DAY "*|"$CURRENT_DAY_DOT"|"$CURRENT_DAY_DOT "*)
      return 0
      ;;
  esac
  case "$when" in
    *分钟前)
      value=${when%分钟前}
      case "$value" in ''|*[!0-9]*) return 1 ;; esac
      return 0
      ;;
    *小时前)
      value=${when%小时前}
      case "$value" in ''|*[!0-9]*) return 1 ;; esac
      [ $((value*60)) -le "$NOW_MINUTES" ] && return 0
      return 1
      ;;
  esac
  return 1
}

append_items() {
  source_file="$1"
  platform="$2"
  kind="$3"
  limit="$4"
  start_count=$item_count
  tab=$(printf '\t')

  while IFS="$tab" read -r title author when likes; do
    [ -z "$title" ] && continue
    [ -z "$author" ] && continue
    is_today "$when" || continue
    if [ $((item_count-start_count)) -ge "$limit" ] || [ "$item_count" -ge "$MAX_ITEMS" ]; then
      break
    fi

    key_hash=$(printf '%s' "$platform|$title|$author" | sha256sum | awk '{print substr($1,1,24)}')
    key="$platform:$key_hash"
    if grep -q -F "$key" "$SEEN" 2>/dev/null; then
      continue
    fi

    clean_title=$(json_escape "$title")
    clean_author=$(json_escape "$author")
    numeric_likes=$(printf '%s' "$likes" | tr -cd '0-9')
    [ -z "$numeric_likes" ] && numeric_likes=0
    [ "$item_count" -gt 0 ] && printf ',\n' >> "$TEMP_OUTPUT"
    printf '{"platform":"%s","sourceId":"%s-ui-%s","kind":"%s","author":"%s","followers":0,"title":"%s","text":"%s","likes":%s,"comments":0,"favorites":0,"shares":0}' \
      "$platform" "$platform" "$key_hash" "$kind" "$clean_author" "$clean_title" "$clean_title" "$numeric_likes" >> "$TEMP_OUTPUT"
    printf '%s\n' "$key" >> "$SEEN"
    item_count=$((item_count+1))
  done < "$source_file"
}

collect_xhs() {
  encoded="$1"
  log "XHS_START query=$encoded"
  am force-stop com.xingin.xhs
  am start -a android.intent.action.VIEW -d "xhsdiscover://search/result?keyword=$encoded" com.xingin.xhs >/dev/null 2>&1
  sleep 8
  # Never tap a fixed coordinate in a mixed notes / shopping feed.

  page=1
  platform_start=$item_count
  while [ "$page" -le 3 ] && [ "$item_count" -lt "$MAX_ITEMS" ]; do
    if ! dump_ui full; then
      log "XHS_DUMP_FAILED page=$page"
      return
    fi
    reason=$(blocked_reason) && { : > "$WORK/manual-pause"; log "XHS_PAUSED $reason"; return; }
    if ! grep -q 'package="com.xingin.xhs"' "$XML" ||
       grep -Eq '(text|content-desc)="(店铺首页|商品详情|加入购物车|立即购买|提交订单|确认支付|店内搜索)"' "$XML" ||
       ! grep -Eq '(text|content-desc)="(笔记|综合|最新|筛选)"' "$XML"; then
      : > "$WORK/manual-pause"
      log "XHS_PAUSED unconfirmed note list"
      return
    fi
    tr '<' '\n' < "$XML" | awk -f /data/local/tmp/normalize-ui.awk | awk -f /data/local/tmp/parse-xhs.awk | iconv -f UTF-8 -t UTF-8 -c > "$PARSED"
    before=$item_count
    remaining=$((PER_PLATFORM-(item_count-platform_start)))
    [ "$remaining" -le 0 ] && break
    append_items "$PARSED" xhs '图文笔记' "$remaining"
    log "XHS_PAGE page=$page added=$((item_count-before)) total=$item_count"
    [ "$item_count" -ge "$MAX_ITEMS" ] && break
    [ $((item_count-platform_start)) -ge "$PER_PLATFORM" ] && break
    [ "$page" -ge 3 ] && break
    input swipe 540 1900 540 720 650
    sleep 3
    page=$((page+1))
  done
  am force-stop com.xingin.xhs
  log "XHS_DONE total=$item_count"
}

collect_douyin() {
  encoded="$1"
  log "DY_START query=$encoded"
  am start -a android.intent.action.VIEW -d "snssdk1128://search?keyword=$encoded" com.ss.android.ugc.aweme >/dev/null 2>&1
  sleep 20

  # Tab order varies by keyword; try the common positions until a video result
  # hierarchy with like buttons is visible. Never interact with captcha/login.
  if ! select_douyin_video; then
    return
  fi

  page=1
  platform_start=$item_count
  while [ "$page" -le 3 ] && [ "$item_count" -lt "$MAX_ITEMS" ]; do
    if ! dump_ui compressed; then
      log "DY_DUMP_FAILED page=$page"
      return
    fi
    reason=$(blocked_reason) && { : > "$WORK/manual-pause"; log "DY_PAUSED $reason"; return; }
    tr '<' '\n' < "$XML" | awk -f /data/local/tmp/normalize-ui.awk | awk -f /data/local/tmp/parse-dy.awk | iconv -f UTF-8 -t UTF-8 -c > "$PARSED"
    before=$item_count
    remaining=$((PER_PLATFORM-(item_count-platform_start)))
    [ "$remaining" -le 0 ] && break
    append_items "$PARSED" dy '短视频' "$remaining"
    log "DY_PAGE page=$page added=$((item_count-before)) total=$item_count"
    [ "$item_count" -ge "$MAX_ITEMS" ] && break
    [ $((item_count-platform_start)) -ge "$PER_PLATFORM" ] && break
    [ "$page" -ge 3 ] && break
    input swipe 540 1850 540 620 700
    sleep 3
    page=$((page+1))
  done
  log "DY_DONE total=$item_count"
}

run_cycle() {
  if [ -f "$WORK/manual-pause" ] || [ -f "$WORK/platform-pause" ]; then
    log "CYCLE_PAUSED awaiting authorization"
    return
  fi
  if [ -s "$OUTPUT" ] && [ "$(sha256sum "$OUTPUT" | awk '{print $1}')" != "$(cat /data/local/tmp/stone-radar-agent.sha 2>/dev/null)" ]; then
    log "CYCLE_PAUSED pending upload"
    return
  fi
  if dumpsys window policy 2>/dev/null | grep -q 'showing=true'; then
    input keyevent KEYCODE_WAKEUP
    wm dismiss-keyguard >/dev/null 2>&1
    sleep 1
    if dumpsys window policy 2>/dev/null | grep -q 'showing=true'; then
      input swipe 540 2050 540 450 350
      sleep 1
    fi
    if dumpsys window policy 2>/dev/null | grep -q 'showing=true'; then
      log 'CYCLE_PAUSED SECURE_LOCK_ACTIVE'
      return
    fi
    log 'DEVICE_WAKEUNLOCKED'
  fi

  cycle=0
  [ -f "$CYCLE_FILE" ] && cycle=$(cat "$CYCLE_FILE" 2>/dev/null)
  case "$cycle" in ''|*[!0-9]*) cycle=0 ;; esac
  keyword_count=0
  [ -f "$KEYWORD_FILE" ] && keyword_count=$(wc -l < "$KEYWORD_FILE" 2>/dev/null | tr -d ' ')
  case "$keyword_count" in ''|*[!0-9]*) keyword_count=0 ;; esac
  if [ "$keyword_count" -gt 0 ]; then
    line=$((cycle%keyword_count+1))
    query_label=$(sed -n "${line}p" "$KEYWORD_FILE")
  else
    query_label='石头科技'
  fi
  if [ -z "$query_label" ]; then query_label='石头科技'; fi
  encoded=$(printf '%s' "$query_label" | sed 's/ /%20/g')

  input keyevent KEYCODE_WAKEUP
  CURRENT_DAY=$(date '+%m-%d')
  CURRENT_DAY_DOT=$(date '+%m.%d')
  NOW_MINUTES=$(( $(date '+%H' | awk '{print $1+0}') * 60 + $(date '+%M' | awk '{print $1+0}') ))
  log "CYCLE_START cycle=$cycle query=$query_label keywords=$keyword_count"
  printf '[\n' > "$TEMP_OUTPUT"
  : > "$SEEN"
  item_count=0

  collect_xhs "$encoded"
  if [ ! -f "$WORK/manual-pause" ]; then collect_douyin "$encoded"; fi

  if [ "$item_count" -gt 0 ]; then
    printf '\n]\n' >> "$TEMP_OUTPUT"
    chmod 600 "$TEMP_OUTPUT"
    mv "$TEMP_OUTPUT" "$OUTPUT"
    log "CYCLE_DONE query=$query_label items=$item_count output=$OUTPUT"
  else
    rm -f "$TEMP_OUTPUT"
    log "CYCLE_DONE query=$query_label items=0 output_unchanged"
  fi

  rm -f "$PARSED"
  [ -f "$WORK/manual-pause" ] && return
  printf '%s\n' "$((cycle+1))" > "$CYCLE_FILE"
  am force-stop com.xingin.xhs
}

log 'COLLECTOR_STARTED'
while true; do
  run_cycle
  collect_interval=$COLLECT_INTERVAL_DEFAULT
  if [ -f "$COLLECT_INTERVAL_FILE" ]; then
    configured_interval=$(cat "$COLLECT_INTERVAL_FILE" 2>/dev/null | tr -d ' \r\n')
    case "$configured_interval" in
      ''|*[!0-9]*) ;;
      *)
        if [ "$configured_interval" -ge 300 ] && [ "$configured_interval" -le 86400 ]; then
          collect_interval="$configured_interval"
        fi
        ;;
    esac
  fi
  log "CYCLE_WAIT seconds=$collect_interval"
  sleep "$collect_interval"
done
