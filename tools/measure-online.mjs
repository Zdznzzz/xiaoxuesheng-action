// 线上加载耗时测量：node tools/measure-online.mjs [label] [profileDir] [waitSec]
// 用持久 profile 连续跑两次：第一次冷启动、第二次验证缓存命中。
const label = process.argv[2] || 'run';
const profile = process.argv[3] || `${process.env.TEMP}\\edge-profile-xxsx-latency`;
const waitSec = Number(process.argv[4] || 240);
const url = process.env.TARGET_URL || 'https://zdznzzz.github.io/xiaoxuesheng-action/';
const CDP_PORT = 9342;
const { spawn } = await import('node:child_process');
const { setTimeout: sleep } = await import('node:timers/promises');
const { mkdirSync } = await import('node:fs');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
mkdirSync(profile, { recursive: true });
const browser = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--enable-unsafe-swiftshader',
  '--no-first-run', '--no-default-browser-check', '--mute-audio',
  '--proxy-server=http://127.0.0.1:7897',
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
let t0 = Date.now();
const reqs = new Map();
const done = [];
ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result); return;
  }
  if (msg.method === 'Network.requestWillBeSent') {
    const u = msg.params.request.url;
    if (/xiaoxuesheng-action\/(index\.pck\.part\d|index\.wasm|index\.js|learning\.js|index\.html)/.test(u)) reqs.set(msg.params.requestId, { url: u.replace(/^.*xiaoxuesheng-action\//, ''), start: msg.params.timestamp });
  }
  if (msg.method === 'Network.responseReceived') {
    const r = msg.params.response; const e = reqs.get(msg.params.requestId);
    if (e) { e.status = r.status; e.disk = !!r.fromDiskCache; e.sw = !!r.fromServiceWorker; e.encoded = r.encodedDataLength; e.tresp = msg.params.timestamp; }
  }
  if (msg.method === 'Network.loadingFinished') {
    const e = reqs.get(msg.params.requestId);
    if (e) { e.end = msg.params.timestamp; e.bytes = msg.params.encodedDataLength; done.push(e); }
  }
  if (msg.method === 'Network.loadingFailed') {
    const e = reqs.get(msg.params.requestId);
    if (e) { e.failed = msg.params.errorText; done.push(e); }
  }
});
await new Promise(res => ws.addEventListener('open', res, { once: true }));
await send('Network.enable'); await send('Page.enable'); await send('Runtime.enable');
const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.value;
t0 = Date.now();
await send('Page.navigate', { url });
console.log(`[${label}] opened ${url} profile=${profile}`);
let ready = false, last = '';
while ((Date.now() - t0) / 1000 < waitSec) {
  await sleep(1000);
  const st = await evaluate(`JSON.stringify({status:document.querySelector('#status')?.textContent??null,progress:document.querySelector('#progress')?Number(document.querySelector('#progress').value).toFixed(3):null,hidden:document.querySelector('#loading')?.hidden??null,cache:typeof caches,ctrl:!!navigator.serviceWorker?.controller})`);
  const s = JSON.parse(st || '{}');
  const line = `t=${Math.round((Date.now() - t0) / 1000)}s status=${s.status} progress=${s.progress} hidden=${s.hidden} caches=${s.cache}`;
  if (line !== last) { console.log(line); last = line; }
  if (s.hidden === true) { ready = true; break; }
  if (s.status && /失败|缺少|错误|Error/i.test(s.status)) { console.log('FAIL STATUS: ' + s.status); break; }
}
const tReady = (Date.now() - t0) / 1000;
console.log(`--- resources (ready at ${tReady.toFixed(1)}s) ---`);
for (const e of done.sort((a, b) => a.start - b.start)) {
  const dur = e.end ? (e.end - e.start).toFixed(1) : '?';
  const startRel = e.start ? (e.start - t0 / 1000).toFixed(1) : '?';
  console.log(`  ${e.url} status=${e.status} bytes=${e.bytes} dur=${dur}s start=+${startRel}s disk=${e.disk} sw=${e.sw}${e.failed ? ' FAILED=' + e.failed : ''}`);
}
console.log(`SUMMARY ${label} ready=${ready} seconds=${tReady.toFixed(1)}`);
ws.close(); browser.kill(); process.exit(ready ? 0 : 1);
