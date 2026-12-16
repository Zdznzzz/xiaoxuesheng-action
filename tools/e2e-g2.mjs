// 验证二年级题包在真实浏览器里可用：题包列表出现、能选中、能出题。
//
// 用法: node tools/e2e-g2.mjs [端口]

const port = Number(process.argv[2] || 8840);
const CDP_PORT = 9360;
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
  `--user-data-dir=${process.env.TEMP}\\edge-g2-${Date.now()}`,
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

  const d0 = await call('state');
  const books = d0?.books || [];
  console.log('=== 题包列表 ===');
  for (const b of books) console.log(`  ${b.id.padEnd(10)} ${b.name}  ${b.count} 题  ${(b.units||[]).length} 单元`);

  const g2 = books.filter(b => b.id.startsWith('sx-g2'));
  check('题包列表包含二年级上、下两册', g2.length === 2, g2.map(b => b.id).join(', '));

  // 逐册验证：选中 → 选单元 → 出题
  for (const book of ['sx-g2-s1', 'sx-g2-s2']) {
    await call('book_select', { id: book });
    await sleep(600);
    let d = await call('state');
    // units 挂在 books[] 条目上，不在快照顶层
    const entry = (d?.books ?? []).find(b => b.id === book);
    const units = entry?.units ?? [];
    check(`${book} 有 6 个单元`, units.length === 6, `${units.length}`);

    // 逐单元出题
    let allOk = true;
    for (const u of units) {
      await call('unit_select', { unit: u.id });
      await sleep(350);
      await call('study_start');
      await sleep(900);
      const s = await call('state');
      const c = s?.choice;
      const hasQ = !!c && (c.prompt || '').length > 0;
      if (!hasQ) { allOk = false; console.log(`    [FAIL] ${u.id} ${u.name} 出题失败`); }
    }
    check(`${book} 全部 6 单元都能出题`, allOk);
  }

  // 截图 1：题包选择页（真实点击进入，确保画面是选题包界面）
  const CANVAS_Q = await ev(`(() => { const c=document.querySelector('canvas'); if(!c) return null;
    const r=c.getBoundingClientRect(); return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height}); })()`);
  if (CANVAS_Q) {
    const C = JSON.parse(CANVAS_Q);
    const toS = (dx, dy) => [C.x + dx * (C.w / 1280), C.y + dy * (C.h / 720)];
    const click = async (x, y, w = 900) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await sleep(50);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await sleep(w);
    };
    // 进入学习中心
    await click(...toS(1158, 666), 2500);
    // 点「选择题包 / 修改计划」打开题包页
    await click(...toS(1030, 181), 2000);
    await shot('v1-二年级题包.png');
  }

  // 截图 2：二年级下册答题界面（真实点击学习）
  await call('book_select', { id: 'sx-g2-s2' });
  await sleep(500);
  await call('unit_select', { unit: 'u2' });
  await sleep(400);
  const CANVAS2 = await ev(`(() => { const c=document.querySelector('canvas'); if(!c) return null;
    const r=c.getBoundingClientRect(); return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height}); })()`);
  if (CANVAS2) {
    const C2 = JSON.parse(CANVAS2);
    const sx2 = C2.x + 1064 * (C2.w / 1280), sy2 = C2.y + 652 * (C2.h / 720);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: sx2, y: sy2, button: 'left', clickCount: 1 });
    await sleep(50);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: sx2, y: sy2, button: 'left', clickCount: 1 });
    await sleep(2500);
  }
  const fin = await call('state');
  console.log('\n二年级下册 u2 首题:', fin?.choice?.prompt, '| inputMode:', fin?.choice?.inputMode);
  check('二年级下册有余数除法可出题', !!(fin?.choice?.prompt));
  await shot('v1-二年级答题.png');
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
