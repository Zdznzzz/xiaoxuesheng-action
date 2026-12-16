// 真实点击验证：在浏览器里点进答题界面并完成一道题。
//
// 用法: node tools/e2e-play.mjs [端口]
//
// 判断依据（快照无 page 字段，页面态只有 GDScript 知道）：
//   - state        调度器状态（非空 = 一局已开始）
//   - stage.pack   当前题包
//   - choice       当前题目（含 mode/inputMode）
//   - lastAnswer   上一次作答结果

const port = Number(process.argv[2] || 8320);
const CDP_PORT = 9345;
const REPO = 'D:\\xiaoxuesheng-action';

const { spawn } = await import('node:child_process');
const { setTimeout: sleep } = await import('node:timers/promises');

const fails = [];
const oks = [];
const notes2 = [];
const check = (name, ok, detail = '') => {
  if (ok) oks.push(name);
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
};

const server = spawn(process.env.PYTHON || 'python',
  ['tools/serve.py', '--root', 'dist', '--port', String(port), '--no-open'],
  { cwd: REPO, stdio: 'ignore' });
await sleep(1500);

const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--enable-unsafe-swiftshader', '--mute-audio',
  '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${process.env.TEMP}\\edge-play-${Date.now()}`,
  '--window-size=1280,800', 'about:blank',
], { stdio: 'ignore' });

let wsUrl;
for (let i = 0; i < 80; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
    const list = await r.json();
    const page = list.find(t => t.type === 'page');
    if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
  } catch { /* not up */ }
  await sleep(250);
}

const ws = new WebSocket(wsUrl);
let id = 0;
const pending = new Map();
const consoleErrors = [];
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(m.error.message)) : res(m.result);
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push(m.params.args.map(a => String(a.value ?? a.description ?? '')).join(' '));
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
const click = async (x, y, wait = 1200) => {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(60);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(wait);
};
const shot = async name => {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  if (!s?.data) return false;
  const { writeFileSync } = await import('node:fs');
  writeFileSync(`${REPO}\\requirements\\${name}`, Buffer.from(s.data, 'base64'));
  return true;
};

/** 用命令接口驱动一局（等价于点击「学习新词」按钮） */
const cmd = async (action, payload = {}) => {
  const raw = await ev(`window.WordGame.command(${JSON.stringify(JSON.stringify({ action, payload }))})`);
  try { return JSON.parse(raw); } catch { return null; }
};
const state = () => cmd('state');

try {
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  await sleep(1500);
  await ev(`window.__ms=[];window.addEventListener('toy-game-milestone',e=>window.__ms.push(e.detail.name));'ok'`);

  let interactive = false;
  for (let i = 0; i < 45; i++) {
    await sleep(2000);
    const ms = JSON.parse(await ev(`JSON.stringify(window.__ms||[])`) || '[]');
    if (ms.includes('frame:interactive')) { interactive = true; break; }
  }
  check('引擎进入可交互状态', interactive);
  await sleep(4000);
  await shot('v1-主界面.png');

  const d0 = await state();
  check('bridge 可读快照', d0?.ok === true);
  check('默认选中语文题包', d0?.bookSettings?.selected === 'yw-g1-s1',
    `实际 ${d0?.bookSettings?.selected}`);

  // ---------- 真实点击「进入…」按钮（右下角） ----------
  await click(1104, 666, 2500);
  await shot('v1-学习中心.png');
  const d1 = await state();
  check('点击后进入学习中心（快照仍可读）', d1?.ok === true);

  // ---------- 真实点击「学习新词」按钮进入答题 ----------
  await click(1064, 652, 3000);
  await shot('v1-答题界面.png');

  const d2 = await state();
  check('一局已开始（state 非空）', !!d2?.state);
  check('当前题目存在（choice 非空）', !!d2?.choice,
    `choice=${JSON.stringify(d2?.choice)?.slice(0, 120)}`);

  const ch = d2?.choice;
  if (ch) {
    check('题目来自题包（有 questionType 或 inputMode）',
      !!(ch.inputMode || d2?.word?.questionType),
      `inputMode=${ch.inputMode} mode=${ch.mode}`);
  }

  // ---------- 真实点击作答 ----------
  // 选项布局：2x2，A(648..912,450..516) B(948..1212,450..516)
  //                    C(648..912,524..590) D(948..1212,524..590)
  const OPT_POS = [[780, 483], [1080, 483], [780, 557], [1080, 557]];
  if (ch && (ch.mode === 'choose_meaning' || ch.mode === 'choose_word')) {
    // 找到正确项在选项数组里的下标，点它的位置
    const rawQ = await ev(`window.__correctProbe ?? null`);
    const correctIdx = await ev(`(() => {
      const s = JSON.parse(window.WordGame.command(JSON.stringify({action:'state',payload:{}})));
      const w = s.word;
      // 选项标签与题包答案对照：正确项 label === w.meaning
      const opt = (s.choice?.options ?? []).findIndex(o => o.label === w.meaning);
      return opt;
    })()`);
    const idx = (typeof correctIdx === 'number' && correctIdx >= 0) ? correctIdx : 0;
    notes2.push(`  [..]   正确答案在第 ${idx + 1} 个选项，点击 (${OPT_POS[idx].join(',')})`);
    await click(OPT_POS[idx][0], OPT_POS[idx][1], 2500);
    const d3 = await state();
    // 判定结果从 lastAnswer.correct 读（publicChoice 只暴露 correctId）
    check('点击正确选项后判定为正确', d3?.lastAnswer?.correct === true,
      `lastAnswer.correct=${d3?.lastAnswer?.correct}`);
    check('产生了作答结果', !!d3?.lastAnswer, '');
    // 作答后引擎会自动切下一题，新题 answered 必为 false；
    // 真正要验证的是「那一道题确实被判定并记录」。
    const answeredId = d3?.lastAnswer?.wordId;
    const askedId = d2?.word?.id;
    check('作答的正是刚点击的那道题', answeredId === askedId,
      `answered=${answeredId} asked=${askedId}`);
  } else if (ch) {
    await click(742, 455, 500);
    await click(1158, 515, 2000);
    const d3 = await state();
    check('数字键盘/拖拽提交后有结果', !!d3?.lastAnswer, `mode=${ch.mode}`);
  }

  await shot('v1-作答后.png');

  const fatal = consoleErrors.filter(e =>
    !/AudioContext|autoplay|user gesture|favicon|Failed to load resource/i.test(e));
  check('无致命控制台错误', fatal.length === 0, fatal.slice(0, 2).join(' | '));

} catch (e) {
  fails.push(`执行异常: ${e.message}`);
} finally {
  try { ws.close(); } catch {}
  try { browser.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(500);
}

console.log();
for (const n of notes2) console.log(n);
for (const o of oks) console.log(`  [ok]   ${o}`);
console.log();
if (fails.length) {
  for (const f of fails) console.log(`  [FAIL] ${f}`);
  console.log();
  console.log(`  通过 ${oks.length}，失败 ${fails.length}`);
  process.exit(1);
}
console.log(`  [PASS] 点击验证 ${oks.length} 项全过。`);
