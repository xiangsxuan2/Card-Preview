/**
 * Web 入口。仅负责装配 canvas / PAL / UI，并把测试钩子挂到 window。
 */
import { DESIGN_WIDTH } from './config.js';
import { createWebPal } from './platform/web.js';
import { createApp } from './ui/app.js';
                                           

const canvas = document.getElementById('game')                            ;
const boot = document.getElementById('boot');

function fail(message        )       {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#07100d';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f2e8d5';
  ctx.font = `${Math.round(w / 24)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('启动失败', w / 2, h / 2 - w / 20);
  ctx.fillStyle = '#e8b661';
  ctx.font = `${Math.round(w / 40)}px sans-serif`;
  ctx.fillText(message, w / 2, h / 2 + w / 20);
}

function bootGame()       {
  if (!canvas) throw new Error('找不到 #game canvas');
  const pal = createWebPal(window);
  let app                 = null;

  app = createApp(canvas, pal, () => {
    boot?.classList.add('hide');
    window.setTimeout(() => boot?.remove(), 260);
  });

  const api = {
    get screen() {
      return app ? app.debug().screen : 'home';
    },
    debug() {
      if (!app) throw new Error('app not ready');
      return app.debug();
    },
    /** 设计坐标 -> 视口 CSS 坐标，供 CDP 真实点击使用 */
    designToClient(x        , y        ) {
      const s = pal.getScreen();
      const scale = s.width / DESIGN_WIDTH;
      return { x: x * scale, y: y * scale };
    },
    stop() {
      app?.stop();
    },
  };
  (window                                         ).__WUCHAI__ = api;
}

try {
  bootGame();
} catch (err) {
  console.error(err);
  fail(err instanceof Error ? err.message : String(err));
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/main.ts