// 线上发布验收：headless Edge 真实打开 GitHub Pages 地址，等游戏启动并检查 bridge。
// 用法: node tools/verify-online.mjs [url] [waitSec]
const url = process.argv[2] || 'https://zdznzzz.github.io/xiaoxuesheng-action/';
const waitSec = Number(process.argv[3] || 180);
const CDP_PORT = 9341;
const { spawn } = await import('node:child_process');
const { setTimeout: sleep } = await import('node:timers/promises');
const { writeFileSync } = await import('node:fs');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = `${process.env.TEMP}\\edge-online-${Date.now()}`;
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
      const list = await r.json();
      const page = list.find(t => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error('CDP endpoint not ready');
}
const wsUrl = await findTarget();
const ws = new WebSocket(wsUrl);
let id = 0; const pending = new Map();
const logs = []; const net = new Map();
function send(method, params = {}) {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(msgId, { resolve, reject });
    setTimeout(() => { if (pending.has(msgId)) { pending.delete(msgId); reject(new Error(method + ' timeout')); } }, 30000);
  });
}
ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result); return;
  }
  if (msg.method === 'Runtime.consoleAPICalled') logs.push(`[${msg.params.type}] ` + (msg.params.args || []).map(a => a.value ?? a.description ?? a.type).join(' '));
  if (msg.method === 'Runtime.exceptionThrown') { const d = msg.params.exceptionDetails; logs.push(`[EXCEPTION] ${d.text} ${d.exception?.description ?? ''}`); }
  if (msg.method === 'Log.entryAdded') logs.push(`[LOG:${msg.params.entry.level}] ${msg.params.entry.text}`);
  if (msg.method === 'Network.responseReceived') { const r = msg.params.response; if (/index\.(pck|wasm|html|js)/.test(r.url)) net.set(msg.params.requestId, `${r.status} ${r.url}`); }
});
await new Promise(res => ws.addEventListener('open', res, { once: true }));
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable'); await send('Network.enable');
const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.value;
await send('Page.navigate', { url });
console.log(`opened ${url}, waiting up to ${waitSec}s`);
let ready = false, last = '';
const t0 = Date.now();
while ((Date.now() - t0) / 1000 < waitSec) {
  await sleep(3000);
  const st = await evaluate(`JSON.stringify({
    status: document.querySelector('#status')?.textContent ?? null,
    progress: document.querySelector('#progress') ? Number(document.querySelector('#progress').value).toFixed(3) : null,
    loadingHidden: document.querySelector('#loading')?.hidden ?? null,
    overlayRemoved: !document.querySelector('#loading'),
    hasWordGame: typeof window.WordGame,
    w: document.querySelector('canvas')?.width ?? 0,
    h: document.querySelector('canvas')?.height ?? 0
  })`);
  const s = JSON.parse(st || '{}');
  const line = `t=${Math.round((Date.now() - t0) / 1000)}s status=${s.status} progress=${s.progress} hidden=${s.loadingHidden} WordGame=${s.hasWordGame} canvas=${s.w}x${s.h}`;
  if (line !== last) { console.log(line); last = line; }
  if (s.loadingHidden === true && s.w > 0 && s.hasWordGame === 'object') { ready = true; break; }
  if (s.status && /失败|缺少|错误|Error/i.test(s.status)) { console.log('FAIL STATUS: ' + s.status); break; }
}
console.log('--- resources ---');
for (const v of net.values()) console.log('  ' + v);
if (ready) {
  const bridge = await evaluate(`(() => { try { const snap = JSON.parse(window.WordGame.command(JSON.stringify({action:'snapshot',payload:{}}))); return JSON.stringify({ ok: snap.ok, ready: JSON.parse(window.WordGame.status()).ready, books: (snap.books||[]).length, packs: (snap.books||[]).filter(b=>(b.units||[]).length>0).map(b=>b.id) }); } catch(e) { return 'ERR: ' + e.message; } })()`);
  console.log('bridge: ' + bridge);
}
if (ready) { console.log('extra settle 45s for in-engine boot...'); await sleep(45000); console.log('canvas after settle: ' + await evaluate('document.querySelector("canvas")?.width + "x" + document.querySelector("canvas")?.height')); console.log('bridge after settle: ' + await evaluate(`(() => { try { const s = JSON.parse(window.WordGame.status()); return JSON.stringify({ready:s.ready}); } catch(e) { return 'ERR '+e.message; } })()`)); }
const shot = await send('Page.captureScreenshot', { format: 'png' });
if (shot?.data) { const p = 'D:\\xiaoxuesheng-action\\requirements\\online-pages-check.png'; writeFileSync(p, Buffer.from(shot.data, 'base64')); console.log('screenshot: ' + p); }
console.log('--- logs ---');
for (const l of logs.slice(0, 30)) console.log('  ' + l);
console.log(ready ? 'RESULT: READY' : 'RESULT: NOT READY');
ws.close(); browser.kill(); process.exit(ready ? 0 : 1);
