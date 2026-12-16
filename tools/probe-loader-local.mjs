// 本地静态服务器 + 无缓存/缓存行为探测：验证新 loader 的并行、缓存命中与回退。
// 用法: node tools/probe-loader-local.mjs
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(REPO, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.wasm': 'application/wasm', '.pck': 'application/octet-stream' };
const server = createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
  const f = path.join(DIST, u);
  if (!f.startsWith(DIST) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  const stat = statSync(f);
  const type = MIME[path.extname(f)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size, 'Cache-Control': 'no-store' });
  createReadStream(f).pipe(res);
});
const PORT = 8766;
await new Promise(r => server.listen(PORT, '127.0.0.1', r));
const url = `http://127.0.0.1:${PORT}/`;
console.log('serving dist at ' + url);

const CDP_PORT = 9345;
const { spawn } = await import('node:child_process');
const { setTimeout: sleep } = await import('node:timers/promises');
const profile = `${process.env.TEMP}\\edge-loader-probe-${Date.now()}`;
const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--enable-unsafe-swiftshader',
  '--no-first-run', '--no-default-browser-check', '--mute-audio',
  `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
  '--window-size=1280,800', 'about:blank',
], { stdio: 'ignore' });
async function findTarget() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
      const page = (await r.json()).find(t => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error('CDP endpoint not ready');
}
const ws = new WebSocket(await findTarget());
let id = 0; const pending = new Map();
function send(method, params = {}) {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(msgId, { resolve, reject });
    setTimeout(() => { if (pending.has(msgId)) { pending.delete(msgId); reject(new Error(method + ' timeout')); } }, 30000);
  });
}
const reqs = new Map(); const done = []; const logs = [];
ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result); return;
  }
  if (msg.method === 'Runtime.consoleAPICalled') logs.push(`[${msg.params.type}] ` + (msg.params.args || []).map(a => a.value ?? a.description ?? a.type).join(' '));
  if (msg.method === 'Runtime.exceptionThrown') logs.push(`[EXCEPTION] ${msg.params.exceptionDetails.text} ${msg.params.exceptionDetails.exception?.description ?? ''}`);
  if (msg.method === 'Network.requestWillBeSent') {
    const u = msg.params.request.url;
    if (/index\.pck\.part\d|index\.wasm|index\.js|learning\.js|index\.html/.test(u)) reqs.set(msg.params.requestId, { url: u.replace(/^.*\//, ''), start: Date.now() });
  }
  if (msg.method === 'Network.loadingFinished') {
    const e = reqs.get(msg.params.requestId);
    if (e) { e.end = Date.now(); e.bytes = msg.params.encodedDataLength; done.push(e); }
  }
  if (msg.method === 'Network.loadingFailed') {
    const e = reqs.get(msg.params.requestId);
    if (e) { e.failed = msg.params.errorText; e.end = Date.now(); done.push(e); }
  }
});
await new Promise(res => ws.addEventListener('open', res, { once: true }));
await send('Network.enable'); await send('Page.enable'); await send('Runtime.enable');
const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.value;
async function runVisit(label, maxSec = 150) {
  done.length = 0; reqs.clear();
  const t0 = Date.now();
  await send('Page.navigate', { url });
  let ready = false;
  while ((Date.now() - t0) / 1000 < maxSec) {
    await sleep(500);
    const st = JSON.parse(await evaluate(`JSON.stringify({status:document.querySelector('#status')?.textContent??null,progress:document.querySelector('#progress')?Number(document.querySelector('#progress').value).toFixed(3):null,hidden:document.querySelector('#loading')?.hidden??null})`) || '{}');
    if (/失败|错误|Error/.test(st.status || '')) { console.log(`[${label}] FAIL STATUS: ${st.status}`); break; }
    if (st.hidden === true) { ready = true; break; }
  }
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`[${label}] ready=${ready} in ${sec}s; network requests: ${done.length}`);
  for (const e of done.sort((a, b) => a.start - b.start)) console.log(`   ${e.url} ${e.bytes} bytes ${(e.end - e.start)}ms${e.failed ? ' FAILED ' + e.failed : ''}`);
  const cacheInfo = await evaluate(`(async()=>{try{const ks=await caches.keys();const out={};for(const k of ks){const c=await caches.open(k);out[k]=(await c.keys()).map(r=>r.url.split('/').pop())}return JSON.stringify(out)}catch(e){return 'ERR '+e.message}})()`);
  console.log(`[${label}] caches: ${cacheInfo}`);
  await sleep(2500);
  const bridge = await evaluate(`(async()=>{try{return JSON.stringify(window.WordGame?JSON.parse(window.WordGame.status()):null)}catch(e){return 'ERR '+e.message}})()`);
  console.log(`[${label}] bridge status: ${bridge}`);
  return ready;
}
const r1 = await runVisit('cold');
const r2 = await runVisit('warm');
const r3 = await runVisit('warm-again');
if (logs.length) { console.log('--- logs ---'); for (const l of logs.slice(0, 12)) console.log('  ' + l); }
ws.close(); browser.kill(); server.close();
console.log(`RESULT cold=${r1} warm=${r2} warmAgain=${r3}`);
process.exit(r1 && r2 ? 0 : 1);
