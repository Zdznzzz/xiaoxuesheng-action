// 笔画排序题（drag_sort）真实浏览器全流程验证。
//
// 关键：候选区的位置会随「剩余项数量」变化，每次点击前必须重新计算，
// 不能一次算死四个坐标（这正是先前测试失败的原因）。
//
// 用法: node tools/e2e-drag-sort.mjs [端口]

const port = Number(process.argv[2] || 8760);
const CDP_PORT = 9357;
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
  `--user-data-dir=${process.env.TEMP}\\edge-ds2-${Date.now()}`,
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
const logs = [];
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(m.error.message)) : res(m.result);
  } else if (m.method === 'Runtime.consoleAPICalled') {
    logs.push(`[${m.params.type}] ` + m.params.args.map(a => String(a.value ?? a.description ?? '')).join(' '));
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
const click = async (x, y, wait = 750) => {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(50);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(wait);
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

let CANVAS = { x: 28, y: 33, w: 1198, h: 674 };
const toScreen = (dx, dy) => [CANVAS.x + dx * (CANVAS.w / 1280), CANVAS.y + dy * (CANVAS.h / 720)];

// 候选区布局（drag_ui.build 内）：起点 (648,528)，每项 92x38，间距 100，超过 x>1180 换行 +44
const candPos = k => {
  const x = 648 + (k % 6) * 100;
  const y = 528 + Math.floor(k / 6) * 44;
  return toScreen(x + 46, y + 19);
};
// 顺序区第 i 项的调序按钮：项起点 648+i*100，左移 (x, 490..516)，右移 (x+50, ...)
const leftPos = i => toScreen(648 + i * 100 + 23, 503);
const rightPos = i => toScreen(648 + i * 100 + 73, 503);
const seqPos = i => toScreen(648 + i * 100 + 48, 470);   // 顺序项本体（点击=移除）

const R = [];
const check = (n, ok, d = '') => { R.push({ n, ok }); console.log(`  ${ok ? '[ok]  ' : '[FAIL]'} ${n}${d ? ' — ' + d : ''}`); };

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

  // 进入学习中心
  await click(toScreen(1158, 666)[0], toScreen(1158, 666)[1], 2500);

  // 语文 u4（笔画笔顺）
  await call('book_select', { id: 'yw-g1-s1' });
  await sleep(500);
  await call('unit_select', { unit: 'u4' });
  await sleep(500);

  // 学习新题
  await click(toScreen(1064, 652)[0], toScreen(1064, 652)[1], 3000);

  let d = await call('state');
  let ch = d?.choice;
  let tries = 0;
  while (ch && ch.mode !== 'drag_sort' && tries < 6) {
    tries++;
    await call('study_start');
    await sleep(1000);
    d = await call('state');
    ch = d?.choice;
  }
  check('定位到笔画排序题', ch?.mode === 'drag_sort', `"${ch?.prompt}"`);

  if (ch?.mode === 'drag_sort') {
    const items = ch.items || [];
    const answer = d.word?.answer || [];
    const n = items.length;
    console.log(`  items=${JSON.stringify(items)}`);
    console.log(`  answer=${JSON.stringify(answer)}`);
    await shot('v1-笔画排序-题目.png');

    // 1) 逐个点选：每次点候选区「第 0 个」（剩余项中最靠前的那个）
    //    这样无论剩余多少项，位置总是固定在第 0 格，避免坐标失效。
    let guard = 0;
    while (guard++ < n + 3) {
      d = await call('state');
      const placedCount = (d?.choice?.placement || []).length;
      if (placedCount >= n) break;
      const [cx, cy] = candPos(0);
      await click(cx, cy, 700);
    }
    d = await call('state');
    let pl = (d?.choice?.placement || []).slice();
    console.log(`  全部放入后 placement=${JSON.stringify(pl)}`);
    check('全部素材已放入顺序区', pl.length === n, `${pl.length}/${n}`);

    // 2) 用 ← / → 调序，使其等于 answer
    //    选择排序：对每个位置 pos，把当前应放的元素用相邻交换挪过来
    for (let pos = 0; pos < n; pos++) {
      let cur = (await call('state'))?.choice?.placement || [];
      const want = String(answer[pos]);
      let from = -1;
      for (let k = pos; k < cur.length; k++) {
        if (String(items[cur[k]]) === want) { from = k; break; }
      }
      if (from < 0) { console.log(`  pos ${pos} 找不到 ${want}`); break; }
      while (from > pos) {
        const [bx, by] = leftPos(from);
        await click(bx, by, 500);
        from--;
      }
    }

    d = await call('state');
    pl = (d?.choice?.placement || []).slice();
    const labels = pl.map(i => items[i]);
    console.log(`  调整后=${JSON.stringify(labels)}`);
    check('排列结果等于正确答案', JSON.stringify(labels) === JSON.stringify(answer),
      `${JSON.stringify(labels)}`);
    await shot('v1-笔画排序-已排序.png');

    // 3) 提交
    await click(toScreen(1158, 581)[0], toScreen(1158, 581)[1], 2500);
    d = await call('state');
    check('提交后判分正确', d?.lastAnswer?.correct === true, `correct=${d?.lastAnswer?.correct}`);
    await shot('v1-笔画排序-已提交.png');
  }
} catch (e) {
  check('执行', false, e.message);
} finally {
  const pass = R.filter(x => x.ok).length;
  if (R.length && !R.every(x => x.ok)) {
    console.log('\n=== 控制台（前 12 条）===');
    for (const l of logs.slice(0, 12)) console.log('  ' + l.slice(0, 150));
  }
  console.log(`\n通过 ${pass}，失败 ${R.length - pass}`);
  try { ws.close(); } catch {}
  try { browser.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(500);
  process.exit(R.length && R.every(x => x.ok) ? 0 : 1);
}
