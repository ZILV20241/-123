import {useState} from "react"
import {H,D,moods} from "@/lib/core"
import {Sparkles,HelpCircle} from 'lucide-react'
export const fmt=n=>Number(n).toLocaleString('en-US')
export const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—'
export const date=(at,kind='short')=>{
 if(!at)return '—'
 let t=new Date(at+8*H).toISOString().replace('T',' ')
 return kind==='time'?t.slice(11,19):kind==='day'?t.slice(5,10):kind==='hour'?t.slice(11,16):kind==='full'?t.slice(0,16):t.slice(5,16)
}
export function curve(pts){
 return pts.reduce((s,[x,y],i,a)=>{
  if(!i)return 'M'+x+' '+y
  let [u,v]=a[i-1],slope=j=>{let a1=a[j-1]?.[1]??a[j][1],a2=a[j+1]?.[1]??a[j][1],z=a[j][1];return (z-a1)*(a2-z)>0?(a2-a1)*.15:0}
  return s+' C'+(u+(x-u)*.36)+' '+(v+slope(i-1))+' '+(x-(x-u)*.36)+' '+(y-slope(i))+' '+x+' '+y
 },'')
}
export function Spark({data,color,id}){
 let max=Math.max(0.0001,...data),min=Math.min(...data),path=curve(data.map((n,i)=>[i*110/(data.length-1),41-34*(n-min)/(max-min||1)]))
 return <svg className="spark" viewBox="0 0 110 50" preserveAspectRatio="none"><defs><linearGradient id={'g'+id} x1="0" y1="0" x2="0" y2="1"><stop stopColor={color} stopOpacity=".23"/><stop offset="1" stopColor={color} stopOpacity="0"/></linearGradient></defs><path d={path+' L110 50 H0Z'} fill={'url(#g'+id+')'}/><path d={path} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke"/></svg>
}
export function bins(list,end,range,count,fn=()=>true){
 let a=Array(count).fill(0)
 for(let p of list){let i=count-1-Math.floor((end-p.at)*count/range);if(i>=0&&i<count&&fn(p))a[i]++}
 return a
}
const colors=['#365cff','#14b9b0','#ff8051']
export function Trend({posts,end}){
 const [range,set]=useState(1),[hover,focus]=useState(null),[hide,toggle]=useState(-1)
 let n=range===1?24:range,arr=['xhs','dy'].map(c=>bins(posts,end,D*range,n,p=>p.platform===c))
 let hi=Math.max(...arr.flat(),4),u=10**Math.floor(Math.log10(hi/4)),step=Math.ceil(hi/4/u*2)*u/2
 let points=arr.map(a=>a.map((v,i)=>[i*720/(n-1),210-(v/(step*4))*210]))
 let x=i=>i*100/(n-1)+'%', label=i=>date(end-(n-i-1)*range*D/n,range===1?'hour':'day').slice(0,5)
 return <section className="panel trend">
 <div className="ph"><h2>声量趋势</h2><div className="legend">{['小红书','抖音'].map((l,i)=><button key={l} className={hide===i?'muted':''} onClick={()=>toggle(hide===i?-1:i)}><i style={{background:colors[i]}}/>{l}</button>)}</div><select aria-label="趋势时间范围" value={range} onChange={e=>{set(+e.target.value);focus(null)}}><option value="1">近 24 小时</option><option value="7">近 7 天</option><option value="14">近 14 天</option></select></div>
 <div className="plot" onPointerMove={e=>{let rect=e.currentTarget.getBoundingClientRect();focus(Math.max(0,Math.min(n-1,Math.round((e.clientX-rect.left)/rect.width*(n-1)))))}} onPointerLeave={()=>focus(null)}>
 {[0,1,2,3,4].map(i=><div className="gridline" key={i} style={{bottom:i*25+'%'}}><span>{fmt(step*i)}</span></div>)}
 <svg viewBox="0 0 720 210" preserveAspectRatio="none">{points.map((pts,i)=>i!==hide&&<g key={i}><defs><linearGradient id={'wave'+i} x1="0" y1="0" x2="0" y2="1"><stop stopColor={colors[i]} stopOpacity=".22"/><stop offset="1" stopColor={colors[i]} stopOpacity=".012"/></linearGradient></defs><path d={curve(pts)+' L720 210H0Z'} fill={'url(#wave'+i+')'}/><path d={curve(pts)} strokeWidth="2.8" stroke={colors[i]} fill="none" vectorEffect="non-scaling-stroke"/></g>)}</svg>
 {arr[0].map((v,i)=>(i===n-1||i<n-2&&i%(range===1?3:range===7?1:2)===0)&&<span className={'xlabel '+(i%2&&i!==n-1?'skip':'')} style={{left:x(i)}} key={i}>{label(i)}</span>)}
 {hover!==null&&<div className="marker" style={{left:x(hover)}}>{points.map((p,i)=>i!==hide&&<b key={i} style={{top:p[hover][1]/2.1+'%',background:colors[i]}}/>)}<div className="tip" style={hover>n/2?{right:12}:{left:12}}><small>{date(end-(n-hover)*range*D/n)} 至<br/>{date(end-(n-hover-1)*range*D/n)}</small><p>小红书 <strong>{arr[0][hover]}</strong></p><p>抖音 <strong>{arr[1][hover]}</strong></p></div></div>}
 </div></section>
}
export function Donut({list,top,open}){
 const all=list.length,values=moods.map((_,i)=>list.filter(p=>p.mood===i).length)
 let offset=0,net=all?((values[0]-values[2])*100/all).toFixed(1):null
 return <section className="panel sentiment"><div className="ph"><h2>情感分布</h2><span className="secondary">共 {fmt(all)} 条</span></div>
 <div className="donutarea"><div className="donut">
 <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" stroke="#eff3fa" fill="none" strokeWidth="16"/>{values.map((v,i)=>{let d=all?v/all*100:0,off=offset;offset+=d;return d>0&&<circle key={i} cx="60" cy="60" r="50" pathLength="100" stroke={colors[i]} strokeWidth="16" fill="none" strokeDasharray={Math.max(.01,d-(d===100?0:.65))+' 100'} strokeDashoffset={-off} transform="rotate(-90 60 60)"/>})}</svg>
 <div title="（正向量 − 负向量）÷ 总量 × 100"><strong>{net===null?'—':(+net>0?'+':'')+net}</strong><small>净情感值</small></div></div>
 <div className="breakdown">{moods.map((m,i)=><button key={m} onClick={()=>open('mood',i)}><i style={{background:colors[i]}}/>{m}<span>{fmt(values[i])}</span><b>{pct(values[i],all)}</b></button>)}</div></div>
 <button className="insight" disabled={!top} onClick={()=>top&&open('event',top.key)}><Sparkles size={17}/><span>{top?<><b>{top.model}</b>  · {top.issue} 讨论最多，占比  <b>{pct(top.posts.length,all)}</b>。</>:'等待采集端上报内容后生成舆情摘要。'}</span></button>
 </section>
}
