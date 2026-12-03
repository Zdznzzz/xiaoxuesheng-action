// 技能大招验证：在真实浏览器里触发红狼大招，确认口令是中文且能判定。
//
// 用法: node tools/e2e-skill.mjs [端口]

const port = Number(process.argv[2] || 8810);
const CDP_PORT = 9359;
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
  `--user-data-dir=${process.env.TEMP}\\edge-sk-${Date.now()}`,
  '--window-size=1280,800', 'about:blank',
], { stdio: 'ignore' });

let wsUrl;
for (let i = 0; i < 80; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
    const l = await r.json();
    const p = l.find(t => t.type === 'page');
    if (p?.webSocketDebuggerUrl) { wsUrl = p.webSocketDebuggerUrl; break; }
  } catch { /* not up */ }
  await sleep(250);
}

const ws = new WebSocket(wsUrl);
let id = 0;
const pending = new Map();
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(m.error.message)) : res(m.result);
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

const R = [];
const check = (n, ok, d = '') => { R.push(ok); console.log(`  ${ok ? '[ok]  ' : '[FAIL]'} ${n}${d ? ' — ' + d : ''}`); };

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
  await sleep(3000);

  await call('book_select', { id: 'yw-g1-s1' });
  await sleep(400);
  await call('unit_select', { unit: 'u1' });
  await sleep(400);
  await call('study_start');
  await sleep(1500);

  // 检查所有干员的大招口令
  console.log('=== 各干员大招口令（来自 avatars 数据）===');
  let d = await call('state');
  const avatars = d?.avatars || [];
  let allCn = true;
  for (const a of avatars) {
    const chant = a.chant || '';
    const isCn = /[\u4e00-\u9fa5]/.test(chant) && !/[a-zA-Z]{3,}/.test(chant);
    if (!isCn) allCn = false;
    console.log(`  ${String(a.id).padEnd(10)} 大招="${a.ultimate || ''}"  口令="${chant}"  ${isCn ? 'OK' : '英文!'}`);
  }
  check('所有干员大招口令均为中文', allCn, `${avatars.length} 个干员`);

  // 触发红狼（mage）大招
  const r = await call('chant', {});
  d = await call('state');
  const prompt = d?.prompt || '';
  console.log('  触发大招后 prompt:', JSON.stringify(prompt));
  check('大招要求输入中文口令', /[\u4e00-\u9fa5]/.test(prompt) && !/[a-zA-Z]{3,}/.test(prompt), JSON.stringify(prompt));

  await shot('v1-技能大招-中文口令.png');
} catch (e) {
  check('执行', false, e.message);
} finally {
  const pass = R.filter(Boolean).length;
  console.log(`\n通过 ${pass}，失败 ${R.length - pass}`);
  try { ws.close(); } catch {}
  try { browser.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(500);
  process.exit(R.length && R.every(Boolean) ? 0 : 1);
}
