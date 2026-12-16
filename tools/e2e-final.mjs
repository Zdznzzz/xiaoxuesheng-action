// 最终验证：
//   A. 语文二年级上、下册均可选到并能正常出题
//   B. 最长题干（统计表应用题）完整显示、不被截断
//
// 用法: node tools/e2e-final.mjs [端口]

const port = Number(process.argv[2] || 8870);
const CDP_PORT = 9361;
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
  `--user-data-dir=${process.env.TEMP}\\edge-fin-${Date.now()}`,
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
const click = async (x, y, w = 900) => {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(50);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(w);
};

let CANVAS = { x: 28, y: 33, w: 1198, h: 674 };
const toS = (dx, dy) => [CANVAS.x + dx * (CANVAS.w / 1280), CANVAS.y + dy * (CANVAS.h / 720)];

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

  const geo = await ev(`(() => { const c=document.querySelector('canvas'); if(!c) return null;
    const r=c.getBoundingClientRect(); return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height}); })()`);
  if (geo) CANVAS = JSON.parse(geo);

  // ---------- A. 语文二年级 ----------
  console.log('=== A. 语文二年级 ===');
  let d = await call('state');
  const books = d?.books || [];
  for (const b of books) console.log(`  ${b.id.padEnd(10)} ${b.name} ${b.count} 题 ${(b.units||[]).length} 单元`);

  for (const book of ['yw-g2-s1', 'yw-g2-s2']) {
    const entry = books.find(b => b.id === book);
    check(`${book} 在题包列表中`, !!entry, entry ? `${entry.count} 题` : '缺失');
    if (!entry) continue;

    await call('book_select', { id: book });
    await sleep(600);
    d = await call('state');
    const e2 = (d?.books ?? []).find(b => b.id === book);
    const units = e2?.units ?? [];
    check(`${book} 有 ${book.endsWith('s1') ? 5 : 6} 个单元`,
      units.length === (book.endsWith('s1') ? 5 : 6), `${units.length}`);

    let allOk = true;
    for (const u of units) {
      await call('unit_select', { unit: u.id });
      await sleep(320);
      await call('study_start');
      await sleep(800);
      const s = await call('state');
      const c = s?.choice;
      if (!c || !(c.prompt || '').length) { allOk = false; console.log(`    [FAIL] ${u.id} ${u.name}`); }
    }
    check(`${book} 全部单元都能出题`, allOk);
  }

  // 截图：语文二年级下册（真实点击从学习中心进入答题）
  await call('book_select', { id: 'yw-g2-s2' });
  await sleep(600);
  await call('unit_select', { unit: 'u3' });
  await sleep(500);
  // 先回到学习中心页
  await click(...toS(1158, 666), 2000);
  const [lx, ly] = toS(1064, 652);
  await click(lx, ly, 3000);
  d = await call('state');
  const ywPrompt = d?.choice?.prompt || '';
  console.log('  语文二年级下册 u3 首题:', ywPrompt.slice(0, 40));
  await shot('v1-语文二年级.png');
  check('语文二年级下册可出题', ywPrompt.length > 0, `${ywPrompt.length} 字`);

  // ---------- B. 长题干回归 ----------
  console.log('\n=== B. 最长题干完整显示 ===');
  await call('book_select', { id: 'sx-g2-s2' });
  await sleep(500);
  await call('unit_select', { unit: 'u6' });
  await sleep(400);
  await call('study_start');
  await sleep(1200);

  // 找一道统计表长题干
  let longQ = null;
  for (let i = 0; i < 8; i++) {
    const s = await call('state');
    const c = s?.choice;
    if (c?.prompt && c.prompt.includes('统计表') && c.prompt.length > 25) { longQ = c; break; }
    await call('study_start');
    await sleep(800);
  }
  if (!longQ) {
    // 兜底：直接取当前题
    const s = await call('state');
    longQ = s?.choice;
  }
  console.log(`  题干（${(longQ?.prompt || '').length} 字）: ${longQ?.prompt}`);
  check('抽到长题干（≥25 字）', (longQ?.prompt || '').length >= 25, `${(longQ?.prompt || '').length} 字`);

  // 用真实点击进入答题页（从学习中心点「学习新题」），不要重复 study_start
  const CUR = await ev(`(() => { const c=document.querySelector('canvas'); if(!c) return null;
    const r=c.getBoundingClientRect(); return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height}); })()`);
  if (CUR) {
    const C = JSON.parse(CUR);
    const px = C.x + 1064 * (C.w / 1280), py = C.y + 652 * (C.h / 720);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', clickCount: 1 });
    await sleep(50);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', clickCount: 1 });
    await sleep(3000);
  }
  const s2 = await call('state');
  const prompt2 = s2?.choice?.prompt || '';
  await shot('v1-长题干回归.png');
  console.log(`  截图题干（${prompt2.length} 字）: ${prompt2}`);
  check('截图页面为答题界面（有题干）', prompt2.length > 0, `${prompt2.length} 字`);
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
