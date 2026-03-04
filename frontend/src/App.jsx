import { useState, useRef } from "react";

const API = import.meta.env.VITE_API_URL || "http://localhost:8000";

function authHeaders(token) {
  return { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}
async function apiFetch(path, opts = {}, token = null) {
  const res = await fetch(`${API}${path}`, { headers: authHeaders(token), ...opts });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Request failed");
  return data;
}

function Btn({children,onClick,secondary,sm,disabled,style={}}) {
  return <button onClick={onClick} disabled={disabled} style={{background:secondary?"transparent":"#6366f1",color:secondary?"#94a3b8":"#fff",border:secondary?"1px solid #334155":"none",borderRadius:8,padding:sm?"6px 14px":"10px 22px",cursor:disabled?"not-allowed":"pointer",fontSize:sm?13:14,fontWeight:600,opacity:disabled?0.5:1,...style}}>{children}</button>;
}
function Card({children,style={}}) {
  return <div style={{background:"#1e293b",borderRadius:12,padding:24,border:"1px solid #334155",...style}}>{children}</div>;
}
function Badge({label,color="#6366f1"}) {
  return <span style={{background:color+"22",color,borderRadius:20,padding:"3px 10px",fontSize:12,fontWeight:600}}>{label}</span>;
}
function Loading() { return <div style={{textAlign:"center",padding:40,color:"#6366f1"}}>⏳ AI is thinking...</div>; }
function Err({msg}) { return msg?<div style={{color:"#f87171",background:"#7f1d1d22",borderRadius:8,padding:"10px 14px",margin:"12px 0",fontSize:13}}>{msg}</div>:null; }
function Input({label,value,onChange,type="text"}) {
  return <div style={{marginBottom:14}}><label style={{display:"block",fontSize:13,color:"#94a3b8",marginBottom:4}}>{label}</label><input type={type} value={value} onChange={e=>onChange(e.target.value)} style={{width:"100%",background:"#0f172a",border:"1px solid #334155",borderRadius:8,padding:"10px 12px",color:"#e2e8f0",fontSize:14,boxSizing:"border-box"}} /></div>;
}

function AuthPage({mode,onAuth}) {
  const [form,setForm]=useState({name:"",email:"",password:""});
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  async function submit() {
    setLoading(true);setError("");
    try{const data=await apiFetch(`/auth/${mode}`,{method:"POST",body:JSON.stringify(form)});onAuth(data.token,data.user);}
    catch(e){setError(e.message);}
    setLoading(false);
  }
  return <Card style={{maxWidth:400,margin:"0 auto"}}><h2 style={{marginTop:0,color:"#6366f1"}}>{mode==="login"?"Welcome Back":"Create Account"}</h2><Err msg={error}/>{mode==="signup"&&<Input label="Full Name" value={form.name} onChange={v=>setForm({...form,name:v})}/>}<Input label="Email" type="email" value={form.email} onChange={v=>setForm({...form,email:v})}/><Input label="Password" type="password" value={form.password} onChange={v=>setForm({...form,password:v})}/><Btn onClick={submit} disabled={loading} style={{width:"100%",marginTop:8}}>{loading?"Please wait...":mode==="login"?"Login":"Sign Up"}</Btn></Card>;
}

function CVPage({token,onSave,cvData}) {
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [result,setResult]=useState(cvData);
  async function upload(e) {
    const file=e.target.files[0];if(!file)return;
    setLoading(true);setError("");
    try{
      const fd=new FormData();fd.append("file",file);
      const data=await fetch(`${API}/cv/upload`,{method:"POST",headers:{Authorization:`Bearer ${token}`},body:fd}).then(r=>r.json());
      if(data.detail)throw new Error(data.detail);
      onSave(data.cv_id,data.analysis);setResult(data.analysis);
    }catch(e){setError(e.message);}
    setLoading(false);
  }
  return <div>
    <h2 style={{color:"#6366f1"}}>📄 CV Analysis</h2>
    <Card style={{marginBottom:24}}><p style={{color:"#94a3b8",marginTop:0}}>Upload your CV (PDF or TXT)</p><input type="file" accept=".pdf,.txt,.docx" onChange={upload} style={{color:"#e2e8f0",marginBottom:12}}/>{loading&&<Loading/>}<Err msg={error}/></Card>
    {result&&<div style={{display:"grid",gap:16}}>
      <Card><h3 style={{margin:"0 0 12px",color:"#34d399"}}>✅ {result.name}</h3><p style={{color:"#94a3b8",margin:"0 0 12px"}}>{result.summary}</p><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><Badge label={result.experience_level} color="#6366f1"/><Badge label={result.college_tier} color="#f59e0b"/></div></Card>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
        <Card><h4 style={{margin:"0 0 10px",color:"#6366f1"}}>🛠 Technical Skills</h4><div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{(result.technical_skills||[]).map(s=><Badge key={s} label={s} color="#6366f1"/>)}</div></Card>
        <Card><h4 style={{margin:"0 0 10px",color:"#f59e0b"}}>⚠️ Weak Spots</h4>{(result.weak_spots||[]).map((w,i)=><div key={i} style={{color:"#fbbf24",fontSize:13,marginBottom:4}}>• {w}</div>)}</Card>
      </div>
      <Card><h4 style={{margin:"0 0 10px",color:"#34d399"}}>🚀 Projects</h4>{(result.projects||[]).map((p,i)=><div key={i} style={{marginBottom:12}}><div style={{fontWeight:600}}>{typeof p==="string"?p:p.name}</div>{typeof p==="object"&&<div style={{color:"#64748b",fontSize:13,marginTop:4}}>{p.description}</div>}</div>)}</Card>
      <Card><h4 style={{margin:"0 0 10px",color:"#a78bfa"}}>🎯 Will Be Asked About</h4><div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{(result.suggested_interview_topics||[]).map(t=><Badge key={t} label={t} color="#a78bfa"/>)}</div></Card>
    </div>}
  </div>;
}

function PracticePage({token,cvId}) {
  const [topic,setTopic]=useState("aptitude");
  const [difficulty,setDiff]=useState("medium");
  const [questions,setQs]=useState([]);
  const [current,setCurrent]=useState(0);
  const [selected,setSelected]=useState(null);
  const [submitted,setSubmitted]=useState(false);
  const [explanation,setExpl]=useState("");
  const [score,setScore]=useState({correct:0,total:0});
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  async function loadQuestions() {
    setLoading(true);setError("");setQs([]);setCurrent(0);setSelected(null);setSubmitted(false);setExpl("");
    try{const data=await apiFetch("/questions/generate",{method:"POST",body:JSON.stringify({topic,difficulty,count:5,cv_id:cvId||null})},token);setQs(data.questions||[]);setScore({correct:0,total:0});}
    catch(e){setError(e.message);}
    setLoading(false);
  }
  async function submit() {
    if(selected===null)return;setSubmitted(true);
    const q=questions[current];const isCorrect=selected===q.correct;
    setScore(s=>({correct:s.correct+(isCorrect?1:0),total:s.total+1}));
    if(!isCorrect&&q.type==="mcq"){
      setLoading(true);
      try{const data=await apiFetch("/answers/explain",{method:"POST",body:JSON.stringify({question:q.question,answer:q.options[selected],correct_answer:q.options[q.correct],topic:q.topic||topic})},token);setExpl(data.explanation);}
      catch{}setLoading(false);
    }else{setExpl(q.explanation||"");}
  }
  function next(){if(current+1<questions.length){setCurrent(c=>c+1);setSelected(null);setSubmitted(false);setExpl("");}else{setCurrent(-1);}}
  const q=questions[current];
  return <div>
    <h2 style={{color:"#6366f1"}}>❓ Practice Questions</h2>
    <Card style={{marginBottom:24,display:"flex",gap:12,flexWrap:"wrap",alignItems:"center"}}>
      {["aptitude","dsa","coding","domain","hr"].map(t=><Btn key={t} onClick={()=>setTopic(t)} secondary={topic!==t} sm>{t.toUpperCase()}</Btn>)}
      <div style={{marginLeft:"auto",display:"flex",gap:8}}>
        {["easy","medium","hard"].map(d=><Btn key={d} onClick={()=>setDiff(d)} secondary={difficulty!==d} sm>{d}</Btn>)}
        <Btn onClick={loadQuestions} sm disabled={!token}>{!token?"Login first":"Generate ▶"}</Btn>
      </div>
    </Card>
    <Err msg={error}/>{loading&&<Loading/>}
    {current===-1&&<Card style={{textAlign:"center"}}><div style={{fontSize:48}}>{score.correct===score.total?"🎉":"📚"}</div><h2 style={{color:"#6366f1"}}>{score.correct}/{score.total} Correct</h2><Btn onClick={loadQuestions}>New Questions</Btn></Card>}
    {q&&current>=0&&<Card>
      <div style={{display:"flex",justifyContent:"space-between",marginBottom:16,flexWrap:"wrap",gap:8}}><Badge label={`Q${current+1}/${questions.length}`}/><Badge label={q.topic||topic} color="#a78bfa"/><Badge label={q.difficulty||difficulty} color="#f59e0b"/></div>
      <p style={{fontSize:17,fontWeight:600,lineHeight:1.6}}>{q.question}</p>
      {q.type==="mcq"&&<div style={{display:"grid",gap:10,margin:"20px 0"}}>
        {(q.options||[]).map((opt,i)=>{
          let bg="#0f172a",border="#334155";
          if(submitted){if(i===q.correct){bg="#14532d";border="#34d399";}else if(i===selected){bg="#7f1d1d";border="#f87171";}}
          else if(i===selected){bg="#1e1b4b";border="#6366f1";}
          return <div key={i} onClick={()=>!submitted&&setSelected(i)} style={{background:bg,border:`1px solid ${border}`,borderRadius:8,padding:"12px 16px",cursor:submitted?"default":"pointer",display:"flex",gap:10,alignItems:"center"}}><span style={{width:24,height:24,borderRadius:"50%",border:`1px solid ${border}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,flexShrink:0}}>{submitted&&i===q.correct?"✓":submitted&&i===selected?"✗":String.fromCharCode(65+i)}</span>{opt}</div>;
        })}
      </div>}
      {explanation&&<div style={{background:"#0f172a",border:"1px solid #334155",borderRadius:8,padding:16,marginBottom:16}}><div style={{color:"#6366f1",fontWeight:600,marginBottom:6}}>💡 Explanation</div><div style={{color:"#94a3b8",fontSize:14,lineHeight:1.7}}>{explanation}</div></div>}
      <div style={{display:"flex",gap:10}}>{!submitted&&<Btn onClick={submit} disabled={selected===null}>Submit Answer</Btn>}{submitted&&<Btn onClick={next}>{current+1<questions.length?"Next →":"See Results"}</Btn>}</div>
    </Card>}
  </div>;
}

function InterviewPage({token,cvId}) {
  const [mode,setMode]=useState("hr");
  const [pressure,setPressure]=useState(false);
  const [sessionId,setSessionId]=useState("");
  const [messages,setMessages]=useState([]);
  const [input,setInput]=useState("");
  const [isDone,setIsDone]=useState(false);
  const [evaluation,setEval]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const bottomRef=useRef();
  async function startInterview() {
    setLoading(true);setError("");setMessages([]);setEval(null);setIsDone(false);
    try{const data=await apiFetch("/interview/start",{method:"POST",body:JSON.stringify({mode,cv_id:cvId||null,pressure_mode:pressure})},token);setSessionId(data.session_id);setMessages([{role:"assistant",content:data.first_question}]);}
    catch(e){setError(e.message);}setLoading(false);
  }
  async function sendMessage() {
    if(!input.trim()||loading)return;
    const msg=input.trim();setInput("");
    setMessages(m=>[...m,{role:"user",content:msg}]);setLoading(true);
    try{const data=await apiFetch("/interview/respond",{method:"POST",body:JSON.stringify({session_id:sessionId,message:msg})},token);setMessages(m=>[...m,{role:"assistant",content:data.response}]);if(data.is_done)setIsDone(true);}
    catch(e){setError(e.message);}setLoading(false);
  }
  async function getEvaluation() {
    setLoading(true);
    try{const data=await apiFetch(`/interview/evaluate?session_id=${sessionId}`,{method:"POST"},token);setEval(data);}
    catch(e){setError(e.message);}setLoading(false);
  }
  return <div>
    <h2 style={{color:"#6366f1"}}>🎙️ Mock Interview</h2>
    {!sessionId&&<Card style={{marginBottom:24}}>
      <div style={{display:"flex",gap:12,flexWrap:"wrap",marginBottom:16}}><Btn onClick={()=>setMode("hr")} secondary={mode!=="hr"}>HR Interview</Btn><Btn onClick={()=>setMode("tech")} secondary={mode!=="tech"}>Technical Interview</Btn></div>
      <label style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer",color:"#94a3b8",marginBottom:16}}><input type="checkbox" checked={pressure} onChange={e=>setPressure(e.target.checked)}/>🔥 Pressure Mode</label>
      <Err msg={error}/><Btn onClick={startInterview} disabled={loading||!token}>{!token?"Login first":loading?"Setting up...":"Start Interview ▶"}</Btn>
    </Card>}
    {messages.length>0&&<Card style={{marginBottom:16}}>
      <div style={{maxHeight:420,overflowY:"auto",display:"flex",flexDirection:"column",gap:14}}>
        {messages.map((m,i)=><div key={i} style={{display:"flex",justifyContent:m.role==="user"?"flex-end":"flex-start"}}><div style={{maxWidth:"80%",background:m.role==="user"?"#6366f1":"#1e293b",border:m.role==="assistant"?"1px solid #334155":"none",borderRadius:12,padding:"12px 16px",fontSize:14,lineHeight:1.6,whiteSpace:"pre-wrap"}}>{m.role==="assistant"&&<span style={{color:"#64748b",fontSize:11,display:"block",marginBottom:4}}>🤖 Interviewer</span>}{m.content.replace("INTERVIEW_DONE","").trim()}</div></div>)}
        <div ref={bottomRef}/>
      </div>
      {!isDone&&sessionId&&<div style={{display:"flex",gap:10,marginTop:16}}><textarea value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&!e.shiftKey&&(e.preventDefault(),sendMessage())} placeholder="Type your answer... (Enter to send)" style={{flex:1,background:"#0f172a",border:"1px solid #334155",borderRadius:8,padding:10,color:"#e2e8f0",resize:"none",height:70,fontSize:14}}/><Btn onClick={sendMessage} disabled={loading||!input.trim()}>Send</Btn></div>}
      {isDone&&!evaluation&&<div style={{marginTop:16,textAlign:"center"}}><p style={{color:"#34d399"}}>✅ Interview complete!</p><Btn onClick={getEvaluation} disabled={loading}>Get Detailed Evaluation</Btn></div>}
    </Card>}
    {evaluation&&<Card><h3 style={{color:"#6366f1",marginTop:0}}>📊 Evaluation</h3>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))",gap:12,marginBottom:20}}>
        {[["Overall",evaluation.overall_score],["Communication",evaluation.communication_score],["Technical",evaluation.technical_score],["Confidence",evaluation.confidence_score]].map(([label,val])=><div key={label} style={{background:"#0f172a",borderRadius:8,padding:12,textAlign:"center"}}><div style={{fontSize:24,fontWeight:800,color:val>=70?"#34d399":val>=50?"#f59e0b":"#f87171"}}>{val}</div><div style={{fontSize:12,color:"#64748b"}}>{label}</div></div>)}
      </div>
      <p style={{color:"#94a3b8"}}>{evaluation.summary}</p>
      <div style={{padding:12,background:"#0f172a",borderRadius:8,marginTop:12}}><span style={{color:"#6366f1",fontWeight:600}}>Verdict: </span><span>{evaluation.verdict}</span></div>
    </Card>}
  </div>;
}

function StudyPlanPage({token,cvId}) {
  const [scores,setScores]=useState({aptitude:60,dsa:40,coding:70,domain:50,hr:75});
  const [company,setCompany]=useState("general");
  const [plan,setPlan]=useState([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  async function generate() {
    setLoading(true);setError("");setPlan([]);
    try{const data=await apiFetch("/study-plan/generate",{method:"POST",body:JSON.stringify({scores,cv_id:cvId||null,target_company:company})},token);setPlan(data.plan||[]);}
    catch(e){setError(e.message);}setLoading(false);
  }
  const pc={high:"#f87171",medium:"#f59e0b",low:"#34d399"};
  return <div>
    <h2 style={{color:"#6366f1"}}>📅 14-Day Study Plan</h2>
    <Card style={{marginBottom:24}}>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:12,marginBottom:16}}>
        {Object.entries(scores).map(([k,v])=><div key={k}><label style={{fontSize:12,color:"#64748b",textTransform:"uppercase"}}>{k}: {v}%</label><input type="range" min={0} max={100} value={v} onChange={e=>setScores(s=>({...s,[k]:+e.target.value}))} style={{width:"100%",accentColor:"#6366f1"}}/></div>)}
      </div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:16}}>
        {["general","tcs","infosys","amazon","google"].map(c=><Btn key={c} onClick={()=>setCompany(c)} secondary={company!==c} sm>{c}</Btn>)}
      </div>
      <Err msg={error}/><Btn onClick={generate} disabled={loading||!token}>{!token?"Login first":loading?"Generating...":"Generate 14-Day Plan ▶"}</Btn>
    </Card>
    {loading&&<Loading/>}
    {plan.length>0&&<div style={{display:"grid",gap:10}}>
      {plan.map((day,i)=><Card key={i} style={{display:"flex",gap:16,alignItems:"flex-start"}}>
        <div style={{minWidth:50,textAlign:"center"}}><div style={{fontSize:20,fontWeight:800,color:"#6366f1"}}>{i+1}</div><div style={{fontSize:11,color:"#64748b"}}>Day</div></div>
        <div style={{flex:1}}><div style={{display:"flex",gap:8,marginBottom:6,flexWrap:"wrap"}}><span style={{fontWeight:600}}>{day.topic}</span><Badge label={day.priority} color={pc[day.priority]||"#6366f1"}/></div><div style={{color:"#94a3b8",fontSize:14}}>{day.task}</div>{day.resources&&<div style={{color:"#64748b",fontSize:12,marginTop:4}}>📚 {day.resources}</div>}</div>
      </Card>)}
    </div>}
  </div>;
}

function AnalyticsPage({token,cvId}) {
  const [scores,setScores]=useState({aptitude:65,dsa:45,coding:75,domain:55,hr:80});
  const [result,setResult]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  async function analyze() {
    setLoading(true);setError("");setResult(null);
    try{const data=await apiFetch("/analytics/analyze",{method:"POST",body:JSON.stringify({scores,cv_id:cvId||null})},token);setResult(data);}
    catch(e){setError(e.message);}setLoading(false);
  }
  return <div>
    <h2 style={{color:"#6366f1"}}>📊 Analytics</h2>
    <Card style={{marginBottom:24}}>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:12,marginBottom:16}}>
        {Object.entries(scores).map(([k,v])=><div key={k}><label style={{fontSize:12,color:"#64748b",textTransform:"uppercase"}}>{k}: {v}%</label><input type="range" min={0} max={100} value={v} onChange={e=>setScores(s=>({...s,[k]:+e.target.value}))} style={{width:"100%",accentColor:"#6366f1"}}/></div>)}
      </div>
      <Err msg={error}/><Btn onClick={analyze} disabled={loading||!token}>{!token?"Login first":loading?"Analysing...":"Analyse ▶"}</Btn>
    </Card>
    {loading&&<Loading/>}
    {result&&!result.error&&<div style={{display:"grid",gap:16}}>
      <Card style={{textAlign:"center"}}><div style={{fontSize:56,fontWeight:800,color:result.placement_readiness>=70?"#34d399":result.placement_readiness>=50?"#f59e0b":"#f87171"}}>{result.placement_readiness}%</div><div style={{fontSize:20,fontWeight:600}}>{result.readiness_label}</div><p style={{color:"#94a3b8"}}>{result.honest_assessment}</p></Card>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
        <Card><div style={{color:"#f87171",fontWeight:600,marginBottom:8}}>🚨 Biggest Risk</div><p style={{color:"#94a3b8",margin:0,fontSize:14}}>{result.biggest_risk}</p></Card>
        <Card><div style={{color:"#34d399",fontWeight:600,marginBottom:8}}>⚡ Quickest Win</div><p style={{color:"#94a3b8",margin:0,fontSize:14}}>{result.quickest_win}</p></Card>
      </div>
      <Card><h4 style={{margin:"0 0 12px",color:"#a78bfa"}}>🎯 Top 3 Priorities</h4>{(result.top_3_priorities||[]).map((p,i)=><div key={i} style={{display:"flex",gap:12,marginBottom:8}}><span style={{color:"#6366f1",fontWeight:800}}>{i+1}.</span><span style={{color:"#94a3b8",fontSize:14}}>{p}</span></div>)}</Card>
    </div>}
  </div>;
}

export default function App() {
  const [token,setToken]=useState(localStorage.getItem("token")||"");
  const [user,setUser]=useState(JSON.parse(localStorage.getItem("user")||"null"));
  const [page,setPage]=useState("home");
  const [cvId,setCvId]=useState(localStorage.getItem("cvId")||"");
  const [cvData,setCvData]=useState(JSON.parse(localStorage.getItem("cvData")||"null"));

  function login(tok,usr){setToken(tok);setUser(usr);localStorage.setItem("token",tok);localStorage.setItem("user",JSON.stringify(usr));setPage("home");}
  function logout(){setToken("");setUser(null);setCvId("");setCvData(null);localStorage.clear();setPage("home");}
  function saveCv(id,data){setCvId(id);setCvData(data);localStorage.setItem("cvId",id);localStorage.setItem("cvData",JSON.stringify(data));}

  const nav=[{id:"home",label:"🏠 Home"},{id:"cv",label:"📄 CV"},{id:"practice",label:"❓ Practice"},{id:"interview",label:"🎙️ Interview"},{id:"plan",label:"📅 Study Plan"},{id:"analytics",label:"📊 Analytics"}];

  return (
    <div style={{fontFamily:"Inter,sans-serif",minHeight:"100vh",background:"#0f172a",color:"#e2e8f0"}}>
      <nav style={{background:"#1e293b",padding:"0 24px",display:"flex",alignItems:"center",gap:8,borderBottom:"1px solid #334155",flexWrap:"wrap"}}>
        <span style={{fontWeight:700,fontSize:18,color:"#6366f1",marginRight:16,padding:"14px 0"}}>🤖 PlacementAI</span>
        {nav.map(n=><button key={n.id} onClick={()=>setPage(n.id)} style={{background:page===n.id?"#6366f1":"transparent",color:page===n.id?"#fff":"#94a3b8",border:"none",borderRadius:6,padding:"8px 12px",cursor:"pointer",fontSize:13}}>{n.label}</button>)}
        <div style={{marginLeft:"auto",display:"flex",gap:8,padding:"8px 0"}}>
          {user?<><span style={{color:"#6366f1",fontSize:13}}>👤 {user.name}</span><Btn onClick={logout} secondary sm>Logout</Btn></>:<><Btn onClick={()=>setPage("login")} secondary sm>Login</Btn><Btn onClick={()=>setPage("signup")} sm>Sign Up</Btn></>}
        </div>
      </nav>
      <div style={{maxWidth:900,margin:"0 auto",padding:"32px 16px"}}>
        {page==="home"&&<div>
          <div style={{textAlign:"center",marginBottom:48}}>
            <h1 style={{fontSize:42,fontWeight:800,color:"#6366f1",margin:0}}>AI Placement Interviewer</h1>
            <p style={{color:"#64748b",marginTop:12,fontSize:18}}>Your 24/7 AI placement prep coach — Groq + Llama 3.3</p>
            {!user&&<div style={{marginTop:24,display:"flex",gap:12,justifyContent:"center"}}><Btn onClick={()=>setPage("signup")}>🚀 Get Started Free</Btn><Btn onClick={()=>setPage("login")} secondary>Login</Btn></div>}
            {cvData&&<p style={{color:"#34d399",marginTop:16}}>✅ CV loaded: {cvData.name}</p>}
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:16}}>
            {[{icon:"📄",title:"CV Analysis",desc:"Deep AI extraction of skills & weak spots",page:"cv"},{icon:"❓",title:"Practice MCQs",desc:"Unlimited fresh questions every session",page:"practice"},{icon:"🎙️",title:"Mock Interview",desc:"AI reads your CV and grills you on projects",page:"interview"},{icon:"📅",title:"Study Plan",desc:"14-day personalised plan for your weak areas",page:"plan"},{icon:"📊",title:"Analytics",desc:"Honest scores and placement readiness",page:"analytics"}].map(f=><div key={f.page} onClick={()=>setPage(f.page)} style={{background:"#1e293b",borderRadius:12,padding:24,border:"1px solid #334155",cursor:"pointer"}}><div style={{fontSize:32,marginBottom:8}}>{f.icon}</div><div style={{fontWeight:700,fontSize:16,marginBottom:6}}>{f.title}</div><div style={{color:"#64748b",fontSize:13}}>{f.desc}</div></div>)}
          </div>
        </div>}
        {page==="login"&&<AuthPage mode="login" onAuth={login}/>}
        {page==="signup"&&<AuthPage mode="signup" onAuth={login}/>}
        {page==="cv"&&<CVPage token={token} onSave={saveCv} cvData={cvData}/>}
        {page==="practice"&&<PracticePage token={token} cvId={cvId}/>}
        {page==="interview"&&<InterviewPage token={token} cvId={cvId}/>}
        {page==="plan"&&<StudyPlanPage token={token} cvId={cvId}/>}
        {page==="analytics"&&<AnalyticsPage token={token} cvId={cvId}/>}
      </div>
    </div>
  );
}
