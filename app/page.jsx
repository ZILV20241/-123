"use client"
import {useState,useRef,useEffect,useMemo} from 'react'
import {LayoutDashboard,Layers3,Database,ShieldAlert,RadioTower,Search,Bell,ChevronDown,RefreshCw,Download,CalendarDays,AudioLines,TrendingDown,TriangleAlert,Flame,Plus,X,Siren,Activity,Settings2,Copy,KeyRound,FileCode2,Smartphone,Check,ChevronRight,UserRound,SlidersHorizontal,Clock3,Sparkles,FileText,Inbox,RotateCw,Maximize,Minimize,Send,ClipboardList,PanelRightOpen,MessageSquareText,LogOut} from 'lucide-react'
import {H,D,midnight,keyOf,total,summary,defaults,levels,states,moods,channels,insight,advice,example} from '@/lib/core'
import {Trend,Donut,Spark,bins,pct,date,fmt} from './charts'
import Devices from './devices'
const nav=['态势总览','事件中心','内容库','预警与工单','采集管理'],icons=[LayoutDashboard,Layers3,Database,ShieldAlert,RadioTower],periods=['今日','近 24 小时','近 7 天','近 14 天','全部时间']
const blank={posts:[],alerts:[],tickets:[],devices:[],rules:defaults}
const palette=['#3462ff','#ff4663','#1dbbb5','#ff8a3f']
function platformUrl(p){
 const value=typeof p.webUrl==='string'&&/^https:\/\//.test(p.webUrl)?p.webUrl:p.url
 return typeof value==='string'&&/^https:\/\//.test(value)?value:''
}
function publishedMs(p){return p.publishedAt?Date.parse(p.publishedAt)||p.at:p.at}
function SourceLink({p}){const href=platformUrl(p);return href?<a className="link" href={href} target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()}>打开原帖</a>:<small>暂无直链</small>}
function Tag({lv}){return lv===undefined?<span className="tag neutral">跟踪中</span>:<span className={'tag lv'+lv}>{levels[lv]}</span>}
function Empty({title='暂无匹配数据'}){return <div className="empty"><Inbox/>{title}</div>}
function Channel({c}){return c==='xhs'?<i className="xhs" title="小红书">小红书</i>:<i className="dy" title="抖音"><svg viewBox="0 0 24 24"><defs><path id="music" d="M13 2h3a5.6 5.6 0 0 0 5.3 5.2v3.6A9 9 0 0 1 16 9v7a6.3 6.3 0 1 1-7.1-6.3v3.7A2.8 2.8 0 1 0 13 16Z"/></defs><use href="#music" fill="#00f6ed" x="-1" y="-1"/><use href="#music" fill="#ff2861" x="1" y="1"/><use href="#music" fill="white"/></svg></i>}
function Select({items,val,set,label}){return <select aria-label={label} value={val??''} onChange={e=>set(e.target.value)}><option value="">{label}</option>{items.map(x=><option key={x}>{x}</option>)}</select>}
function Input({value,set,hint}){return <label className="search"><Search size={17}/><input placeholder={hint} value={value} onChange={e=>set(e.target.value)}/></label>}
function download(name,rows){
 let csv=rows.map(r=>r.map(x=>'"'+String(x??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n')
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download=name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
}
export default function Page(){
 const [ready,setReady]=useState(0),[auth,setAuth]=useState('checking')
 useEffect(()=>{let alive=true;fetch('/api/auth/session',{cache:'no-store'}).then(r=>r.json()).then(d=>{if(!alive)return;if(!d.authenticated){setAuth('denied');location.replace('/login?next='+encodeURIComponent(location.pathname+location.search));return}setAuth('ok');setReady(Date.now())}).catch(()=>{if(alive){setAuth('denied');location.replace('/login')}});return()=>{alive=false}},[])
 return ready?<Dashboard start={ready}/>:<div className="loading"><img src="/favicon.svg" width="40"/>{auth==='checking'?'正在验证登录状态':'正在前往登录页'}</div>
}
function Dashboard({start}){
 const [page,show]=useState(0),[range,period]=useState(0),[data,set]=useState(blank),[tab,switchTab]=useState(0),[now,tick]=useState(start),[modal,panel]=useState([]),[toast,say]=useState(''),[filter,query]=useState({}),[loading,busy]=useState(false),[error,setErr]=useState(false),[full,expand]=useState(false)
 const cache=useRef({posts:[],cursor:0}),timer=useRef(),seq=useRef(0)
 const flash=s=>{clearTimeout(timer.current);say(s);timer.current=setTimeout(()=>say(''),3300)}
 async function refresh(manual=false){
  const token=++seq.current
  if(manual)busy(true)
  try{
   let {cursor=0,posts=[]}=cache.current||{},d
   do{
    let res=await fetch('/api/console?cursor='+cursor,{cache:'no-store'})
    if(res.status===401){location.replace('/login?next=/');return}
    if(!res.ok)throw Error('读取失败')
    d=await res.json()
    if(token!==seq.current)return
    if(d.posts?.length){posts=posts.concat(d.posts);cursor=d.cursor}
   }while(d.more)
   cache.current={posts,cursor}
   set({...d,posts:posts.slice().sort((a,b)=>b.at-a.at)});tick(Date.now());setErr(false)
   if(manual)flash('数据已更新')
  }catch{if(token===seq.current)setErr(true)}finally{if(manual)busy(false)}
 }
 useEffect(()=>{refresh();let t=setInterval(()=>{if(!document.hidden)refresh()},15000);return ()=>{clearInterval(t);seq.current++}},[])
 useEffect(()=>{function key(e){if(e.key==='Escape')panel(a=>a.slice(0,-1));if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();go(2);setTimeout(()=>document.querySelector('.search input')?.focus(),100)}}document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key)},[])
 async function save(op,value){
  try{
   let res=await fetch('/api/console',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,value})})
   if(res.status===401){location.replace('/login?next=/');return null}
   let d=await res.json()
   if(!res.ok)throw Error(d.error||'保存失败')
   if(op!=='ai')await refresh()
   return d
  }catch(e){flash(e.message);return null}
 }
 async function logout(){try{await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin'})}finally{location.replace('/login')}}
 const go=(p,t=0,f={})=>{show(p);switchTab(t);query(f);panel([]);window.scrollTo(0,0)}
 const open=(type,id)=>panel(a=>[...a,{type,id}]),back=()=>panel(a=>a.slice(0,-1)),current=modal.at(-1)||{}
 const posts=data.posts,end=now,begin=range===0?midnight(end):range===4?0:end-[0,1,7,14][range]*D
 const alerts=data.alerts
 const ticket=a=>data.tickets.find(t=>t.id===a.id)
 const active=alerts.filter(a=>ticket(a)?.step!==3),level=e=>active.filter(a=>a.key===e.key).sort((a,b)=>b.lv-a.lv)[0]?.lv
 const list=useMemo(()=>posts.filter(p=>p.at>=begin),[posts,begin]),events=useMemo(()=>summary(list),[list])
 const allEvents=useMemo(()=>summary(posts),[posts]),event=allEvents.find(e=>e.key===current.id),post=posts.find(p=>p.id===current.id)
 const source=posts.filter(p=>p.at>=(filter.begin||0)&&(!filter.key||keyOf(p)===filter.key)&&(!filter.platform||channels[p.platform]===filter.platform)&&(!filter.model||filter.model===p.model)&&(!filter.issue||filter.issue===p.issue)&&(!filter.mood||filter.mood===moods[p.mood])&&(!filter.followers||p.followers>=+filter.followers)&&(!filter.kind||p.kind===filter.kind)&&(!filter.q||(p.title+p.text+p.author+p.model+p.issue).toLowerCase().includes(filter.q.toLowerCase())))
 function exportData(){
  let label='正式_'+nav[page]+'_'+date(end,'day')
  if(page===1&&tab===1){
   let f=summary(posts.filter(p=>p.at>=end-7*D&&p.mood===2))
   download(label+'_近七天负面',[['机型','问题','近7天负面提及数'],...f.map(e=>[e.model,e.issue,e.posts.length])])
  }else if(page===2)download(label,[['时间','平台','类型','机型','问题','作者','粉丝','标题','正文','情感','互动量','内容ID','原帖ID','链接'],...source.map(p=>[date(p.at,'full'),channels[p.platform],p.kind,p.model,p.issue,p.author,p.followers,p.title,p.text,moods[p.mood],total(p),p.id,p.parentId,platformUrl(p)])])
  else if(page===3)download(label,[['触发时间','等级','类型','事件','详情','部门','负责人','状态','备注'],...alerts.map(a=>{let t=ticket(a);return [date(a.at,'full'),levels[a.lv],a.type,a.key,a.detail,t?.dept,t?.person,states[t?.step]||'未派单',t?.note]})])
  else download(label,[['石头科技','正式数据',periods[range],date(end,'full')],['总声量','小红书','抖音','负面占比','未闭环预警'],[list.length,list.filter(p=>p.platform==='xhs').length,list.filter(p=>p.platform==='dy').length,pct(list.filter(p=>p.mood===2).length,list.length),active.length],[],['机型','问题','声量','负面占比','互动量','最高在途风险'],...events.map(e=>[e.model,e.issue,e.posts.length,pct(e.neg,e.posts.length),e.inter,levels[level(e)]||'跟踪中'])])
  flash('已导出 CSV 文件')
 }
 const props={go,open,back,level,active,alerts,ticket,posts,data,save,flash,end,events,allEvents,begin,now}
 const periodControl=<label className="calendar"><CalendarDays size={16}/><select aria-label="统计周期" value={range} onChange={e=>period(+e.target.value)}>{periods.map((t,i)=><option key={i} value={i}>{t}</option>)}</select></label>
 return <><header><div className="bar">
 <button className="brand" onClick={()=>go(0)}><img src="/favicon.svg" width="36"/>舆镜</button>
 <nav>{nav.map((v,i)=>{let Icon=icons[i];return <button key={i} className={page===i?'on':''} onClick={()=>go(i)}><Icon size={18}/>{v}</button>})}</nav>
 <div className="tools"><button title="搜索内容 Ctrl + K" onClick={()=>{go(2);setTimeout(()=>document.querySelector('.search input')?.focus(),50)}}><Search/></button><button title="全屏切换" onClick={()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.().catch(()=>flash('浏览器未允许全屏'))}}><Maximize/></button><button className="bell" title="未闭环预警" onClick={()=>go(3,0,{open:true})}><Bell/>{active.length>0&&<i/>}</button><div className="line"/><button className="profile" onClick={()=>open('account')}><span>管</span>管理员<ChevronDown size={15}/></button></div>
 </div></header>
 <main><div className="heading"><div className="left"><h1>{nav[page]}</h1><div className="divider"/><span className="project">石头科技</span>
 <span className="mode live-mode"><i/>正式数据</span></div>
 <div className="actions"><button className="sync" onClick={()=>refresh(true)}><i className={error?'bad':''}/>{error?'连接异常，重试':date(now,'time')+' 更新'}<RefreshCw size={15} className={loading?'rotate':''}/></button>
 {page<2&&!(page===1&&tab===1)&&periodControl}{page!==4&&<button className="primary" onClick={exportData}><Download size={16}/>{page===2?'导出内容':page===3?'导出处置表':'导出报告'}</button>}</div></div>
 {page===0&&<><Metrics {...props} list={list} range={range}/><div className="columns"><Trend posts={posts} end={end}/><Donut list={list} top={events[0]} open={(t,v)=>t==='mood'?go(2,0,{mood:moods[v],begin}):open(t,v)}/><EventTable {...props} compact/><AlertPanel {...props}/></div></>}
 {page===1&&<><Tabs arr={['事件列表','机型 × 问题']} tab={tab} set={switchTab}/>{tab===0?<EventTable {...props}/>:<Matrix {...props}/>}</>}
 {page===2&&<Library {...props} source={source} f={filter} query={query}/>}
 {page===3&&<><Tabs arr={['预警列表','工单处置','规则配置']} tab={tab} set={i=>{switchTab(i);query({})}}/>{tab===0?<Alerts key={String(filter.open)} {...props} initial={filter.open}/>:tab===1?<Tickets {...props}/>:<Rules key={JSON.stringify(data.rules)} {...props}/>}</>}
 {page===4&&<Devices {...props} goLive={()=>{refresh();go(2)}}/>}
 <footer>舆镜 · 石头科技舆情监测　 /　北京时间 UTC+8　 每 15 秒自动更新</footer>
 </main>
 {modal.length>0&&<div className="overlay" onMouseDown={e=>e.target===e.currentTarget&&back()}><aside key={modal.length} role="dialog" aria-modal="true"><div className="asidehead"><h2>{{event:'事件详情',post:'内容详情',ticket:'工单处置',account:'工作空间'}[current.type]}</h2><button onClick={back}><X/></button></div>
 {current.type==='event'&&event&&<Detail {...props} event={event}/>}
 {current.type==='post'&&post&&<Post {...props} p={post}/>}
 {current.type==='ticket'&&<Ticket {...props} a={alerts.find(a=>a.id===current.id)||data.tickets.find(a=>a.id===current.id)}/>}
 {current.type==='account'&&<div className="pad"><h2>石头科技 · 管理员</h2><p>当前为私有工作空间。数字及时间按北京时间统计，声量包含独立上报的评论，互动量为点赞、评论、收藏和转发之和。</p><p>系统仅展示采集端写入的正式数据。采集关键词、预警规则和工单均保存在腾讯云正式数据库中。</p><div className="inline"><button className="primary" onClick={()=>go(4)}>管理采集设备</button><button className="secondarybtn" onClick={logout}><LogOut size={15}/>退出登录</button></div></div>}
 </aside></div>}
 {toast&&<div className="toast">{toast}</div>}</>
}
function Tabs({arr,tab,set}){return <div className="tabs">{arr.map((a,i)=><button key={a} className={tab===i?'on':''} onClick={()=>set(i)}>{a}</button>)}</div>}
function Metrics({posts,list,begin,end,range,go}){
 let dur=range===0?D:end-begin,prev=posts.filter(p=>p.at>=begin-dur&&p.at<end-dur)
 return <div className="metrics">{['总声量','小红书声量','抖音声量','负面占比'].map((l,i)=>{
 let fn=[()=>true,p=>p.platform==='xhs',p=>p.platform==='dy',p=>p.mood===2][i]
 let a=list.filter(fn).length,b=prev.filter(fn).length,d=i===3?(a/list.length-b/prev.length)*100:(a/b-1)*100
 let series=bins(posts,end,D,i===0?18:i===2?16:24,fn)
 if(i===3){let amounts=bins(posts,end,D,24);series=series.map((v,j)=>v/(amounts[j]||1))}
 return <button className="panel metric" key={i} onClick={()=>go(2,0,{begin,...[{}, {platform:'小红书'},{platform:'抖音'},{mood:'负向'}][i]})}>
 <div className="klabel">{i===0?<i className="volume"><AudioLines size={16}/></i>:i===3?<i className="negative"><TrendingDown size={16}/></i>:<Channel c={i===1?'xhs':'dy'}/>}{i===0&&range===0?'今日':''}{l}</div>
 <strong>{i===3?pct(a,list.length):fmt(a)}</strong>
 <div className="comparison">{range===0?'较昨日同期':range===4?'累计统计':'较上一周期'} {range!==4&&<b className={d>0?'up':'down'}>{Number.isFinite(d)?(d>0?'↑ ':d<0?'↓ ':'')+Math.abs(d).toFixed(1)+(i===3?' pp':'%'):'—'}</b>}</div>
 <Spark color={palette[i]} data={series} id={'m'+i}/></button>
 })}</div>
}
function EventTable({events,level,go,open,end,compact}){
 const [q,find]=useState(''),[risk,riskSet]=useState('')
 let rows=compact?events.slice(0,5):events.filter(e=>(!risk||levels[level(e)]===risk)&&e.key.toLowerCase().includes(q.toLowerCase()))
 return <section className="panel events">
 <div className="ph"><h2>{compact?'焦点事件':'全部事件'}</h2>{compact?<button className="more" onClick={()=>go(1)}>查看全部<ChevronRight/></button>:<div className="controls"><Input hint="搜索机型或问题" value={q} set={find}/><Select label="全部风险" items={levels} val={risk} set={riskSet}/></div>}</div>
 <div className="scroll"><table><thead><tr><th>事件名称</th><th>风险等级</th><th>声量</th><th>负面占比</th>{!compact&&<><th>互动量</th><th>最近发布</th></>}<th>24h 趋势</th></tr></thead>
 <tbody>{rows.map((e,i)=><tr key={e.key} onClick={()=>open('event',e.key)}><td><button className="evtitle"><span className={'rank r'+i}>{i+1}</span>{e.key}</button></td><td><Tag lv={level(e)}/></td><td><b>{fmt(e.posts.length)}</b></td><td>{pct(e.neg,e.posts.length)}</td>{!compact&&<><td>{fmt(e.inter)}</td><td>{date(e.posts[0].at)}</td></>}<td><Spark data={bins(e.posts,end,D,16)} color="#5579ff" id={'e'+i}/></td></tr>)}</tbody></table></div>
 {!rows.length&&<Empty title="当前周期暂无事件"/>}</section>
}
function AlertPanel({active,go,open,ticket}){
 return <section className="panel realtime"><div className="ph"><h2>实时预警</h2><span className="count">{active.length}</span><button className="more" onClick={()=>go(3)}>查看全部<ChevronRight/></button></div>
 {active.slice(0,4).map(a=><button className="alertrow" key={a.id} onClick={()=>open('ticket',a.id)}><i className={'lv'+a.lv}><TriangleAlert size={18}/></i><div><b>{a.type} · {a.key.replace(' · ',' ')}</b><small>{a.detail}　{ticket(a)?states[ticket(a).step]:''}</small></div><time title={date(a.at)}>{date(a.at,'hour')}</time></button>)}{!active.length&&<Empty title="暂无待处置预警"/>}</section>
}
function Matrix({posts,end,go}){
 let dateFrom=end-7*D,list=posts.filter(p=>p.at>=dateFrom&&p.mood===2),prev=posts.filter(p=>p.at>=dateFrom-7*D&&p.at<dateFrom&&p.mood===2)
 let models=[...new Set(list.map(p=>p.model))].sort(),issues=[...new Set(list.map(p=>p.issue))].sort()
 let vals=summary(list),max=vals[0]?.posts.length||1
 return <section className="panel pad"><h2>机型 × 问题</h2><p>近 7 天负面提及数 · 颜色越深越集中，▲ 表示较前 7 天增长至少 40%。点击数值查看原文。</p>
 {list.length?<div className="scroll"><table className="matrix"><thead><tr><th>机型</th>{issues.map(i=><th key={i}>{i}</th>)}</tr></thead><tbody>{models.map(m=><tr key={m}><td>{m}</td>{issues.map(i=>{
 let n=vals.find(e=>e.issue===i&&e.model===m)?.posts.length||0,last=prev.filter(p=>p.model===m&&p.issue===i).length
 return <td key={i}><button disabled={!n} style={{background:'rgba(48,89,245,'+(.045+.95*Math.sqrt(n/max))+')',color:n/max>.25?'white':'#324874'}} onClick={()=>go(2,0,{model:m,issue:i,mood:'负向',begin:dateFrom})}>{n||'—'} {last&&n/last>=1.4?'▲':''}</button></td>
 })}</tr>)}</tbody></table></div>:<Empty/>}</section>
}
const reviewRules=[
 ['避雷/劝退',/避雷|踩雷|劝退|不推荐|别买|后悔|退货|翻车|别再买/],
 ['售后差/客服问题',/售后|客服|保修|投诉|维权|态度差|不理人|推诿|敷衍/],
 ['漏水/漏污水',/漏水|渗水|漏污水|污水|积水/],
 ['异响/噪音',/异响|噪音|噪声|太吵|声音大|嗒嗒|滋滋|嗡嗡/],
 ['故障/报错',/故障|报错|失灵|死机|无法|不能用|断连|掉线|不工作/],
 ['多次返修/修不好',/返修|维修.{0,6}(多次|几次|反复)|修不好|又坏了|反复坏/],
 ['干拖拖不干净',/拖不干净|扫不干净|清洁力|吸力|干拖|拖不净/],
 ['斑马纹/水痕',/斑马纹|水痕|水印|拖痕|水渍|划痕/],
 ['价保/退差价/降价',/价保|退差价|降价|差价|又便宜|降了.{0,4}元/],
 ['地板划伤/刮花',/划伤|刮花|磨损|刮坏/],
 ['宠物粪便/宠物尾巴',/猫屎|狗屎|猫砂|狗尿|拉屎|粪便|便便|尾巴|宠物/],
 ['避障/卡困',/避障|卡住|卡困|被困|撞墙|撞家具|撞到|缠绕|缠头发/],
 ['促销/转让',/到手|补贴|好价|优惠|券|转|出给|还有要的|还有需要|团购|自提/],
 ['正向体验',/好用|省心|满意|推荐|真香|惊喜|不错|干净|很强|优秀|给力|稳定/]
]
function brandScopedText(p){
 const raw=((p.title||'')+' '+(p.text||'')).normalize('NFKC')
 if(!/石头|P20|P30|G20|G30|G10|A20|扫地机|扫地机器人|洗地机/.test(raw))return raw
 let active=false,kept=[]
 for(const part of raw.split(/[。！？!?；;\n]+/).map(x=>x.trim()).filter(Boolean)){
  if(/石头|P20|P30|G20|G30|G10|A20/.test(part))active=true
  else if(/海尔|美的|追觅|云鲸|科沃斯|小米|友望|树新风|添可|必胜|洗地机/.test(part))active=false
  if(active)kept.push(part)
 }
 return kept.join(' ')||raw
}
function reviewTheme(p){
 if(p.aiTheme)return p.aiTheme
 let txt=brandScopedText(p)
 for(const [name,re] of reviewRules)if(re.test(txt))return name
 if(p.mood===2)return '其他负面'
 if(p.mood===0)return '正向体验'
 return '中性讨论'
}
function effectiveMood(p){return p.aiRisk>=1?2:p.aiRisk===0?(p.mood===0?0:1):p.mood}
function ReviewBadge({p}){return <span className={'rv-theme rv-'+reviewTheme(p).replace(/[^\u4e00-\u9fa5]/g,'')}>{reviewTheme(p)}</span>}

function Library({source,posts,query,f,open,now,alerts,ticket}){
 const [mode,setMode]=useState('cards'),[theme,setTheme]=useState(''),[sort,setSort]=useState('time'),[kind,setKind]=useState(''),[onlyNeg,setOnlyNeg]=useState(true),[batch,setBatch]=useState(0),[q,find]=useState('')
 const themeBase=useMemo(()=>onlyNeg?posts.filter(p=>effectiveMood(p)===2):posts,[posts,onlyNeg])
 const themeCount=useMemo(()=>{let m=new Map();for(const p of themeBase){let t=reviewTheme(p);m.set(t,(m.get(t)||0)+1)}return [...m.entries()].sort((a,b)=>b[1]-a[1])},[themeBase])
 const startHour=midnight(now),baseHour=Math.floor(now/H)*H,buckets=useMemo(()=>Array.from({length:24},(_,i)=>{let from=baseHour-(23-i)*H;return {from,to:from+H,count:posts.filter(p=>p.at>=from&&p.at<from+H).length}}),[posts,baseHour])
 const peak=Math.max(1,...buckets.map(x=>x.count))
 let rows=posts.filter(p=>(!theme||reviewTheme(p)===theme)&&(!kind||(kind==='video'?p.kind==='短视频':'图文笔记'===p.kind||p.kind==='深度测评'))&&(!onlyNeg||effectiveMood(p)===2)&&(!batch||(p.at>=batch&&p.at<batch+H))&&(!q||(p.title+p.text+p.author).toLowerCase().includes(q.toLowerCase())))
 rows=rows.slice().sort((a,b)=>sort==='heat'?total(b)-total(a):sort==='comment'?b.comments-a.comments:publishedMs(b)-publishedMs(a))
 const today=posts.filter(p=>p.at>=startHour).length,negCount=posts.filter(p=>effectiveMood(p)===2).length,videoCount=posts.filter(p=>p.kind==='短视频').length,links=posts.filter(p=>platformUrl(p)).length,over72=posts.filter(p=>effectiveMood(p)===2&&publishedMs(p)<now-72*H).length
 if(mode==='table')return <><div className="library-switch"><button className="secondarybtn" onClick={()=>setMode('cards')}>返回舆情巡查</button></div><LibraryTable source={source} posts={posts} query={query} f={f} open={open}/></>
 return <div className="review-shell">
  <div className="rv-top"><div><span className="rv-kicker"><i/> XIAOHONGSHU NEGATIVE RADAR</span><h2>石头科技 · 小红书舆情巡查</h2><p>按原帖发布日期浏览通过“最近 7 天 + 真实原帖直链 + 非推广账号”校验的石头相关内容。点击小时柱可查看该入库批次。</p></div><div className="rv-actions"><button className={kind==='image'?'on':''} onClick={()=>setKind(kind==='image'?'':'image')}><FileText size={15}/>只看图文</button><button className="rv-table" onClick={()=>setMode('table')}><SlidersHorizontal size={15}/>表格明细</button></div></div>
  <div className="rv-metrics">
   {[['监测总数',posts.length,'最近 7 天已校验内容'],['今日采集',today,'今天入库的有效帖子'],['负面内容',negCount,'命中负向语义'],['视频舆情',videoCount,'小红书及抖音短视频']].map(([label,value,note],i)=><div className={'rv-metric m'+i} key={label}><span>{label}</span><strong>{fmt(value)}</strong><small>{note}{i===2&&over72?` · 发布超72h ${over72}`:''}</small></div>)}
  </div>
  <section className="rv-chart"><div className="rv-chart-head"><div><h3>每小时后巡查 · 新增内容批次</h3><p>最近 24 小时按入库时间聚合；柱形代表该小时新增数量，空柱表示没有新增。</p></div><span>{buckets.filter(x=>x.count).length} 个有内容的批次</span></div><div className="rv-bars">{buckets.map((b,i)=><button key={b.from} className={batch===b.from?'on':''} title={`${date(b.from,'hour')} · ${b.count} 条`} disabled={!b.count} onClick={()=>setBatch(batch===b.from?0:b.from)}><b style={{height:Math.max(4,(b.count/peak)*100)+'%'}}><em>{b.count||''}</em></b><small>{(i%3===0||b.count)?date(b.from,'hour'):''}</small></button>)}</div>{batch>0&&<button className="rv-batch-clear" onClick={()=>setBatch(0)}>当前筛选：{date(batch,'hour')} 批次 · 清除</button>}</section>
  <div className="rv-controls"><div className="rv-search"><Search size={17}/><input value={q} onChange={e=>find(e.target.value)} placeholder="搜索标题 / 作者 / 情况说明…"/></div><div className="rv-sort"><button className={sort==='time'?'on':''} onClick={()=>setSort('time')}>按时间</button><button className={sort==='heat'?'on':''} onClick={()=>setSort('heat')}>按热度</button><button className={sort==='comment'?'on':''} onClick={()=>setSort('comment')}>按评论数</button></div><button className={kind==='video'?'rv-filter on':'rv-filter'} onClick={()=>setKind(kind==='video'?'':'video')}>只看视频</button><button className={onlyNeg?'rv-filter on':'rv-filter'} onClick={()=>{setOnlyNeg(!onlyNeg);setTheme('')}}>{onlyNeg?'仅看负面':'查看全部'}</button><label className="rv-theme-select"><select aria-label="舆情主题" value={theme} onChange={e=>setTheme(e.target.value)}><option value="">全部主题（{themeBase.length}）</option>{themeCount.map(([name,n])=><option value={name} key={name}>{name}（{n}）</option>)}</select></label><span>显示 {rows.length} 条</span></div>
  {rows.length?<div className="rv-grid">{rows.map(p=>{let fresh=now-p.at<6*H,link=platformUrl(p),themeName=reviewTheme(p);return <article className="rv-card" key={p.id}>
   <div className={'rv-cover theme-'+themeName.replace(/[^\u4e00-\u9fa5]/g,'')}>{(p.coverCached||p.mediaUrl)&&<img src={p.coverCached?'/api/covers?id='+encodeURIComponent(p.id):p.mediaUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>}<div className="rv-cover-mark"><FileText size={34}/><b>{channels[p.platform]}</b></div><span className="rv-kind">{p.kind==='短视频'?'视频':'图文'}</span>{fresh&&<span className="rv-new">NEW</span>}<ReviewBadge p={p}/></div>
   <div className="rv-body"><button className="rv-title" onClick={()=>open('post',p.id)}>{p.title||p.text}</button><div className="rv-meta"><Channel c={p.platform}/><b>{p.author}</b>{p.keyword&&<span className="rv-keyword">#{p.keyword}</span>}<Clock3 size={13}/><span title={p.publishedAt?'原帖发布时间':'采集入库时间'}>{date(p.publishedAt?Date.parse(p.publishedAt):p.at)}</span></div><div className="rv-note"><b>{p.aiTheme?'AI 情况说明':'情况说明'}</b><p>{p.summary||p.text||p.title}</p></div><div className="rv-reason"><span>命中主题</span><b>{themeName}</b><em>{p.model}</em></div><div className="rv-card-foot"><span>赞 {fmt(p.likes)}　藏 {fmt(p.favorites)}　评 {fmt(p.comments)}　转 {fmt(p.shares)}</span>{link?<a href={link} target="_blank" rel="noreferrer">查看原帖 <ChevronRight size={14}/></a>:<small>暂无直链</small>}</div></div>
  </article>})}</div>:<Empty title="当前筛选下暂无可展示的小红书内容"/>}
  <div className="rv-footnote"><i/> 当前页面只使用正式采集数据；主题为本地语义归类，原文和真实链接以平台页面为准。</div>
 </div>
}

function LibraryTable({source,posts,query,f,open}){
 const [idx,set]=useState(0),edit=(k,v)=>{query({...f,[k]:v});set(0)},n=20
 return <section className="panel"><div className="filters"><Input hint="搜索正文、作者或机型" value={f.q||''} set={v=>edit('q',v)}/>{[['platform','全部平台',Object.values(channels)],['model','全部机型'],['issue','全部问题'],['mood','全部情感',moods],['kind','内容类型']].map(([k,l,a])=><Select key={k} label={l} items={a||[...new Set(posts.map(p=>p[k]))].sort()} val={f[k]} set={v=>edit(k,v)}/>)}<input className="fans" type="number" min="0" placeholder="最低粉丝数" value={f.followers||''} onChange={e=>edit('followers',e.target.value)}/><button className="link" onClick={()=>{query({});set(0)}}>重置</button></div>
 <div className="subbar">共 {fmt(source.length)} 条 {f.key} {f.begin?' · 自 '+date(f.begin,'full')+' 起':''}</div>
 <div className="scroll"><table><thead><tr>{['平台 / 类型','内容摘要','作者 / 粉丝','机型','问题','情感','互动量','原文','发布时间'].map(k=><th key={k}>{k}</th>)}</tr></thead>
 <tbody>{source.slice(idx*n,idx*n+n).map(p=><tr key={p.id} onClick={()=>open('post',p.id)}><td><span className="inline"><Channel c={p.platform}/>{p.kind}</span></td><td><button className="excerpt">{p.title||p.text}</button></td><td>{p.author}<small>{fmt(p.followers)} 粉丝</small></td><td>{p.model}</td><td>{p.issue}</td><td><span className={'tag tone'+p.mood}>{moods[p.mood]}</span></td><td>{fmt(total(p))}</td><td><SourceLink p={p}/></td><td>{date(publishedMs(p))}</td></tr>)}</tbody></table></div>
 {!source.length&&<Empty/>}<div className="pager"><button disabled={!idx} onClick={()=>set(idx-1)}>上一页</button>{idx+1} / {Math.max(1,Math.ceil(source.length/n))}<button disabled={(idx+1)*n>=source.length} onClick={()=>set(idx+1)}>下一页</button></div></section>
}
function Snippet({p,open}){return <button className="snippet" onClick={()=>open('post',p.id)}><span className="inline"><Channel c={p.platform}/>{p.author} · {p.kind} <small>{date(p.at)}</small></span><p>{p.title} {p.text}</p></button>}
function Detail({event:e,open,go,alerts,ticket,level,data,save,posts}){
 const [ai,setAI]=useState(''),[working,set]=useState(false),[agree,ok]=useState(false)
 let items=[...e.posts].reverse(),first=items[0],cross=items.find(p=>p.platform!==first.platform),kol=items.filter(p=>p.followers>=data.rules.fans).slice(0,5),repost=items.find(p=>p.repostOf)
 const nodes=[...new Set([first,cross,repost,...kol].filter(Boolean))].sort((a,b)=>a.at-b.at)
 const run=async()=>{set(true);const s=await save('ai',insight(e)+'\n'+e.key+'\n'+e.posts.slice(0,15).map(p=>p.text.slice(0,300).replace(/\d{7,}/g,'***').replace(/[\w.-]+@[\w.-]+/g,'***')).join('\n'));setAI(s?.result||'');set(false)}
 return <div className="pad detail"><Tag lv={level(e)}/><h1>{e.key}</h1><p>全部记录 · {fmt(items.length)} 条　负面 {pct(e.neg,items.length)}　互动 {fmt(e.inter)}</p>
 <div className="analysis"><h3><Sparkles size={18}/> {ai?'AI 研判':'自动研判 · 统计规则'}</h3><p>{ai||insight(e)}</p><b>公关与处置建议</b><p>{advice[e.issue]||'整理高互动原帖，核实具体使用场景和用户诉求，联系业务负责人确认口径。'} 先回应已核实的信息，避免承诺未经确认的处理结果。</p>
 {data.ai?<><label className="inline"><input type="checkbox" checked={agree} onChange={x=>ok(x.target.checked)}/>允许将摘要与最近 15 条正文片段发送至 DeepSeek</label><button disabled={working||!agree} className="secondarybtn" onClick={run}>{working?'研判中…':'生成 AI 研判'}</button></>:<small>未连接大模型，当前使用本地规则。可在采集管理查看配置说明。</small>}</div>
 <h3>传播时间轴</h3>{nodes.map(p=><div key={p.id} className="node"><b>{p===first?'样本最早记录':p===cross?'跨平台首次出现':p.repostOf?'明确转发':'达人参与'} · {date(p.at,'full')}</b><button onClick={()=>open('post',p.id)}>{channels[p.platform]} · {p.author} · {fmt(p.followers)} 粉丝</button>{p.repostOf&&<small>转发来源　{posts.find(x=>x.id===p.repostOf)?.author||p.repostOf}</small>}</div>)}
 <small>时间顺序不代表转发关系，仅标注明确上报的来源。</small>
 <h3>关联预警</h3>{alerts.filter(a=>a.key===e.key).map(a=><button className="related" key={a.id} onClick={()=>open('ticket',a.id)}><Tag lv={a.lv}/>{a.type}　{ticket(a)?states[ticket(a).step]:'派发工单'}<ChevronRight size={16}/></button>)}{!alerts.some(a=>a.key===e.key)&&<small>本事件暂无预警</small>}
 <h3>关联内容 <button className="link" onClick={()=>go(2,0,{key:e.key})}>查看全部 {fmt(items.length)} 条</button></h3>{e.posts.slice(0,5).map(p=><Snippet p={p} key={p.id} open={open}/>)}</div>
}
function Post({posts,p,open}){
 let parent=posts.find(x=>x.id===p.platform+':'+p.parentId),comments=posts.filter(x=>x.platform===p.platform&&x.parentId===p.sourceId)
 const link=platformUrl(p)
 return <div className="pad detail"><div className="inline"><Channel c={p.platform}/>{channels[p.platform]} · {p.kind} <span className={'tag tone'+p.mood}>{moods[p.mood]}</span></div><h2>{p.title||p.author+'的评论'}</h2>
 <small>{p.author} · {fmt(p.followers)} 粉丝　原帖发布 {date(publishedMs(p),'full')}　采集入库 {date(p.at,'full')}</small><p className="bodycopy">{p.text}</p>
 <div className="counts">{['点赞','评论','收藏','转发'].map((l,i)=><div key={i}><b>{fmt([p.likes,p.comments,p.favorites,p.shares][i])}</b><small>{l}</small></div>)}</div>
 <button className="link" onClick={()=>open('event',keyOf(p))}>{keyOf(p)} · 查看事件</button>　{link?<a className="link" href={link} target="_blank" rel="noreferrer">在{channels[p.platform]}打开原帖</a>:<small>暂无原帖直链，重新采集后会自动补全</small>}
 {parent&&<><h3>原帖</h3><Snippet p={parent} open={open}/></>}<h3>已采集评论（{comments.length}）</h3>{comments.length?comments.map(c=><Snippet p={c} key={c.id} open={open}/>):<small>暂无已上报的评论正文</small>}</div>
}
function Alerts({alerts,ticket,open,initial}){
 const [lv,set]=useState(''),[type,choose]=useState(''),[only,check]=useState(!!initial)
 let rows=alerts.filter(a=>(!lv||lv===levels[a.lv])&&(!type||type===a.type)&&(!only||ticket(a)?.step!==3))
 return <section className="panel"><div className="filters"><Select label="全部等级" val={lv} set={set} items={levels}/><Select label="全部规则" val={type} set={choose} items={['敏感词命中','大号负面','声量暴增']}/><label className="inline"><input type="checkbox" checked={only} onChange={e=>check(e.target.checked)}/>仅未闭环</label></div>
 <div className="scroll"><table><thead><tr>{['等级','触发规则','关联事件','触发详情','触发时间','工单状态','操作'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map(a=><tr key={a.id}><td><Tag lv={a.lv}/></td><td>{a.type}</td><td><button className="link" onClick={()=>open('event',a.key)}>{a.key}</button></td><td>{a.detail}</td><td>{date(a.at)}</td><td>{ticket(a)?states[ticket(a).step]:'未派单'}</td><td><button className="link" onClick={()=>open('ticket',a.id)}>{ticket(a)?'查看工单':'派发工单'}</button></td></tr>)}</tbody></table></div>{!rows.length&&<Empty/>}</section>
}
function Tickets({data,open,go}){
 return <div className="board">{states.map((s,i)=>{let rows=data.tickets.filter(t=>t.step===i).sort((a,b)=>b.at-a.at);return <section className="panel pad" key={i}><h2>{s}　{rows.length}</h2>{rows.map(t=><button key={t.id} className="card" onClick={()=>open('ticket',t.id)}><b>{t.key}</b><p>{t.dept} · {t.person}</p><small>{date(t.at)}</small></button>)}{!rows.length&&<Empty title="暂无工单"/>}{!i&&<button className="link" onClick={()=>go(3)}>从预警列表派单</button>}</section>})}</div>
}
function Ticket({a,ticket,posts,save,open,flash,back}){
 const t=ticket(a),[person,who]=useState(t?.person||''),[dept,change]=useState(t?.dept||'公关部'),[note,type]=useState(''),[wait,set]=useState(false)
 let p=posts.find(x=>x.id===a.post),step=t?t.step+1:0
 async function submit(e){e.preventDefault();set(true);let r=await save('ticket',{id:a.id,key:a.key,person,dept,note,step});set(false);if(r){flash(step?'工单已进入「'+states[step]+'」':'已派单给 '+person);back()}}
 return <div className="pad detail"><Tag lv={a.lv}/><h2>{a.key} {a.type}</h2><p>{a.detail}　{date(a.at,'full')}</p>
 {p&&<Snippet p={p} open={open}/>}<button className="link" onClick={()=>open('event',a.key)}>查看传播时间轴与研判</button>
 {t&&<><h3>处置记录</h3>{t.history.map((h,i)=><div className="node" key={i}><b>{h.status} · {h.dept} / {h.person}</b><small>{date(h.at,'full')}</small><p>{h.note}</p></div>)}</>}
 {step<4&&<form onSubmit={submit}><h3>{!step?'派发工单':'下一步 · '+states[step]}</h3><label>责任部门<select value={dept} onChange={e=>change(e.target.value)}>{['公关部','客服部','研发部'].map(l=><option key={l}>{l}</option>)}</select></label>
 <label>负责人<input value={person} maxLength="50" placeholder="输入负责人姓名" required onChange={e=>who(e.target.value)}/></label>
 <label>{step===3?'闭环结果':'处置说明'}<textarea required={step===3} maxLength="1000" value={note} placeholder="记录核查情况、待办事项或处理结果" onChange={e=>type(e.target.value)}/></label>
 <button className="primary" disabled={wait}>{step?'确认进入'+states[step]:'确认派单'}</button></form>}</div>
}
function Rules({data,save,flash}){
 const [r,set]=useState(data.rules),edit=(k,v)=>set({...r,[k]:v})
 return <section className="panel pad"><h2>预警规则</h2><p>保存后对新入库的内容生效，历史预警不变。</p>
 <form onSubmit={async e=>{e.preventDefault();if(await save('rules',r))flash('预警规则已保存')}}>
 {['大号负面','声量暴增','敏感词命中'].map((l,i)=>{let k=['big','burst','word'][i]
 return <div className="rule" key={k}><label className="inline"><input type="checkbox" checked={r[k]} onChange={e=>edit(k,e.target.checked)}/><b>{l}</b></label>
 <div>{i===0?<>负向发布者粉丝 ≥ <input type="number" min="1" max="10000000000" required value={r.fans} onChange={e=>edit('fans',+e.target.value)}/></>:i===1?<><input type="number" min="1" max="1440" required value={r.minutes} onChange={e=>edit('minutes',+e.target.value)}/> 分钟内，同机型或同问题 ≥ <input type="number" min="1" required value={r.count} onChange={e=>edit('count',+e.target.value)}/> 条</>:<input required value={r.words} placeholder="多个词用顿号分隔" onChange={e=>edit('words',e.target.value)}/>}</div>
 <select value={r.lv[i]} onChange={e=>edit('lv',r.lv.map((v,j)=>j===i?+e.target.value:v))}>{levels.map((v,j)=><option value={j} key={v}>{v}</option>)}</select></div>})}
 <button className="primary">保存规则</button></form></section>
}
