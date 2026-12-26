// node tools/seo-test.cjs — the crawlable surface: titles, descriptions, canonicals, JSON-LD, sitemap.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const DOCS = path.join(__dirname, '..', 'docs');
const BASE = 'https://yoyodolo855.github.io/iran-legal-toolkit/';
const pages = fs.readdirSync(DOCS).filter(f => f.endsWith('.html'));

function head(html) { return html.slice(0, html.indexOf('</head>')); }
function one(html, re, what, file) {
  const m = html.match(re);
  assert.ok(m, `${file}: ${what} missing`);
  return m[1];
}

for (const file of pages) {
  const html = fs.readFileSync(path.join(DOCS, file), 'utf8');
  const title = one(html, /<title>([^<]+)<\/title>/, 'title', file);
  const desc = one(html, /<meta name="description" content="([^"]*)"/, 'description', file);
  isFiniteLength: {
    assert.ok(title.length >= 15 && title.length <= 90, `${file}: title length ${title.length}`);
    assert.ok(desc.length >= 60 && desc.length <= 320, `${file}: description length ${desc.length}`);
  }
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${file}: exactly one h1`);
  const canonical = one(html, /<link rel="canonical" href="([^"]+)"/, 'canonical', file);
  const expected = file === 'index.html' ? BASE : BASE + file;
  assert.equal(canonical, expected, `${file}: canonical`);
  assert.ok(!/<meta name="robots"[^>]*noindex/.test(html), `${file}: noindex`);
  assert.ok(!/http-equiv="refresh"|location\.href\s*=|location\.replace/.test(html), `${file}: no redirect page`);
  const ld = one(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/, 'JSON-LD', file);
  const graph = JSON.parse(ld);
  assert.ok(Array.isArray(graph['@graph']) && graph['@graph'].length, `${file}: JSON-LD graph`);
  // Persian-first: the visible page must carry Persian text, not a placeholder.
  const text = html.replace(/<[^>]+>/g, ' ');
  assert.ok((text.match(/[\u0600-\u06ff]/g) || []).length > 300, `${file}: too little Persian text`);
}

const index = fs.readFileSync(path.join(DOCS, 'index.html'), 'utf8');
const graph = JSON.parse(index.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
const types = graph.map(x => x['@type']);
for (const t of ['WebSite', 'WebApplication', 'BreadcrumbList', 'FAQPage']) assert.ok(types.includes(t), 'index: ' + t);
// FAQ markup mirrors text that is visible on the page (a FAQPage needs its questions on the page).
const faq = graph.find(x => x['@type'] === 'FAQPage');
for (const q of faq.mainEntity) {
  assert.ok(index.includes('<summary>' + q.name + '</summary>'), 'index: FAQ question not visible: ' + q.name.slice(0, 40));
}

// Sitemap lists exactly the pages that exist, plus the tool sections; the parse must not silently drop URLs.
const sitemap = fs.readFileSync(path.join(DOCS, 'sitemap.xml'), 'utf8');
assert.ok(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), 'sitemap: prolog');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
assert.ok(locs.includes(BASE), 'sitemap: home');
for (const file of pages) {
  assert.ok(locs.includes(BASE + (file === 'index.html' ? '' : file)), 'sitemap: ' + file);
}
for (const loc of locs) {
  const rel = loc.slice(BASE.length);
  if (!rel || rel.startsWith('?tool=')) continue;
  assert.ok(fs.existsSync(path.join(DOCS, rel)), 'sitemap: missing file ' + rel);
}
for (const tool of ['fee', 'editor', 'calendar', 'install']) assert.ok(locs.includes(BASE + '?tool=' + tool), 'sitemap tool ' + tool);

// robots.txt allows the site, keeps the data bank out, and declares both sitemaps.
const robots = fs.readFileSync(path.join(DOCS, 'robots.txt'), 'utf8');
assert.match(robots, /^User-agent: \*$/m);
assert.match(robots, /^Disallow: \/data\/$/m);
assert.ok(robots.includes('Sitemap: ' + BASE + 'sitemap.xml'));
assert.ok(robots.includes('Sitemap: ' + BASE + 'sitemap-index.xml'));
assert.ok(fs.existsSync(path.join(DOCS, 'sitemap-index.xml')), 'sitemap index exists');
// llms.txt for assistants that read it: home, law count, one line per tool.
const llms = fs.readFileSync(path.join(DOCS, 'llms.txt'), 'utf8');
assert.ok(llms.includes('64'), 'llms.txt: law count');
assert.ok((llms.match(/\?tool=/g) || []).length >= 5, 'llms.txt: tool links');

console.log(`seo tests passed: ${pages.length} pages, ${locs.length} sitemap URLs`);
