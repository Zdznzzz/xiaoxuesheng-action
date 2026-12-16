/**
 * 在线版启动加载器回归测试（dist/index.html 与 godot/shell.html 里的 loadPackBuffer）。
 *
 * 背景：每次进入线上地址都要串行下载 256MB 的 4 个分片，冷启动约 80 秒，
 * 且 HTTP 缓存只有 10 分钟，回访仍重新下载。加载器目标：
 *   ① 分片并行下载、流式写入同一块连续内存，完成后严格校验总字节数；
 *   ② 成功的分片放进 Cache Storage，再次进入直接读缓存，不再走网络；
 *   ③ 缓存损坏/不可用/写入失败都不能影响正常加载。
 *
 * 用法: node tools/pack-loader.test.mjs
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const START = '// 游戏数据包拆成多个';
const END = '(async()=>{';

/** 从 HTML 里截出加载器源码块。 */
function extractLoader(rel) {
  const html = readFileSync(path.join(REPO, rel), 'utf8');
  const a = html.indexOf(START);
  const b = html.indexOf(END, a);
  assert.ok(a >= 0 && b > a, `${rel}: 找不到加载器代码块`);
  return html.slice(a, b).replace(/\r\n/g, '\n').trim();
}

/** 简易 Cache Storage 桩：按 name|url 存原始字节，可共享 store 模拟跨访问持久化。 */
function makeFakeCaches(store = new Map(), { putFails = false } = {}) {
  return {
    store,
    api: {
      async open(name) {
        return {
          async match(url) {
            const b = store.get(name + '|' + url);
            return b ? new Response(b.slice()) : undefined;
          },
          async put(url, res) {
            if (putFails) throw new Error('QuotaExceededError');
            store.set(name + '|' + url, new Uint8Array(await res.arrayBuffer()));
          },
          async delete(url) {
            return store.delete(name + '|' + url);
          },
        };
      },
    },
  };
}

/**
 * 在沙箱里运行加载器。fileSizes['index.pck']=10，测试里以 partSize=4 调用 → 3 片 (4,4,2)。
 * 每个 fetch 返回受控 Promise，由测试决定何时、以什么响应 resolve。
 */
function makeEnv(parts, { store = new Map(), statusOverride = {}, putFails = false } = {}) {
  const els = { '#progress': { value: 0 }, '#status': { textContent: '' } };
  const fake = makeFakeCaches(store, { putFails });
  const calls = [];
  const pending = [];
  const fetchStub = (url) => {
    calls.push(url);
    const idx = Number(url.replace('index.pck.part', ''));
    const body = parts[idx - 1] === undefined ? new Uint8Array(0) : parts[idx - 1];
    return new Promise((resolve) => {
      pending.push(() => resolve(new Response(body, { status: statusOverride[idx] || 200 })));
    });
  };
  const ctx = {
    cfg: { fileSizes: { 'index.pck': 10, 'index.wasm': 38 } },
    $: sel => els[sel],
    fetch: fetchStub,
    caches: fake.api,
    Response,
    console,
  };
  runInNewContext(extractLoader('dist/index.html'), ctx);
  return { ctx, calls, pending, els, store };
}

async function flush() { await new Promise(r => setTimeout(r, 10)); }
const bytesOf = buf => [...new Uint8Array(buf)];

let pass = 0;
const fails = [];
async function t(name, fn) {
  try { await fn(); pass++; console.log('✔ ' + name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('✖ ' + name + '\n   ' + e.message); }
}

const P = [
  new Uint8Array([1, 2, 3, 4]),
  new Uint8Array([5, 6, 7, 8]),
  new Uint8Array([9, 10]),
];
const expectAll = () => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

await t('dist/index.html 与 godot/shell.html 的加载器代码块逐字一致', () => {
  assert.strictEqual(extractLoader('dist/index.html'), extractLoader('godot/shell.html'));
});

await t('分片并行发起：第一片还没返回时三片请求已全部发出', async () => {
  const env = makeEnv(P);
  const p = env.ctx.loadPackBuffer(4);
  await flush();
  assert.deepStrictEqual(env.calls, ['index.pck.part1', 'index.pck.part2', 'index.pck.part3']);
  assert.strictEqual(env.pending.length, 3, '此时不应有分片已经完成');
  env.pending.forEach(fn => fn());
  const buf = await p;
  assert.deepStrictEqual(bytesOf(buf), expectAll());
});

await t('乱序到达（part3 → part1 → part2）写入位置仍正确', async () => {
  const env = makeEnv(P);
  const p = env.ctx.loadPackBuffer(4);
  await flush();
  env.pending[2](); await flush();
  env.pending[0](); await flush();
  env.pending[1]();
  const buf = await p;
  assert.deepStrictEqual(bytesOf(buf), expectAll());
});

await t('进度与状态：完成后 progress=1，状态含 4 / 4 与 100%', async () => {
  const env = makeEnv(P);
  const p = env.ctx.loadPackBuffer(4);
  await flush(); env.pending.forEach(fn => fn());
  await p;
  assert.strictEqual(Number(env.els['#progress'].value), 1);
  assert.match(env.els['#status'].textContent, /3 \/ 3/);
  assert.match(env.els['#status'].textContent, /100%/);
});

await t('分片入 Cache Storage：第二次进入不再 fetch，直接读缓存', async () => {
  const store = new Map();
  const env = makeEnv(P, { store });
  const p1 = env.ctx.loadPackBuffer(4);
  await flush(); env.pending.forEach(fn => fn());
  await p1;
  assert.strictEqual(store.size, 3, '三个分片都应写入缓存，实际条目: ' + [...store.keys()].join(','));
  const before = env.calls.length;
  const pendingBefore = env.pending.length;
  const buf2 = await env.ctx.loadPackBuffer(4);
  assert.strictEqual(env.calls.length, before, '缓存命中后不应再 fetch');
  assert.strictEqual(env.pending.length, pendingBefore);
  assert.deepStrictEqual(bytesOf(buf2), expectAll());
});

await t('某一片返回 404：拒绝并指出分片号', async () => {
  const env = makeEnv(P, { statusOverride: { 2: 404 } });
  const p = env.ctx.loadPackBuffer(4);
  await flush(); env.pending.forEach(fn => fn());
  await assert.rejects(() => p, /分片 2 加载失败: HTTP 404/);
});

await t('分片长度与预期不符：拒绝拼接并报大小校验失败', async () => {
  const env = makeEnv([P[0], P[1], new Uint8Array([9, 10, 11])]);
  const p = env.ctx.loadPackBuffer(4);
  await flush(); env.pending.forEach(fn => fn());
  await assert.rejects(() => p, /分片 3 大小校验失败: 3 != 2/);
});

await t('caches 不可用（隐私模式等）时仍能正常加载', async () => {
  const env = makeEnv(P);
  delete env.ctx.caches;
  const p = env.ctx.loadPackBuffer(4);
  await flush(); env.pending.forEach(fn => fn());
  assert.deepStrictEqual(bytesOf(await p), expectAll());
});

await t('缓存写入失败（配额满）不阻断加载', async () => {
  const env = makeEnv(P, { putFails: true });
  const p = env.ctx.loadPackBuffer(4);
  await flush(); env.pending.forEach(fn => fn());
  assert.deepStrictEqual(bytesOf(await p), expectAll());
});

await t('缓存中某分片损坏/长度不对：只重下该片并修复缓存', async () => {
  const store = new Map();
  const env1 = makeEnv(P, { store });
  const p1 = env1.ctx.loadPackBuffer(4);
  await flush(); env1.pending.forEach(fn => fn());
  await p1;
  // 弄坏 part2 的缓存
  for (const k of store.keys()) if (k.endsWith('|index.pck.part2')) store.set(k, new Uint8Array([1, 2]));
  const env2 = makeEnv(P, { store });
  const p2 = env2.ctx.loadPackBuffer(4);
  await flush();
  assert.deepStrictEqual(env2.calls, ['index.pck.part2'], '只有坏掉的 part2 应重新 fetch');
  env2.pending.forEach(fn => fn());
  assert.deepStrictEqual(bytesOf(await p2), expectAll());
  for (const [k, v] of store) if (k.endsWith('|index.pck.part2')) assert.deepStrictEqual([...v], [5, 6, 7, 8], '缓存应被修复');
});

if (fails.length) { console.log(`\n失败 ${fails.length} 项：\n - ` + fails.join('\n - ')); process.exit(1); }
console.log(`\n全部通过：${pass} 项`);
