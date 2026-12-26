#!/usr/bin/env node
// Client for qavanin.ir, used only by tools/qavanin_fetch.py.
// The site sits behind an ArvanCloud challenge: the first response is a small script that computes two
// cookies and reloads. We run that script's own prelude once, keep the cookies, and send them with later
// requests. The saved pages are the official consolidated law texts.
import fs from 'node:fs';

const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const BASE = 'https://qavanin.ir';
const jarFile = new URL('.cookies.json', import.meta.url);
let jar = {};
try { jar = JSON.parse(fs.readFileSync(jarFile, 'utf8')); } catch { jar = {}; }

const cookieHeader = () => Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');

function solve(html) {
  const scripts = [...html.matchAll(/<script type="text\/javascript">([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const challenge = scripts.find(s => s.includes('__arcsj'));
  if (!challenge) return false;
  const prelude = challenge.split('document.addEventListener')[0];
  const E = new Function(prelude + '\n; return E;')();
  const values = new Function(prelude + '\n; return values();')();
  jar.__arcsjs = E(E(values.value_v1));
  jar.__arcsjsc = E(E(values.value));
  fs.writeFileSync(jarFile, JSON.stringify(jar));
  return true;
}

async function raw(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html', cookie: cookieHeader() }, redirect: 'follow' });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, url: res.url, text: buf.toString('utf8') };
}

async function get(path) {
  let url = path.startsWith('http') ? path : BASE + path;
  for (let i = 0; i < 4; i++) {
    const r = await raw(url);
    if (r.text.includes('__arcsj')) { solve(r.text); continue; }
    if (r.status >= 400) throw new Error(`qavanin ${r.status}: ${url}`);
    return r;
  }
  throw new Error('challenge not solved: ' + url);
}

const decode = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function search(title) {
  // One result page listing law titles that contain the words; the page size is 25.
  const params = new URLSearchParams({
    Report_ID: '', Zone: '', CAPTION: title, IsTitleSearch: 'true', IsTextSearch: 'false',
    _isLaw: 'true', _isRegulation: 'false', _IsVote: 'false', _isOpenion: 'false', PageNumber: '1', SortDesc: 'true'
  });
  const out = [];
  for (let page = 1; page <= 8; page++) {
    params.set('PageNumber', String(page));
    const r = await get('/?' + params);
    const text = decode(r.text);
    const rows = [...text.matchAll(/TreeText\/\?IDS=(\d+)"[^>]*>([\s\S]*?)<\/a>/g)]
      .map(m => ({ ids: m[1], title: m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() }));
    out.push(...rows);
    const total = Number((text.match(/تعداد یافته ها<\/b>\s*:\s*(\d[\d,]*)/) || [])[1]?.replace(/,/g, '') || 0);
    if (rows.length < 25 || page * 25 >= total) break;
  }
  const seen = new Set();
  const uniq = out.filter(r => !seen.has(r.ids) && seen.add(r.ids));
  console.log(JSON.stringify(uniq, null, 1));
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'get') {
  const r = await get(args[0]);
  fs.writeFileSync(args[1], r.text);
  console.log(args[1], r.status, r.text.length);
} else if (cmd === 'search') {
  await search(args.join(' '));
} else {
  console.error('usage: qavanin_edge.mjs get <path> <out.html> | search <title words>');
  process.exit(2);
}
