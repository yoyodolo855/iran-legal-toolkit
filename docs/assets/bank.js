(function () {
  'use strict';
  // Sparse log-TF vectors. Keep only posting lists, not one dense vector per article.
  function counts(text) {
    const m = new Map();
    for (const t of window.LegalSearch.tokens(text)) m.set(t, (m.get(t)||0)+1);
    return m;
  }
  function build() {
    const rows = [], index = new Map();
    let total = 0;
    function add(path, data) {
      for (const [label, body] of data.articles) {
        if (!body) continue;
        const id = rows.length, terms = counts(label + ' ' + body);
        let length = 0, sq = 0;
        for (const [term, n] of terms) {
          if (!index.has(term)) index.set(term, []);
          index.get(term).push(id, n);
          length += n;
          sq += (1 + Math.log(n)) ** 2;
        }
        total += length;
        rows.push({path, title:data.title, label, body, length, norm:Math.sqrt(sq)});
      }
    }
    function query(text, limit = 8) {
      const scores = new Map(), n = rows.length, avg = total/n || 1;
      let sq = 0;
      for (const [term, freq] of counts(text)) {
        const list = index.get(term);
        if (!list) continue;
        const idf = Math.log((n+1)/(list.length/2+0.5));
        const weight = idf * (1 + Math.log(freq));
        sq += weight ** 2;
        for (let i = 0; i < list.length; i += 2) {
          const id = list[i], tf = list[i+1];
          const item = scores.get(id) || {id, bm:0, dot:0};
          item.bm += idf*tf*2.2/(tf+1.2*(0.25+0.75*rows[id].length/avg));
          item.dot += weight*(1+Math.log(tf));
          scores.set(id,item);
        }
      }
      const best = Array.from(scores.values());
      let peak = 0;
      for (const item of best) peak = Math.max(peak,item.bm);
      for (const item of best) item.score = item.bm/peak + 0.4*item.dot/(rows[item.id].norm*Math.sqrt(sq));
      return best.sort((a,b)=>b.score-a.score || a.id-b.id).slice(0,limit).map(item=>rows[item.id]);
    }
    return {add,query,size:()=>rows.length};
  }
  // One shared index for the search panel and the chat, built on first use.
  let shared;
  let version = '';
  async function get(path) {
    const manifest = path === 'manifest.json';
    const res = await fetch('data/'+path+(!manifest && version ? '?v='+encodeURIComponent(version) : ''),
      {credentials:'omit',redirect:'error',cache: manifest ? 'no-cache' : 'default'});
    if (!res.ok) throw Error('data');
    return res.json();
  }
  function load(progress) {
    if (!shared) shared = (async function () {
      const manifest = await get('manifest.json'), next = build();
      version = manifest.version || '';
      const queue = ['laws','rulings'].flatMap(kind=>manifest[kind].map(({key})=>kind+'/'+key+'.json'));
      for (let i=0; i<queue.length; i+=3) {
        if (progress) progress(i, queue.length);
        const batch = queue.slice(i,i+3);
        const data = await Promise.all(batch.map(get));
        batch.forEach((path,j)=>next.add(path,data[j]));
      }
      return next;
    })().catch(e=>{ shared = null; throw e; });
    return shared;
  }
  // Staged routing (data/route.json, ~0.5 MB, no article text): pick the likely laws first,
  // then the caller ranks articles inside those laws only. Nothing leaves the browser.
  function router(map) {
    const T = window.LegalSearch.tokens;
    const laws = (map && map.laws || []).map(l=>{
      const w = new Map();
      for (const pair of String(l.terms||'').split(' ')) {
        const i = pair.lastIndexOf(':'), t = T(pair.slice(0,i))[0];
        if (t) w.set(t,(w.get(t)||0) + Number(pair.slice(i+1)));
      }
      return {key:l.key, title:l.title, len:l.length||1, w, head:new Set(T(l.title+' '+(l.outline||[]).map(o=>o[1]).join(' ')))};
    });
    const df = new Map(), n = laws.length;
    for (const l of laws) for (const t of new Set([...l.w.keys(),...l.head])) df.set(t,(df.get(t)||0)+1);
    return function route(text, limit = 3) {
      const terms = [...new Set(T(text))];
      return laws.map(l=>{
        let score = 0;
        for (const t of terms) {
          const idf = Math.log((n+1)/((df.get(t)||0)+0.5)), c = l.w.get(t);
          if (c) score += idf*Math.log1p(c/l.len*10000);
          if (l.head.has(t)) score += idf*5;
        }
        return {key:l.key, title:l.title, score};
      }).filter(r=>r.score>0).sort((a,b)=>b.score-a.score || (a.key<b.key?-1:1)).slice(0,limit);
    };
  }
  window.LocalBank = {build, load, loaded:()=>!!shared, router};
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('bank-go');
  if (!btn) return;
  const input = document.getElementById('bank-query'), output = document.getElementById('bank-results');
  btn.onclick = async function () {
    const q = input.value.trim();
    if (!q || btn.disabled) return;
    btn.disabled = input.disabled = true;
    output.hidden = false;                     // the results area stays out of the way until there is a search
    try {
      const bank = await load((i,n)=>{ output.textContent = 'نمایه‌سازی محلی: '+i+' از '+n; });
      const hits = bank.query(q);
      output.textContent = hits.length+' نتیجه از '+bank.size().toLocaleString('fa-IR')+' مدخل؛ شباهت متنی به معنی اعتبار حقوقی نیست. متن‌های اسکن‌شده ممکن است خطا داشته باشند.';
      for (const hit of hits) {
        const row = document.createElement('details'), head = document.createElement('summary');
        head.textContent = hit.title+' — '+hit.label;
        const body = document.createElement('p');
        body.textContent = hit.body;
        body.style.whiteSpace = 'pre-wrap';
        row.append(head,body); output.append(row);
      }
    } catch { output.textContent = 'بارگیری کامل نشد؛ اتصال را بررسی و دوباره تلاش کنید.'; }
    finally { btn.disabled = input.disabled = false; }
  };
  input.onkeydown = e=>{ if (e.key==='Enter' && !e.isComposing) { e.preventDefault(); btn.click(); } };
})();
