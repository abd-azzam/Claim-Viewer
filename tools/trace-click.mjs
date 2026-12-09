// node tools/trace-click.mjs <port> [--simulate]
// Attaches to a running Claim Viewer page over the DevTools port (it never reloads the page), logs every desktop-bridge call
// (pywebview.api.*) with its duration, every long task, and a CPU profile, then you click ONE citation in Ask AI.
// Start the app for this with:  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9333"; Start-Process C:\Apps\ClaimViewer\ClaimViewer.exe
const port = process.argv[2] || 9333, simulate = process.argv.includes('--simulate');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = targets.find(t => t.type === 'page' && /index\.html|127\.0\.0\.1|localhost/.test(t.url)) || targets.find(t => t.type === 'page');
if (!page) { console.error('no page target on port ' + port); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = {};
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const cdp = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => { const r = (await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };

console.log('attached to', page.url.slice(0, 90));
console.log('page:', JSON.stringify(await ev(`({dpr:devicePixelRatio,w:innerWidth,h:innerHeight,bridge:!!(window.pywebview&&pywebview.api),cur:(document.getElementById('pdfsel')||{}).value||''})`)));
await ev(`(()=>{
  const T=window.__T={t0:performance.now(),lt:[],api:[],fn:[],go:0,seen:[]};window.__qtrace=[];
  new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(n=>{if(n.nodeType!==1)return;const pg=n.closest&&n.closest('.pg[data-n]');if(!pg)return;const k=n.className==='textLayer'?'text layer':n.tagName==='CANVAS'?'canvas':n.className&&String(n.className).startsWith('qm')?'highlight':'';if(k)T.seen.push([k+' p'+pg.dataset.n,Math.round(performance.now())])}))).observe(document.getElementById('rd'),{childList:true,subtree:true});
  try{new PerformanceObserver(l=>l.getEntries().forEach(e=>T.lt.push([Math.round(e.startTime-T.t0),Math.round(e.duration)]))).observe({entryTypes:['longtask']})}catch(e){}
  const api=window.pywebview&&pywebview.api;
  // a Proxy sees every call, whatever way pywebview defines its methods
  if(api&&!api.__traced){const P=new Proxy(api,{get(t,k){const v=t[k];if(k==='__traced')return true;if(typeof v!=='function'||typeof k!=='string')return v;return async function(...a){const s=performance.now();try{return await v.apply(t,a)}finally{T.api.push([k,Math.round(s-T.t0),Math.round(performance.now()-s)])}}}});
    try{pywebview.api=P}catch(e){T.api.push(['(could not wrap the bridge: '+e.message+')',0,0])}}
  for(const n of ['showPdf','markQuote','__aiGo']){const f=window[n];if(typeof f!=='function')continue;window[n]=async function(...a){const s=performance.now();if(n==='__aiGo')T.go=Math.round(s-T.t0);try{return await f.apply(this,a)}finally{T.fn.push([n,Math.round(s-T.t0),Math.round(performance.now()-s)])}}}
  return 1})()`);
await cdp('Profiler.enable'); await cdp('Profiler.setSamplingInterval', { interval: 500 }); await cdp('Profiler.start');
if (simulate) {
  await sleep(500);
  await ev(`(async()=>{const B=Object.keys(LIB.items).find(k=>/^Political Party Systems/.test(k));document.querySelector('[data-rt=ai]').click();await new Promise(r=>setTimeout(r,500));await window.__aiGo(B,120,'')})()`);
} else console.log('\n>>> NOW click ONE citation number in the Ask AI chat. Waiting up to 90 s...');
for (let i = 0; i < 900; i++) { if (await ev('window.__T.go>0')) break; await sleep(100); }
await sleep(simulate ? 3000 : 8000);
const { result: { profile } } = await cdp('Profiler.stop');
const r = await ev('JSON.stringify(window.__T)'), T = JSON.parse(r), Q = JSON.parse(await ev('JSON.stringify(window.__qtrace||[])'));
const since = T.go ? T.go - 50 : 0;
console.log('\nclick at', T.go, 'ms');
console.log('bridge calls (name, start, duration ms):'); (T.api.filter(x => x[1] >= since - 2000).sort((a, b) => a[1] - b[1]).map(x => `  ${x[0].padEnd(22)} at ${String(x[1] - T.go).padStart(6)}  took ${x[2]}`).join('\n') || '  none');
console.log('app functions:'); console.log(T.fn.filter(x => x[1] >= since - 2000).map(x => `  ${x[0].padEnd(10)} at ${String(x[1] - T.go).padStart(6)}  took ${x[2]}`).join('\n') || '  none');
const t0 = Q.length ? Q[0][1] : 0;
console.log('markQuote stages (ms after the first mark; absolute times in brackets):'); console.log(Q.map(([n, t]) => `  ${String(t - t0).padStart(6)}  ${n}`).join('\n') || '  none (markQuote not used: the chip may open a different path)');
console.log('page elements as they appeared (ms after the first mark):'); console.log(T.seen.filter(x => x[1] >= t0 - 100).map(([n, t]) => `  ${String(t - t0).padStart(6)}  ${n}`).join('\n') || '  none');
console.log('long tasks after the click (start rel. to click, ms):', JSON.stringify(T.lt.filter(x => x[0] >= since).map(x => [x[0] - T.go, x[1]])));
const byId = Object.fromEntries(profile.nodes.map(n => [n.id, n])), self = {}, dt = profile.timeDeltas;
profile.samples.forEach((s, i) => { const n = byId[s], k = (n.callFrame.functionName || '(anon)') + ' @' + (n.callFrame.url.split('/').pop() || '') + ':' + n.callFrame.lineNumber; self[k] = (self[k] || 0) + (dt[i] || 0); });
const rows = Object.entries(self).sort((a, b) => b[1] - a[1]);
const idle = (self['(idle) @:-1'] || 0), total = rows.reduce((s, x) => s + x[1], 0);
console.log(`profile: ${Math.round(total / 1000)} ms sampled, idle ${Math.round(idle / 1000)} ms`);
console.log(rows.filter(([k]) => !/\(idle\)/.test(k)).slice(0, 12).map(([k, v]) => '  ' + Math.round(v / 1000) + 'ms ' + k).join('\n'));
ws.close(); process.exit(0);
