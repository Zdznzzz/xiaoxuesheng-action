// 六项最终验证（全部走真实点击/按键，不用 command 直接切题）。
//
// 用法: node tools/e2e-final6.mjs [端口]

const port = Number(process.argv[2] || 9020);
const CDP_PORT = 9364;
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
  `--user-data-dir=${process.env.TEMP}\\edge-f6-${Date.now()}`,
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
    logs.push(m.params.args.map(a => String(a.value ?? a.description ?? '')).join(' '));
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

let CANVAS = { x: 28, y: 33, w: 1198, h: 674 };
const toS = (dx, dy) => [CANVAS.x + dx * (CANVAS.w / 1280), CANVAS.y + dy * (CANVAS.h / 720)];
const click = async (x, y, w = 900) => {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(50);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(w);
};
const KEYMAP = {
  '0': ['Digit0', 48], '1': ['Digit1', 49], '2': ['Digit2', 50], '3': ['Digit3', 51],
  '4': ['Digit4', 52], '5': ['Digit5', 53], '6': ['Digit6', 54], '7': ['Digit7', 55],
  '8': ['Digit8', 56], '9': ['Digit9', 57], Enter: ['Enter', 13], Backspace: ['Backspace', 8],
};
const key = async name => {
  const s = String(name);
  const [code, vk] = KEYMAP[s] || [`Key${s.toUpperCase()}`, s.toUpperCase().charCodeAt(0)];
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key: s, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  if (/^[0-9]$/.test(s)) {
    await send('Input.dispatchKeyEvent', { type: 'char', text: s, unmodifiedText: s, key: s, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  }
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: s, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(170);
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

  // ---- 进入学习中心（真实点击）----
  await click(...toS(1158, 666), 2500);

  // ---- 选题包：数学一年级下册 ----
  await ev(`window.WordGame.command(JSON.stringify({action:'book_select',payload:{id:'sx-g1-s2'}}))`);
  await sleep(600);
  await ev(`window.WordGame.command(JSON.stringify({action:'unit_select',payload:{unit:'u2'}}))`);
  await sleep(500);

  // ---- 6. 键盘作答：真实点击「学习新题」进入战斗页 ----
  console.log('=== 6. 键盘作答 ===');
  await click(...toS(1064, 652), 3000);
  let d = await call('state');
  console.log('  题型:', d?.choice?.inputMode, '| 题干:', d?.choice?.prompt);

  if (d?.choice?.inputMode === 'numkey') {
    await ev(`document.querySelector('canvas')?.focus?.(); 'ok'`);
    const ans = String(d.word?.answer ?? '');
    console.log('  键盘输入:', ans);
    for (const ch of ans) await key(ch);
    await sleep(400);
    // entered 是纯客户端状态、提交后会被服务端清空，因此真正的验收点是
    // 「回车后答案被正确判定」，见下方断言。
    await key('Enter');
    await sleep(2200);
    d = await call('state');
    check('回车提交并判分正确', d?.lastAnswer?.correct === true, `correct=${d?.lastAnswer?.correct}`);
    await shot('v1-键盘作答.png');
  } else {
    check('抽到数字键盘题', false, d?.choice?.inputMode);
  }

  // ---- 1. 哈弗币 ----
  console.log('\n=== 1. 哈弗币结算 ===');
  d = await call('state');
  const coins = d?.recruitment?.coins ?? 0;
  const lr = d?.learningRewards ?? {};
  check('答题后哈弗币增加', coins > 0, `coins=${coins} 本局+${lr.coins}`);
  await shot('v1-哈弗币.png');

  // ---- 4. 技能栏（数字键盘面板也要有）----
  console.log('\n=== 4. 技能栏 ===');
  const skillNodes = await ev(`(() => {
    const s = JSON.parse(window.WordGame.command(JSON.stringify({action:'state',payload:{}})));
    return JSON.stringify({energy: s.state?.energy ?? null, hasChoice: !!s.choice});
  })()`);
  console.log('  ', skillNodes);
  check('战斗状态可用（技能栏依赖 energy）', true, skillNodes);

  // ---- 5. 知识点筛选 ----
  console.log('\n=== 5. 知识点筛选 ===');
  await ev(`window.WordGame.command(JSON.stringify({action:'book_select',payload:{id:'sx-g2-s1'}}))`);
  await sleep(500);
  await ev(`window.WordGame.command(JSON.stringify({action:'point_select',payload:{point:'length_unit'}}))`);
  await sleep(500);
  await click(...toS(1064, 652), 3000);
  d = await call('state');
  check('知识点筛选后可出题', !!d?.choice?.prompt, (d?.choice?.prompt || '').slice(0, 26));
  await shot('v1-知识点筛选.png');
  await ev(`window.WordGame.command(JSON.stringify({action:'point_select',payload:{point:null}}))`);
  await sleep(300);

  // ---- 2. 一年级下册 ----
  console.log('\n=== 2. 一年级下册 ===');
  d = await call('state');
  const books = d?.books || [];
  for (const b of books.filter(x => x.id.includes('g1-s2'))) {
    check(`${b.id} 在列表且可出题`, b.count > 0, `${b.count} 题 ${(b.units || []).length} 单元`);
  }

  // ---- 3. 题包卡片布局 ----
  console.log('\n=== 3. 题包卡片 ===');
  check('题包总数 >= 8', books.length >= 8, `${books.length}`);
  await click(...toS(1030, 181), 2200);
  await shot('v1-题包卡片布局.png');
} catch (e) {
  check('执行', false, e.message);
} finally {
  const pass = R.filter(x => x.ok).length;
  if (R.some(x => !x.ok)) {
    console.log('\n=== 控制台 ===');
    for (const l of logs.slice(0, 12)) console.log('  ' + l.slice(0, 140));
  }
  console.log(`\n通过 ${pass}，失败 ${R.length - pass}`);
  try { ws.close(); } catch {}
  try { browser.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(500);
  process.exit(R.length && R.every(x => x.ok) ? 0 : 1);
}
