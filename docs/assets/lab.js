(function () {
  'use strict';
  // The optional Worker lives on a personal subdomain (see worker/README.md): save your own address in
  // localStorage under ilt:worker before the page scripts run, e.g. in the browser console:
  //   localStorage.setItem('ilt:worker', JSON.stringify('https://<worker>.<account>.workers.dev'))
  const DEFAULT_WORKER = '';
  let base = DEFAULT_WORKER;
  try { base = JSON.parse(localStorage.getItem('ilt:worker') || '""') || DEFAULT_WORKER; } catch (_) { base = DEFAULT_WORKER; }
  base = String(base || '').replace(/\/+$/, '');
  async function call(path,body,ms) {
    if (!/^https:\/\/[^\s]+$/.test(base)) throw new Error('نشانی Worker در این صفحه تنظیم نشده است.');
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),ms);
    try {
      const r=await fetch(base+path,{signal:ctl.signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
      if(!r.ok) throw Object.assign(new Error('سرویس پاسخ نداد'),{status:r.status});
      return await r.json();
    } finally {clearTimeout(timer);}
  }
  const scores=new Map();
  function record(id,ok,ms) {
    const stat=scores.get(id)||{count:0,good:0,time:0};
    stat.count++; stat.good+=Number(ok); stat.time+=ms;
    scores.set(id,stat);
    return 'پاسخ خوانا در این صفحه: '+stat.good+' از '+stat.count+' · میانگین '+Math.round(stat.time/stat.count/100)/10+' ثانیه';
  }
  function best(list,fallback) {
    let top=0,choice=fallback;
    for(const id of list) {
      const s=scores.get(id);
      if(!s||s.good<2) continue;
      const score=s.good/(s.count+1)/(1+s.time/s.count/60000);
      if(score>top){top=score;choice=id;}
    }
    return choice;
  }
  async function rank(q,src) {
    const group=src.filter(s=>!s.path && s.url.includes('/laws/')).slice(0,8);
    if(group.length<2||/(ماده|مواد|اصل)\s*[ٔی]?\s*[0-9۰-۹٠-٩]/.test(q)) return false;
    try {
      const {scores}=await call('/rank',{text:[q,...group.map(s=>s.text)].map(x=>x.slice(0,900))},10000);
      if(!Array.isArray(scores)||scores.length!==group.length||!scores.every(Number.isFinite)) return false;
      const order=group.map((s,i)=>({s,n:scores[i]})).sort((a,b)=>b.n-a.n);
      let i=0;
      src.forEach((s,j)=>{if(group.includes(s)) src[j]=order[i++].s;});
      return true;
    } catch {return false;}
  }
  window.Lab={record,best,rank,health:()=>call('/health',null,6000),chat:(provider,messages)=>call('/chat',{provider,messages},90000)};
})();
