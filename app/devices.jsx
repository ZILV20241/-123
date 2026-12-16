import {useEffect,useState} from 'react'
import {Clock3,Copy,PlayCircle,Plus,Save,Smartphone,Tags,X} from 'lucide-react'
import {example} from '@/lib/core'
import {date} from './charts'
export default function Devices({data,save,flash,now,goLive}){
 const [form,set]=useState(null),[secret,key]=useState(''),[wait,busy]=useState(false)
 const copy=async text=>{try{await navigator.clipboard.writeText(text);flash('已复制')}catch{flash('请手动选中并复制')}}
 async function submit(e){e.preventDefault();busy(true);let r=await save(form.edit?'frequency':'device',form);busy(false);if(r){key(r.secret||'');set(null);flash('设备配置已保存')}}
 const url=location.origin+'/api/public/ingest'
 return <div className="stack"><Keywords keywords={data.keywords||[]} intervalSeconds={data.collectIntervalSeconds} windowConfig={data.collectionWindow} save={save} flash={flash}/><section className="panel pad"><div className="inline wide"><h2>采集设备</h2><button className="primary" onClick={()=>set({id:'',name:'',frequency:60})}><Plus size={16}/>添加设备</button></div>
 <p>设备配置全局生效，上报内容仅写入正式数据。在线状态按最近心跳判断，超过 3 个采集周期未上报即离线。</p>
 {form&&<form onSubmit={submit} className="filters">{!form.edit&&<><input required placeholder="设备 ID，如 usb-01" maxLength="48" pattern="[A-Za-z0-9_\-]+" value={form.id} onChange={e=>set({...form,id:e.target.value})}/><input required placeholder="设备名称" value={form.name} onChange={e=>set({...form,name:e.target.value})}/></>}
 心跳周期（秒）<input type="number" min="5" max="86400" required value={form.frequency} onChange={e=>set({...form,frequency:+e.target.value})}/><button disabled={wait} className="primary">保存</button><button type="button" onClick={()=>set(null)}>取消</button></form>}
 {secret&&<div className="analysis"><b>新密钥仅显示一次，请立即保存</b><p className="wrap">{secret}</p><button className="link" onClick={()=>copy(secret)}>复制密钥</button>　<button onClick={()=>key('')}>已保存并隐藏</button></div>}
 <div className="scroll"><table><thead><tr>{['设备 / ID','状态','采集任务','心跳周期','最近心跳','最近内容上报','密钥','操作'].map(x=><th key={x}>{x}</th>)}</tr></thead>
 <tbody>{data.devices.map(d=><tr key={d.id}><td>{d.name}<small>{d.id}</small></td><td>{!d.active?'已停用':!d.beat?'未连接':now-d.beat>d.frequency*3000?'离线':'在线'}</td><td>{d.task}</td><td><button className="link" onClick={()=>set({...d,edit:true})}>{d.frequency} 秒 · 修改</button></td><td>{date(d.beat,'full')}</td><td>{date(d.received,'full')}</td><td>••••{d.hint}</td><td><button className="link" onClick={async()=>{if(confirm('确认轮换密钥？旧密钥将立即失效。')){let r=await save('rotate',d.id);if(r)key(r.secret)}}}>轮换</button>　<button onClick={()=>save('toggle',d.id)}>{d.active?'停用':'启用'}</button></td></tr>)}</tbody></table></div>
 {!data.devices.length&&<div className="empty"><Smartphone/>尚未接入设备，添加后可获取独立密钥</div>}</section>
 <ImportBox devices={data.devices} flash={flash} go={goLive}/>
 <FeishuSync data={data} save={save} flash={flash}/>
 <section className="panel pad docs"><h2>上报接口文档</h2><p>先注册设备，再用授权采集端推送。私有站点需同时携带站点服务令牌与设备密钥，均应保存在采集电脑的环境变量中。</p>
 <div className="inline wrap"><b>POST</b> {url} <button onClick={()=>copy(url)}><Copy size={16}/></button></div>
 <pre>{'Content-Type: application/json\nX-API-Key: <设备密钥>\nOAI-Sites-Authorization: Bearer <站点服务令牌>'}</pre>
 <h3>请求示例 <button className="link" onClick={()=>copy(JSON.stringify(example,null,2))}>复制 JSON</button></h3><pre>{JSON.stringify(example,null,2)}</pre>
 <p>仅心跳时传 deviceId 和空数组 items。每批最多 10 条，按平台与 sourceId 去重，成功返回 inserted、duplicates、heartbeat 和 intervalSeconds。客户端应遵循返回的采集频率。</p>
 <p>platform 为 xhs 或 dy。kind 可填图文笔记、深度测评、短视频、转发或评论。必填 sourceId、author 和 text，评论另需同平台原帖 parentId。先上报原帖或与评论同批提交。转发可用 repostOf 指明来源，如 xhs:note-1001。</p>
 <p>可选 publishedAt 使用带时区的 ISO 8601 字符串，缺省按接收时间。url 仅支持 HTTPS。粉丝、点赞、评论、收藏、转发均为非负整数。400 表示数据有误，401 表示密钥无效或设备已停用。</p>
 <a className="link" href="/bridge.py" download>下载 USB 授权数据上报脚本（Python）</a><p>脚本通过 ADB 检查连接，读取手机已授权导出的 JSON 文件并上报。请先在电脑安装 Python 3 和 ADB，运行 python bridge.py --help 查看配置。不自动登录或抓取第三方 App。</p>
 <h3>AI 研判 · {data.ai?'已配置':'未配置'}</h3><p>在站点服务端设置 DEEPSEEK_API_KEY 和 DEEPSEEK_MODEL，即可在事件详情授权分析正文片段。未配置时使用统计规则生成摘要与建议。</p></section></div>
}
function FeishuSync({data,save,flash}){
 const [busy,setBusy]=useState(false),config=data.feishu||{}
 async function sync(){
  setBusy(true);let r=await save('feishuSync',null);setBusy(false)
  if(r)flash(`飞书同步完成：写表 ${r.table||0} 条，推群 ${r.pushed||0} 条${r.errors?.length?'，部分失败':''}`)
 }
 return <section className="panel pad"><div className="inline wide"><div><h2>飞书留痕与群通知</h2><p>新采集内容自动写入多维表格；达到风险阈值的负面内容推送群卡片。同一条内容写入或推送成功后不会重复发送。</p></div><button className="primary" disabled={busy||!config.configured} onClick={sync}>{busy?'同步中…':'补写历史数据'}</button></div>
 <div className="keyword-channels"><span><i className="xhs-dot"/>多维表格：{config.table?'已配置':'未配置'}</span><span><i className="dy-dot"/>群机器人：{config.webhook?'已配置':'未配置'}</span><em>推送阈值 ≥ {config.minRisk??1}</em></div>
 {!config.configured&&<div className="analysis"><b>等待飞书配置</b><p>在服务器 <code>.dev.vars</code> 设置 FEISHU_APP_ID、FEISHU_APP_SECRET、FEISHU_BITABLE_APP_TOKEN、FEISHU_BITABLE_TABLE_ID、FEISHU_WEBHOOK_URL；机器人启用签名时再设置 FEISHU_WEBHOOK_SECRET。保存后重启服务并点击“补写历史数据”。</p></div>}
 </section>
}
function Keywords({keywords,intervalSeconds,windowConfig,save,flash}){
 const defaultMinutes=Math.max(5,Math.round((Number(intervalSeconds)||900)/60))
 const normalize=xs=>(xs||[]).map(x=>typeof x==='string'?{text:x,intervalMinutes:defaultMinutes,lookbackHours:0,enabled:true}:{text:String(x.text||''),intervalMinutes:Math.max(5,Math.min(1440,Number(x.intervalMinutes)||defaultMinutes)),lookbackHours:Math.max(0,Math.min(720,Number(x.lookbackHours)||0)),enabled:x.enabled!==false})
 const [list,set]=useState(()=>normalize(keywords)),[draft,edit]=useState(''),[roundMinutes,setRoundMinutes]=useState(defaultMinutes),[startHour,setStartHour]=useState(windowConfig?.startHour??8),[endHour,setEndHour]=useState(windowConfig?.endHour??24),[draftLookback,editLookback]=useState(0),[busy,wait]=useState(false)
 const [running,setRunning]=useState(''),[sent,setSent]=useState('')
 useEffect(()=>{set(normalize(keywords));setRoundMinutes(defaultMinutes);setStartHour(windowConfig?.startHour??8);setEndHour(windowConfig?.endHour??24)},[JSON.stringify(keywords),intervalSeconds,windowConfig?.startHour,windowConfig?.endHour])
 function add(e){
  e.preventDefault()
  let value=draft.trim().replace(/\s+/g,' ')
  if(!value)return
  if(value.includes('|')||/[\r\n]/.test(value)){flash('关键词不能包含竖线或换行');return}
  if(list.some(x=>x.text===value)){flash('该关键词已存在');return}
  if(list.length>=20){flash('最多设置 20 个关键词');return}
  set([...list,{text:value,intervalMinutes:defaultMinutes,lookbackHours:Math.max(0,Math.min(720,Number(draftLookback)||0)),enabled:true}]);edit('')
 }
 const change=(index,key,value)=>set(list.map((item,i)=>i===index?{...item,[key]:value}:item))
 async function persist(){
  if(!list.length){flash('至少保留一个采集关键词');return}
  if(startHour>=endHour){flash('每日采集结束时间必须晚于开始时间');return}
  wait(true);let r=await save('interval',Math.max(5,Math.min(1440,Number(roundMinutes)||defaultMinutes))*60);if(r)r=await save('window',{startHour:Math.max(0,Math.min(23,+startHour)),endHour:Math.max(1,Math.min(24,+endHour))});if(r)r=await save('keywords',list)
  wait(false)
  if(r)flash('轮次间隔和关键词已保存，手机端将在心跳时自动同步')
 }
 async function collectNow(word){
  if(running)return
  setRunning(word);let r=await save('collectNow',word);setRunning('')
  if(r){setSent(word);flash(word==='__ROUND__'?'整轮命令已下发，手机空闲时 5 秒内开始，忙碌时当前任务结束后执行':'命令已下发：'+word+'，手机空闲时 5 秒内开始，忙碌时当前任务结束后立即执行');setTimeout(()=>setSent(''),6000)}
 }
 return <section className="panel pad keywords-panel">
  <div className="inline wide"><div><h2><Tags size={18}/>关键词轮次采集</h2><p className="subbar">所有启用关键词按列表顺序组成一轮；整轮跑完后等待全局轮次间隔，再开始下一轮。</p><div className="collection-interval"><span><Clock3 size={15}/>整轮间隔</span><div><input aria-label="整轮采集间隔分钟" type="number" min="5" max="1440" value={roundMinutes} onChange={e=>setRoundMinutes(Math.max(5,Math.min(1440,+e.target.value||5)))}/><em>分钟/轮</em></div><p>轮次间隔从本轮开始时计时；到下一轮时重新依次执行所有启用关键词。</p></div><div className="collection-interval"><span><Clock3 size={15}/>每日采集时段</span><div><input aria-label="每日采集开始小时" type="number" min="0" max="23" value={startHour} onChange={e=>setStartHour(Math.max(0,Math.min(23,+e.target.value||0)))}/><em>点 至</em><input aria-label="每日采集结束小时" type="number" min="1" max="24" value={endHour} onChange={e=>setEndHour(Math.max(1,Math.min(24,+e.target.value||24)))}/><em>点</em></div><p>自动轮次只在此时段内执行；跨过结束时间会暂停，下一开始时间继续。</p></div></div><div className="inline"><button className="secondarybtn" disabled={!!running||!list.some(x=>x.enabled)} onClick={()=>collectNow('__ROUND__')}><PlayCircle size={15}/>{running==='__ROUND__'?'下发中…':sent==='__ROUND__'?'整轮已下发':'立即采集整轮'}</button><button className="primary" disabled={busy||!list.length} onClick={persist}><Save size={16}/>{busy?'保存中…':'保存并下发'}</button></div></div>
  <div className="keyword-plan-list">
   <div className="keyword-plan-head"><span>启用</span><span>监控关键词</span><span>帖子时间范围</span><span>立即采集</span><span>删除</span></div>
   {list.map((item,index)=><div className="keyword-plan-row" key={index}>
    <label className="keyword-switch"><input type="checkbox" checked={item.enabled} onChange={e=>change(index,'enabled',e.target.checked)}/><i/></label>
    <input className="keyword-name" value={item.text} maxLength={40} onChange={e=>change(index,'text',e.target.value)} aria-label="监控关键词"/>
    <div className="keyword-lookback"><input aria-label={item.text+' 帖子时间范围小时'} type="number" min="0" max="720" value={item.lookbackHours} onChange={e=>change(index,'lookbackHours',Math.max(0,Math.min(720,+e.target.value||0)))}/><span>小时 {item.lookbackHours===0?'（仅当天）':item.lookbackHours===24?'（最近24h）':item.lookbackHours===72?'（最近72h）':item.lookbackHours===168?'（最近7天）':''}</span></div>
    <button className="keyword-now" disabled={!!running||!item.enabled} onClick={()=>collectNow(item.text)}><PlayCircle size={14}/>{running===item.text?'下发中…':sent===item.text?'已下发':'立即采集'}</button>
    <button className="keyword-remove" aria-label={'删除 '+item.text} onClick={()=>set(list.filter((_,i)=>i!==index))}><X size={15}/></button>
   </div>)}
  </div>
  <form className="keyword-add" onSubmit={add}><input value={draft} onChange={e=>edit(e.target.value)} maxLength={40} placeholder="新增关键词"/><label className="new-period">范围 <input type="number" min="0" max="720" value={draftLookback} onChange={e=>editLookback(Math.max(0,Math.min(720,+e.target.value||0)))}/> 小时</label><button className="secondarybtn" disabled={list.length>=20}><Plus size={15}/>添加关键词</button><small>时间范围 0=仅当天，24=最近24小时，168=最近7天；保存后随心跳同步。</small></form>
 </section>
}
function ImportBox({devices,flash,go}){
 const [id,choose]=useState(''),[token,key]=useState(''),[text,edit]=useState(''),[result,done]=useState(''),[busy,wait]=useState(false),[consent,check]=useState(false)
 async function upload(e){
  e.preventDefault()
  wait(true);done('')
  try{
   const input=JSON.parse(text),items=Array.isArray(input)?input:input.items
   if(!Array.isArray(items)||items.length>10)throw Error('请提交最多 10 条数据的数组或包含 items 的对象')
   if(input.deviceId&&input.deviceId!==id)throw Error('deviceId 与所选设备不一致')
   const res=await fetch('/api/public/ingest',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':token.trim()},body:JSON.stringify({deviceId:id,task:'浏览器 · 手动上报',items})})
   const d=await res.json()
   if(!res.ok)throw Error(d.error||'上报失败')
   done('上报成功，新增 '+d.inserted+' 条，重复 '+d.duplicates+' 条。心跳已更新。');key('');check(false)
  }catch(e){flash(e instanceof SyntaxError?'JSON 格式不正确':e.message)}finally{wait(false)}
 }
 return <section className="panel pad"><details><summary>手动上报 JSON</summary>
 <p>使用当前站点登录身份与设备密钥联调。此操作会更新所选设备的心跳并写入正式数据，建议单独创建联调设备。仅上报已获授权的内容。</p>
 <form className="upload" onSubmit={upload}><select required aria-label="选择上报设备" value={id} onChange={e=>choose(e.target.value)}><option value="">选择设备</option>{devices.filter(d=>d.active).map(d=><option value={d.id} key={d.id}>{d.name} · {d.id}</option>)}</select>
 <input required type="password" placeholder="设备密钥" autoComplete="off" value={token} onChange={e=>key(e.target.value)}/>
 <textarea required placeholder="粘贴 JSON 数组或完整请求体，空数组仅用于心跳测试" value={text} onChange={e=>edit(e.target.value)}/>
 <label className="inline"><input type="checkbox" checked={consent} onChange={e=>check(e.target.checked)}/>确认上报到正式环境</label><button className="primary" disabled={!consent||busy}>提交上报</button></form>
 {result&&<p>{result} <button className="link" onClick={go}>查看正式内容库</button></p>}
 </details></section>
}
