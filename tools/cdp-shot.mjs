// 用 CDP 等到真正进入游戏后再截图。
// 用法: node tools/cdp-shot.mjs <url> <输出png> [最长等待秒]

const url = process.argv[2];
const out = process.argv[3];
const maxWait = Number(process.argv[4] || 90);
const port = 9334;

const { spawn } = await import('node:child_process');
const { setTimeout: sleep } = await import('node:timers/promises');
const { writeFileSync } = await import('node:fs');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = `${process.env.TEMP}\\edge-shot-${Date.now()}`;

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
const send = (method, params = {}) => {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(msgId, { resolve, reject });
    setTimeout(() => {
      if (pending.has(msgId)) { pending.delete(msgId); reject(new Error(method + ' 超时')); }
    }, 20000);
  });
};
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
  }
});
await new Promise(res => ws.addEventListener('open', res, { once: true }));

await send('Page.enable');
await send('Runtime.enable');
await send('Page.navigate', { url });

// 等到加载层消失
let entered = false;
for (let t = 0; t < maxWait; t += 2) {
  await sleep(2000);
  const r = await send('Runtime.evaluate', {
    expression: `!!(document.querySelector('#canvas') && !document.querySelector('#loading'))`,
    returnByValue: true,
  });
  if (r.result.value) { entered = true; console.log(`加载层在约 ${t + 2}s 时消失`); break; }
}
if (!entered) console.log('警告：加载层始终未消失');

await sleep(4000); // 让游戏渲染几帧
const shot = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(out, Buffer.from(shot.data, 'base64'));
console.log(`截图已存: ${out}`);

ws.close();
browser.kill();
process.exit(entered ? 0 : 2);
