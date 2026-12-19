#!/bin/sh
# Cloudflare Builds, production branch only. Never publish preview branches here.
set -eu
cd "$(dirname "$0")"
[ "${WORKERS_CI_BRANCH:-main}" = main ] || exit 1
node ../tools/worker-test.mjs
npx --yes wrangler@4 deploy --dry-run
npx --yes wrangler@4 deploy --keep-vars
node --input-type=module <<'JS'
for(let n=0;n<6;n++) {
  try {
    const r=await fetch('https://iran-legal-ai.yousef-yousefi23.workers.dev/health',{
      headers:{Origin:'https://yoyodolo855.github.io'},redirect:'error',signal:AbortSignal.timeout(6000)
    });
    const d=await r.json();
    if(r.ok && d.version===1 && d.budget===1 && d.cf===true) process.exit(0);
  } catch {}
  await new Promise(resolve=>setTimeout(resolve,5000));
}
throw Error('Deployment not verified: check production version and bindings');
JS
