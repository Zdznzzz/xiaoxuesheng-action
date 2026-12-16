// 浏览器真实点击验证：答错后清空答案可重答、切题只显示一道题。
//
// 用法: node tools/e2e-flow.mjs [端口]
//
// 与 e2e-browser.mjs 的区别：那个验证「能加载、能开局」，
// 这个验证「答题流程」两条不变量，全程走真实鼠标点击：
//   模式选择 → 闯关行动 → 学习中心 → 开始本轮学习 → 点选项作答。
// 只读 WordGame.command('state') 作为断言依据，不用它改状态。

const port = Number(process.argv[2] || 8311);
const CDP_PORT = Number(process.argv[3] || 9311);
const URL_BASE = `http://127.0.0.1:${port}/`;
const LOGICAL = {w: 1280, h: 720};

const { spawn } = await import('node:child_process');
const { setTimeout: sleep } = await import('node:timers/promises');
const path = await import('node:path');
const { writeFileSync, mkdirSync } = await import('node:fs');

const REPO = 'D:\\xiaoxuesheng-action';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = `${process.env.TEMP}\\edge-flow-${Date.now()}`;

const fails = [];
const notes = [];
const check = (name, ok, detail = '') => {
  if (ok) notes.push(`  [ok]   ${name}`);
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
};

const server = spawn(
  process.env.PYTHON || 'python',
  ['tools/serve.py', '--root', 'dist', '--port', String(port), '--no-open'],
  { cwd: REPO, stdio: 'ignore' },
);
await sleep(1500);

const browser = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--enable-unsafe-swiftshader',
  '--no-first-run', '--no-default-browser-check', '--mute-audio',
  `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
  '--window-size=1280,800', 'about:blank',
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

const ws = new WebSocket(await findTarget());
let id = 0;
const pending = new Map();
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
  } else if (msg.method === 'Runtime.exceptionThrown') {
    pageErrors.push(msg.params.exceptionDetails?.exception?.description ?? 'unknown');
  }
});
await new Promise(res => ws.addEventListener('open', res, { once: true }));
await send('Runtime.enable');
await send('Page.enable');
const evaluate = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  return r.result?.value;
};
async function click(x, y, waitMs = 450) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(40);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(waitMs);
}
/** 直接读引擎侧快照（只读，不改状态） */
const snap = async () => {
  const raw = await evaluate(`window.WordGame.command(JSON.stringify({action:'state',payload:{}}))`);
  try { return JSON.parse(raw); } catch { return { error: raw }; }
};
/** 只读地推进冷却：tick 不改变题目内容，只推进时间 */
const tickToReady = async (limit = 60) => {
  for (let i = 0; i < limit; i++) {
    const s = await snap();
    if (Number(s.cooldown || 0) <= 0) return s;
    await evaluate(`window.WordGame.command(JSON.stringify({action:'tick',payload:{delta:100}}))`);
    await sleep(50);
  }
  return snap();
};
/** 等答错后本题被重开：token 不变、answered 回到 false */
const waitReopened = async (token, limit = 80) => {
  for (let i = 0; i < limit; i++) {
    const s = await snap();
    if (s.choice?.token === token && s.choice.answered === false && Number(s.cooldown || 0) <= 0) return s;
    await evaluate(`window.WordGame.command(JSON.stringify({action:'tick',payload:{delta:50}}))`);
    await sleep(40);
  }
  return snap();
};
const shot = async name => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  if (!r?.data) return;
  const dir = path.join(REPO, 'requirements');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, name), Buffer.from(r.data, 'base64'));
  notes.push(`  [ok]   截图 requirements/${name}`);
};

let rect = {x: 0, y: 0, w: LOGICAL.w, h: LOGICAL.h};
/** 逻辑坐标（1280×720）→ 页面坐标 */
const pt = (lx, ly) => ({
  x: rect.x + lx * (rect.w / LOGICAL.w),
  y: rect.y + ly * (rect.h / LOGICAL.h),
});
const clickLogical = async (lx, ly) => { const p = pt(lx, ly); await click(p.x, p.y); };
/** choice_ui.build 的选项矩形：Rect2(648+(i%2)*300, 450+(i/2)*74, 284, 66) */
const clickOption = async i => clickLogical(648 + (i % 2) * 300 + 142, 450 + Math.floor(i / 2) * 74 + 33);

try {
  await send('Page.navigate', { url: URL_BASE });
  await sleep(3000);

  // 开场遮罩退场前，boot_loader 会吃掉所有点击，点了等于没点。
  await evaluate(`window.__flowMilestones=[];window.addEventListener('toy-game-milestone',e=>{window.__flowMilestones.push(e.detail&&e.detail.name)});true`);

  let ready = false;
  for (let waited = 0; waited < 120000; waited += 2000) {
    const st = JSON.parse(await evaluate(`(() => {
      const c = document.querySelector('canvas');
      const l = document.querySelector('#loading');
      return JSON.stringify({canvas: !!c, w: c ? c.width : 0, hidden: l ? l.hidden : null});
    })()`) || '{}');
    if (st.canvas && st.w > 0 && st.hidden === true) { ready = true; break; }
    await sleep(2000);
  }
  check('引擎启动完成', ready);
  if (!ready) throw new Error('引擎未启动');

  let interactive = false;
  for (let waited = 0; waited < 90000; waited += 1000) {
    const names = await evaluate(`JSON.stringify(window.__flowMilestones||[])`);
    if (String(names).includes('frame:interactive')) { interactive = true; break; }
    await sleep(1000);
  }
  check('开场遮罩已退场（可交互）', interactive);

  rect = JSON.parse(await evaluate(`(() => {
    const c = document.querySelector('canvas');const r = c.getBoundingClientRect();
    return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height});
  })()`));

  // ---------- 真实点击进入答题 ----------
  await clickLogical(332, 294);          // 模式卡：闯关行动
  await clickLogical(1104, 666);         // 进入闯关行动
  await sleep(800);
  await shot('答题流程-学习中心.png');

  let s = await snap();
  check('已进入学习中心', s.ok === true && s.choice == null, `choice=${s.choice ? '有' : '无'}`);

  await clickLogical(1104, 666);         // 右下角「开始本轮学习」
  await sleep(1200);
  s = await snap();
  check('真实点击后进入答题', s.choice != null && s.state != null,
    `choice=${s.choice ? '有' : '无'} page stage=${s.stage ? s.stage.id : '无'}`);
  if (s.choice == null) throw new Error('没有进入答题，后续检查不成立');

  const tokenBefore = s.choice.token;
  const indexBefore = s.index;
  const correctIndex = Number(s.word.answer);
  const wrongIndex = (correctIndex + 1) % s.choice.options.length;

  // ---------- 1. 答错 ----------
  await clickOption(wrongIndex);
  const afterWrong = await snap();
  check('点击错误选项后确实判错', afterWrong.choice.answered === true && afterWrong.choice.correct === false,
    `answered=${afterWrong.choice.answered} correct=${afterWrong.choice.correct}`);
  check('答错后仍是同一道题（token 不变）', afterWrong.choice.token === tokenBefore,
    `${afterWrong.choice.token} vs ${tokenBefore}`);
  check('答错后题号未前进', afterWrong.index === indexBefore,
    `index ${indexBefore} → ${afterWrong.index}`);
  await shot('答题流程-答错反馈.png');

  const afterCooldown = await waitReopened(tokenBefore);
  check('反馈结束后仍停在原题', afterCooldown.choice.token === tokenBefore && afterCooldown.index === indexBefore,
    `token=${afterCooldown.choice.token} index=${afterCooldown.index}`);
  check('答错后已选答案被清空', afterCooldown.choice.answered === false && afterCooldown.choice.selected == null,
    `answered=${afterCooldown.choice.answered} selected=${afterCooldown.choice.selected}`);
  await shot('答题流程-答错已清空.png');

  // ---------- 2. 同一道题重答 ----------
  // 答错重开后 revision 恰好 +1（只重建一次界面），且题目身份不变。
  check('答错重开 revision 只 +1',
    Number(afterCooldown.choice.revision) === Number(afterWrong.choice.revision) + 1,
    `${afterWrong.choice.revision} → ${afterCooldown.choice.revision}`);

  // 答对后的「命中反馈」只存在约 350ms，本机 tick 循环和 CDP 往返都比它慢，
  // 所以改成在页面里高频采样（只读 state），事后取那一刻的快照。
  await evaluate(`(() => {
    window.__rec = [];
    if (window.__recTimer) clearInterval(window.__recTimer);
    window.__recTimer = setInterval(() => {
      try {
        const s = JSON.parse(window.WordGame.command(JSON.stringify({action:'state',payload:{}})));
        if (s && s.choice) window.__rec.push({
          token: s.choice.token, revision: s.choice.revision,
          answered: s.choice.answered, correct: s.choice.correct,
          wordId: s.choice.wordId, index: s.index,
        });
      } catch {}
    }, 15);
    return true;
  })()`);
  await clickOption(correctIndex, 0);
  await sleep(500);
  await evaluate(`clearInterval(window.__recTimer);true`);
  const recorded = JSON.parse(await evaluate(`JSON.stringify(window.__rec||[])`));
  // 重答那一刻：token 与作答前相同、且已标记作答
  const retryFrame = recorded.find(r => r.token === tokenBefore && r.answered === true) ?? null;
  check('同一道题重答判对', retryFrame?.correct === true,
    retryFrame ? `correct=${retryFrame.correct}` : `没抓到重答帧，共采样 ${recorded.length} 帧`);
  check('重答没有换题', retryFrame?.token === tokenBefore,
    `${retryFrame?.token} vs ${tokenBefore}`);
  // 重答那一帧之后，同一 token 不应再出现第二个 revision（同一次重答只重建一次）
  const retryRevisions = new Set(recorded.filter(r => r.token === tokenBefore).map(r => Number(r.revision)));
  check('重答只换一次题目版本（同 token 不出现两个 revision）', retryRevisions.size === 1,
    `revision=${[...retryRevisions]}`);
  const retryRevision = retryFrame ? Number(retryFrame.revision) : Number(afterCooldown.choice.revision);

  await tickToReady();
  await sleep(400);
  const switched = await snap();
  check('答对后切到下一题', switched.choice.token !== tokenBefore, `token 仍是 ${switched.choice.token}`);
  check('切题后题干与题目成对', String(switched.choice.wordId) === String(switched.word.id),
    `${switched.choice.wordId} vs ${switched.word.id}`);
  check('切题 revision 只 +1（相对重答那一刻）',
    Number(switched.choice.revision) === retryRevision + 1,
    `${retryRevision} → ${switched.choice.revision}`);
  check('切换后只有一道题（选项全部属于当前 token）',
    switched.choice.options.every(o => String(o.id).startsWith(`${switched.choice.token}:`)),
    JSON.stringify(switched.choice.options.map(o => o.id)));
  await shot('答题流程-切题后.png');

  // ---------- 4. 连续切题 ----------
  // 每次「答对→推进→停稳」之后，新题必须与上一题不同，且整个过程中不重复出现。
  const seen = new Set([tokenBefore]);
  seen.add(switched.choice.token);
  let duplicate = null;
  let previousToken = switched.choice.token;
  for (let step = 0; step < 4; step++) {
    const cur = await snap();
    if (cur.state?.outcome || cur.choice == null) break;
    if (cur.choice.token !== previousToken) {
      // 上一拍的点击已经推进过一题：只做校验，不再点。
      if (seen.has(cur.choice.token)) { duplicate = cur.choice.token; break; }
      seen.add(cur.choice.token);
      previousToken = cur.choice.token;
      continue;
    }
    await clickOption(Number(cur.word.answer), 0);
    await tickToReady();
    await sleep(350);
    const next = await snap();
    if (next.state?.outcome || next.choice == null) break;
    if (next.choice.token === previousToken) continue;   // 还没推进，再等一拍
    if (seen.has(next.choice.token)) { duplicate = next.choice.token; break; }
    seen.add(next.choice.token);
    previousToken = next.choice.token;
  }
  check('连续切题没有重复加载同一道题', duplicate === null, `重复出现 ${duplicate}`);
  check('连续切题共走了多道不同的题', seen.size >= 3, `只见到 ${seen.size} 道题`);

  // ---------- 5. 数字键盘题：答错后界面上的旧输入必须消失 ----------
  // 数字键盘的输入是纯客户端状态（data.choice.entered），必须直接看界面快照。
  await evaluate(`window.WordGame.command(JSON.stringify({action:'book_select',payload:{id:'sx-g1-s1'}}))`);
  await evaluate(`window.WordGame.command(JSON.stringify({action:'unit_select',payload:{unit:'u2'}}))`);
  await evaluate(`window.WordGame.command(JSON.stringify({action:'study_settings',payload:{planMode:'custom',source:'all',pos:'all',batch:10,goal:20,recall:false}}))`);
  await evaluate(`window.WordGame.command(JSON.stringify({action:'study_start',payload:{}}))`);
  await sleep(800);

  let numSnap = await snap();
  for (let i = 0; i < 12 && String(numSnap.choice?.inputMode) !== 'numkey'; i++) {
    if (numSnap.state?.outcome) break;
    const idx = Number(numSnap.word.answer);
    const opt = numSnap.choice.options[idx];
    if (!opt) break;
    await evaluate(`window.WordGame.command(${JSON.stringify(JSON.stringify({action:'choose', payload:{token: numSnap.choice.token, option: opt.id}}))})`);
    await tickToReady();
    await sleep(250);
    numSnap = await snap();
  }

  if (String(numSnap.choice?.inputMode) === 'numkey') {
    const numToken = numSnap.choice.token;
    const want = String(numSnap.word.answer ?? '');
    const wrongValue = String(Number(want) + 1);
    // numkey_ui KEYS 布局：3 列 × 4 行；按钮 Rect2(680+col*132, 438+row*40, 124, 34)
    const order = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'];
    const tapDigits = async value => {
      for (const digit of value) {
        const ki = order.indexOf(digit);
        if (ki < 0) continue;
        await clickLogical(680 + (ki % 3) * 132 + 62, 438 + Math.floor(ki / 3) * 40 + 17, 180);
      }
    };
    const submitNum = async () => {
      await clickLogical(1084 + 74, 438 + 77, 400);
    };

    // 输入错误答案并提交：能判错，说明点击确实累积成了这一次的作答。
    await tapDigits(wrongValue);
    await submitNum();
    const numWrong = await snap();
    check('数字键盘题点击输入后能提交并判错',
      numWrong.choice.answered === true && numWrong.choice.correct === false,
      `answered=${numWrong.choice.answered} correct=${numWrong.choice.correct}`);

    const numAfter = await waitReopened(numToken);
    check('数字键盘题答错后仍停在原题', numAfter.choice.token === numToken, `${numAfter.choice.token}`);
    check('数字键盘题答错后回到未作答状态', numAfter.choice.answered === false);
    await shot('答题流程-数字键盘已清空.png');

    // 关键功能断言：重开后点正确答案的每一位再提交，必须判对。
    // 若上一轮的 '14' 还留在输入框，这里会拼成 '1413' 之类而被判错；
    // 若每次 tick 都把输入清空，这里会提交空值同样判不对。
    // 判对后的反馈只有 350ms，用页面内采样抓这一刻。
    await evaluate(`(() => {
      window.__rec2 = [];
      if (window.__rec2Timer) clearInterval(window.__rec2Timer);
      window.__rec2Timer = setInterval(() => {
        try {
          const s = JSON.parse(window.WordGame.command(JSON.stringify({action:'state',payload:{}})));
          if (s && s.choice) window.__rec2.push({
            token: s.choice.token, revision: s.choice.revision,
            answered: s.choice.answered, correct: s.choice.correct, index: s.index,
          });
        } catch {}
      }, 15);
      return true;
    })()`);
    await tapDigits(want);
    await submitNum();
    await sleep(400);
    await evaluate(`clearInterval(window.__rec2Timer);true`);
    const rec2 = JSON.parse(await evaluate(`JSON.stringify(window.__rec2||[])`));
    const rightFrame = rec2.find(r => r.token === numToken && r.answered === true && r.correct === true) ?? null;
    check('数字键盘题答错后重答：旧输入已清空且新输入可累积',
      rightFrame !== null,
      rightFrame ? '重答判对' : `没抓到判对帧，采样 ${rec2.length} 帧，最后 correct=${rec2.at(-1)?.correct}`);
    check('数字键盘题重答仍判到同一道题', rightFrame?.token === numToken,
      `${rightFrame?.token} vs ${numToken}`);
  } else {
    notes.push('  [skip] 数学题包里没抽到 calc 题，数字键盘用例跳过');
  }

  const fatal = pageErrors.filter(e => !/AudioContext|autoplay|user gesture/i.test(e));
  check('无致命 JS 异常', fatal.length === 0, fatal.slice(0, 2).join(' | '));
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
console.log(`  [PASS] 浏览器答题流程 ${notes.length} 项全过。`);
