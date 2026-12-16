BEGIN { OFS="\t" }
function quoted(line, marker, s) {
  s=index(line, marker "\"")
  if (s==0) return ""
  line=substr(line, s+length(marker)+1)
  s=index(line, "\"")
  return s>0 ? substr(line, 1, s-1) : ""
}
function bounds(line, s, parts) {
  BX1=0; BY1=0; BX2=0; BY2=0
  if (!match(line, /bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"/)) return
  s=substr(line, RSTART, RLENGTH)
  gsub(/\]\[/, ",", s)
  gsub(/[^0-9,]/, "", s)
  split(s, parts, ",")
  BX1=parts[1]+0; BY1=parts[2]+0; BX2=parts[3]+0; BY2=parts[4]+0
}
/^node / {
  txt=quoted($0, "text=")
  desc=quoted($0, "content-desc=")
  click=quoted($0, "clickable=")
  bounds($0)
  if (length(txt)>0) print "T", txt, click, BX1, BY1, BX2, BY2
  if (desc ~ /喜欢/) print "D", desc, BX1, BY1, BX2, BY2
}
