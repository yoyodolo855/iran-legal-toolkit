import worker from '../worker/index.mjs';
import assert from 'node:assert/strict';
const env={LIMIT:{limit:async()=>({success:true})},AI:{run:async(_,args)=>args.text?{data:[[1,0],[0,1],[1,0]]}:{response:'پاسخ آزمایشی'}}};
function call(path,body,bindings=env){
  const text=JSON.stringify(body);
  return worker.fetch(new Request('https://example.org/'+path,{method:text?'POST':'GET',headers:{Origin:'https://yoyodolo855.github.io','Content-Type':'application/json','Content-Length':String(text?Buffer.byteLength(text):0)},body:text}),bindings);
}
assert.equal((await call('health')).status,200);
assert.equal((await call('health',undefined,{})).status,503);
const messages=[{role:'user',content:'داوری چیست؟'}];
assert.equal((await call('chat',{provider:'cf',messages})).status,200);
assert.equal((await call('chat',{provider:'gemini',messages})).status,503);
assert.equal((await call('chat',{provider:'cf',messages},{LIMIT:{limit:async()=>({success:false})}})).status,429);
assert.deepEqual((await (await call('rank',{text:['پرسش','اول','دوم']})).json()).scores,[0,1]);
globalThis.fetch=async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'پاسخ مستقل'}]}}]});
const configured = true; // Only indicates a configured binding in the mock.
const g=await call('chat',{provider:'gemini',messages},{...env,['GEMINI_API_KEY']:configured});
assert.equal((await g.json()).text,'پاسخ مستقل');
globalThis.window={};
await import('../docs/assets/lab.js');
const lab=window.Lab;
lab.record('a',true,200);lab.record('a',true,300);
assert.equal(lab.best(['a'],'auto'),'a');
const src=['اول','دوم'].map(text=>({text,url:'data/laws/x.json'}));
assert.equal(await lab.rank('داوری',src),false);
assert.equal(src[0].text,'اول');
console.log('Worker and routing mocks passed');
