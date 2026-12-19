// Deploy as an ES module. Bind AI, LIMIT and optionally GEMINI_API_KEY.
const origin = 'https://yoyodolo855.github.io';
const headers = {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type','Cache-Control':'no-store'};
const json = (value,status=200)=>Response.json(value,{headers,status});
const fail = status=>json({error:status},status);
function similarity(a,b) {
  const dot=(x,y)=>x.reduce((n,v,i)=>n+v*y[i],0);
  return dot(a,b)/Math.sqrt(dot(a,a)*dot(b,b));
}
// One SQLite-backed object for all regions. Reserve before inference, even on provider failure.
export class DailyBudget {
  constructor(ctx,env) { this.storage=ctx.storage; this.env=env; }
  async fetch(req) {
    const kind=new URL(req.url).pathname.slice(1);
    if(req.method!=='POST'||!['cf','gemini','rank'].includes(kind)) return fail(400);
    const cap=Number(this.env['DAILY_'+kind.toUpperCase()]);
    if(!Number.isSafeInteger(cap)||cap<0) return fail(503);
    const day=new Date().toISOString().slice(0,10);
    const ok=this.storage.transactionSync(()=>{
      const kv=this.storage.kv;
      const row=kv.get(kind);
      const used=row?.day===day?row.used:0;
      if(used>=cap) return false;
      kv.put(kind,{day,used:used+1});
      return true;
    });
    return new Response(null,{status:ok?204:429});
  }
}
async function reserve(env,kind) {
  try {
    const stub=env.BUDGET.get(env.BUDGET.idFromName('global'));
    const r=await stub.fetch('https://budget.invalid/'+kind,{method:'POST'});
    return r.status===204?null:fail(r.status===429?429:503);
  } catch {return fail(503);}
}
export default {
  async fetch(req,env) {
    const path=new URL(req.url).pathname;
    if(req.headers.get('Origin')!==origin) return fail(403);
    if(req.method==='OPTIONS') return new Response(null,{headers,status:204});
    if(!env.LIMIT||!env.BUDGET) return fail(503);
    if(path==='/health' && req.method==='GET') return json({version:1,budget:1,cf:!!env.AI&&+env.DAILY_CF>0,gemini:!!env.GEMINI_API_KEY&&+env.DAILY_GEMINI>0});
    if(req.method!=='POST'||!['/chat','/rank'].includes(path)) return fail(404);
    if(!req.headers.get('Content-Type')?.startsWith('application/json') || !(Number(req.headers.get('Content-Length'))>0 && Number(req.headers.get('Content-Length'))<=240000)) return fail(413);
    try {
      if(!(await env.LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'anonymous'})).success) return fail(429);
      const body=await req.json().catch(()=>null);
      if(!body) return fail(400);
      if(path==='/rank') {
        const t=body.text;
        if(!env.AI||!Array.isArray(t)||t.length<3||t.length>9||t.some(x=>typeof x!=='string'||!x.length||x.length>900)) return fail(400);
        const blocked=await reserve(env,'rank');
        if(blocked) return blocked;
        const {data}=await env.AI.run('@cf/baai/bge-m3',{text:t});
        const scores=data.slice(1).map(row=>similarity(data[0],row));
        if(scores.length!==t.length-1||!scores.every(Number.isFinite)) return fail(502);
        return json({scores});
      }
      const m=body.messages;
      if(!Array.isArray(m)||!m.length||m.length>8||m.at(-1)?.role!=='user'||m.some((v,i)=>!v||!['user','assistant',...(i?[]:['system'])].includes(v.role)||typeof v.content!=='string'||v.content.length>(v.role==='system'?50000:14000))) return fail(400);
      if(!(body.provider==='cf'&&env.AI || body.provider==='gemini'&&env.GEMINI_API_KEY)) return fail(503);
      const blocked=await reserve(env,body.provider);
      if(blocked) return blocked;
      let model,text;
      if(body.provider==='cf' && env.AI) {
        model='@cf/meta/llama-3.3-70b-instruct-fp8-fast';
        const out=await env.AI.run(model,{messages:m,max_tokens:1800,temperature:0.2});
        text=out.response;
      } else if(body.provider==='gemini' && env.GEMINI_API_KEY) {
        model=env.GEMINI_MODEL||'gemini-2.5-flash';
        if(!/^gemini-[a-z0-9.-]+$/.test(model)) return fail(503);
        const system=m[0].role==='system'?m.shift():null;
        const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},body:JSON.stringify({systemInstruction:system?{parts:[{text:system.content}]}:undefined,contents:m.map(v=>({role:v.role==='assistant'?'model':'user',parts:[{text:v.content}]})),generationConfig:{temperature:0.2,maxOutputTokens:4096}})});
        if(!r.ok) return fail(r.status===429?429:502);
        const candidate=(await r.json()).candidates?.[0];
        if(candidate?.finishReason==='STOP') text=candidate.content.parts.filter(p=>!p.thought).map(p=>p.text).join('');
      } else return fail(503);
      return typeof text==='string' && text.length<=14000 && text.trim()?json({model,text}):fail(502);
    } catch {return fail(502);}
  }
};
