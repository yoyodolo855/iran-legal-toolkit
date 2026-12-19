import worker,{DailyBudget} from '../worker/index.mjs';
import assert from 'node:assert/strict';
function budget(caps){
  const map=new Map();
  const obj=new DailyBudget({storage:{transactionSync:fn=>fn(),kv:{get:k=>map.get(k),put:(k,v)=>map.set(k,v)}}},caps);
  return {idFromName:s=>s,get:()=>({fetch:(url,opts)=>obj.fetch(new Request(url,opts))})};
}
const caps={DAILY_CF:'2',DAILY_RANK:'1',DAILY_GEMINI:'1'};
const env={...caps,BUDGET:budget(caps),LIMIT:{limit:async()=>({success:true})},AI:{run:async(_,args)=>args.text?{data:[[1,0],[0,1],[1,0]]}:{response:'پاسخ آزمایشی'}}};
function call(path,body,bindings=env){
  const text=JSON.stringify(body);
  return worker.fetch(new Request('https://example.org/'+path,{method:text?'POST':'GET',headers:{Origin:'https://yoyodolo855.github.io','Content-Type':'application/json','Content-Length':String(text?Buffer.byteLength(text):0)},body:text}),bindings);
}
assert.equal((await call('health')).status,200);
assert.equal((await call('health',undefined,{})).status,503);
const messages=[{role:'user',content:'داوری چیست؟'}];
assert.equal((await call('chat',{provider:'cf',messages})).status,200);
assert.equal((await call('chat',{provider:'gemini',messages})).status,503);
assert.equal((await call('chat',{provider:'cf',messages},{...env,LIMIT:{limit:async()=>({success:false})}})).status,429);
assert.deepEqual((await (await call('rank',{text:['پرسش','اول','دوم']})).json()).scores,[0,1]);
globalThis.fetch=async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'پاسخ مستقل'}]}}]});
const configured = true; // Only indicates a configured binding in the mock.
const g=await call('chat',{provider:'gemini',messages},{...env,['GEMINI_API_KEY']:configured});
assert.equal((await g.json()).text,'پاسخ مستقل');
assert.equal((await call('chat',{provider:'cf',messages},{...env,BUDGET:undefined})).status,503);
const pool={...env,BUDGET:budget(caps)};
const burst=await Promise.all(Array.from({length:6},()=>call('chat',{provider:'cf',messages},pool)));
assert.deepEqual(burst.map(r=>r.status).sort(),[200,200,429,429,429,429]);
assert.equal((await call('rank',{text:['پرسش','الف','ب']},pool)).status,200);
assert.equal((await call('rank',{text:['پرسش','الف','ب']},pool)).status,429);
assert.equal((await call('chat',{provider:'cf',messages},{...env,BUDGET:budget({DAILY_CF:'0'})})).status,429);
globalThis.window={};
await import('../docs/assets/lab.js');
const lab=window.Lab;
lab.record('a',true,200);lab.record('a',true,300);
assert.equal(lab.best(['a'],'auto'),'a');
const src=['اول','دوم'].map(text=>({text,url:'data/laws/x.json'}));
assert.equal(await lab.rank('داوری',src),false);
assert.equal(src[0].text,'اول');
console.log('Worker and routing mocks passed');
