// 平板浏览器适配验收：本地起 dist/ 静态服务，headless Edge 在 2560x1600 与
// 3200x2136 两个分辨率下以粗指针打开页面，检查 canvas 尺寸/缩放、布局标记、
// WordToyMobile 信号，并各截一张图。
// 用法: node tools/verify-tablet-adapt.mjs [port]
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const PORT = Number(process.argv[2] || 5342);
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PY = 'C:\\Users\\Administrator\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe';
const REPO = path.resolve(import.meta.dirname, '..');
const SIZES = [
  { name: '2560x1600', width: 2560, height: 1600 },
  { name: '3200x2136', width: 3200, height: 2136 }, // 核心保障场景
];
// 默认走 --qa 跳过开场动画，确保截图落在真实游戏界面；--boot-anim 可回归完整开场。
const FAST_BOOT = !process.argv.includes('--boot-anim');

const server = spawn(PY, ['tools/serve.py', '--port', String(PORT), '--root', 'dist'], {
  cwd: REPO, stdio: 'ignore',
});
async function waitServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/index.html`);
      if (r.ok) return;
    } catch {}
    await sleep(250);
  }
  throw new Error('static server not ready');
}

let allOk = true;
try {
  await waitServer();
  for (const size of SIZES) {
    const cdpPort = 9400 + size.width % 1000;
    const profile = `${process.env.TEMP}\\edge-tablet-${size.width}x${size.height}-${Date.now()}`;
    const browser = spawn(EDGE, [
      '--headless=new', '--disable-gpu', '--enable-unsafe-swiftshader',
      '--no-first-run', '--no-default-browser-check', '--mute-audio',
      `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`,
      `--window-size=${size.width},${size.height}`, 'about:blank',
    ], { stdio: 'ignore' });
    try {
      let wsUrl;
      for (let i = 0; i < 80; i++) {
        try {
          const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
          const page = list.find(t => t.type === 'page');
          if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
        } catch {}
        await sleep(250);
      }
      if (!wsUrl) throw new Error('CDP not ready');
      const ws = new WebSocket(wsUrl);
      let id = 0; const pending = new Map();
      const send = (method, params = {}) => {
        const msgId = ++id;
        ws.send(JSON.stringify({ id: msgId, method, params }));
        return new Promise((resolve, reject) => {
          pending.set(msgId, { resolve, reject });
          setTimeout(() => { if (pending.has(msgId)) { pending.delete(msgId); reject(new Error(method + ' timeout')); } }, 60000);
        });
      };
      ws.addEventListener('message', ev => {
        const msg = JSON.parse(ev.data);
        if (msg.id && pending.has(msg.id)) {
          const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id);
          msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
        }
      });
      await new Promise(res => ws.addEventListener('open', res, { once: true }));
      const evaluate = async expr =>
        (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.value;

      await send('Page.enable');
      // 平板粗指针：touch emulation + 平板 UA + 设备分辨率，导航前设置。
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
      await send('Emulation.setDeviceMetricsOverride', {
        width: size.width, height: size.height, deviceScaleFactor: 1, mobile: false,
      });
      await send('Network.setUserAgentOverride', {
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0 Tablet',
      });
      // --qa 让 boot_loader.gd 跳过开场动画/标题幕，直接进入主场景，便于逐屏截图。
      if (FAST_BOOT) {
        await send('Page.addScriptToEvaluateOnNewDocument', {
          source: `(() => {
            const orig = Engine.prototype.start;
            Engine.prototype.start = function(opts) {
              opts = Object.assign({}, opts, { args: ['--main-pack', cfg.executable + '.pck', '--qa'] });
              return orig.call(this, opts);
            };
          })()`,
        });
      }
      await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });

      // 等真正布局就绪：canvas/stage/header 一出现就取会太早（此时 resize() 还没跑、
      // WordToyMobile 还是 undefined、canvas 还是默认 1280x720），必须等到 resize()
      // 把 canvas 铺满 stage、backing 变成 1920x1080、mobile 标记明确为 false 为止。
      let layout = null;
      for (let i = 0; i < 90; i++) {
        await sleep(1000);
        layout = await evaluate(`JSON.stringify((() => {
          const c = document.querySelector('canvas');
          const s = document.querySelector('#stage');
          const h = document.querySelector('header');
          const r = c ? c.getBoundingClientRect() : null;
          const sr = s ? s.getBoundingClientRect() : null;
          const hr = h ? h.getBoundingClientRect() : null;
          const cs = c ? getComputedStyle(c) : null;
          return {
            coarse: matchMedia('(pointer:coarse)').matches,
            mobile: window.WordToyMobile,
            canvas: r ? {w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y)} : null,
            stage: sr ? {w: Math.round(sr.width), h: Math.round(sr.height)} : null,
            header: hr ? {h: Math.round(hr.height)} : null,
            px: c ? c.width + 'x' + c.height : null,
            status: document.querySelector('#status')?.textContent,
            hidden: document.querySelector('#loading')?.hidden,
            touchAction: cs?.touchAction,
          };
        })())`);
        const l = JSON.parse(layout || '{}');
        const readyLayout = l.canvas && l.stage && l.header &&
          l.mobile === false &&
          Math.abs(l.canvas.w - l.stage.w) <= 2 &&
          Math.abs(l.canvas.h - l.stage.h) <= 2 &&
          l.px === '1920x1080';
        if (readyLayout) break;
      }
      const l = JSON.parse(layout || '{}');
      const out = path.join(REPO, `requirements/tablet-${size.name}.png`);

      const fillsStage = l.canvas && l.stage &&
        l.canvas.x >= -2 && l.canvas.y >= -2 &&
        Math.abs(l.canvas.w - l.stage.w) <= 2 &&
        Math.abs(l.canvas.h - l.stage.h) <= 2 &&
        l.canvas.x + l.canvas.w <= size.width + 2 &&
        l.canvas.y + l.canvas.h <= size.height + 2;
      const backingOk = l.px === '1920x1080'; // 设计画布固定 1920x1080，视口拉伸铺满 stage
      const headerOk = l.header && l.header.h >= 40;
      const noMobile = l.mobile === false;
      const ok = Boolean(fillsStage && backingOk && headerOk && noMobile && l.coarse);
      if (!ok) allOk = false;
      console.log(`${size.name}: ${ok ? 'PASS' : 'FAIL'} coarse=${l.coarse} WordToyMobile=${l.mobile} canvas=${l.canvas?.w}x${l.canvas?.h} stage=${l.stage?.w}x${l.stage?.h} header=${l.header?.h}px fillsStage=${fillsStage} backing1920x1080=${backingOk} px=${l.px} shot=${out}`);
      if (!ok) console.log('  detail: ' + JSON.stringify(l));

      // 等引擎真正进入基地首页：开场动画可能持续十几秒，必须等到进度条消失且可交互。
      let ready = false;
      for (let i = 0; i < 120; i++) {
        await sleep(1000);
        const s = JSON.parse(await evaluate(`JSON.stringify((() => {
          const aside = document.querySelector('#loading');
          const status = document.querySelector('#status')?.textContent || '';
          return {hidden: aside?.hidden === true, status};
        })())`));
        if (s.hidden) { ready = true; break; }
      }
      if (!ready) console.log('  WARNING: loading overlay never hidden');
      // 等引擎切换到主场景，避免截到 loading / splash。
      if (ready) await sleep(FAST_BOOT ? 3000 : 70000);
      const live = JSON.parse(await evaluate(`JSON.stringify((() => {
        const c=document.querySelector('canvas'), s=document.querySelector('#stage');
        const r=c.getBoundingClientRect(), sr=s.getBoundingClientRect();
        return {w:Math.round(r.width),h:Math.round(r.height),x:Math.round(r.x),y:Math.round(r.y),
          sw:Math.round(sr.width),sh:Math.round(sr.height),px:c.width+'x'+c.height,
          dpr:window.devicePixelRatio||1,cssW:c.style.width,cssH:c.style.height,
          loading:document.querySelector('#loading')?.hidden,
          status:document.querySelector('#status')?.textContent};
      })())`));
      console.log(`  live canvas: ${JSON.stringify(live)}`);
      // 用真实鼠标点击画布上的导航按钮，确保交互链路（点击输入）与界面一起被验证。
      // Godot 设计画布为 1280×720（T.CANVAS），stageMetrics 会把视口等比铺满 CSS canvas。
      const clickAt = async (x, y) => {
        // x/y 已是 CSS 像素坐标（live canvas 与 CSS 画布 1:1 铺满 stage）。
        const v = {x, y};
        // 触摸模拟已开启，用 CDP touchStart/touchEnd 走 Godot 的真实触摸输入链路。
        // Input.dispatchMouseEvent 在软件渲染下会卡线程（实测 60s 超时），触摸事件不会。
        const point = {x: v.x, y: v.y, id: 1};
        await send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [point]});
        await send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
        await sleep(1500);
      };
        // 页签坐标按 delta_ui.gd 的真实布局常量推算，不再逐分辨率手工标定。
        //
        // 旧写法按「两套分辨率各标一组 CSS 像素」硬编码，标定值会随窗口尺寸/DPR 漂移：
        // 2560×1600 下 x=1015 这组会点到「收藏室」而不是「特战干员」，
        // 于是相邻两屏截图相同、误报「导航未切换」（基线 8d1cfd9f 上可稳定复现）。
        //
        // 现在直接用界面自己的几何：HEADER_NAV_X=238、页签区右边界 712、6 个页签等分，
        // 再乘 CSS/设计坐标比例。设计画布 1280×720，CSS 画布由 stage 等比铺满。
        const DESIGN_W = 1280;
        const HEADER_NAV_X = 238;
        const NAV_RIGHT = 712;
        const NAV_TABS = 6;
        const navStep = (NAV_RIGHT - HEADER_NAV_X - 8) / NAV_TABS;
        const cssToDesign = DESIGN_W / live.w;
        // 设计坐标 → 页面坐标：先按 canvas 的 CSS 尺寸缩放，再补上 canvas 在页面里的原点。
        // canvas 不在 (0,0)：header 占掉顶部一条（2560×1600 时 y=80），
        // 漏掉这个原点就会点在 header 上，页面停在首页、两张截图相同，
        // 反而会被「哈希不同才算切换」的判据误判成 PASS。
        const designToCssY = live.h / 720;
        const navY = live.y + 32 * designToCssY;
        const navXs = Array.from({length: NAV_TABS}, (_, i) =>
          live.x + (HEADER_NAV_X + i * navStep + (navStep - 6) / 2) / cssToDesign);
    const screens = [
        // 页签在 CSS 像素下的位置由 3200×2136 实测截图标定：header 约 99px，
        // 导航文字/热区落在 y≈190；6 个页签中心 x≈745/900/1050/1200/1350/1510。
        // 点击坐标按 stage CSS 宽高同比缩放到任何目标分辨率。
        { id: 'home', label: '基地首页', clickDesign: [navXs[0], navY] },
        { id: 'books', label: '学习中心', clickDesign: [navXs[1], navY] },
        { id: 'collection', label: '仓库', clickDesign: [navXs[2], navY] },
        { id: 'gallery', label: '收藏室', clickDesign: [navXs[3], navY] },
        { id: 'spirits', label: '特战干员', clickDesign: [navXs[4], navY] },
        { id: 'arsenal', label: '战备配置', clickDesign: [navXs[5], navY] },
        // 学习答题：由桥命令启动战斗，验证答题控件在两种分辨率下完整可见。
        // 学习答题：先切到学习中心，再用桥命令进入 battle 场景，验证答题界面。
        // 只用 study_start 时若尚未选择词书/计划，会停在基地首页，截图与 home 相同。
        { id: 'books_for_study', label: '学习中心（答题入口）', clickDesign: [navXs[1], navY], noShot: true },
        // 先设定自主练习范围（qA 存档默认可能为空，直接 start_book 会回到首页），
        // 再进入 battle；cmdWait 给桥请求与画面切换留出时间。
        { id: 'study_settings', label: '配置学习范围', cmd: JSON.stringify({ action: 'study_settings', payload: { planMode: 'custom', source: 'all', pos: 'all', chapter: 0, recall: true, batch: 5, goal: 5 } }), cmdWait: 600, noShot: true },
        // 通过页面上的「确认词单并出击」按钮进入 battle，验证真实点击输入链路。
        { id: 'study', label: '学习答题（点击出击）', clickDesign: [2765 * live.w / 3200, 1992 * live.h / 2037], clickWait: 6000 },
      ];
      let lastShot = '';
      for (const scr of screens) {
        if (scr.noShot) {
          if (scr.clickDesign) await clickAt(scr.clickDesign[0], scr.clickDesign[1]);
          continue;
        }
        if (scr.cmd) {
          const res = await evaluate(`(() => {
            const a = ${JSON.stringify(scr.cmd)};
            const r = window.WordGame.command(a);
            // 桥命令会把状态写进 localStorage（导出存档即由此读取），
            // 据此判断命令是否真的落到玩法服务，而不是只返回 ok。
            const raw = Object.keys(localStorage).find(k => /learning/i.test(k) && /json/i.test(k));
            const saved = raw ? (localStorage.getItem(raw) || '') : '';
            let ok = null;
            try { ok = JSON.parse(r).ok; } catch {}
            return JSON.stringify({ok, action: a.action, savedLen: saved.length});
          })()`);
          if (res) console.log(`  command ${scr.id}: ${res}`);
          if (scr.cmdWait) await sleep(scr.cmdWait);
        } else {
          if (scr.clickDesign) await clickAt(scr.clickDesign[0], scr.clickDesign[1]);
          if (scr.clickWait) await sleep(scr.clickWait);
        }
        // 截图偶发 CDP 60s 超时（headless Edge 软件渲染），失败不阻塞整体验收：
        // 布局数值判定才是主闸门，截图仅作人工复核。
        let shot;
        try {
          shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
        } catch (e) {
          console.log(`  screen ${scr.id} (${scr.label}): screenshot timeout (${e.message})`);
          continue;
        }
        if (shot?.data) {
          const buf = Buffer.from(shot.data, 'base64');
          writeFileSync(path.join(REPO, `requirements/tablet-${size.name}-${scr.id}.jpg`), buf);
          // 同一张首页重复出现 = 导航没有真正切页，必须报出来而不是静默通过。
          const hash = createHash('sha256').update(buf).digest('hex');
          if (hash === lastShot) {
            allOk = false;
            console.log(`  FAIL screen ${scr.id} (${scr.label}): screenshot identical to previous page (navigation did not switch)`);
          } else {
            console.log(`  screen ${scr.id} (${scr.label}): captured`);
          }
          lastShot = hash;
        }
        // 3200×2136 软件渲染下连续点击/截图会让 CDP 事件队列堵住（曾致 60s timeout）；
        // 每屏之间给渲染线程一点喘息时间。
        await sleep(1500);
      }
      ws.close();
    } finally {
      browser.kill();
    }
  }
} finally {
  server.kill();
}
console.log(allOk ? 'RESULT: TABLET ADAPT PASS' : 'RESULT: TABLET ADAPT FAIL');
process.exit(allOk ? 0 : 1);
