BEGIN { FS="\t"; n=0; d=0; printed=0 }
function number(v, s, mult) {
  gsub(/,/, "", v)
  mult=1
  if (v ~ /万$/) { mult=10000; sub(/万$/, "", v) }
  if (v ~ /^[0-9]+(\.[0-9]+)?$/) return int(v * mult)
  return 0
}
function is_time(s) {
  return s ~ /^[0-9]+(秒|分钟|小时|天)前$/ || s ~ /^昨天/ || s ~ /^今天/ || s ~ /^刚刚$/ || s ~ /^[0-9]+[.:-][0-9]+$/
}
/^T\t/ {
  s=$2
  if (s!="" && !(s ~ /^[0-9]+$/ || s ~ /^[0-9.]+万$/)) {
    n++; text[n]=s; x1[n]=$4+0; y1[n]=$5+0; x2[n]=$6+0; y2[n]=$7+0
  }
}
/^D\t/ {
  if ($2 ~ /喜欢/) {
    d++; desc[d]=$2; x1d[d]=$3+0; y1d[d]=$4+0; x2d[d]=$5+0; y2d[d]=$6+0
  }
}
END {
  for (like_idx=1; like_idx<=d; like_idx++) {
    if ((x2d[like_idx]+y2d[like_idx])==0 || y1d[like_idx]<1000) continue
    col=(x1d[like_idx]+x2d[like_idx])/2 < 540 ? 0 : 1
    title=""; title_y=-1; author=""; author_y=-1; when=""; likes=0

    for (i=1; i<=n; i++) {
      if ((x2[i]+y2[i])==0) continue
      node_col=(x1[i]+x2[i])/2 < 540 ? 0 : 1
      if (node_col!=col) continue
      s=text[i]
      if (length(s)>=6 && !is_time(s) && y2[i]<=y1d[like_idx]+4 && y1d[like_idx]-y2[i]<=220) {
        if (y2[i] > title_y) { title=s; title_y=y2[i] }
      }
      if (y1[i]>=y1d[like_idx]-8 && y2[i]<=y2d[like_idx]+8) {
        if (is_time(s)) when=s
        else if (!is_time(s) && length(s)<=50 && y1[i]>=author_y) { author=s; author_y=y1[i] }
      }
    }

    metric=desc[like_idx]
    sub(/.*喜欢/, "", metric); sub(/[，,].*$/, "", metric)
    likes=number(metric)
    if (title!="" && author!="" && printed<12) {
      gsub(/\t/, " ", title); gsub(/\t/, " ", author); gsub(/\t/, " ", when)
      printf "%s\t%s\t%s\t%d\n", substr(title,1,220), substr(author,1,80), when, likes
      printed++
    }
  }
}
