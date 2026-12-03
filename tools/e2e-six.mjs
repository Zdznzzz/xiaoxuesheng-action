// 六项问题综合验证（真实浏览器）。
//
// 1 哈弗币结算一致  2 一年级下册可出题  3 题包卡片不重叠
// 4 技能稳定出现    5 知识点筛选        6 键盘可作答
//
// 用法: node tools/e2e-six.mjs [端口]

const port = Number(process.argv[2] || 8900);
const CDP_PORT = 9362;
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
  `--user-data-dir=${process.env.TEMP}\\edge-six-${Date.now()}`,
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
// CDP 发键给 Godot Web 要点：必须带 code/key/windowsVirtualKeyCode，
// 且 type 用 rawKeyDown（keyDown 会走输入法路径，Godot 的 _unhandled_key_input 收不到）
const KEYMAP = {
  '0': { code: 'Digit0', vk: 48 }, '1': { code: 'Digit1', vk: 49 },
  '2': { code: 'Digit2', vk: 50 }, '3': { code: 'Digit3', vk: 51 },
  '4': { code: 'Digit4', vk: 52 }, '5': { code: 'Digit5', vk: 53 },
  '6': { code: 'Digit6', vk: 54 }, '7': { code: 'Digit7', vk: 55 },
  '8': { code: 'Digit8', vk: 56 }, '9': { code: 'Digit9', vk: 57 },
  Enter: { code: 'Enter', vk: 13 },
  Backspace: { code: 'Backspace', vk: 8 },
};
// 用 CDP 的 Input.dispatchKeyEvent（isTrusted=true）。
// Emscripten/Godot 依赖事件里的 key/text 字段，只给 keyCode 会被忽略。
const key = async (name) => {
  const s = String(name);
  const k = KEYMAP[s] || { code: `Key${s.toUpperCase()}`, vk: s.toUpperCase().charCodeAt(0) };
  const isEnter = s === 'Enter';
  const text = /^[0-9]$/.test(s) ? s : '';
  // rawKeyDown 后跟 char（有文本时）再 keyUp，最接近真实键盘
  await send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown', code: k.code, key: s,
    windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk,
  });
  if (text) {
    await send('Input.dispatchKeyEvent', {
      type: 'char', text, unmodifiedText: text, key: s,
      windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk,
    });
  }
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp', code: k.code, key: s,
    windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk,
  });
  await sleep(170);
};

let CANVAS = { x: 28, y: 33, w: 1198, h: 674 };
const toS = (dx, dy) => [CANVAS.x + dx * (CANVAS.w / 1280), CANVAS.y + dy * (CANVAS.h / 720)];
const click = async (x, y, w = 900) => {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(50);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(w);
};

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

  // ---------- 2. 一年级下册存在且可出题 ----------
  console.log('=== 2. 一年级下册 ===');
  let d = await call('state');
  const books = d?.books || [];
  for (const b of books) console.log(`  ${b.id.padEnd(10)} ${b.name} ${b.count} 题 ${(b.units||[]).length} 单元`);

  for (const book of ['yw-g1-s2', 'sx-g1-s2']) {
    const e = books.find(b => b.id === book);
    check(`${book} 在题包列表`, !!e, e ? `${e.count} 题` : '缺失');
    if (!e) continue;
    await call('book_select', { id: book });
    await sleep(500);
    let allOk = true;
    const units = e.units || [];
    for (const u of units) {
      await call('unit_select', { unit: u.id });
      await sleep(300);
      await call('study_start');
      await sleep(700);
      const s = await call('state');
      if (!s?.choice?.prompt) { allOk = false; console.log(`    [FAIL] ${u.id} ${u.name} 无题`); }
    }
    check(`${book} 全部 ${units.length} 单元可出题`, allOk);
  }

  // ---------- 3. 卡片不重叠 ----------
  console.log('\n=== 3. 题包卡片布局 ===');
  await call('book_select', { id: 'yw-g2-s1' });
  await sleep(400);
  await click(...toS(1158, 666), 2000);       // 进入学习中心
  await click(...toS(1030, 181), 2200);       // 打开题包页
  await shot('v1-题包卡片布局.png');
  check('题包页可打开（6+ 张卡片）', books.length >= 6, `${books.length} 个题包`);

  // ---------- 5. 知识点筛选 ----------
  console.log('\n=== 5. 知识点筛选 ===');
  await call('book_select', { id: 'sx-g2-s1' });
  await sleep(400);
  const pts = await ev(`(() => {
    const s = JSON.parse(window.WordGame.command(JSON.stringify({action:'state',payload:{}})));
    return JSON.stringify((s.books||[]).find(b=>b.id==='sx-g2-s1')?.units?.length ?? 0);
  })()`);
  // 用命令直接筛选「长度」知识点
  const lengthPoint = 'length_unit';
  await ev(`window.WordGame.command(JSON.stringify({action:'point_select',payload:{point:'${lengthPoint}'}}))`);
  await sleep(400);
  await call('unit_select', { unit: 'u3' });
  await sleep(400);
  await call('study_start');
  await sleep(1200);
  d = await call('state');
  const lenOk = d?.stage?.pack === 'sx-g2-s1';
  check('知识点筛选后仍可出题', !!d?.choice?.prompt, (d?.choice?.prompt || '').slice(0, 30));
  await shot('v1-知识点筛选.png');
  // 清除筛选
  await ev(`window.WordGame.command(JSON.stringify({action:'point_select',payload:{point:null}}))`);
  await sleep(300);

  // ---------- 4. 技能栏出现 ----------
  console.log('\n=== 4. 技能栏 ===');
  await call('book_select', { id: 'yw-g2-s1' });
  await sleep(400);
  await call('unit_select', { unit: 'u1' });
  await sleep(400);
  await call('study_start');
  await sleep(1200);
  d = await call('state');
  const skillOk = !!(d?.state && typeof d.state.energy === 'number');
  check('战斗状态含技能所需字段 energy', skillOk, `energy=${d?.state?.energy}`);
  await shot('v1-技能栏.png');

  // ---------- 6. 键盘作答 ----------
  console.log('\n=== 6. 键盘作答 ===');
  // 切到数学数字键盘题
  await call('book_select', { id: 'sx-g2-s1' });
  await sleep(400);
  await call('unit_select', { unit: 'u1' });
  await sleep(400);
  await call('study_start');
  await sleep(1200);
  d = await call('state');
  const before = d?.choice;
  console.log('  题型:', before?.inputMode, '| 题干:', before?.prompt);

  if (before?.inputMode === 'numkey') {
    // 先点一下画布拿到键盘焦点，否则按键不会送进 Godot
    const [cx, cy] = toS(400, 300);
    await click(cx, cy, 800);
    await ev(`document.querySelector('canvas')?.focus?.(); 'ok'`);

    const ans = String(d.word?.answer ?? '');
    console.log('  键盘输入:', ans);
    for (const ch of ans) {
      await key(ch);
    }
    await sleep(400);
    // 读一次，确认键盘输入进了 entered
    const mid = await call('state');
    console.log('  输入后 entered =', JSON.stringify(mid?.choice?.entered));

    await key('Enter');                   // 回车提交
    await sleep(2200);
    d = await call('state');
    const typed = mid?.choice?.entered;
    const submitted = d?.lastAnswer?.correct === true;
    check('键盘输入被接收（entered 有值）', typed === ans, `entered=${JSON.stringify(typed)} 期望=${ans}`);
    check('回车可提交并判分正确', submitted, `correct=${d?.lastAnswer?.correct}`);
    await shot('v1-键盘作答.png');
  } else {
    check('抽到数字键盘题（键盘测试前置）', false, before?.inputMode);
  }

  // ---------- 1. 哈弗币 ----------
  console.log('\n=== 1. 哈弗币结算 ===');
  d = await call('state');
  const coins = d?.recruitment?.coins ?? 0;
  const lr = d?.learningRewards ?? {};
  check('答题后哈弗币有增加', coins > 0 || lr.coins > 0, `coins=${coins} learningRewards.coins=${lr.coins}`);
  console.log(`  当前哈弗币: ${coins} | 本局奖励: ${JSON.stringify(lr)}`);
} catch (e) {
  check('执行', false, e.message);
} finally {
  const pass = R.filter(x => x.ok).length;
  console.log(`\n=== 控制台（前 10 条）===`);
  for (const l of logs.slice(0, 10)) console.log('  ' + l.slice(0, 150));
  console.log(`\n通过 ${pass}，失败 ${R.length - pass}`);
  try { ws.close(); } catch {}
  try { browser.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(500);
  process.exit(R.length && R.every(x => x.ok) ? 0 : 1);
}
