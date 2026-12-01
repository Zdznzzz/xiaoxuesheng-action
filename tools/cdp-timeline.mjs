// 观察引擎内启动画面何时结束，并在多个时间点截图。
// 用法: node tools/cdp-timeline.mjs <url> <输出目录> [总秒数]

const url = process.argv[2];
const outDir = process.argv[3];
const totalSec = Number(process.argv[4] || 60);
const port = 9335;

const { spawn } = await import('node:child_process');
const { setTimeout: sleep } = await import('node:timers/promises');
const { writeFileSync, mkdirSync } = await import('node:fs');
const path = await import('node:path');

mkdirSync(outDir, { recursive: true });

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = `${process.env.TEMP}\\edge-tl-${Date.now()}`;

const browser = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--enable-unsafe-swiftshader',
  '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--window-size=1280,800', 'about:blank',
], { stdio: 'ignore' });

async function findTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find(t => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch { /* 未就绪 */ }
    await sleep(250);
  }
  throw new Error('CDP 端点没起来');
}

const ws = new WebSocket(await findTarget());
let id = 0;
const pending = new Map();
const send = (m, p = {}) => {
  const i = ++id;
  ws.send(JSON.stringify({ id: i, method: m, params: p }));
  return new Promise((res, rej) => {
    pending.set(i, { res, rej });
    setTimeout(() => { if (pending.has(i)) { pending.delete(i); rej(new Error(m + ' 超时')); } }, 20000);
  });
};
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
  }
});
await new Promise(r => ws.addEventListener('open', r, { once: true }));

await send('Page.enable');
await send('Runtime.enable');
await send('Page.navigate', { url });

for (let t = 3; t <= totalSec; t += 5) {
  await sleep(5000);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const file = path.join(outDir, `t${String(t).padStart(3, '0')}.png`);
  writeFileSync(file, Buffer.from(shot.data, 'base64'));
  console.log(`t=${t}s -> ${path.basename(file)}`);
}

ws.close();
browser.kill();
process.exit(0);
