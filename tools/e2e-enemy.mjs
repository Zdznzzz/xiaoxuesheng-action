// 敌人形象检查：进入战斗，截图，并检查 character_gifs 状态。
//
// 用法: node tools/e2e-enemy.mjs [端口]

const port = Number(process.argv[2] || 8520);
const CDP_PORT = 9352;
const REPO = 'D:\\xiaoxuesheng-action';

const { spawn } = await import('node:child_process');
const { setTimeout: sleep } = await import('node:timers/promises');

const server = spawn(process.env.PYTHON || 'python',
  ['tools/serve.py', '--root', 'dist', '--port', String(port), '--no-open'],
  { cwd: REPO, stdio: 'ignore' });
await sleep(1500);

const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--enable-unsafe-swiftshader', '--mute-audio',
  '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${process.env.TEMP}\\edge-en-${Date.now()}`,
  '--window-size=1280,800', 'about:blank',
], { stdio: 'ignore' });

let wsUrl;
for (let i = 0; i < 80; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
    const list = await r.json();
    const p = list.find(t => t.type === 'page');
    if (p?.webSocketDebuggerUrl) { wsUrl = p.webSocketDebuggerUrl; break; }
  } catch { /* not up */ }
  await sleep(250);
}

const ws = new WebSocket(wsUrl);
let id = 0;
const pending = new Map();
const logs = [];
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(m.error.message)) : res(m.result);
  } else if (m.method === 'Runtime.consoleAPICalled') {
    logs.push(`[${m.params.type}] ` + m.params.args.map(a => String(a.value ?? a.description ?? '')).join(' '));
  } else if (m.method === 'Runtime.exceptionThrown') {
    logs.push('[EXC] ' + (m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text ?? ''));
  }
});
await new Promise(r => ws.addEventListener('open', r, { once: true }));

const send = (method, params = {}) => {
  const i = ++id;
  ws.send(JSON.stringify({ id: i, method, params }));
  return new Promise((res, rej) => pending.set(i, { res, rej }));
};
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  return r.result?.value;
};
const call = async (action, payload = {}) => {
  const raw = await ev(`window.WordGame.command(${JSON.stringify(JSON.stringify({ action, payload }))})`);
  try { return JSON.parse(raw); } catch { return null; }
};
const shot = async name => {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  if (!s?.data) return false;
  const { writeFileSync } = await import('node:fs');
  writeFileSync(`${REPO}\\requirements\\${name}`, Buffer.from(s.data, 'base64'));
  return true;
};

console.log('=== 敌人形象检查 ===');
try {
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  await sleep(1500);
  await ev(`window.__ms=[];window.addEventListener('toy-game-milestone',e=>window.__ms.push(e.detail.name));'ok'`);
  for (let i = 0; i < 45; i++) {
    await sleep(2000);
    const ms = JSON.parse(await ev(`JSON.stringify(window.__ms||[])`) || '[]');
    if (ms.includes('frame:interactive')) break;
  }
  await sleep(2500);

  await call('book_select', { id: 'yw-g1-s1' });
  await call('unit_select', { unit: 'u1' });
  await call('study_start');
  await sleep(3000);

  const d = await call('state');
  console.log('stage.monster:', d?.stage?.monster);
  console.log('state.avatar:', d?.state?.avatar);
  console.log('state 存在:', !!d?.state);
  await shot('v1-敌人检查.png');
  console.log('已截图 requirements/v1-敌人检查.png');
} catch (e) {
  console.log('[ERR]', e.message);
} finally {
  console.log('\n=== 控制台（全部）===');
  for (const l of logs.slice(0, 25)) console.log('  ' + l.slice(0, 190));
  try { ws.close(); } catch {}
  try { browser.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(500);
}
