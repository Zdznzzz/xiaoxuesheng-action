// 数字键盘完整真实点击：进入 → 切数学题包 → 选战区 → 开始 → 点键盘 → 提交。
//
// 用法: node tools/e2e-numkey4.mjs [端口]

const port = Number(process.argv[2] || 8570);
const CDP_PORT = 9354;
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
  `--user-data-dir=${process.env.TEMP}\\edge-nk4-${Date.now()}`,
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
const click = async (x, y, wait = 900) => {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(50);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(wait);
};
// 画布几何换算：设计坐标(1280x720) -> 屏幕坐标
let CANVAS = { x: 28, y: 33, w: 1198, h: 674 };
const DESIGN = { w: 1280, h: 720 };
const toScreen = (dx, dy) => [
  CANVAS.x + dx * (CANVAS.w / DESIGN.w),
  CANVAS.y + dy * (CANVAS.h / DESIGN.h),
];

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

  // 测量画布几何，用于坐标换算
  const geo = await ev(`(() => {
    const c = document.querySelector('canvas');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return JSON.stringify({x: r.x, y: r.y, w: r.width, h: r.height});
  })()`);
  if (geo) { CANVAS = JSON.parse(geo); console.log('画布:', JSON.stringify(CANVAS)); }

  // 1) 主界面 -> 学习中心（按钮设计坐标 1084..1232, 649..683 中心）
  const [mx, my] = toScreen(1158, 666);
  await click(mx, my, 2500);

  // 2) 切到数学题包 + u2（直接用命令切，页面已在校验内）
  await call('book_select', { id: 'sx-g1-s1' });
  await sleep(600);
  await call('unit_select', { unit: 'u2' });
  await sleep(600);
  await shot('v1-数学学习中心.png');

  // 3) 点「学习新题」按钮进入战斗（真实点击，触发页面跳转）
  const [lx, ly] = toScreen(1064, 652);
  await click(lx, ly, 3000);
  await shot('v1-数字键盘-题目.png');

  let d = await call('state');
  let ch = d?.choice;
  console.log('题目:', ch?.inputMode, '|', ch?.prompt);
  check('抽到 calc 数字键盘题', ch?.inputMode === 'numkey', `${ch?.inputMode} ${ch?.prompt}`);

  if (ch?.inputMode === 'numkey') {
    // 4) 点键盘输入答案
    const KEY = (i) => toScreen(680 + (i % 3) * 132 + 62, 438 + Math.floor(i / 3) * 40 + 17);
    const POS = {
      '1': KEY(0), '2': KEY(1), '3': KEY(2), '4': KEY(3), '5': KEY(4), '6': KEY(5),
      '7': KEY(6), '8': KEY(7), '9': KEY(8), clear: KEY(9), '0': KEY(10), back: KEY(11),
    };
    const answer = String(d.word?.answer ?? '').trim();
    console.log('  正确答案:', answer);

    for (const digit of answer) {
      if (!POS[digit]) continue;
      await click(POS[digit][0], POS[digit][1], 700);
    }
    await shot('v1-数字键盘-已输入.png');
    // entered 是纯客户端显示状态，不经 bridge 回传，无法从快照读取。
    // 真正的验收点是「提交的答案被正确判定」，见下方提交断言。

    // 5) 提交
    const [sx2, sy2] = toScreen(1158, 515);
    await click(sx2, sy2, 2500);
    d = await call('state');
    check('提交后判定为正确（证明键盘输入被正确提交）', d?.lastAnswer?.correct === true,
      `correct=${d?.lastAnswer?.correct}`);
    // 作答后引擎会自动切下一题，word 已变；要看的是 lastAnswer 记录存在且判对
    await shot('v1-数字键盘-作答后.png');
  }
} catch (e) {
  check('执行', false, e.message);
} finally {
  console.log('\n=== 控制台 ===');
  for (const l of logs.slice(0, 12)) console.log('  ' + l.slice(0, 170));
  const pass = R.filter(Boolean).length;
  console.log(`\n通过 ${pass}，失败 ${R.length - pass}`);
  try { ws.close(); } catch {}
  try { browser.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(500);
  process.exit(R.every(Boolean) ? 0 : 1);
}
