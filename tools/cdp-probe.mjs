// 用 Chrome DevTools Protocol 观察页面的真实加载过程。
// Node 24 内置 WebSocket，无需第三方依赖。
//
// 用法: node tools/cdp-probe.mjs http://127.0.0.1:8140/ [等待秒数]

const url = process.argv[2] || 'http://127.0.0.1:8140/';
const waitSec = Number(process.argv[3] || 90);
const port = 9333;

const { spawn } = await import('node:child_process');
const { setTimeout: sleep } = await import('node:timers/promises');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = `${process.env.TEMP}\\edge-cdp-${Date.now()}`;

const browser = spawn(EDGE, [
  '--headless=new',
  '--disable-gpu',
  '--enable-unsafe-swiftshader',
  '--no-first-run',
  '--no-default-browser-check',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  '--window-size=1280,800',
  'about:blank',
], { stdio: 'ignore' });

async function findTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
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
const logs = [];

function send(method, params = {}) {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(msgId, { resolve, reject });
    setTimeout(() => {
      if (pending.has(msgId)) { pending.delete(msgId); reject(new Error(method + ' 超时')); }
    }, 15000);
  });
}

ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.consoleAPICalled') {
    const text = (msg.params.args || [])
      .map(a => a.value ?? a.description ?? a.type)
      .join(' ');
    logs.push(`[${msg.params.type}] ${text}`);
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    logs.push(`[EXCEPTION] ${d.text} ${d.exception?.description ?? ''}`);
    for (const f of d.stackTrace?.callFrames ?? []) {
      logs.push(`    at ${f.functionName || '(anon)'} ${f.url}:${f.lineNumber}`);
    }
  }
  if (msg.method === 'Log.entryAdded') {
    logs.push(`[LOG:${msg.params.entry.level}] ${msg.params.entry.text}`);
  }
});

await new Promise(res => ws.addEventListener('open', res, { once: true }));

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Network.enable');

// 统计实际下载
const bytes = new Map();
ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.method === 'Network.loadingFinished') {
    const { requestId, encodedDataLength } = msg.params;
    bytes.set(requestId, encodedDataLength);
  }
});

await send('Page.navigate', { url });

console.log(`导航到 ${url}，观察 ${waitSec} 秒...\n`);

// 每 10 秒取一次页面状态
for (let t = 10; t <= waitSec; t += 10) {
  await sleep(10000);
  const probe = await send('Runtime.evaluate', {
    expression: `(() => {
      const st = document.querySelector('#status');
      const rg = document.querySelector('#progress');
      const ld = document.querySelector('#loading');
      return JSON.stringify({
        status: st ? st.textContent : '(无 #status)',
        progress: rg ? Number(rg.value).toFixed(3) : '(无 #progress)',
        loadingVisible: ld ? ld.isConnected && !ld.hidden : false,
        overlayRemoved: !document.querySelector('#loading'),
        canvas: !!document.querySelector('#canvas'),
        gameGlobal: typeof window.WordGame,
        error: document.querySelector('#error')?.textContent || '',
      });
    })()`,
    returnByValue: true,
  });
  console.log(`t=${t}s  ${probe.result.value}`);
}

const total = [...bytes.values()].reduce((a, b) => a + b, 0);
console.log(`\n已下载 ${(total / 1048576).toFixed(1)} MB / 约 52.8 MB`);
console.log('\n=== console / 异常 ===');
if (logs.length === 0) console.log('（无输出）');
for (const l of logs.slice(0, 40)) console.log(l);

ws.close();
browser.kill();
process.exit(0);
