"use client"

import {useEffect,useState} from "react"
import {Activity,ArrowRight,CheckCircle2,CircleAlert,Eye,EyeOff,Layers3,LockKeyhole,RadioTower,ShieldCheck,UserRound} from "lucide-react"
import "./login.css"

function safeNext(){
  if(typeof window==="undefined")return "/"
  const value=new URLSearchParams(window.location.search).get("next")||"/"
  return value.startsWith("/")&&!value.startsWith("//")?value:"/"
}

export default function LoginPage(){
  const [username,setUsername]=useState("")
  const [password,setPassword]=useState("")
  const [visible,setVisible]=useState(false)
  const [busy,setBusy]=useState(false)
  const [checking,setChecking]=useState(true)
  const [error,setError]=useState("")

  useEffect(()=>{
    let alive=true
    fetch("/api/auth/session",{cache:"no-store"}).then(r=>r.json()).then(data=>{
      if(!alive)return
      if(data.authenticated){location.replace(safeNext());return}
      setChecking(false)
    }).catch(()=>{if(alive)setChecking(false)})
    return()=>{alive=false}
  },[])

  async function submit(event){
    event.preventDefault()
    if(busy)return
    setError("")
    if(!username.trim()||!password){setError("请输入账号和密码");return}
    setBusy(true)
    try{
      const response=await fetch("/api/auth/login",{
        method:"POST",
        credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({username:username.trim(),password}),
      })
      const data=await response.json().catch(()=>({}))
      if(!response.ok){setError(data.error||"登录失败，请稍后重试");return}
      location.replace(safeNext())
    }catch{
      setError("无法连接登录服务，请检查网络后重试")
    }finally{
      setBusy(false)
    }
  }

  if(checking)return <div className="lg-checking"><img src="/favicon.svg" alt=""/><span>正在验证工作空间...</span></div>

  return <div className="lg-page">
    <div className="lg-grid" aria-hidden="true"/>
    <div className="lg-orb lg-orb-one" aria-hidden="true"/>
    <div className="lg-orb lg-orb-two" aria-hidden="true"/>

    <header className="lg-header">
      <a href="/" className="lg-brand" aria-label="舆镜首页">
        <img src="/favicon.svg" alt=""/>
        <span><strong>舆镜</strong><small>STONE RADAR</small></span>
      </a>
      <div className="lg-secure"><ShieldCheck size={15}/>企业级安全访问</div>
    </header>

    <main className="lg-main">
      <section className="lg-story">
        <div className="lg-kicker"><RadioTower size={15}/>BRAND RISK INTELLIGENCE</div>
        <h1>看见每一次讨论，<br/><em>先一步</em>识别风险。</h1>
        <p>连接小红书与抖音的公开声音，把分散内容汇聚成可追踪、可研判、可闭环的品牌风险事件。</p>

        <div className="lg-signal-card" aria-hidden="true">
          <div className="lg-signal-head">
            <span><i/>实时信号</span><small>最近 24 小时</small>
          </div>
          <div className="lg-signal-value"><strong>6,052</strong><span>次品牌讨论</span><b>+14.9%</b></div>
          <svg viewBox="0 0 620 150" preserveAspectRatio="none">
            <defs>
              <linearGradient id="loginArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5579ff" stopOpacity=".38"/><stop offset="1" stopColor="#5579ff" stopOpacity="0"/></linearGradient>
            </defs>
            <path d="M0 116 C48 108 63 72 105 81 S166 112 204 78 258 48 303 73 359 110 405 71 463 27 511 63 560 72 620 30 V150 H0Z" fill="url(#loginArea)"/>
            <path d="M0 116 C48 108 63 72 105 81 S166 112 204 78 258 48 303 73 359 110 405 71 463 27 511 63 560 72 620 30" fill="none" stroke="#5579ff" strokeWidth="3" strokeLinecap="round"/>
            <circle cx="511" cy="63" r="6" fill="#fff" stroke="#5579ff" strokeWidth="3"/>
          </svg>
        </div>

        <div className="lg-features">
          <div><span><Activity size={18}/></span><strong>实时监测</strong><small>双平台声量与负面趋势</small></div>
          <div><span><Layers3 size={18}/></span><strong>事件溯源</strong><small>聚合内容、传播链与风险等级</small></div>
          <div><span><CheckCircle2 size={18}/></span><strong>闭环处置</strong><small>预警、责任人和工单全程留痕</small></div>
        </div>
      </section>

      <section className="lg-card">
        <div className="lg-card-badge"><LockKeyhole size={14}/>私有工作空间</div>
        <h2>欢迎回来</h2>
        <p className="lg-lead">登录石头科技舆情监测工作台</p>

        <form onSubmit={submit} noValidate>
          <label className="lg-field" htmlFor="login-username">
            <span>账号</span>
            <div className="lg-input-wrap">
              <UserRound size={18}/>
              <input id="login-username" name="username" type="text" autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} placeholder="请输入管理员账号" disabled={busy} autoFocus/>
            </div>
          </label>

          <label className="lg-field" htmlFor="login-password">
            <span>密码</span>
            <div className="lg-input-wrap">
              <LockKeyhole size={18}/>
              <input id="login-password" name="password" type={visible?"text":"password"} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="请输入登录密码" disabled={busy}/>
              <button type="button" className="lg-eye" onClick={()=>setVisible(v=>!v)} aria-label={visible?"隐藏密码":"显示密码"}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button>
            </div>
          </label>

          {error&&<div className="lg-error" role="alert"><CircleAlert size={17}/><span>{error}</span></div>}

          <button className="lg-submit" type="submit" disabled={busy}>
            {busy?<><i/>正在验证身份...</>:<>进入工作台<ArrowRight size={18}/></>}
          </button>
        </form>

        <div className="lg-note"><ShieldCheck size={15}/><span>登录会话使用加密签名 Cookie，有效期 12 小时。</span></div>
        <footer>石头科技 · 舆情监测私有工作台</footer>
      </section>
    </main>
  </div>
}
