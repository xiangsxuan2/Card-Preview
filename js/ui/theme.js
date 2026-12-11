/**
 * UI 主题：颜色、字体、绘制小工具。
 *
 * 全部视觉由代码程序化生成，零外部资源、零网络请求。
 * 本文件只做“笔刷”级别的事情，不持有任何游戏状态。
 */

/** 暗绿桌布 + 奶白卡面 + 金色强调。 */
export const COLORS = {
  /** 桌布 */
  feltTop: '#14402e',
  feltMid: '#0d2b1f',
  feltBottom: '#061410',
  feltGlow: 'rgba(80, 170, 120, 0.10)',
  feltLine: 'rgba(255, 255, 255, 0.022)',

  /** 金色强调 */
  gold: '#e9b55f',
  goldLight: '#f7dca2',
  goldDeep: '#a9772a',
  goldSoft: 'rgba(233, 181, 95, 0.34)',
  goldFaint: 'rgba(233, 181, 95, 0.16)',

  /** 卡面 */
  cream: '#f8f1e1',
  creamShade: '#e7dcc5',
  creamDeep: '#cdbb94',
  ink: '#1d2024',
  cardShadow: 'rgba(0, 0, 0, 0.38)',

  /** 花色 */
  red: '#c03c33',
  black: '#23272d',

  /** 面板 / 文字 */
  panel: 'rgba(5, 21, 15, 0.76)',
  panelSolid: '#0a2118',
  panelLight: 'rgba(255, 255, 255, 0.055)',
  panelEdge: 'rgba(233, 181, 95, 0.22)',
  text: '#f4ecd9',
  textDim: '#a9c0b0',
  textFaint: '#6f8979',
  chips: '#8ab7e8',
  mult: '#e5836b',
  danger: '#d9544a',
  dangerDeep: '#7d2a24',
  win: '#7fd6a0',
  slot: 'rgba(0, 0, 0, 0.22)',
  slotEdge: 'rgba(255, 255, 255, 0.09)',
  veil: 'rgba(3, 10, 7, 0.82)',
}         ;

/** 中文系统字体栈，禁止加载网络字体。 */
export const FONT_STACK =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", system-ui, -apple-system, "Segoe UI", sans-serif';

/** 数字用等宽，避免计分时跳动。 */
export const MONO_STACK =
  'ui-monospace, "SFMono-Regular", "Cascadia Mono", Menlo, Consolas, "Liberation Mono", monospace';

                                                           

export function font(size        , weight             = 500)         {
  return `${weight} ${Math.round(size)}px ${FONT_STACK}`;
}

export function monoFont(size        , weight             = 600)         {
  return `${weight} ${Math.round(size)}px ${MONO_STACK}`;
}

export function clamp(v        , min        , max        )         {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a        , b        , t        )         {
  return a + (b - a) * t;
}

export function easeOutCubic(t        )         {
  const p = clamp(t, 0, 1);
  return 1 - Math.pow(1 - p, 3);
}

/** 手写的圆角矩形路径（不依赖 ctx.roundRect，兼容小游戏宿主）。 */
export function roundRectPath(
  ctx                          ,
  x        ,
  y        ,
  w        ,
  h        ,
  r        ,
)       {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

export function fillRoundRect(
  ctx                          ,
  x        ,
  y        ,
  w        ,
  h        ,
  r        ,
  fill                         ,
)       {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function strokeRoundRect(
  ctx                          ,
  x        ,
  y        ,
  w        ,
  h        ,
  r        ,
  stroke        ,
  lineWidth = 1,
)       {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

                           
                
                      
                 
                          
                                
                 
                    
                         
  

/** 画一行文字；给了 maxWidth 就做省略号裁剪。 */
export function drawText(
  ctx                          ,
  value        ,
  x        ,
  y        ,
  opts              = {},
)       {
  const size = opts.size ?? 28;
  ctx.font = opts.mono ? monoFont(size, opts.weight ?? 600) : font(size, opts.weight ?? 500);
  ctx.fillStyle = opts.color ?? COLORS.text;
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = opts.baseline ?? 'middle';
  const text = opts.maxWidth ? fitText(ctx, value, opts.maxWidth) : value;
  ctx.fillText(text, x, y);
}

/** 超过宽度则逐字截断并加省略号。 */
export function fitText(ctx                          , value        , maxWidth        )         {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(value).width <= maxWidth) return value;
  const chars = Array.from(value);
  let out = '';
  for (const ch of chars) {
    const next = out + ch;
    if (ctx.measureText(next + '…').width > maxWidth) break;
    out = next;
  }
  return out.length > 0 ? out + '…' : '…';
}

/** 按最大宽度逐字换行，最多 maxLines 行，超出加省略号。 */
export function wrapText(
  ctx                          ,
  value        ,
  maxWidth        ,
  maxLines        ,
)           {
  const chars = Array.from(value);
  const lines           = [];
  let line = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '\n') {
      lines.push(line);
      line = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const next = line + ch;
    if (line.length > 0 && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = ch;
      if (lines.length >= maxLines) break;
    } else {
      line = next;
    }
  }
  if (lines.length < maxLines && line.length > 0) lines.push(line);
  const joined = lines.slice(0, maxLines);
  // 内容被截断时，最后一行补省略号
  const consumed = joined.join('').length;
  if (consumed < chars.filter((c) => c !== '\n').length && joined.length === maxLines) {
    const last = joined[maxLines - 1] ?? '';
    joined[maxLines - 1] = fitText(ctx, last + '…', maxWidth);
  }
  return joined;
}

/** 数值展示：整数原样，浮点最多一位。 */
export function num(value        )         {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function money(value        )         {
  return '$' + String(Math.round(value));
}

/** 面板底：半透明深绿 + 内高光 + 金边。 */
export function drawPanel(
  ctx                          ,
  x        ,
  y        ,
  w        ,
  h        ,
  radius        ,
  opts                                                                       = {},
)       {
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, opts.fill ?? 'rgba(16, 44, 32, 0.92)');
  grad.addColorStop(1, 'rgba(5, 19, 13, 0.94)');
  fillRoundRect(ctx, x, y, w, h, radius, grad);
  // 顶部高光
  const shine = ctx.createLinearGradient(x, y, x, y + Math.min(60, h * 0.6));
  shine.addColorStop(0, 'rgba(255, 255, 255, 0.07)');
  shine.addColorStop(1, 'rgba(255, 255, 255, 0)');
  fillRoundRect(ctx, x + 2, y + 2, w - 4, Math.min(60, h * 0.6), Math.max(0, radius - 2), shine);
  strokeRoundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, radius, opts.edge ?? COLORS.panelEdge, opts.lineWidth ?? 2);
  if (opts.glow) {
    strokeRoundRect(ctx, x + 3.5, y + 3.5, w - 7, h - 7, Math.max(0, radius - 3), COLORS.goldFaint, 1);
  }
}

/** 金色主按钮底。 */
export function drawGoldButton(
  ctx                          ,
  x        ,
  y        ,
  w        ,
  h        ,
  radius        ,
  dim = false,
)       {
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (dim) {
    grad.addColorStop(0, 'rgba(120, 104, 76, 0.55)');
    grad.addColorStop(1, 'rgba(70, 58, 40, 0.65)');
  } else {
    grad.addColorStop(0, COLORS.goldLight);
    grad.addColorStop(0.55, COLORS.gold);
    grad.addColorStop(1, COLORS.goldDeep);
  }
  fillRoundRect(ctx, x, y, w, h, radius, grad);
  strokeRoundRect(ctx, x + 1, y + 1, w - 2, h - 2, Math.max(0, radius - 1), 'rgba(60, 40, 12, 0.55)', 2);
  if (!dim) {
    const shine = ctx.createLinearGradient(x, y, x, y + h * 0.5);
    shine.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
    shine.addColorStop(1, 'rgba(255, 255, 255, 0)');
    fillRoundRect(ctx, x + 3, y + 3, w - 6, h * 0.5, Math.max(0, radius - 3), shine);
  }
}

/** 深色次按钮底。 */
export function drawGhostButton(
  ctx                          ,
  x        ,
  y        ,
  w        ,
  h        ,
  radius        ,
  active = false,
)       {
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, active ? 'rgba(48, 88, 66, 0.92)' : 'rgba(18, 45, 33, 0.92)');
  grad.addColorStop(1, active ? 'rgba(28, 62, 45, 0.95)' : 'rgba(9, 26, 19, 0.95)');
  fillRoundRect(ctx, x, y, w, h, radius, grad);
  strokeRoundRect(ctx, x + 1, y + 1, w - 2, h - 2, Math.max(0, radius - 1), active ? COLORS.goldSoft : COLORS.slotEdge, 2);
}

/** 小圆点 / 计数点。 */
export function drawPip(
  ctx                          ,
  cx        ,
  cy        ,
  radius        ,
  color        ,
  dim = false,
)       {
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = dim ? 'rgba(255, 255, 255, 0.12)' : color;
  ctx.fill();
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/ui/theme.ts