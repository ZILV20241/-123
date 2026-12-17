export const H=3600000, D=24*H, midnight=t=>Math.floor((t+8*H)/D)*D-8*H
export const models=['G30S Ultra','G20S Ultra','P10S Pro','A30 Pro','P30 Pro','P20 Pro','P20 Max','P20 Ultra','A20 Pro','G30S','G20S','P30','P20','G30','A30','A20','未识别']
export const patterns=[
 ['表面刮伤',/刮地板|刮花|划伤|地板.{0,6}(划伤|划痕|刮)/],['基站漏水',/基站.{0,8}(漏水|渗水|积水)|漏水|渗水/],['异味',/异味|发臭|臭味|酸味|难闻|返味/],['避障',/避障|撞墙|撞家具|撞到|撞上|卡住|不会爬坡/],['缠发',/缠发|缠毛|缠绕|卷头发|缠头发/],['App 断连',/断连|离线|连不上|掉线|配网|断网/i],['续航',/续航|电量|掉电/],['噪音',/噪音|噪声|太吵/],['清洁效果',/吸力|清洁|扫不干净|拖不干净|水渍|拖地/],['产品安全',/自燃|冒烟|起火/],['售后服务',/维权|售后|欺诈|起诉/],['其他',/.*/]]
export const issues=patterns.map(x=>x[0]), levels=['蓝色关注','黄色预警','橙色高危','红色危机'], states=['待处理','研判中','处置中','已闭环'], moods=['正向','中性','负向']
export const defaults={big:true,burst:true,word:true,fans:100000,minutes:60,count:30,words:'自燃、欺诈、维权、起诉',lv:[2,1,3]}
export const defaultKeywords=['石头科技','石头扫地机器人','石头洗地机']
export const defaultCollectIntervalSeconds=900
export const channels={xhs:'小红书',dy:'抖音'}
export const keyOf=p=>p.model+' · '+p.issue
export const total=p=>p.likes+p.comments+p.favorites+p.shares
export function briefSummary(p){
 let value=((p.title||'')+'。'+(p.text||'')).replace(/#[^#\s]+/g,' ').replace(/\[[^\]]+\]/g,' ').replace(/\s+/g,' ').trim()
 let parts=value.split(/[。！？!?；;]/).map(x=>x.trim()).filter(x=>x.length>=5)
 let hit=parts.find(x=>/失望|避雷|故障|失联|不好|不行|退货|刮地板|划伤|漏水|异响|太吵|差评|不会|无法|维修|售后|客服|问题/.test(x))
 return ((hit||parts[0]||value).slice(0,96))
}
export function clean(x,parent){
 let txt=(x.title+' '+x.text).normalize('NFKC'), flat=txt.toUpperCase().replace(/[\s_-]/g,'')
 let model=[...models].sort((a,b)=>b.length-a.length).find(m=>flat.includes(m.toUpperCase().replaceAll(' ','')))||parent?.model||'未识别'
 let issue=patterns.find(([,re])=>re.test(txt))[0]
 if(issue==='其他')issue=parent?.issue||issue
 const check=txt.replace(/(没有|不会|无|未发现|不再|不)(出现|发生)?(异味|缠发|断连|掉线|漏水|自燃|缠毛|发臭|缠绕|问题|满意|推荐)/g,(_,n,v,w)=>/满意|推荐/.test(w)?'差评':'好评')
 const mood=/拒绝退款|拒不退款|未兑现|没有兑现|不退差价|投诉无门|自燃|起火|冒烟|欺诈|维权|起诉|失灵|故障|失望|难用|糟糕|差评|避雷|踩雷|太差|不行|翻车|退货|损坏|出错|异味|发臭|臭味|断连|掉线|漏水|渗水|缠发严重|撞墙|撞到|撞上|不干净|扫不干净|拖不干净|刮地板|刮花|划伤|不会爬坡|停留很久|不强力|不给力|太吵|不灵|卡住|不稳定|太短|不满意|不推荐/.test(check)?2:/好评|省心|不错|满意|推荐|好用|干净|很强|优秀|惊喜|真香|给力|稳定|很棒/.test(check)?0:1
 let summary=x.summary||briefSummary(x)
 let title=String(x.title||'').replace(/\s+/g,' ').trim()
 if(title.length>68)title=(title.split(/[。！？!?]|📦|📍|🚰/)[0]||title).trim().slice(0,64)
 return {...x,title,model,issue,mood,summary,id:x.platform+':'+x.sourceId}
}
export function analyzeRisk(p,r){
 const hits=[]
 if(r.big&&p.followers>=r.fans&&p.mood===2&&p.kind!=='评论')hits.push([0,'大号负面',p.author+' · '+p.followers.toLocaleString('en-US')+' 粉丝'])
 let words=r.words.split(/[\s,，、;；]+/).filter(w=>w&&(p.title+p.text).includes(w))
 if(r.word&&words.length)hits.push([2,'敏感词命中',words.join('、')])
 return hits
}
export function summary(list){
 let m=new Map()
 for(const p of list){
  let k=keyOf(p)
  if(!m.has(k))m.set(k,{key:k,model:p.model,issue:p.issue,posts:[],neg:0,inter:0,platforms:new Set(),maxFans:0})
  let a=m.get(k)
  a.posts.push(p);a.neg+=+(p.mood===2);a.inter+=total(p);a.platforms.add(p.platform);a.maxFans=Math.max(a.maxFans,p.followers)
 }
 return [...m.values()].sort((a,b)=>b.posts.length-a.posts.length)
}
export const advice={'避障':'核对固件版本、光照和障碍物高度，请研发复现相同路线。','缠发':'确认滚刷型号与使用周期，收集清理前后照片，复核维护指引。','基站漏水':'优先联系用户核实现场状况，安排售后检查水路与密封件。','异味':'核实污水箱清理周期和烘干设置，请售后排查残水。','App 断连':'记录网络环境、系统版本和掉线时间，交由研发核对连接日志。','产品安全':'立即升级安全负责人核实，保全原始记录，避免对外推断原因。'}
export function insight(e){
 let n=e.posts.length,ratio=(e.neg*100/n).toFixed(1),first=e.posts.at(-1)
 return '样本最早见于'+channels[first.platform]+'，'+(e.platforms.size>1?'已覆盖两个平台':'暂未观察到跨平台扩散')+'。'+n+' 条讨论中有 '+e.neg+' 条负向（'+ratio+'%），最高作者粉丝数 '+e.maxFans.toLocaleString('en-US')+'。'+(e.neg/n>.5?'负向讨论占多数，优先核查高互动原帖。':'建议抽查高互动评论，区分咨询与实际故障。')
}
export const example={deviceId:'usb-01',task:'小红书 · 石头科技',items:[{platform:'xhs',sourceId:'note-1001',kind:'图文笔记',author:'联调账号',followers:125000,title:'P20 Pro 避障实测',text:'测试样本：避障失灵，撞到桌腿。',url:'https://www.xiaohongshu.com/explore/example-note',likes:21,comments:1,favorites:3,shares:2},{platform:'xhs',sourceId:'comment-01',kind:'评论',parentId:'note-1001',author:'测试读者',text:'请问固件版本是多少？'}]}
