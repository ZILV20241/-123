BEGIN { FS="\t"; n=0; printed=0 }
function number(v, s, mult) {
  gsub(/,/, "", v)
  mult=1
  if (v ~ /万$/) { mult=10000; sub(/万$/, "", v) }
  if (v ~ /^[0-9]+(\.[0-9]+)?$/) return int(v * mult)
  return 0
}
function is_chrome(s) {
  return s=="" || s=="搜索" || s=="进店" || s=="全部" || s=="用户" || s=="商品" || s=="问一问" || s=="直播中"
}
function is_time(s) {
  return s ~ /^[0-9]+(秒|分钟|小时|天)前$/ || s ~ /^昨天/ || s ~ /^今天/ || s ~ /^刚刚$/ || s ~ /^[0-9]{1,2}-[0-9]{1,2}$/
}
/^T\t/ {
  n++
  text[n]=$2; clickable[n]=$3
  x1[n]=$4+0; y1[n]=$5+0; x2[n]=$6+0; y2[n]=$7+0
}
END {
  for (title_idx=1; title_idx<=n; title_idx++) {
    if ((x2[title_idx]+y2[title_idx])==0 || y1[title_idx]<1000 || clickable[title_idx]=="true") continue
    title=text[title_idx]
    if (is_chrome(title) || is_time(title) || title ~ /^[¥0-9.万]+$/ || length(title)<8) continue
    col=(x1[title_idx]+x2[title_idx])/2 < 540 ? 0 : 1
    min_like_x=900
    if (col==0) min_like_x=350

    live_card=0
    for (i=1; i<=n; i++) {
      node_col=(x1[i]+x2[i])/2 < 540 ? 0 : 1
      if (node_col==col && text[i] ~ /直播中|店铺|进店|旗舰店|商品|加购|购物车|已售|人付款|券后|¥|￥|立即购买|去购买/ && y1[i]>=y1[title_idx]-800 && y1[i]<=y1[title_idx]+40) live_card=1
    }
    if (live_card) continue

    author=""; author_y=999999; when=""; likes=0; best_distance=99999
    for (i=1; i<=n; i++) {
      if ((x2[i]+y2[i])==0 || i==title_idx) continue
      node_col=(x1[i]+x2[i])/2 < 540 ? 0 : 1
      if (node_col!=col) continue
      s=text[i]
      if (clickable[i]=="true" && y1[i]>=y2[title_idx]-8 && y1[i]<=y2[title_idx]+180 && !is_chrome(s) && !is_time(s) && s !~ /^[¥0-9.万]+$/ && length(s)>=1) {
        if (y1[i] < author_y) { author=s; author_y=y1[i] }
      }
      if (is_time(s) && y1[i]>=y2[title_idx]-25 && y1[i]<=y2[title_idx]+210) when=s
      if ((s ~ /^[0-9]+$/ || s ~ /^[0-9.]+万$/) && x1[i]>=min_like_x && y1[i]>=y1[title_idx]-10 && y2[i]<=y2[title_idx]+260) {
        distance=(y1[i]+y2[i]-y2[title_idx]-35)
        if (distance<0) distance=-distance
        if (distance<best_distance) {
          if (s ~ /万$/) likes=number(s)
          else likes=s+0
          best_distance=distance
        }
      }
    }

    if (author=="") author="公开用户"
    if (author=="公开用户" && length(title)<30) continue
    if (author!="公开用户" && when=="" && likes==0) continue
    if (printed<12) {
      gsub(/\t/, " ", title); gsub(/\t/, " ", author); gsub(/\t/, " ", when)
      printf "%s\t%s\t%s\t%d\n", title, author, when, likes
      printed++
    }
  }
}
