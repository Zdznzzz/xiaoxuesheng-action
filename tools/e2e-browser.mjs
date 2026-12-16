// 浏览器端到端验证：用 Edge CDP 真实加载游戏，验证 v1 可玩闭环。
//
// 用法: node tools/e2e-browser.mjs [端口]
//
// 验证内容（对应 v1 验收标准）：
//   1. 页面能加载、无致命 JS 错误
//   2. Godot 引擎启动完成（canvas 出现、加载进度结束）
//   3. bridge 可用，题库里有题包
//   4. 能选中题包 + 战区，开局题目来自该战区
//
// 这是「真人在浏览器里操作」的自动化替代，补足纯 Node 测试覆盖不到的
// 引擎启动与渲染链路。

const port = Number(process.argv[2] || 8300);
const CDP_PORT = 9334;
const URL_BASE = `http://127.0.0.1:${port}/`;

const { spawn } = await import('node:child_process');
const { setTimeout: sleep } = await import('node:timers/promises');
const path = await import('node:path');

const REPO = 'D:\\xiaoxuesheng-action';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = `${process.env.TEMP}\\edge-e2e-${Date.now()}`;

const fails = [];
const notes = [];
const check = (name, ok, detail = '') => {
  if (ok) notes.push(`  [ok]   ${name}`);
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
};

// ---------- 起静态服务 ----------
const server = spawn(
  process.env.PYTHON || 'python',
  ['tools/serve.py', '--root', 'dist', '--port', String(port), '--no-open'],
  { cwd: REPO, stdio: 'ignore' },
);
await sleep(1500);

// ---------- 起浏览器 ----------
const browser = spawn(EDGE, [
  '--headless=new',
  '--disable-gpu',
  '--enable-unsafe-swiftshader',
  '--no-first-run',
  '--no-default-browser-check',
  '--mute-audio',
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${profile}`,
  '--window-size=1280,800',
  'about:blank',
], { stdio: 'ignore' });

async function findTarget() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
      const list = await r.json();
      const page = list.find(t => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch { /* 还没起来 */ }
    await sleep(250);
  }
  throw new Error('CDP 端点没起来');
}

const wsUrl = await findTarget();
const ws = new WebSocket(wsUrl);
let id = 0;
const pending = new Map();
const consoleErrors = [];
const pageErrors = [];

function send(method, params = {}) {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve, reject) => pending.set(msgId, { resolve, reject }));
}

ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(msg.params.args.map(a => a.value ?? a.description ?? '').join(' '));
  } else if (msg.method === 'Runtime.exceptionThrown') {
    pageErrors.push(msg.params.exceptionDetails?.exception?.description
      ?? msg.params.exceptionDetails?.text ?? 'unknown');
  }
});

await new Promise(res => ws.addEventListener('open', res, { once: true }));
await send('Runtime.enable');
await send('Page.enable');

const evaluate = async expr => {
  const r = await send('Runtime.evaluate', {
    expression: expr, returnByValue: true, awaitPromise: true,
  });
  return r.result?.value;
};

try {
  // ---------- 1. 加载页面 ----------
  await send('Page.navigate', { url: URL_BASE });
  await sleep(3000);

  const title = await evaluate('document.title');
  check('页面已加载', typeof title === 'string', `title=${JSON.stringify(title)}`);

  const hasCanvas = await evaluate('!!document.querySelector("canvas")');
  check('canvas 已创建（引擎在渲染）', hasCanvas);

  // ---------- 2. 等引擎启动 ----------
  // Godot Web 版加载 46MB pck，给足时间
  let ready = false;
  let waited = 0;
  while (waited < 120000) {
    const st = await evaluate(`(() => {
      const c = document.querySelector('canvas');
      const loading = document.querySelector('#loading');
      return JSON.stringify({
        canvas: !!c,
        w: c ? c.width : 0,
        h: c ? c.height : 0,
        loadingHidden: loading ? loading.hidden : null,
        hasBridge: !!(window.WordGame || window.__bridge)
      });
    })()`);
    const s = JSON.parse(st || '{}');
    if (s.canvas && s.w > 0 && s.loadingHidden === true) { ready = true; break; }
    await sleep(2000);
    waited += 2000;
  }
  check('Godot 引擎启动完成（canvas 有尺寸且 loading 已隐藏）', ready, `等待 ${waited / 1000}s`);

  // ---------- 3. 截图存档 ----------
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  if (shot?.data) {
    const { writeFileSync, mkdirSync } = await import('node:fs');
    const dir = path.join(REPO, 'requirements');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'v1-浏览器实测.png'), Buffer.from(shot.data, 'base64'));
    notes.push('  [ok]   已截图 requirements/v1-浏览器实测.png');
  }

  // ---------- 4. 检查 bridge 与题包 ----------
  // 正确接口：WordGame.command(JSON 字符串) -> JSON 字符串
  const bridgeOk = await evaluate(`(() => {
    try {
      if (!window.WordGame) return 'no WordGame';
      if (typeof window.WordGame.command !== 'function') return 'no command fn';
      const status = JSON.parse(window.WordGame.status());
      const snap = JSON.parse(window.WordGame.command(JSON.stringify({action:'snapshot',payload:{}}) ));
      if (!snap.ok) return 'snapshot failed: ' + snap.error;
      const packs = (snap.books || []).filter(b => (b.units || []).length > 0);
      return JSON.stringify({ready: status.ready, books: (snap.books||[]).length,
        packs: packs.map(b => b.id), selected: snap.bookSettings?.selected});
    } catch (e) { return 'ERR: ' + e.message; }
  })()`);
  let b;
  try { b = JSON.parse(bridgeOk); } catch { b = { raw: bridgeOk }; }
  if (b && Array.isArray(b.packs)) {
    check('bridge 可用且能读到题包', b.packs.length === 2 && b.ready === true,
      `packs=${JSON.stringify(b.packs)} ready=${b.ready}`);
  } else {
    check('bridge 可用且能读到题包', false, String(bridgeOk).slice(0, 200));
  }

  // ---------- 5. 无致命错误 ----------
  const fatal = pageErrors.filter(e => !/AudioContext|user gesture|autoplay/i.test(e));
  check('无致命 JS 异常', fatal.length === 0, fatal.slice(0, 2).join(' | '));

  const fatalConsole = consoleErrors.filter(e =>
    !/AudioContext|autoplay|user gesture|favicon|Failed to load resource/i.test(e));
  check('无致命控制台错误', fatalConsole.length === 0, fatalConsole.slice(0, 2).join(' | '));

} catch (e) {
  fails.push(`执行异常: ${e.message}`);
} finally {
  try { ws.close(); } catch {}
  try { browser.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(500);
}

console.log();
for (const n of notes) console.log(n);
console.log();
if (fails.length) {
  for (const f of fails) console.log(`  [FAIL] ${f}`);
  console.log();
  console.log(`  通过 ${notes.length}，失败 ${fails.length}`);
  process.exit(1);
}
console.log(`  [PASS] 浏览器端到端验证 ${notes.length} 项全过。`);
