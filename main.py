
from fastapi import FastAPI, File, UploadFile, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, timedelta
import os, json, re, uuid, hashlib
from groq import Groq
import fitz
from jose import jwt

app = FastAPI(title="AI Placement Interviewer API v2", version="2.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

USERS = {}; SESSIONS = {}; CVS = {}; TESTS = {}
client     = Groq(api_key=os.getenv("GROQ_API_KEY"))
MODEL      = "llama-3.3-70b-versatile"
SECRET_KEY = os.getenv("SECRET_KEY", "change-in-prod")

def ai(prompt, system="You are a helpful assistant.", max_tokens=1200):
    r = client.chat.completions.create(
        model=MODEL, max_tokens=max_tokens,
        messages=[{"role":"system","content":system},{"role":"user","content":prompt}])
    return r.choices[0].message.content

def ai_json(prompt, system, max_tokens=1800):
    full_system = system + "\n\nCRITICAL: Return ONLY raw valid JSON. No markdown, no backticks."
    raw   = ai(prompt, full_system, max_tokens)
    clean = re.sub(r'```(?:json)?\s*', '', raw).strip()
    for sc, ec in [('{','}'),('[',']')]:
        s = clean.find(sc)
        if s == -1: continue
        depth, end, ins, esc = 0, -1, False, False
        for i, ch in enumerate(clean[s:], s):
            if esc:   esc=False; continue
            if ch=='\\' and ins: esc=True; continue
            if ch=='"': ins=not ins
            if not ins:
                if ch==sc: depth+=1
                elif ch==ec:
                    depth-=1
                    if depth==0: end=i+1; break
        if end!=-1:
            try: return json.loads(clean[s:end])
            except: continue
    raise ValueError(f"No JSON found in: {raw[:200]}")

def ai_conv(messages, system, max_tokens=500):
    r = client.chat.completions.create(
        model=MODEL, max_tokens=max_tokens,
        messages=[{"role":"system","content":system}]+messages)
    return r.choices[0].message.content

def hash_pw(p): return hashlib.sha256(p.encode()).hexdigest()
def make_token(uid):
    return jwt.encode({"sub":uid,"exp":datetime.utcnow()+timedelta(days=7)},SECRET_KEY,algorithm="HS256")

security = HTTPBearer()
def get_user(c: HTTPAuthorizationCredentials = Depends(security)):
    try:
        uid = jwt.decode(c.credentials, SECRET_KEY, algorithms=["HS256"])["sub"]
        if uid not in USERS: raise Exception()
        return USERS[uid]
    except: raise HTTPException(401, "Invalid or expired token")

class SignupReq(BaseModel):         name:str; email:str; password:str
class LoginReq(BaseModel):          email:str; password:str
class QuestionReq(BaseModel):       topic:str; difficulty:str="medium"; count:int=5; cv_id:Optional[str]=None
class EvalReq(BaseModel):           question:str; answer:str; correct_answer:str; topic:str=""
class InterviewStartReq(BaseModel): mode:str; cv_id:Optional[str]=None; pressure_mode:bool=False
class InterviewMsg(BaseModel):      session_id:str; message:str
class StudyPlanReq(BaseModel):      scores:dict; cv_id:Optional[str]=None; target_company:str="general"
class CompanyReq(BaseModel):        company:str; cv_id:Optional[str]=None
class AnalyticsReq(BaseModel):      scores:dict; cv_id:Optional[str]=None

@app.get("/")
def root(): return {"name":"AI Placement Interviewer API v2","status":"running"}

@app.post("/auth/signup")
def signup(d: SignupReq):
    if any(u["email"]==d.email for u in USERS.values()): raise HTTPException(400,"Email already registered")
    uid = str(uuid.uuid4())
    USERS[uid] = {"id":uid,"name":d.name,"email":d.email,"password":hash_pw(d.password),"created":datetime.utcnow().isoformat()}
    return {"token":make_token(uid),"user":{"id":uid,"name":d.name,"email":d.email}}

@app.post("/auth/login")
def login(d: LoginReq):
    u = next((u for u in USERS.values() if u["email"]==d.email and u["password"]==hash_pw(d.password)),None)
    if not u: raise HTTPException(401,"Invalid email or password")
    return {"token":make_token(u["id"]),"user":{"id":u["id"],"name":u["name"],"email":u["email"]}}

@app.post("/cv/upload")
async def upload_cv(file: UploadFile = File(...), user=Depends(get_user)):
    content = await file.read()
    text = "".join([p.get_text() for p in fitz.open(stream=content,filetype="pdf")]) \
           if file.filename.lower().endswith(".pdf") else content.decode("utf-8",errors="ignore")
    result = ai_json(
        f"Analyze this CV thoroughly:\n\n{text[:4000]}",
        "Extract: name,email,summary,skills,technical_skills,soft_skills,education,experience,projects,"
        "certifications,target_roles,strengths,weak_spots,suggested_interview_topics,experience_level,college_tier."
        " Return a single JSON OBJECT (not array).", 2000)
    while isinstance(result, list): result = result[0] if result else {}
    if not isinstance(result, dict): result = {}
    cv_id = str(uuid.uuid4())
    CVS[cv_id] = {"id":cv_id,"user_id":user["id"],"data":result,"uploaded":datetime.utcnow().isoformat()}
    return {"cv_id":cv_id,"analysis":result}

@app.get("/cv/{cv_id}")
def get_cv(cv_id:str, user=Depends(get_user)):
    cv = CVS.get(cv_id)
    if not cv or cv["user_id"]!=user["id"]: raise HTTPException(404,"CV not found")
    return cv["data"]

@app.post("/questions/generate")
def gen_questions(req: QuestionReq, user=Depends(get_user)):
    cv_ctx = ""
    if req.cv_id and req.cv_id in CVS:
        cv = CVS[req.cv_id]["data"]
        skills = cv.get("technical_skills") or cv.get("skills") or []
        cv_ctx = f'Candidate skills: {", ".join(skills[:6])}.'
    if req.topic == "hr":
        prompt = (f"Generate {req.count} HR behavioral interview questions. {cv_ctx} Difficulty: {req.difficulty}."
                  f" Return JSON array: [{{question,type:'open',category,difficulty,what_interviewer_looks_for,star_hint,sample_strong_answer,red_flags}}]")
    else:
        topic_map = {"aptitude":"quantitative reasoning, logical reasoning, time & work",
                     "dsa":"arrays, linked lists, trees, graphs, dynamic programming",
                     "coding":"programming concepts, OOP, time complexity",
                     "domain":"OS, DBMS joins/indexing/normalization, Networks, OOP"}
        prompt = (f"Generate {req.count} placement MCQ questions on: {topic_map.get(req.topic,req.topic)}."
                  f" Difficulty: {req.difficulty}. {cv_ctx}"
                  f" Return JSON array: [{{question,type:'mcq',options:[],correct:0,category,topic,difficulty,explanation}}]")
    result = ai_json(prompt, "You are a placement exam expert. Return ONLY a JSON array.", 2000)
    if not isinstance(result, list): result = [result] if isinstance(result,dict) else []
    return {"questions": result}

@app.post("/answers/explain")
def explain_answer(req: EvalReq, user=Depends(get_user)):
    explanation = ai(
        f"Q: {req.question}\nStudent: {req.answer}\nCorrect: {req.correct_answer}\nTopic: {req.topic}\n"
        f"Explain: why wrong, why correct is right, key concept, memory trick.",
        "You are a patient placement coaching tutor.", 500)
    return {"explanation": explanation}

@app.post("/interview/start")
def start_interview(req: InterviewStartReq, user=Depends(get_user)):
    cv_data  = CVS.get(req.cv_id,{}).get("data",{}) if req.cv_id else {}
    skills   = ", ".join((cv_data.get("technical_skills") or cv_data.get("skills") or [])[:6])
    projects = "; ".join([f"{p['name']} ({', '.join(p.get('technologies',[])[:2])})" if isinstance(p,dict) else str(p) for p in cv_data.get("projects",[])[:3]])
    pressure = "Apply pressure: challenge answers, ask why not another approach." if req.pressure_mode else "Be thorough."
    system = (f"You are a HR interviewer. {'Candidate skills: '+skills+'.' if skills else ''} "
              f"Ask STAR behavioral questions. {pressure} After 6 exchanges say: INTERVIEW_DONE"
              if req.mode=="hr" else
              f"You are a senior technical interviewer. Skills: {skills}. Projects: {projects}. "
              f"Ask about specific projects first. Probe architecture and trade-offs. {pressure} After 6 exchanges say: INTERVIEW_DONE")
    first_q = ai_conv([{"role":"user","content":"Start the interview."}], system, 300)
    sid = str(uuid.uuid4())
    SESSIONS[sid] = {"id":sid,"user_id":user["id"],"mode":req.mode,"system":system,
                     "messages":[{"role":"assistant","content":first_q}],"q_count":1}
    return {"session_id":sid,"first_question":first_q}

@app.post("/interview/respond")
def interview_respond(data: InterviewMsg, user=Depends(get_user)):
    s = SESSIONS.get(data.session_id)
    if not s or s["user_id"]!=user["id"]: raise HTTPException(404,"Session not found")
    s["messages"].append({"role":"user","content":data.message})
    reply = ai_conv(s["messages"], s["system"], 450)
    s["messages"].append({"role":"assistant","content":reply})
    s["q_count"] += 1
    return {"response":reply,"q_count":s["q_count"],"is_done":"INTERVIEW_DONE" in reply or s["q_count"]>=8}

@app.post("/interview/evaluate")
def evaluate_interview(session_id:str, user=Depends(get_user)):
    s = SESSIONS.get(session_id)
    if not s or s["user_id"]!=user["id"]: raise HTTPException(404,"Session not found")
    convo = "\n".join([f"{m['role'].upper()}: {m['content']}" for m in s["messages"]])
    result = ai_json(
        f"Evaluate this {s['mode']} interview:\n\n{convo[:3000]}",
        "Be honest. Return a single JSON OBJECT: overall_score,communication_score,technical_score,"
        "confidence_score,answer_quality_score,strengths,critical_gaps,best_answer,worst_answer,"
        "improvement_tips,summary,verdict,readiness_for_top_companies.", 1400)
    while isinstance(result, list): result = result[0] if result else {}
    tid = str(uuid.uuid4())
    TESTS[tid] = {"id":tid,"user_id":user["id"],"type":f"{s['mode']}_interview",
                  "score":result.get("overall_score",0) if isinstance(result,dict) else 0,
                  "result":result,"date":datetime.utcnow().isoformat()}
    return result

@app.post("/company/strategy")
def company_strategy(req: CompanyReq, user=Depends(get_user)):
    cv_ctx = ""
    if req.cv_id and req.cv_id in CVS:
        cv = CVS[req.cv_id]["data"]
        skills = cv.get("technical_skills") or cv.get("skills") or []
        cv_ctx = f'Candidate skills: {", ".join(skills[:6])}.'
    strategy = ai(
        f"Give specific preparation strategy for {req.company.upper()} placement. {cv_ctx}"
        f" Include: rounds, question types, days needed, insider tips, resources, rejection reasons.",
        f"You are a {req.company.upper()} placement expert.", 800)
    return {"company":req.company,"strategy":strategy}

@app.post("/study-plan/generate")
def gen_study_plan(req: StudyPlanReq, user=Depends(get_user)):
    cv_ctx = ""
    if req.cv_id and req.cv_id in CVS:
        cv = CVS[req.cv_id]["data"]
        skills = cv.get("technical_skills") or cv.get("skills") or []
        cv_ctx = f'Skills: {", ".join(skills[:6])}. Level: {cv.get("experience_level","fresher")}.'
    scores_str = ", ".join([f"{k}:{v}%" for k,v in req.scores.items()])
    weak = [k for k,v in req.scores.items() if 0<v<60]
    result = ai_json(
        f"Create 14-day placement study plan. Scores: {scores_str}. Weak: {', '.join(weak)}. "
        f"Target: {req.target_company}. {cv_ctx} Be specific. "
        f"Return JSON array of EXACTLY 14 objects: [{{day,topic,task,duration,priority,resources}}]",
        "Placement coaching expert. Return ONLY JSON array of exactly 14 objects.", 3000)
    if isinstance(result, dict):
        for v in result.values():
            if isinstance(v, list): result = v; break
    if not isinstance(result, list): result = []
    result = [i for i in result if isinstance(i, dict)]
    required = {"day":"","topic":"Review","task":"Revise previous topics.","duration":"2 hours","priority":"medium","resources":"IndiaBix, LeetCode"}
    clean = []
    for idx, item in enumerate(result, 1):
        e = {k: item.get(k) or d for k,d in required.items()}
        if not e["day"]: e["day"] = f"Day {idx}"
        clean.append(e)
    while len(clean)<14:
        i=len(clean)+1
        clean.append({"day":f"Day {i}","topic":"Review & Practice","task":f"Revise Days 1-{i-1}. Solve 10 mixed questions.","duration":"2 hours","priority":"medium","resources":"IndiaBix, LeetCode"})
    return {"plan": clean[:14]}

@app.post("/analytics/analyze")
def analyze_performance_api(req: AnalyticsReq, user=Depends(get_user)):
    attempted = {k:v for k,v in req.scores.items() if v>0}
    if not attempted: return {"error":"No scores yet."}
    overall = round(sum(attempted.values())/len(attempted),1)
    weak    = [k for k,v in req.scores.items() if 0<v<60]
    strong  = [k for k,v in req.scores.items() if v>=75]
    cv_ctx  = ""
    if req.cv_id and req.cv_id in CVS:
        cv = CVS[req.cv_id]["data"]
        skills = cv.get("technical_skills") or cv.get("skills") or []
        cv_ctx = f'Skills: {", ".join(skills[:6])}.'
    result = ai_json(
        f"Analyse placement scores: {json.dumps(req.scores)}. Overall: {overall}%. "
        f"Weak: {', '.join(weak) if weak else 'none'}. Strong: {', '.join(strong) if strong else 'none'}. {cv_ctx}",
        "Honest placement consultant. Return a single JSON OBJECT: placement_readiness,readiness_label,"
        "honest_assessment,biggest_risk,quickest_win,companies_ready_now,companies_after_prep,"
        "companies_long_term,estimated_days_to_ready,top_3_priorities.", 1000)
    while isinstance(result, list): result = result[0] if result else {}
    if isinstance(result, dict):
        result.update({"raw_scores":req.scores,"overall":overall,"weak_areas":weak,"strong_areas":strong})
    return result

@app.get("/analytics/history/{user_id}")
def analytics_history(user_id:str, user=Depends(get_user)):
    if user_id!=user["id"]: raise HTTPException(403,"Not authorised")
    tests   = [t for t in TESTS.values() if t["user_id"]==user_id]
    by_type = {}
    for t in tests: by_type.setdefault(t["type"],[]).append(t["score"])
    avg     = {k:round(sum(v)/len(v),1) for k,v in by_type.items()}
    overall = round(sum(avg.values())/len(avg),1) if avg else 0
    return {"total_tests":len(tests),"scores_by_type":avg,"overall":overall,
            "recent":sorted(tests,key=lambda x:x["date"],reverse=True)[:5]}
