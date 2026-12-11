/**
 * 抖音小游戏入口。由 build.mjs 打包成 tt/game.js（单文件 CommonJS）。
 * 不依赖 window / document / HTML；上屏 canvas 只来自 tt.createCanvas()。
 */
import { createTtPal } from './platform/tt.js';
import { createApp } from './ui/app.js';

function drawFatal(message        )       {
  try {
    const g = globalThis                           ;
    const tt = g.tt;
    const canvas = tt.createCanvas();
    canvas.width = 750;
    canvas.height = 1334;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#07100d';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#f2e8d5';
    ctx.textAlign = 'center';
    ctx.font = '32px sans-serif';
    ctx.fillText('启动失败', 375, 620);
    ctx.fillStyle = '#e8b661';
    ctx.font = '22px sans-serif';
    ctx.fillText(String(message).slice(0, 80), 375, 680);
  } catch {
    // 无计可施时保持静默，避免二次异常
  }
}

function boot()       {
  const g = globalThis                           ;
  const tt = g.tt;
  if (!tt) throw new Error('未检测到 tt 运行环境');
  if (typeof tt.onError === 'function') {
    tt.onError((err                               ) => {
      console.error('[tt.onError]', err);
      drawFatal(typeof err === 'string' ? err : err?.message || '未知错误');
    });
  }
  const canvas = tt.createCanvas();
  const pal = createTtPal(tt);
  createApp(canvas, pal);
}

try {
  boot();
} catch (err) {
  console.error(err);
  drawFatal(err instanceof Error ? err.message : String(err));
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/main-tt.ts