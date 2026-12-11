/**
 * 渲染层：只负责“把状态画出来”，不改状态、不读平台 API。
 *
 * - 所有美术程序化生成：暗绿桌布、奶白卡面、金色强调。
 * - 静态背景、52 张牌面、小丑印章按需生成到离屏 canvas 并缓存。
 * - 没有离屏 canvas 的宿主（部分小游戏环境）自动退回直接绘制，功能不受影响。
 */
             
       
           
           
                
                  
            
                          
import { HAND_TABLE } from '../core/types.js';
import { isRed, rankLabel, suitSymbol } from '../core/cards.js';
import { INTEREST } from '../config.js';
                                                  
             
             
             
             
                
       
               
             
                     
import { CARD_LIFT } from './layout.js';
import {
  clamp,
  COLORS,
  drawGhostButton,
  drawGoldButton,
  drawPanel,
  drawPip,
  drawText,
  fillRoundRect,
  fitText,
  font,
  monoFont,
  money,
  num,
  strokeRoundRect,
  wrapText,
} from './theme.js';

// ---------------------------------------------------------------------------
// 视图数据结构（由 app.ts 组装）
// ---------------------------------------------------------------------------

                       
               
                
                                       
                     
                     
                                                  
                   
                 
                
                            
                  
                    
                     
                       
                        
                
                            
                   
                               
                           
                    
                          
                          
                     
                                              
                      
  

/** 一次计分的完整拆解，供预览与结算演出使用。 */
                              
                              
                    
                   
                    
                     
                    
                          
                
                
               
                
                           
                                        
                       
                                                                            
  

                           
                              
               
                
                    
                   
                
                              
                            
                               
                            
                            
                
  

/** 小丑卡底部的「本手是否生效」小条。 */
                                                                      

                        
                     
               
                                   
                        
                                 
                                
                    
                
               
                
                               
                           
                     
                                   
                              
                                                      
                            
                       
                        
                                 
                                  
                                                     
                                                             
                                     
                                      
                
                 
                 
                
                   
                      
           
                            
                
                         
                  
           
                          
              
                 
                 
                     
                                
                
                  
           
                                         
                                  
                          
                         
                      
  

                        
                     
                     
                    
                
                   
                              
                     
                  
                    
                  
                   
         
                 
                      
                       
                       
                  
                          
                       
                             
                     
           
                           
                   
                    
               
               
                      
  

                           
                        
                              
                            
                      
  

                          
                       
               
               
                  
                    
                             
                       
                           
                   
                     
                        
                    
                    
                
                    
                           
                   
                      
                                 
                                                                                  
                       
                    
                                   
                       
                                              
                      
                      
  

                             
                
                            
                
               
                   
                     
               
                 
               
                
                      
                     
                               
                        
                 
                      
                        
  

                        
                     
                
               
                
                          
                                  
                                              
                      
                     
                                     
                     
                   
                         
                                                 
                            
               
                       
                            
                        
                       
                      
                                         
                       
           
                                            
                            
                
                       
                                
                                                          
                                              
                      
                      
  

// ---------------------------------------------------------------------------
// 离屏画布
// ---------------------------------------------------------------------------

/** 平台提供的离屏表面工厂（pal.createSurface）；缺失时返回 null。 */
                                                                               

                      
                                                          
                                                         
  

/** 无 Pal 能力时的兜底：优先 OffscreenCanvas，其次 <canvas>；都没有返回 null（走直绘）。 */
function createFallbackSurface(w        , h        )                 {
  const width = Math.max(1, Math.ceil(w));
  const height = Math.max(1, Math.ceil(h));
  const g = globalThis                            ;
  try {
    if (typeof g.OffscreenCanvas === 'function') {
      return new g.OffscreenCanvas(width, height);
    }
    if (g.document && typeof g.document.createElement === 'function') {
      const canvas = g.document.createElement('canvas')           ;
      canvas.width = width;
      canvas.height = height;
      return canvas;
    }
  } catch {
    // 离屏不可用不应影响可玩性
  }
  return null;
}

export function formatInt(value        )         {
  const rounded = Math.round(value);
  const neg = rounded < 0;
  const digits = String(Math.abs(rounded));
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
    out += digits[i];
  }
  return neg ? '-' + out : out;
}

/**
 * 大数字缩写：< 10 万保持 formatInt 原样；10 万–1 亿用「万」；1 亿起用「亿」。
 * 10 万以下与 formatInt 输出完全一致，保证旧断言（31,250）不受影响。
 */
export function formatShort(value        )         {
  if (!Number.isFinite(value)) return formatInt(value);
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs < 100_000) return formatInt(value);
  if (abs < 1e8) {
    const scaled = abs / 1e4;
    const text = scaled >= 100 ? scaled.toFixed(0) : scaled.toFixed(1).replace(/\.0$/, '');
    return sign + text + '万';
  }
  const scaled = abs / 1e8;
  let text = scaled >= 100 ? scaled.toFixed(0) : scaled.toFixed(2);
  if (text.indexOf('.') >= 0) text = text.replace(/\.?0+$/, '');
  return sign + text + '亿';
}

/** 牌型表的展示顺序（从高到低）。 */
const HAND_ORDER                      = [
  'straightFlush',
  'four',
  'fullHouse',
  'flush',
  'straight',
  'three',
  'twoPair',
  'pair',
  'high',
];

function shortJoin(parts                   , max = 9)         {
  if (parts.length === 0) return '0';
  if (parts.length <= max) return parts.join(' + ');
  const head = parts.slice(0, 4);
  const tail = parts.slice(-2);
  return [...head, '…', ...tail].join(' + ');
}

/**
 * 从归因步骤生成点数表达式。
 * 只取前 limit+1 步，用于“逐项填入”的计分演出。
 */
export function chipsExpression(
  steps                      ,
  limit        ,
)                                  {
  const parts           = [];
  let value = 0;
  const end = Math.min(steps.length - 1, limit);
  for (let i = 0; i <= end; i++) {
    const step = steps[i];
    if (step.chips === undefined) continue;
    parts.push(formatInt(step.chips));
    value = step.chipsAfter;
  }
  return { expr: shortJoin(parts), value };
}

/**
 * 从归因步骤生成倍率表达式，保留 +倍率 / ×倍率 的先后关系。
 * ×倍率 会给左侧表达式加括号，保证读法与 score.ts 的左到右计算一致。
 */
export function multExpression(
  steps                      ,
  limit        ,
)                                  {
  let expr = '';
  let value = 0;
  const end = Math.min(steps.length - 1, limit);
  for (let i = 0; i <= end; i++) {
    const step = steps[i];
    if (step.mult !== undefined) {
      if (expr === '') expr = num(step.mult);
      else expr += ' + ' + num(step.mult);
      value = step.multAfter;
    }
    if (step.xmult !== undefined) {
      if (expr === '') expr = '1';
      expr = '(' + expr + ') × ' + num(step.xmult);
      value = step.multAfter;
    }
  }
  if (expr === '') expr = '0';
  return { expr, value };
}

// ---------------------------------------------------------------------------
// 渲染器
// ---------------------------------------------------------------------------

                        
                                                    
                                     
                                           
                                     
                                     
                                         
                         
  

export function createRenderer(
  ctx                          ,
  spec            ,
  scale        ,
  createExternalSurface                 ,
)           {
  let currentSpec = spec;
  let px = Math.max(0.4, scale);
  let background                 = null;
  const cardCache = new Map                        ();
  const jokerCache = new Map                        ();
  const CARD_RADIUS = 0.075;
  const PANEL_RADIUS = 18;

  /**
   * 离屏表面优先级：pal.createSurface（TT/Web 通用）→ OffscreenCanvas → <canvas> → null(直绘)。
   * 平台工厂可能抛错或返回坏对象，任何异常都降级，不影响可玩性。
   */
  function makeSurface(w        , h        )                 {
    const width = Math.max(1, Math.ceil(w));
    const height = Math.max(1, Math.ceil(h));
    if (createExternalSurface) {
      try {
        const surface = createExternalSurface(width, height);
        if (surface && typeof surface.getContext === 'function') {
          surface.width = width;
          surface.height = height;
          const probe = surface.getContext('2d');
          if (probe) return surface;
        }
      } catch {
        // 平台工厂异常：退回内置兜底
      }
    }
    return createFallbackSurface(width, height);
  }

  // -------------------------------------------------------------------------
  // 背景
  // -------------------------------------------------------------------------

  function paintFelt(g                          , w        , h        )       {
    const base = g.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, COLORS.feltTop);
    base.addColorStop(0.45, COLORS.feltMid);
    base.addColorStop(1, COLORS.feltBottom);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    const glow = g.createRadialGradient(w / 2, h * 0.36, 30, w / 2, h * 0.36, h * 0.66);
    glow.addColorStop(0, 'rgba(104, 200, 148, 0.17)');
    glow.addColorStop(0.55, 'rgba(60, 140, 100, 0.06)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);

    // 桌布纤维
    g.strokeStyle = COLORS.feltLine;
    g.lineWidth = 1;
    g.beginPath();
    for (let y = 0.5; y < h; y += 7) {
      g.moveTo(0, y);
      g.lineTo(w, y);
    }
    g.stroke();
    g.strokeStyle = 'rgba(0, 0, 0, 0.035)';
    g.beginPath();
    for (let x = 0.5; x < w; x += 9) {
      g.moveTo(x, 0);
      g.lineTo(x, h);
    }
    g.stroke();

    // 暗角
    const vignette = g.createRadialGradient(
      w / 2,
      h * 0.5,
      Math.min(w, h) * 0.28,
      w / 2,
      h * 0.5,
      Math.max(w, h) * 0.78,
    );
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(0.72, 'rgba(0, 0, 0, 0.18)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, 0.62)');
    g.fillStyle = vignette;
    g.fillRect(0, 0, w, h);

    // 金色细边
    strokeRoundRect(g, 12, 12, w - 24, h - 24, 26, 'rgba(233, 181, 95, 0.16)', 2);
    strokeRoundRect(g, 18, 18, w - 36, h - 36, 22, 'rgba(0, 0, 0, 0.25)', 1);

    // 四角装饰
    g.strokeStyle = 'rgba(233, 181, 95, 0.30)';
    g.lineWidth = 3;
    const arm = 34;
    const pad = 30;
    const corners                                          = [
      [pad, pad, 1, 1],
      [w - pad, pad, -1, 1],
      [pad, h - pad, 1, -1],
      [w - pad, h - pad, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      g.beginPath();
      g.moveTo(cx, cy + arm * sy);
      g.lineTo(cx, cy);
      g.lineTo(cx + arm * sx, cy);
      g.stroke();
    }
  }

  function ensureBackground()       {
    if (background) return;
    const surface = makeSurface(currentSpec.width * px, currentSpec.height * px);
    if (!surface) return;
    const g = surface.getContext('2d');
    if (!g) return;
    g.setTransform(px, 0, 0, px, 0, 0);
    g.clearRect(0, 0, currentSpec.width, currentSpec.height);
    paintFelt(g, currentSpec.width, currentSpec.height);
    background = surface;
  }

  function drawBackground()       {
    ensureBackground();
    if (background) {
      ctx.drawImage(
        background                                ,
        0,
        0,
        currentSpec.width,
        currentSpec.height,
      );
      return;
    }
    ctx.save();
    ctx.setTransform(px, 0, 0, px, 0, 0);
    paintFelt(ctx, currentSpec.width, currentSpec.height);
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 卡面
  // -------------------------------------------------------------------------

  function paintCard(g                          , card      , w        , h        )       {
    const radius = w * CARD_RADIUS;
    g.clearRect(0, 0, w, h);

    const body = g.createLinearGradient(0, 0, w * 0.5, h);
    body.addColorStop(0, '#fcf6e9');
    body.addColorStop(0.55, COLORS.cream);
    body.addColorStop(1, COLORS.creamShade);
    fillRoundRect(g, 0, 0, w, h, radius, body);

    const sheen = g.createLinearGradient(0, 0, w, h * 0.9);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.75)');
    sheen.addColorStop(0.35, 'rgba(255, 255, 255, 0)');
    fillRoundRect(g, 1, 1, w - 2, h * 0.6, radius, sheen);

    strokeRoundRect(g, 1, 1, w - 2, h - 2, radius, 'rgba(160, 138, 98, 0.55)', 2);
    strokeRoundRect(g, 3.5, 3.5, w - 7, h - 7, Math.max(0, radius - 2), 'rgba(255, 255, 255, 0.7)', 1.5);

    const color = isRed(card.suit) ? COLORS.red : COLORS.black;
    const glyph = suitSymbol(card.suit);
    const label = rankLabel(card.rank);

    // 中央：点数 + 花色，保证 52 张一眼分清
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.font = font(w * 0.30, 800);
    g.fillText(label, w * 0.5, h * 0.30);
    g.globalAlpha = 0.92;
    g.font = font(w * 0.27, 500);
    g.fillText(glyph, w * 0.5, h * 0.49);
    g.globalAlpha = 1;

    // 左上角
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillStyle = color;
    g.font = font(w * 0.19, 800);
    g.fillText(label, w * 0.085, h * 0.05);
    g.font = font(w * 0.17, 500);
    g.fillText(glyph, w * 0.085, h * 0.05 + w * 0.205);

    // 右下角（旋转 180°）
    g.save();
    g.translate(w * 0.915, h * 0.95);
    g.rotate(Math.PI);
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillStyle = color;
    g.font = font(w * 0.19, 800);
    g.fillText(label, 0, 0);
    g.font = font(w * 0.17, 500);
    g.fillText(glyph, 0, w * 0.205);
    g.restore();
  }

  function getCardSurface(card      , w        , h        )                 {
    const key = card.id + ':' + w + 'x' + h;
    const hit = cardCache.get(key);
    if (hit !== undefined) return hit;
    const surface = makeSurface(w * px, h * px);
    let out                 = null;
    if (surface) {
      const g = surface.getContext('2d');
      if (g) {
        g.setTransform(px, 0, 0, px, 0, 0);
        paintCard(g, card, w, h);
        out = surface;
      }
    }
    cardCache.set(key, out);
    return out;
  }

  function drawCardAt(card      , x        , y        , w        , h        , shadow = true)       {
    const radius = w * CARD_RADIUS;
    if (shadow) {
      ctx.save();
      ctx.globalAlpha = 0.32;
      fillRoundRect(ctx, x + 2, y + h * 0.035, w, h, radius, '#000000');
      ctx.restore();
    }
    const surface = getCardSurface(card, w, h);
    if (surface) {
      ctx.drawImage(surface                                , x, y, w, h);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    paintCard(ctx, card, w, h);
    ctx.restore();
  }

  function drawHandCard(
    card      ,
    rect      ,
    selected         ,
    scoring         ,
    resolving         ,
    active         ,
    coach         ,
    dim         ,
    chip               ,
  )       {
    const lift = (selected ? CARD_LIFT : 0) + (active ? 12 : 0);
    const y = rect.y - lift;
    const radius = rect.w * CARD_RADIUS;

    ctx.save();
    if (dim) ctx.globalAlpha = 0.42;
    if (active) {
      fillRoundRect(
        ctx,
        rect.x - 9,
        y - 9,
        rect.w + 18,
        rect.h + 18,
        radius + 9,
        'rgba(233, 181, 95, 0.20)',
      );
    }
    if (selected) {
      ctx.globalAlpha = 0.5;
      fillRoundRect(ctx, rect.x - 4, y - 4, rect.w + 8, rect.h + 8, radius + 4, 'rgba(233, 181, 95, 0.35)');
      ctx.globalAlpha = dim ? 0.42 : 1;
    }

    drawCardAt(card, rect.x, y, rect.w, rect.h);

    if (active) {
      strokeRoundRect(ctx, rect.x - 4, y - 4, rect.w + 8, rect.h + 8, radius + 4, COLORS.goldLight, 5);
    } else if (coach) {
      ctx.setLineDash([12, 9]);
      strokeRoundRect(ctx, rect.x - 3, y - 3, rect.w + 6, rect.h + 6, radius + 3, COLORS.goldLight, 4);
      ctx.setLineDash([]);
    } else if (selected) {
      strokeRoundRect(ctx, rect.x - 2, y - 2, rect.w + 4, rect.h + 4, radius + 2, COLORS.goldLight, 4);
    } else if (scoring && resolving) {
      strokeRoundRect(ctx, rect.x - 1, y - 1, rect.w + 2, rect.h + 2, radius + 1, COLORS.gold, 3);
    } else {
      strokeRoundRect(ctx, rect.x, y, rect.w, rect.h, radius, 'rgba(0, 0, 0, 0.22)', 1);
    }

    // 计分牌角标
    if (scoring) {
      const bx = rect.x + rect.w - 16;
      const by = y + 16;
      ctx.beginPath();
      ctx.arc(bx, by, 9, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.gold;
      ctx.fill();
    }

    // 计分牌筹码角标：预览时就能看到“这张牌值多少筹码”。
    if (chip !== null && chip > 0) {
      const bw = 66;
      const bh = 30;
      const bx = rect.x + rect.w / 2 - bw / 2;
      const by = y + rect.h - bh - 8;
      fillRoundRect(ctx, bx, by, bw, bh, bh / 2, 'rgba(5, 22, 32, 0.88)');
      strokeRoundRect(ctx, bx, by, bw, bh, bh / 2, 'rgba(138, 183, 232, 0.45)', 1);
      drawText(ctx, '+' + formatInt(chip), rect.x + rect.w / 2, by + bh / 2 + 1, {
        size: 18,
        weight: 800,
        color: COLORS.chips,
        align: 'center',
        mono: true,
      });
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 小丑
  // -------------------------------------------------------------------------

  function rarityColor(def          )         {
    if (def.rarity === 3) return COLORS.gold;
    if (def.rarity === 2) return '#cfdde6';
    return '#c0925f';
  }

  function paintJoker(
    g                          ,
    def          ,
    counter        ,
    w        ,
    h        ,
  )       {
    const radius = Math.min(w, h) * 0.12;
    g.clearRect(0, 0, w, h);
    const hue = def.hue;
    const body = g.createLinearGradient(0, 0, w * 0.4, h);
    body.addColorStop(0, `hsl(${hue}, 44%, 30%)`);
    body.addColorStop(0.55, `hsl(${hue}, 50%, 20%)`);
    body.addColorStop(1, `hsl(${hue}, 58%, 11%)`);
    fillRoundRect(g, 0, 0, w, h, radius, body);

    const shine = g.createLinearGradient(0, 0, 0, h * 0.5);
    shine.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    shine.addColorStop(1, 'rgba(255, 255, 255, 0)');
    fillRoundRect(g, 2, 2, w - 4, h * 0.5, Math.max(0, radius - 2), shine);

    const edge = rarityColor(def);
    strokeRoundRect(g, 1.5, 1.5, w - 3, h - 3, radius, edge, def.rarity === 3 ? 3.5 : 2.5);
    strokeRoundRect(g, 5, 5, w - 10, h - 10, Math.max(0, radius - 3), 'rgba(0, 0, 0, 0.28)', 1);

    // 印章
    const drawSeal = (sealX        , sealY        , sealR        )       => {
      const seal = g.createRadialGradient(
        sealX - sealR * 0.3,
        sealY - sealR * 0.4,
        sealR * 0.1,
        sealX,
        sealY,
        sealR,
      );
      seal.addColorStop(0, `hsl(${hue}, 88%, 62%)`);
      seal.addColorStop(0.65, `hsl(${hue}, 74%, 44%)`);
      seal.addColorStop(1, `hsl(${hue}, 70%, 26%)`);
      g.beginPath();
      g.arc(sealX, sealY, sealR, 0, Math.PI * 2);
      g.fillStyle = seal;
      g.fill();
      g.lineWidth = Math.max(1.5, sealR * 0.07);
      g.strokeStyle = 'rgba(255, 236, 196, 0.75)';
      g.stroke();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fdf3dd';
      g.font = font(sealR * 1.12, 800);
      g.fillText(def.glyph, sealX, sealY + sealR * 0.04);
    };

    const wide = w / h > 1.35;
    if (wide) {
      // 横长格（选小丑页）：左边印章，右边名称 + 文案
      const sealR = Math.min(h * 0.30, w * 0.18);
      const sealX = h * 0.5;
      const sealY = h * 0.5;
      drawSeal(sealX, sealY, sealR);

      const textX = h * 0.95;
      const textW = Math.max(40, w - textX - 14);
      const nameSize = Math.min(h * 0.17, w * 0.085);
      const textSize = Math.min(h * 0.105, w * 0.062);

      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = COLORS.text;
      g.font = font(nameSize, 800);
      g.fillText(fitText(g, def.name, textW), textX, h * 0.28);

      g.font = font(textSize, 500);
      g.fillStyle = 'rgba(244, 236, 217, 0.78)';
      const lines = wrapText(g, def.text, textW, 3);
      const lineH = textSize * 1.35;
      const startY = h * 0.5;
      for (let i = 0; i < lines.length; i++) {
        g.fillText(lines[i], textX, startY + i * lineH);
      }
    } else {
      // 竖长格（局内小丑槽）：印章在上，名称 + 文案在下
      const sealR = Math.min(w, h) * 0.2;
      drawSeal(w / 2, h * 0.30, sealR);

      const nameSize = Math.max(15, Math.min(w * 0.165, h * 0.115));
      const textSize = Math.max(13, Math.min(w * 0.125, h * 0.09));
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = COLORS.text;
      g.font = font(nameSize, 800);
      g.fillText(fitText(g, def.name, w * 0.9), w / 2, h * 0.56);

      g.font = font(textSize, 500);
      g.fillStyle = 'rgba(244, 236, 217, 0.78)';
      const lines = wrapText(g, def.text, w * 0.88, 2);
      const lineH = textSize * 1.3;
      const startY = h * 0.68;
      for (let i = 0; i < lines.length; i++) {
        g.fillText(lines[i], w / 2, startY + i * lineH);
      }
    }

    // 成长计数（横长格放右上角，竖长格放左上角，避免压字）
    if (counter > 0) {
      const bw = Math.max(34, w * 0.24);
      const bh = Math.max(20, h * 0.11);
      const bx = wide ? w - bw - 6 : 6;
      fillRoundRect(g, bx, 6, bw, bh, bh / 2, 'rgba(233, 181, 95, 0.92)');
      g.fillStyle = '#2a1c08';
      g.font = monoFont(Math.max(11, bh * 0.62), 700);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('+' + formatInt(counter), bx + bw / 2, 6 + bh / 2);
    }
  }

  function getJokerSurface(instance               , w        , h        )                 {
    const key = instance.def.id + ':' + w + 'x' + h + ':' + instance.counter;
    const hit = jokerCache.get(key);
    if (hit !== undefined) return hit;
    const surface = makeSurface(w * px, h * px);
    let out                 = null;
    if (surface) {
      const g = surface.getContext('2d');
      if (g) {
        g.setTransform(px, 0, 0, px, 0, 0);
        paintJoker(g, instance.def, instance.counter, w, h);
        out = surface;
      }
    }
    jokerCache.set(key, out);
    return out;
  }

  function drawJoker(instance               , rect      )       {
    ctx.save();
    ctx.globalAlpha = 0.3;
    fillRoundRect(ctx, rect.x + 1, rect.y + 5, rect.w, rect.h, Math.min(rect.w, rect.h) * 0.12, '#000');
    ctx.restore();
    const surface = getJokerSurface(instance, rect.w, rect.h);
    if (surface) {
      ctx.drawImage(surface                                , rect.x, rect.y, rect.w, rect.h);
      return;
    }
    ctx.save();
    ctx.translate(rect.x, rect.y);
    paintJoker(ctx, instance.def, instance.counter, rect.w, rect.h);
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 公共小件
  // -------------------------------------------------------------------------

  function drawPill(
    x        ,
    y        ,
    w        ,
    h        ,
    label        ,
    opts                                                   = {},
  )       {
    fillRoundRect(ctx, x, y, w, h, h / 2, opts.fill ?? 'rgba(233, 181, 95, 0.16)');
    strokeRoundRect(ctx, x, y, w, h, h / 2, COLORS.goldSoft, 1);
    drawText(ctx, label, x + w / 2, y + h / 2 + 1, {
      size: opts.size ?? h * 0.5,
      weight: 700,
      color: opts.color ?? COLORS.goldLight,
      align: 'center',
    });
  }

  function drawHint(text        , y        )       {
    if (!text) return;
    const size = 28;
    ctx.font = font(size, 700);
    const w = Math.min(currentSpec.width - 80, ctx.measureText(text).width + 72);
    const h = 68;
    const x = (currentSpec.width - w) / 2;
    ctx.save();
    ctx.globalAlpha = 0.96;
    fillRoundRect(ctx, x, y - h / 2, w, h, h / 2, 'rgba(6, 22, 16, 0.94)');
    strokeRoundRect(ctx, x, y - h / 2, w, h, h / 2, COLORS.goldSoft, 2);
    drawText(ctx, text, x + w / 2, y + 1, {
      size,
      weight: 700,
      color: COLORS.goldLight,
      align: 'center',
    });
    ctx.restore();
  }

  function drawProgressBar(x        , y        , w        , h        , ratio        )       {
    fillRoundRect(ctx, x, y, w, h, h / 2, 'rgba(0, 0, 0, 0.38)');
    const clamped = clamp(ratio, 0, 1);
    if (clamped > 0) {
      const grad = ctx.createLinearGradient(x, y, x + w, y);
      grad.addColorStop(0, COLORS.goldDeep);
      grad.addColorStop(0.5, COLORS.gold);
      grad.addColorStop(1, COLORS.goldLight);
      fillRoundRect(ctx, x, y, Math.max(h, w * clamped), h, h / 2, grad);
    }
    strokeRoundRect(ctx, x, y, w, h, h / 2, 'rgba(255, 255, 255, 0.10)', 1);
  }

  function drawChipsLine(cx        , cy        , chips        , mult        , total        , size        , showTotal         )       {
    const chipsStr = formatInt(chips);
    const multStr = '×' + formatInt(mult);
    const totalStr = '=' + formatInt(total);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = monoFont(size, 700);
    const gap = size * 0.42;
    const w1 = ctx.measureText(chipsStr).width;
    const w2 = ctx.measureText(multStr).width;
    const w3 = showTotal ? ctx.measureText(totalStr).width : 0;
    const totalW = w1 + gap + w2 + (showTotal ? gap + w3 : 0);
    let x = cx - totalW / 2;
    ctx.fillStyle = COLORS.chips;
    ctx.fillText(chipsStr, x, cy);
    x += w1 + gap;
    ctx.fillStyle = COLORS.mult;
    ctx.fillText(multStr, x, cy);
    if (showTotal) {
      x += w2 + gap;
      ctx.fillStyle = COLORS.goldLight;
      ctx.fillText(totalStr, x, cy);
    }
  }

  // -------------------------------------------------------------------------
  // 屏幕：主页
  // -------------------------------------------------------------------------

  function drawHome(view          )       {
    const { layout } = view;
    drawBackground();
    const c = layout.content;

    // 扇形装饰牌
    const fan                                                                                            = [
      { id: 'fan_1', suit: 'S', rank: 14, dx: -190, rot: -0.34 },
      { id: 'fan_2', suit: 'H', rank: 13, dx: -95, rot: -0.17 },
      { id: 'fan_3', suit: 'D', rank: 12, dx: 0, rot: 0 },
      { id: 'fan_4', suit: 'C', rank: 11, dx: 95, rot: 0.17 },
      { id: 'fan_5', suit: 'H', rank: 10, dx: 190, rot: 0.34 },
    ];
    const cw = 132;
    const ch = 180;
    const fanCx = c.x + c.w / 2;
    const fanCy = c.y + c.h * 0.32;

    // 整组一张柔和投影，避免单卡投影压暗相邻牌面
    const fanShadow = ctx.createRadialGradient(fanCx, fanCy + 90, 40, fanCx, fanCy + 90, c.w * 0.42);
    fanShadow.addColorStop(0, 'rgba(0, 0, 0, 0.38)');
    fanShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.fillStyle = fanShadow;
    ctx.fillRect(c.x, fanCy - 40, c.w, 280);
    ctx.restore();

    for (const item of fan) {
      ctx.save();
      ctx.translate(fanCx + item.dx * 0.92, fanCy + Math.abs(item.dx) * 0.12);
      ctx.rotate(item.rot);
      drawCardAt({ id: item.id, suit: item.suit, rank: item.rank }, -cw / 2, -ch / 2, cw, ch, false);
      ctx.restore();
    }

    // 标题
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font(104, 900);
    const titleGrad = ctx.createLinearGradient(0, layout.title.y, 0, layout.title.y + 120);
    titleGrad.addColorStop(0, '#fff6e2');
    titleGrad.addColorStop(0.6, COLORS.cream);
    titleGrad.addColorStop(1, '#d9c49b');
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = titleGrad;
    ctx.fillText(view.title, c.x + c.w / 2, layout.title.y + layout.title.h / 2);
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(233, 181, 95, 0.55)';
    ctx.strokeText(view.title, c.x + c.w / 2, layout.title.y + layout.title.h / 2);
    ctx.restore();

    drawText(ctx, view.subtitle, c.x + c.w / 2, layout.subtitle.y + 20, {
      size: 28,
      weight: 600,
      color: COLORS.gold,
      align: 'center',
      maxWidth: c.w,
    });

    // 历史最佳
    drawText(ctx, '历史最佳', c.x + c.w / 2 - 74, layout.best.y + layout.best.h / 2, {
      size: 22,
      weight: 500,
      color: COLORS.textFaint,
      align: 'right',
    });
    drawText(ctx, formatInt(view.bestScore), c.x + c.w / 2 + 18, layout.best.y + layout.best.h / 2, {
      size: 30,
      weight: 800,
      color: COLORS.goldLight,
      align: 'left',
      mono: true,
    });
    drawText(
      ctx,
      '已玩 ' + formatInt(view.runs) + ' 局 · 通关 ' + formatInt(view.wins) + ' 次' +
        (view.bestAnte > 0 ? ' · 最深 第 ' + String(view.bestAnte) + ' 轮' : ''),
      c.x + c.w / 2,
      layout.best.y + layout.best.h + 20,
      {
        size: 20,
        weight: 500,
        color: COLORS.textFaint,
        align: 'center',
        maxWidth: c.w,
      },
    );

    // 存档进度摘要
    if (view.hasSave && view.save) {
      const s = layout.summary;
      drawPanel(ctx, s.x, s.y, s.w, s.h, 20);
      const pad = 26;
      drawText(
        ctx,
        view.save.tutorial
          ? '教学局 · ' + view.save.blindLabel
          : '第 ' + String(view.save.ante) + ' 轮 · ' + view.save.blindLabel +
            (view.save.endless ? ' · 无尽' : ''),
        s.x + pad,
        s.y + 32,
        {
        size: 26,
        weight: 800,
        color: COLORS.goldLight,
        },
      );
      drawText(ctx, '累计 ' + formatInt(view.save.totalScore), s.x + s.w - pad, s.y + 32, {
        size: 24,
        weight: 700,
        color: COLORS.text,
        align: 'right',
        mono: true,
      });
      drawText(ctx, '金钱 ' + money(view.save.money), s.x + pad, s.y + 74, {
        size: 22,
        weight: 600,
        color: COLORS.textDim,
      });
      drawText(
        ctx,
        view.save.endless
          ? '已过 ' + String(view.save.blindsCleared) + ' 关'
          : '已过关卡 ' + String(view.save.blindsCleared) + ' / ' + String(view.save.blindTotal),
        s.x + s.w - pad,
        s.y + 74,
        {
          size: 22,
          weight: 600,
          color: COLORS.textDim,
          align: 'right',
        },
      );
    }

    if (view.hasSave) {
      drawGoldButton(ctx, layout.continue.x, layout.continue.y, layout.continue.w, layout.continue.h, 26);
      drawText(ctx, '继续', layout.continue.x + layout.continue.w / 2, layout.continue.y + layout.continue.h / 2 + 1, {
        size: 42,
        weight: 900,
        color: '#2a1c08',
        align: 'center',
      });
      drawGhostButton(ctx, layout.start.x, layout.start.y, layout.start.w, layout.start.h, 26);
      drawText(ctx, view.startLabel, layout.start.x + layout.start.w / 2, layout.start.y + layout.start.h / 2 + 1, {
        size: 34,
        weight: 800,
        color: COLORS.textDim,
        align: 'center',
      });
    } else {
      drawGoldButton(ctx, layout.start.x, layout.start.y, layout.start.w, layout.start.h, 30);
      drawText(ctx, view.startLabel, layout.start.x + layout.start.w / 2, layout.start.y + layout.start.h / 2 + 1, {
        size: 44,
        weight: 900,
        color: '#2a1c08',
        align: 'center',
      });
    }

    // 玩法
    drawGhostButton(ctx, layout.howto.x, layout.howto.y, layout.howto.w, layout.howto.h, 22);
    drawText(ctx, '玩法说明', layout.howto.x + layout.howto.w / 2, layout.howto.y + layout.howto.h / 2 + 1, {
      size: 30,
      weight: 700,
      color: COLORS.textDim,
      align: 'center',
    });

    // 新手辅助开关
    const assist = layout.assist;
    drawGhostButton(ctx, assist.x, assist.y, assist.w, assist.h, 22);
    drawText(ctx, view.assistOn ? '新手辅助：开' : '新手辅助：关', assist.x + assist.w / 2, assist.y + 36, {
      size: 26,
      weight: 800,
      color: view.assistOn ? COLORS.goldLight : COLORS.textDim,
      align: 'center',
    });
    drawText(
      ctx,
      view.assistOn ? '+1 出牌 · 目标 -20%' : '原难度：3 次出牌 · 目标不打折',
      assist.x + assist.w / 2,
      assist.y + 66,
      {
        size: 17,
        weight: 600,
        color: COLORS.textDim,
        align: 'center',
        maxWidth: assist.w - 20,
      },
    );
    if (view.hasSave) {
      drawText(ctx, '下一局生效', assist.x + assist.w / 2, assist.y + 88, {
        size: 14,
        weight: 500,
        color: COLORS.textFaint,
        align: 'center',
      });
    }

    drawText(
      ctx,
      'M1 · 4 轮 · 12 关 · 商店与关底 · v' + view.version,
      c.x + c.w / 2,
      layout.footer.y + 18,
      {
        size: 21,
        weight: 500,
        color: COLORS.textFaint,
        align: 'center',
        maxWidth: c.w,
      },
    );

    if (view.hint) drawHint(view.hint, layout.best.y + layout.best.h + 76);

    if (view.howtoOpen) drawHowto(view);
  }

  function drawHowto(view          )       {
    const panel = view.layout.howtoPanel;
    ctx.save();
    ctx.fillStyle = 'rgba(2, 8, 6, 0.72)';
    ctx.fillRect(0, 0, currentSpec.width, currentSpec.height);
    ctx.restore();

    fillRoundRect(ctx, panel.x, panel.y, panel.w, panel.h, 26, '#081d14');
    drawPanel(ctx, panel.x, panel.y, panel.w, panel.h, 26, { glow: true });

    const cx = panel.x + panel.w / 2;
    drawText(ctx, '玩法', cx, panel.y + 54, {
      size: 40,
      weight: 800,
      color: COLORS.goldLight,
      align: 'center',
    });
    drawText(ctx, '三步学会 · 只有明显更好时才有「推荐」', cx, panel.y + 94, {
      size: 22,
      weight: 500,
      color: COLORS.textDim,
      align: 'center',
    });

    const tabs                                = [
      [view.layout.howtoTab0, '规则', 0],
      [view.layout.howtoTab1, '牌型表', 1],
    ];
    for (const [rect, text, page] of tabs) {
      const active = view.howtoPage === page;
      fillRoundRect(ctx, rect.x, rect.y, rect.w, rect.h, rect.h / 2, active ? 'rgba(233, 181, 95, 0.18)' : 'rgba(0, 0, 0, 0.18)');
      strokeRoundRect(ctx, rect.x, rect.y, rect.w, rect.h, rect.h / 2, active ? COLORS.gold : 'rgba(255, 255, 255, 0.10)', active ? 2 : 1);
      drawText(ctx, text, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1, {
        size: 24,
        weight: 800,
        color: active ? COLORS.goldLight : COLORS.textDim,
        align: 'center',
      });
    }

    const body = view.layout.howtoBody;
    if (view.howtoPage === 1) {
      drawHandTable(body);
    } else {
      drawRulesPage(body);
    }

    const close = view.layout.howtoClose;
    drawGoldButton(ctx, close.x, close.y, close.w, close.h, 20);
    drawText(ctx, '知道了', close.x + close.w / 2, close.y + close.h / 2 + 1, {
      size: 28,
      weight: 800,
      color: '#2a1c08',
      align: 'center',
    });
  }

  function drawSectionTitle(text        , x        , y        )       {
    drawText(ctx, text, x, y, {
      size: 24,
      weight: 800,
      color: COLORS.gold,
    });
  }

  function drawRulesPage(body      )       {
    const left = body.x;
    const right = body.x + body.w;
    const y = body.y;

    drawSectionTitle('三步就会', left, y + 10);
    const steps = [
      '1）点 5 张牌 → 出牌；分数够「本关目标」就过关',
      '2）自己选：只有明显最优 / 能过关时，右上才出现「推荐」',
      '3）过关拿钱 → 商店买跟班 / 强化 → 打下一关',
    ];
    for (let i = 0; i < steps.length; i++) {
      drawText(ctx, steps[i], left, y + 58 + i * 42, {
        size: 22,
        weight: 600,
        color: COLORS.text,
        maxWidth: right - left,
      });
    }

    drawSectionTitle('一个例子', left, y + 214);
    drawText(ctx, '同花 = 83 点 × 8 倍率 = 664 分', left, y + 254, {
      size: 28,
      weight: 800,
      color: COLORS.goldLight,
      mono: true,
    });
    drawText(ctx, '「点」来自牌型和牌面，「倍率」来自牌型和跟班。', left, y + 292, {
      size: 19,
      weight: 500,
      color: COLORS.textDim,
      maxWidth: right - left,
    });
    drawText(ctx, '本关目标 300，这一手就直接过关。', left, y + 322, {
      size: 19,
      weight: 500,
      color: COLORS.textDim,
      maxWidth: right - left,
    });

    drawSectionTitle('记住一句', left, y + 376);
    drawText(ctx, '推荐只在你可能选错时才出现；平时怎么打由你决定。', left, y + 416, {
      size: 21,
      weight: 700,
      color: COLORS.text,
      maxWidth: right - left,
    });
    drawText(ctx, '这一关的关底会告诉你它改了什么、该怎么打。', left, y + 450, {
      size: 18,
      weight: 500,
      color: COLORS.textFaint,
      maxWidth: right - left,
    });
  }

  function drawHandTable(body      )       {
    const left = body.x;
    const right = body.x + body.w;
    drawText(ctx, '牌型表', left, body.y + 10, {
      size: 24,
      weight: 800,
      color: COLORS.gold,
    });
    drawText(ctx, '只有参与牌型的牌计分；A = 11，J/Q/K = 10。', left, body.y + 44, {
      size: 18,
      weight: 500,
      color: COLORS.textDim,
      maxWidth: body.w,
    });

    const col2 = right - 230;
    const col3 = right - 120;
    const headerY = body.y + 82;
    drawText(ctx, '牌型', left, headerY, { size: 18, weight: 700, color: COLORS.textFaint });
    drawText(ctx, '基础点数', col2, headerY, { size: 18, weight: 700, color: COLORS.textFaint, align: 'right' });
    drawText(ctx, '基础倍率', col3, headerY, { size: 18, weight: 700, color: COLORS.textFaint, align: 'right' });
    drawText(ctx, '每级成长', right, headerY, { size: 18, weight: 700, color: COLORS.textFaint, align: 'right' });

    const rowH = 38;
    for (let i = 0; i < HAND_ORDER.length; i++) {
      const meta = HAND_TABLE[HAND_ORDER[i]];
      const y = headerY + 32 + i * rowH;
      if (i % 2 === 0) {
        fillRoundRect(ctx, left - 8, y - 17, body.w + 16, rowH - 4, 12, 'rgba(255, 255, 255, 0.035)');
      }
      drawText(ctx, meta.label, left, y, {
        size: 21,
        weight: 700,
        color: i < 3 ? COLORS.goldLight : COLORS.text,
      });
      drawText(ctx, String(meta.baseChips), col2, y, { size: 20, weight: 700, color: COLORS.chips, align: 'right', mono: true });
      drawText(ctx, String(meta.baseMult), col3, y, { size: 20, weight: 700, color: COLORS.mult, align: 'right', mono: true });
      drawText(
        ctx,
        '+' + String(meta.chipsPerLevel) + ' / +' + String(meta.multPerLevel),
        right,
        y,
        { size: 20, weight: 600, color: COLORS.textDim, align: 'right', mono: true },
      );
    }
    drawText(ctx, '同花顺不可强化；牌型强化在商店购买。', left, body.y + body.h - 18, {
      size: 18,
      weight: 500,
      color: COLORS.textFaint,
    });
  }

  // -------------------------------------------------------------------------
  // 屏幕：选小丑
  // -------------------------------------------------------------------------

  function drawLoadout(view             )       {
    const { layout } = view;
    drawBackground();
    const c = layout.content;

    drawGhostButton(ctx, layout.back.x, layout.back.y, layout.back.w, layout.back.h, 18);
    drawText(ctx, '返回', layout.back.x + layout.back.w / 2, layout.back.y + layout.back.h / 2 + 1, {
      size: 26,
      weight: 700,
      color: COLORS.textDim,
      align: 'center',
    });

    drawText(ctx, '选 1–3 张跟班', layout.title.x, layout.title.y + 22, {
      size: 38,
      weight: 800,
      color: COLORS.text,
      maxWidth: layout.title.w,
    });
    drawText(ctx, '点击选择 / 取消，顺序决定生效顺序', c.x, layout.hint.y + 18, {
      size: 22,
      weight: 500,
      color: COLORS.textDim,
      maxWidth: c.w,
    });

    const picked = view.picked;
    for (let i = 0; i < layout.cells.length; i++) {
      const cell = layout.cells[i];
      const def = view.jokers[i];
      if (!def) continue;
      const order = picked.indexOf(def.id);
      const chosen = order >= 0;

      drawJoker({ def, counter: 0 }, cell);
      if (!chosen) {
        ctx.save();
        ctx.globalAlpha = 0.18;
        fillRoundRect(ctx, cell.x, cell.y, cell.w, cell.h, Math.min(cell.w, cell.h) * 0.12, '#04100b');
        ctx.restore();
      } else {
        strokeRoundRect(ctx, cell.x - 2, cell.y - 2, cell.w + 4, cell.h + 4, Math.min(cell.w, cell.h) * 0.12 + 2, COLORS.goldLight, 4);
        const bx = cell.x + 30;
        const by = cell.y + 30;
        ctx.beginPath();
        ctx.arc(bx, by, 26, 0, Math.PI * 2);
        ctx.fillStyle = COLORS.goldLight;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#2a1c08';
        ctx.stroke();
        drawText(ctx, String(order + 1), bx, by + 1, {
          size: 32,
          weight: 900,
          color: '#2a1c08',
          align: 'center',
          mono: true,
        });
      }
    }

    const count = picked.length;
    const dim = count === 0;
    drawGoldButton(ctx, layout.begin.x, layout.begin.y, layout.begin.w, layout.begin.h, 30, dim);
    drawText(
      ctx,
      dim ? '至少选 1 张跟班' : '开始关卡 · 已选 ' + count + ' / 3',
      layout.begin.x + layout.begin.w / 2,
      layout.begin.y + layout.begin.h / 2 + 1,
      {
        size: 36,
        weight: 900,
        color: dim ? 'rgba(40, 32, 18, 0.75)' : '#2a1c08',
        align: 'center',
        maxWidth: layout.begin.w - 30,
      },
    );

    if (view.hint) drawHint(view.hint, layout.grid.y + layout.grid.h * 0.5);
  }

  // -------------------------------------------------------------------------
  // 屏幕：局内
  // -------------------------------------------------------------------------

  function drawHud(hud      , v         )       {
    drawPanel(ctx, hud.x, hud.y, hud.w, hud.h, PANEL_RADIUS);

    const left = hud.x + 24;
    const right = hud.x + hud.w - 24;
    const rowY = hud.y + 22;
    const row2Y = hud.y + 52;
    const scoreY = hud.y + hud.h - 78;
    const barY = hud.y + hud.h - 48;
    const dotY = hud.y + hud.h - 18;
    const barW = hud.w - 48;

    // 第一行：关卡进度 + 盲注 + 金钱 / 利息
    const level = v.endless
      ? '第 ' + String(v.levelIndex) + ' 关 · 无尽'
      : '第 ' + String(v.levelIndex) + ' 关 / 共 ' + String(v.levelTotal) + ' 关';
    drawText(ctx, level, left, rowY, {
      size: 20,
      weight: 800,
      color: COLORS.gold,
      maxWidth: hud.w - 300,
    });
    ctx.font = font(20, 800);
    const levelW = Math.min(ctx.measureText(level).width, hud.w - 300);
    drawPill(left + levelW + 12, hud.y + 2, 92, 34, v.blind, { size: 20 });

    drawText(ctx, money(v.money), right, rowY, {
      size: 28,
      weight: 800,
      color: COLORS.goldLight,
      align: 'right',
      mono: true,
    });
    ctx.font = monoFont(28, 800);
    if (v.interest > 0) {
      drawText(
        ctx,
        '存钱 +' + String(v.interest),
        right - ctx.measureText(money(v.money)).width - 10,
        rowY + 2,
        {
          size: 17,
          weight: 700,
          color: COLORS.win,
          align: 'right',
        },
      );
    }

    // 第二行：小丑 / Boss + 本关目标
    if (v.bossName) {
      drawPill(left, hud.y + 36, 126, 32, '关底', {
        size: 19,
        fill: 'rgba(217, 84, 74, 0.22)',
        color: '#f0a39a',
      });
      drawText(
        ctx,
        v.bossName + '：' + (v.bossText ?? ''),
        left + 138,
        row2Y,
        {
          size: 19,
          weight: 700,
          color: '#f0b0a7',
          maxWidth: hud.w - 48 - 138 - 150,
        },
      );
      drawText(
        ctx,
        '跟班 ' + String(v.jokerCount) + '/5',
        left + levelW + 12 + 92 + 12,
        rowY + 2,
        {
          size: 17,
          weight: 500,
          color: COLORS.textFaint,
          maxWidth: 110,
        },
      );
    } else {
      drawText(ctx, '跟班 ' + String(v.jokerCount) + ' / 5', left, row2Y, {
        size: 19,
        weight: 500,
        color: COLORS.textFaint,
      });
    }
    drawText(ctx, '本关目标 ' + formatShort(v.target) + (v.assist ? ' · 辅助' : ''), right, row2Y, {
      size: 19,
      weight: 600,
      color: COLORS.textDim,
      align: 'right',
      mono: true,
    });

    // 分数 / 还差多少
    drawText(ctx, formatShort(v.score), left, scoreY, {
      size: 42,
      weight: 800,
      color: COLORS.text,
      mono: true,
    });
    ctx.font = monoFont(42, 800);
    const scoreW = ctx.measureText(formatShort(v.score)).width;
    drawText(ctx, '/ ' + formatShort(v.target), left + scoreW + 10, scoreY + 5, {
      size: 22,
      weight: 600,
      color: COLORS.textDim,
      mono: true,
    });

    const gap = Math.max(0, v.target - v.score);
    const gapText = gap > 0
      ? (v.lastHand ? '最后一手 · 还差 ' : '还差 ') + formatShort(gap)
      : '已过关';
    drawText(ctx, gapText, right, scoreY, {
      size: v.lastHand && gap > 0 ? 20 : 21,
      weight: 800,
      color: gap > 0 ? (v.lastHand ? COLORS.danger : COLORS.goldLight) : COLORS.win,
      align: 'right',
      maxWidth: 230,
    });

    drawProgressBar(left, barY, barW, 10, v.target > 0 ? v.score / v.target : 0);
    // 预计落点：选中牌后显示一个小菱形，告诉玩家“这一手会推到哪”。
    if (v.projected !== null && v.target > 0 && v.score < v.target) {
      const ratio = clamp(v.projected / v.target, 0, 1);
      const px = left + barW * ratio;
      ctx.beginPath();
      ctx.moveTo(px, barY - 7);
      ctx.lineTo(px + 6, barY + 5);
      ctx.lineTo(px - 6, barY + 5);
      ctx.closePath();
      ctx.fillStyle = ratio >= 1 ? COLORS.win : COLORS.goldLight;
      ctx.fill();
      ctx.strokeStyle = 'rgba(5, 19, 13, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 剩余次数
    drawText(ctx, '出牌', left, dotY, {
      size: 21,
      weight: 600,
      color: COLORS.textDim,
    });
    let pipX = left + 56;
    const handsTotal = Math.max(1, v.handsTotal);
    for (let i = 0; i < handsTotal; i++) {
      drawPip(ctx, pipX + i * 22, dotY, 7, COLORS.gold, i >= v.handsLeft);
    }
    pipX += handsTotal * 22 + 14;
    drawText(ctx, '弃牌', pipX, dotY, {
      size: 21,
      weight: 600,
      color: COLORS.textDim,
    });
    pipX += 56;
    for (let i = 0; i < v.discardsTotal; i++) {
      drawPip(ctx, pipX + i * 22, dotY, 7, COLORS.mult, i >= v.discardsLeft);
    }
    if (v.discardsTotal === 0) {
      drawText(ctx, '0', pipX, dotY, {
        size: 20,
        weight: 700,
        color: COLORS.textFaint,
        mono: true,
      });
    }
    // 右下角：本局种子。左侧「出牌 / 弃牌」点阵最多到 left+282，
    // 种子文本最宽 200 且右对齐到 right，750 宽设计下不会重叠。
    if (v.seed) {
      drawText(ctx, '本局种子 ' + v.seed, right, dotY, {
        size: 19,
        weight: 600,
        color: COLORS.textDim,
        align: 'right',
        mono: true,
        maxWidth: 200,
      });
    }
  }

  function drawJokers(
    layout            ,
    jokers                          ,
    drag                  ,
    activeIndex        ,
    live                      ,
  )       {
    for (let i = 0; i < layout.slots.length; i++) {
      const slot = layout.slots[i];
      const instance = jokers[i];
      if (!instance) {
        fillRoundRect(ctx, slot.x, slot.y, slot.w, slot.h, 16, 'rgba(0, 0, 0, 0.20)');
        strokeRoundRect(ctx, slot.x + 1, slot.y + 1, slot.w - 2, slot.h - 2, 16, 'rgba(255, 255, 255, 0.07)', 2);
        drawText(ctx, '+', slot.x + slot.w / 2, slot.y + slot.h / 2, {
          size: 34,
          weight: 500,
          color: 'rgba(255, 255, 255, 0.18)',
          align: 'center',
        });
        continue;
      }
      const isDragging = drag !== null && drag.from === i;
      if (isDragging) {
        fillRoundRect(ctx, slot.x, slot.y, slot.w, slot.h, 16, 'rgba(233, 181, 95, 0.10)');
        strokeRoundRect(ctx, slot.x, slot.y, slot.w, slot.h, 16, COLORS.goldSoft, 2);
        continue;
      }
      if (i === activeIndex) {
        fillRoundRect(
          ctx,
          slot.x - 7,
          slot.y - 7,
          slot.w + 14,
          slot.h + 14,
          22,
          'rgba(233, 181, 95, 0.16)',
        );
      }
      drawJoker(instance, slot);
      drawJokerLive(slot, live[i]);
      // 生效顺序：左上角小圆标。
      const badgeR = 15;
      const bx = slot.x + badgeR + 6;
      const by = slot.y + badgeR + 6;
      ctx.beginPath();
      ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(6, 22, 16, 0.88)';
      ctx.fill();
      ctx.strokeStyle = COLORS.goldSoft;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      drawText(ctx, String(i + 1), bx, by + 1, {
        size: 19,
        weight: 900,
        color: COLORS.goldLight,
        align: 'center',
        mono: true,
      });
      if (i === activeIndex) {
        strokeRoundRect(ctx, slot.x - 5, slot.y - 5, slot.w + 10, slot.h + 10, 20, COLORS.goldLight, 5);
      }
    }
  }

  /** 小丑卡底部的状态条：绿色 = 本手生效；灰色 = 为什么没生效；金色 = 成长/过关型。 */
  function drawJokerLive(slot      , live                       )       {
    if (!live) return;
    const h = 26;
    const w = slot.w - 10;
    const x = slot.x + 5;
    const y = slot.y + slot.h - h - 5;
    const fill =
      live.tone === 'on'
        ? 'rgba(74, 170, 112, 0.95)'
        : live.tone === 'info'
          ? 'rgba(233, 181, 95, 0.92)'
          : 'rgba(4, 14, 10, 0.80)';
    fillRoundRect(ctx, x, y, w, h, h / 2, fill);
    if (live.tone === 'off') {
      strokeRoundRect(ctx, x, y, w, h, h / 2, 'rgba(255, 255, 255, 0.16)', 1);
    }
    drawText(ctx, live.text, x + w / 2, y + h / 2 + 1, {
      size: 14,
      weight: 700,
      color: live.tone === 'off' ? COLORS.textDim : '#08140d',
      align: 'center',
      maxWidth: w - 10,
    });
  }

  function drawCenter(layout            , v          )       {
    const rect = layout.center;
    drawPanel(ctx, rect.x, rect.y, rect.w, rect.h, PANEL_RADIUS);

    if (!v.resolve && v.bossTip) {
      drawText(ctx, '应对：' + v.bossTip, rect.x + 14, rect.y + 18, {
        size: 15,
        weight: 700,
        color: '#f0b0a7',
        // 右上角槽位（推荐 / 托管）固定占 104×104，Boss 提示只占左侧，避免压字。
        maxWidth: Math.min(240, layout.recommend.x - rect.x - 16),
      });
    }

    const cx = rect.x + rect.w / 2;
    const resolve = v.resolve;
    const labelY = rect.y + rect.h * 0.2;
    const equationY = rect.y + rect.h * 0.44;
    const line1Y = rect.y + rect.h * 0.61;
    const line2Y = rect.y + rect.h * 0.72;
    const statusY = rect.y + rect.h * (resolve ? 0.82 : 0.88);

    if (resolve) {
      // 进度细线
      const ratio = resolve.steps.length > 0
        ? clamp((resolve.index + resolve.progress) / resolve.steps.length, 0, 1)
        : 1;
      fillRoundRect(ctx, rect.x + 16, rect.y + 10, rect.w - 32, 5, 2.5, 'rgba(0, 0, 0, 0.35)');
      fillRoundRect(ctx, rect.x + 16, rect.y + 10, Math.max(5, (rect.w - 32) * ratio), 5, 2.5, COLORS.gold);
    }

    const label = v.evalLabel || '选择手牌';
    drawText(ctx, label, cx, labelY, {
      size: v.previewOn && !resolve ? 23 : 32,
      weight: 800,
      color: v.previewOn || resolve ? COLORS.goldLight : COLORS.textDim,
      align: 'center',
      maxWidth: rect.w - 40,
    });

    if (resolve) {
      drawChipsLine(cx, equationY, v.chips, v.mult, v.total, 38, true);
      const limit = resolve.done
        ? resolve.steps.length - 1
        : Math.min(resolve.index, resolve.steps.length - 1);
      const chipsExpr = chipsExpression(resolve.steps, limit);
      const multExpr = multExpression(resolve.steps, limit);
      drawText(ctx, '点数 ' + chipsExpr.expr + ' = ' + formatInt(chipsExpr.value), cx, line1Y, {
        size: 17,
        weight: 600,
        color: COLORS.chips,
        align: 'center',
        maxWidth: rect.w - 44,
      });
      drawText(ctx, '倍率 ' + multExpr.expr + ' = ' + num(multExpr.value), cx, line2Y, {
        size: 17,
        weight: 600,
        color: COLORS.mult,
        align: 'center',
        maxWidth: rect.w - 44,
      });
    } else if (v.previewOn) {
      // 结论优先：大字只放本手总分，算式降级为一行小字。
      const bigSize = Math.round(Math.min(52, Math.max(36, rect.h * 0.34)));
      drawText(ctx, formatInt(v.total) + ' 分', cx, rect.y + rect.h * 0.46, {
        size: bigSize,
        weight: 900,
        color: COLORS.goldLight,
        align: 'center',
        mono: true,
      });
      drawText(
        ctx,
        '点数 ' + formatInt(v.chips) + ' × 倍率 ' + num(v.mult),
        cx,
        rect.y + rect.h * 0.7,
        {
          size: 17,
          weight: 600,
          color: COLORS.textDim,
          align: 'center',
          maxWidth: rect.w - 44,
          mono: true,
        },
      );
    } else if (v.recommend) {
      drawText(ctx, '推荐：' + v.recommend.label + ' · ' + formatInt(v.recommend.total) + ' 分', cx, equationY, {
        size: 28,
        weight: 800,
        color: COLORS.goldLight,
        align: 'center',
        maxWidth: rect.w - 60,
      });
      drawText(ctx, '点右上「推荐」一键选好', cx, line1Y, {
        size: 18,
        weight: 500,
        color: COLORS.textDim,
        align: 'center',
      });
    } else {
      drawText(ctx, '—  ×  —', cx, equationY, {
        size: 38,
        weight: 700,
        color: 'rgba(244, 236, 217, 0.22)',
        align: 'center',
        mono: true,
      });
      drawText(ctx, '点牌选择，最多 5 张', cx, line1Y, {
        size: 18,
        weight: 600,
        color: COLORS.textDim,
        align: 'center',
      });
      // 右上角槽位占位时（推荐 / 托管）不再画第三行说明，避免小屏文字钻到按钮下面。
      if (!v.coach && !v.autoplay) {
        drawText(ctx, '牌型越大，基础点数和倍率越高', cx, line2Y, {
          size: 18,
          weight: 500,
          color: COLORS.textFaint,
          align: 'center',
        });
      }
    }

    let status = '';
    let statusColor         = COLORS.textDim;
    if (resolve) {
      if (resolve.done) {
        const gap = Math.max(0, v.hud.target - v.hud.score);
        status = gap > 0
          ? '合计 ' + formatInt(v.total) + ' · 还差 ' + formatInt(gap)
          : '合计 ' + formatInt(v.total) + ' · 过关';
        statusColor = gap > 0 ? COLORS.goldLight : COLORS.win;
      } else if (resolve.current) {
        if (resolve.current.source === 'hand') {
          status = resolve.current.label +
            ' 基础：' + formatInt(resolve.current.chips ?? 0) +
            ' 点 × ' + num(resolve.current.mult ?? 0) + ' 倍率';
        } else if (resolve.current.source.startsWith('card:')) {
          status = resolve.current.label + ' 点数';
        } else {
          status = resolve.current.label;
        }
        statusColor = COLORS.text;
      } else {
        status = '计分中…';
      }
    } else if (v.previewOn) {
      const projected = v.projected ?? v.hud.score + v.total;
      const gap = Math.max(0, v.hud.target - projected);
      if (gap <= 0) {
        status = '目标 ' + formatInt(v.hud.target) + ' · 稳过';
        statusColor = COLORS.win;
      } else if (v.hud.handsLeft > 1) {
        status = '还差 ' + formatInt(gap) + ' · 还有 ' + String(v.hud.handsLeft) + ' 次出牌';
        statusColor = COLORS.goldLight;
      } else {
        status = '最后一手 · 还差 ' + formatInt(gap);
        statusColor = COLORS.danger;
      }
    } else {
      status =
        v.coach ??
        (v.recommend
          ? '点右上「推荐」，或自己选牌'
          : v.autoplay === 'active'
            ? '托管中 · 自动出牌'
            : v.autoplay === 'idle'
              ? '自己选牌，或点右上「托管」'
              : '先选 1–5 张牌');
      statusColor = v.coach ? COLORS.goldLight : COLORS.textDim;
    }

    drawText(ctx, status, cx, statusY, {
      size: resolve && !resolve.done ? 19 : v.previewOn ? 24 : 20,
      weight: 700,
      color: statusColor,
      align: 'center',
      maxWidth: rect.w - 60,
    });

    if (!resolve && v.recommend) {
      const pill = layout.recommend;
      fillRoundRect(ctx, pill.x, pill.y, pill.w, pill.h, 16, 'rgba(233, 181, 95, 0.14)');
      strokeRoundRect(ctx, pill.x, pill.y, pill.w, pill.h, 16, COLORS.goldSoft, 2);
      drawText(ctx, '推荐', pill.x + pill.w / 2, pill.y + 32, {
        size: 21,
        weight: 800,
        color: COLORS.goldLight,
        align: 'center',
      });
      drawText(ctx, formatInt(v.recommend.total), pill.x + pill.w / 2, pill.y + 58, {
        size: 18,
        weight: 700,
        color: COLORS.textDim,
        align: 'center',
        mono: true,
      });
      drawText(ctx, '点此选好', pill.x + pill.w / 2, pill.y + 82, {
        size: 14,
        weight: 500,
        color: COLORS.textFaint,
        align: 'center',
      });
    } else if (v.autoplay) {
      // 与「推荐」共用同一个 104×104 槽位：同一时刻只画一种。
      const pill = layout.recommend;
      const active = v.autoplay === 'active';
      fillRoundRect(
        ctx,
        pill.x,
        pill.y,
        pill.w,
        pill.h,
        16,
        active ? 'rgba(233, 181, 95, 0.26)' : 'rgba(233, 181, 95, 0.14)',
      );
      strokeRoundRect(ctx, pill.x, pill.y, pill.w, pill.h, 16, COLORS.goldSoft, 2);
      drawText(ctx, active ? '托管中' : '托管', pill.x + pill.w / 2, pill.y + 38, {
        size: active ? 20 : 23,
        weight: 800,
        color: COLORS.goldLight,
        align: 'center',
      });
      drawText(ctx, active ? '点击停止' : '打完本关', pill.x + pill.w / 2, pill.y + 70, {
        size: 15,
        weight: 600,
        color: active ? COLORS.gold : COLORS.textDim,
        align: 'center',
      });
    }

    if (resolve) {
      drawText(ctx, resolve.speed > 1 ? '再点跳过' : '点击加速', rect.x + rect.w - 24, rect.y + rect.h - 14, {
        size: 17,
        weight: 700,
        color: COLORS.gold,
        align: 'right',
      });
      drawText(ctx, Math.min(resolve.index + 1, resolve.steps.length) + '/' + resolve.steps.length, rect.x + 24, rect.y + rect.h - 14, {
        size: 17,
        weight: 600,
        color: COLORS.textFaint,
        align: 'left',
        mono: true,
      });
    }
  }

  function drawHand(layout            , v          )       {
    const activeId = v.resolve ? v.resolve.currentCardId : null;
    for (let i = 0; i < layout.cards.length; i++) {
      const card = v.hand[i];
      if (!card) continue;
      const rect = layout.cards[i];
      const selected = v.selectedIds.includes(card.id);
      const scoring = v.scoringIds.includes(card.id);
      const chip = v.breakdown ? v.breakdown.cardChipsById[card.id] ?? null : null;
      drawHandCard(
        card,
        rect,
        selected,
        scoring,
        v.resolve !== null,
        activeId === card.id,
        v.tutorialIds.includes(card.id),
        selected && !scoring,
        chip,
      );
    }
  }

  function drawBottom(layout            , v          )       {
    const canPlay = v.selectedIds.length > 0 && v.hud.handsLeft > 0 && !v.resolve;
    const canDiscard = v.selectedIds.length > 0 && v.hud.discardsLeft > 0 && !v.resolve;

    // 弃牌
    drawGhostButton(ctx, layout.discard.x, layout.discard.y, layout.discard.w, layout.discard.h, 24, canDiscard);
    drawText(ctx, '弃牌', layout.discard.x + layout.discard.w / 2, layout.discard.y + 44, {
      size: 32,
      weight: 800,
      color: canDiscard ? COLORS.mult : 'rgba(229, 131, 107, 0.42)',
      align: 'center',
    });
    drawText(ctx, '剩 ' + v.hud.discardsLeft, layout.discard.x + layout.discard.w / 2, layout.discard.y + 82, {
      size: 22,
      weight: 600,
      color: canDiscard ? COLORS.textDim : COLORS.textFaint,
      align: 'center',
      mono: true,
    });

    // 出牌
    drawGoldButton(ctx, layout.play.x, layout.play.y, layout.play.w, layout.play.h, 26, !canPlay);
    drawText(ctx, '出牌', layout.play.x + layout.play.w / 2, layout.play.y + 40, {
      size: 32,
      weight: 900,
      color: canPlay ? '#2a1c08' : 'rgba(238, 222, 190, 0.5)',
      align: 'center',
    });
    // 第二行直接给结果：这一手多少分；没选牌时才退回剩余次数。
    drawText(
      ctx,
      v.previewOn ? formatInt(v.total) + ' 分' : '剩 ' + String(v.hud.handsLeft) + ' 次',
      layout.play.x + layout.play.w / 2,
      layout.play.y + 82,
      {
      size: v.previewOn ? 24 : 21,
      weight: 700,
      color: canPlay ? 'rgba(42, 28, 8, 0.72)' : 'rgba(238, 222, 190, 0.36)',
      align: 'center',
      mono: true,
      },
    );

    // 排序
    drawGhostButton(ctx, layout.sortRank.x, layout.sortRank.y, layout.sortRank.w, layout.sortRank.h, 16);
    drawSortLabel(layout.sortRank, '点数');
    drawGhostButton(ctx, layout.sortSuit.x, layout.sortSuit.y, layout.sortSuit.w, layout.sortSuit.h, 16);
    drawSortLabel(layout.sortSuit, '花色');
  }

  function drawSortLabel(rect      , label        )       {
    const cx = rect.x + rect.w / 2;
    drawText(ctx, '排序', cx, rect.y + rect.h * 0.32, {
      size: 17,
      weight: 500,
      color: COLORS.textFaint,
      align: 'center',
    });
    drawText(ctx, label, cx, rect.y + rect.h * 0.63, {
      size: 27,
      weight: 700,
      color: COLORS.textDim,
      align: 'center',
    });
  }

  /** 当前正在生效的来源：在牌 / 跟班旁边浮出“+11 点”。 */
  function drawResolveFloat(layout            , v          )       {
    const resolve = v.resolve;
    const step = resolve ? resolve.current : null;
    if (!resolve || resolve.done || !step) return;

    let anchorX = layout.center.x + layout.center.w / 2;
    let anchorY = layout.center.y + 8;
    if (step.source.startsWith('card:')) {
      const id = step.source.slice('card:'.length);
      const index = v.hand.findIndex((card) => card.id === id);
      if (index >= 0 && layout.cards[index]) {
        const rect = layout.cards[index];
        anchorX = rect.x + rect.w / 2;
        anchorY = rect.y - 30 - (v.selectedIds.includes(id) ? CARD_LIFT : 0);
      }
    } else if (step.source.startsWith('joker:')) {
      const slot = layout.slots[resolve.currentJokerIndex];
      if (slot) {
        anchorX = slot.x + slot.w / 2;
        anchorY = slot.y - 10;
      }
    }

    let text = step.label;
    let color         = COLORS.goldLight;
    if (step.xmult !== undefined) {
      text = '×' + num(step.xmult) + ' 倍率';
      color = COLORS.mult;
    } else if (step.chips !== undefined) {
      text = '+' + formatInt(step.chips) + ' 点数';
      color = COLORS.chips;
    } else if (step.mult !== undefined) {
      text = '+' + num(step.mult) + ' 倍率';
      color = COLORS.mult;
    }

    const p = clamp(resolve.progress, 0, 1);
    const alpha = clamp(1 - Math.max(0, p - 0.55) / 0.45, 0, 1);
    if (alpha <= 0.02) return;
    const y = anchorY - 16 - p * 34;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = font(20, 800);
    const w = Math.min(layout.center.w - 20, ctx.measureText(text).width + 36);
    const h = 40;
    const x = anchorX - w / 2;
    fillRoundRect(ctx, x, y - h / 2, w, h, h / 2, 'rgba(4, 16, 11, 0.92)');
    strokeRoundRect(ctx, x, y - h / 2, w, h, h / 2, color, 2);
    drawText(ctx, text, anchorX, y + 1, {
      size: 20,
      weight: 800,
      color,
      align: 'center',
      maxWidth: w - 20,
      mono: true,
    });
    ctx.restore();
  }

  function drawGame(view          )       {
    const { layout } = view;
    drawBackground();
    drawHud(layout.hud, view.hud);
    drawJokers(
      layout,
      view.jokers,
      view.drag,
      view.resolve ? view.resolve.currentJokerIndex : -1,
      view.jokerLive,
    );
    drawCenter(layout, view);
    drawHand(layout, view);
    drawResolveFloat(layout, view);
    drawBottom(layout, view);

    if (view.drag) {
      const size = layout.slots[0];
      const w = size ? size.w : 120;
      const h = size ? size.h : 144;
      const instance = view.jokers[view.drag.from];
      if (instance) {
        ctx.save();
        ctx.globalAlpha = 0.94;
        drawJoker(instance, { x: view.drag.x - w / 2, y: view.drag.y - h / 2, w, h });
        ctx.restore();
      }
    }

    if (view.hint) drawHint(view.hint, layout.bottom.y - 56);
    // 预告卡必须最后画：盖住整屏，防止玩家以为背后的按钮还能点。
    drawBossPreview(view);
    // 首次出牌确认与预告互斥；这里再兜底画在最上层。
    drawPlayConfirm(view);
    // 跟班详情卡与预告 / 确认卡互斥；绘制顺序放在最后，确保遮罩盖住整屏。
    drawJokerInfo(view);
  }

  /** Boss 关前预告：整屏深色遮罩 + 居中面板 + 三行文案 + 金色主按钮。 */
  function drawBossPreview(view          )       {
    const preview = view.bossPreview;
    if (!preview) return;
    const { bossPreviewPanel: panel, bossPreviewBody: body, bossPreviewButton: button } =
      view.layout;

    ctx.save();
    ctx.fillStyle = COLORS.veil;
    ctx.fillRect(0, 0, currentSpec.width, currentSpec.height);
    ctx.restore();

    fillRoundRect(ctx, panel.x, panel.y, panel.w, panel.h, 28, '#081d14');
    drawPanel(ctx, panel.x, panel.y, panel.w, panel.h, 28, { glow: true });

    // 标题：关底预告 · 墙
    drawText(ctx, '关底预告 · ' + preview.name, body.x, body.y + 30, {
      size: 40,
      weight: 900,
      color: COLORS.goldLight,
      maxWidth: body.w,
    });
    fillRoundRect(
      ctx,
      body.x,
      body.y + 64,
      body.w,
      2,
      1,
      'rgba(233, 181, 95, 0.22)',
    );

    // 它会干什么（Boss 原始规则）
    drawText(ctx, '它会干什么', body.x, body.y + 102, {
      size: 20,
      weight: 700,
      color: COLORS.textFaint,
    });
    ctx.font = font(30, 700);
    const ruleLines = wrapText(ctx, preview.text, body.w, 2);
    for (let i = 0; i < ruleLines.length; i++) {
      drawText(ctx, ruleLines[i], body.x, body.y + 142 + i * 38, {
        size: 30,
        weight: 700,
        color: COLORS.text,
        maxWidth: body.w,
      });
    }

    // 你该怎么打（动态应对，复用中心左上的 bossTipOf 文案）
    drawText(ctx, '你该怎么打', body.x, body.y + 232, {
      size: 20,
      weight: 700,
      color: COLORS.gold,
    });
    ctx.font = font(30, 700);
    const tipLines = wrapText(ctx, preview.tip, body.w, 3);
    for (let i = 0; i < tipLines.length; i++) {
      drawText(ctx, tipLines[i], body.x, body.y + 272 + i * 38, {
        size: 30,
        weight: 700,
        color: COLORS.goldLight,
        maxWidth: body.w,
      });
    }

    // 补充一行小的：目标 / 出牌次数
    drawText(
      ctx,
      '目标 ' + formatInt(preview.target) + ' 分 · 你有 ' + String(preview.handsLeft) + ' 次出牌',
      body.x,
      body.y + body.h - 14,
      {
        size: 19,
        weight: 600,
        color: COLORS.textDim,
        maxWidth: body.w,
      },
    );

    drawGoldButton(ctx, button.x, button.y, button.w, button.h, 26);
    drawText(ctx, '知道了，开打', button.x + button.w / 2, button.y + button.h / 2 + 1, {
      size: 34,
      weight: 900,
      color: '#2a1c08',
      align: 'center',
      maxWidth: button.w - 32,
    });
  }

  /** 首次出牌确认：遮罩 + 居中面板 + 预览分标题 + 牌型小字 + 副文案 + 取消 / 打出。 */
  function drawPlayConfirm(view          )       {
    const confirm = view.playConfirm;
    if (!confirm) return;
    const {
      confirmPanel: panel,
      confirmPlay: playButton,
      confirmCancel: cancelButton,
    } = view.layout;
    const centerX = panel.x + panel.w / 2;
    const title = confirm.total !== null ? '打出 ' + formatInt(confirm.total) + ' 分？' : '打出这手？';

    ctx.save();
    ctx.fillStyle = COLORS.veil;
    ctx.fillRect(0, 0, currentSpec.width, currentSpec.height);
    ctx.restore();

    fillRoundRect(ctx, panel.x, panel.y, panel.w, panel.h, 28, '#081d14');
    drawPanel(ctx, panel.x, panel.y, panel.w, panel.h, 28, { glow: true });

    drawText(ctx, title, centerX, panel.y + 78, {
      size: 40,
      weight: 900,
      color: COLORS.goldLight,
      align: 'center',
      maxWidth: panel.w - 64,
    });
    drawText(ctx, confirm.label, centerX, panel.y + 132, {
      size: 28,
      weight: 700,
      color: COLORS.gold,
      align: 'center',
      maxWidth: panel.w - 64,
    });
    drawText(ctx, '确认后才会结算，点错可以取消', centerX, panel.y + 196, {
      size: 22,
      weight: 600,
      color: COLORS.textDim,
      align: 'center',
      maxWidth: panel.w - 64,
    });

    drawGhostButton(ctx, cancelButton.x, cancelButton.y, cancelButton.w, cancelButton.h, 26);
    drawText(ctx, '取消', cancelButton.x + cancelButton.w / 2, cancelButton.y + cancelButton.h / 2 + 1, {
      size: 32,
      weight: 800,
      color: COLORS.textDim,
      align: 'center',
      maxWidth: cancelButton.w - 24,
    });
    drawGoldButton(ctx, playButton.x, playButton.y, playButton.w, playButton.h, 26);
    drawText(ctx, '打出', playButton.x + playButton.w / 2, playButton.y + playButton.h / 2 + 1, {
      size: 34,
      weight: 900,
      color: '#2a1c08',
      align: 'center',
      maxWidth: playButton.w - 24,
    });
  }

  /**
   * 跟班详情：整屏遮罩 + 居中面板 + 大号程序化卡面（色相 / 印章 / 名称）
   * + 完整说明（最多 4 行）+ 本手状态（沿用绿 / 灰 / 金语义）+「知道了」。
   */
  function drawJokerInfo(view          )       {
    const info = view.jokerInfo;
    if (!info) return;
    const { jokerInfoPanel: panel, jokerInfoClose: button } = view.layout;

    ctx.save();
    ctx.fillStyle = COLORS.veil;
    ctx.fillRect(0, 0, currentSpec.width, currentSpec.height);
    ctx.restore();

    fillRoundRect(ctx, panel.x, panel.y, panel.w, panel.h, 28, '#081d14');
    drawPanel(ctx, panel.x, panel.y, panel.w, panel.h, 28, { glow: true });

    const centerX = panel.x + panel.w / 2;
    const innerPad = 32;
    const innerW = panel.w - innerPad * 2;

    // 标题：跟班名称。
    drawText(ctx, info.name, centerX, panel.y + 48, {
      size: 38,
      weight: 900,
      color: COLORS.goldLight,
      align: 'center',
      maxWidth: innerW,
    });

    // 大号卡面：复用跟班卡的颜色与印章语言，中间放印章、底部放名称。
    const cardH = Math.round(Math.min(229, panel.h * 0.37));
    const cardW = Math.round(cardH / 1.32);
    const card       = {
      x: Math.round(centerX - cardW / 2),
      y: panel.y + 72,
      w: cardW,
      h: cardH,
    };
    const radius = Math.min(card.w, card.h) * 0.12;
    ctx.save();
    ctx.globalAlpha = 0.3;
    fillRoundRect(ctx, card.x + 1, card.y + 5, card.w, card.h, radius, '#000');
    ctx.restore();
    const body = ctx.createLinearGradient(
      card.x,
      card.y,
      card.x + card.w * 0.4,
      card.y + card.h,
    );
    body.addColorStop(0, `hsl(${info.hue}, 44%, 30%)`);
    body.addColorStop(0.55, `hsl(${info.hue}, 50%, 20%)`);
    body.addColorStop(1, `hsl(${info.hue}, 58%, 11%)`);
    fillRoundRect(ctx, card.x, card.y, card.w, card.h, radius, body);
    const shine = ctx.createLinearGradient(card.x, card.y, card.x, card.y + card.h * 0.5);
    shine.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    shine.addColorStop(1, 'rgba(255, 255, 255, 0)');
    fillRoundRect(
      ctx,
      card.x + 2,
      card.y + 2,
      card.w - 4,
      card.h * 0.5,
      Math.max(0, radius - 2),
      shine,
    );
    strokeRoundRect(
      ctx,
      card.x + 1.5,
      card.y + 1.5,
      card.w - 3,
      card.h - 3,
      radius,
      'rgba(233, 181, 95, 0.75)',
      3,
    );

    const sealR = Math.min(card.w * 0.3, card.h * 0.22);
    const sealX = card.x + card.w / 2;
    const sealY = card.y + card.h * 0.4;
    const seal = ctx.createRadialGradient(
      sealX - sealR * 0.3,
      sealY - sealR * 0.4,
      sealR * 0.1,
      sealX,
      sealY,
      sealR,
    );
    seal.addColorStop(0, `hsl(${info.hue}, 88%, 62%)`);
    seal.addColorStop(0.65, `hsl(${info.hue}, 74%, 44%)`);
    seal.addColorStop(1, `hsl(${info.hue}, 70%, 26%)`);
    ctx.beginPath();
    ctx.arc(sealX, sealY, sealR, 0, Math.PI * 2);
    ctx.fillStyle = seal;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, sealR * 0.07);
    ctx.strokeStyle = 'rgba(255, 236, 196, 0.75)';
    ctx.stroke();
    drawText(ctx, info.glyph, sealX, sealY + sealR * 0.04, {
      size: sealR * 1.12,
      weight: 800,
      color: '#fdf3dd',
      align: 'center',
    });
    drawText(ctx, info.name, centerX, card.y + card.h * 0.76, {
      size: Math.max(18, Math.min(26, card.w * 0.16)),
      weight: 800,
      color: COLORS.text,
      align: 'center',
      maxWidth: card.w - 20,
    });

    // 完整说明：最多 4 行，320 宽也不溢出面板。
    const textSize = 25;
    ctx.font = font(textSize, 500);
    const lines = wrapText(ctx, info.text, innerW, 4);
    for (let i = 0; i < lines.length; i++) {
      drawText(ctx, lines[i], centerX, panel.y + 320 + i * 28, {
        size: textSize,
        weight: 500,
        color: 'rgba(244, 236, 217, 0.86)',
        align: 'center',
        maxWidth: innerW,
      });
    }

    // 本手状态 pill：绿 = 本手生效，灰 = 未生效 / 原因，金 = 成长 / 过关型。
    const liveFill =
      info.tone === 'on'
        ? 'rgba(74, 170, 112, 0.95)'
        : info.tone === 'info'
          ? 'rgba(233, 181, 95, 0.92)'
          : 'rgba(4, 14, 10, 0.80)';
    ctx.font = font(24, 700);
    const pillW = Math.min(innerW, ctx.measureText(info.liveText).width + 64);
    const pillH = 44;
    const pillX = centerX - pillW / 2;
    const pillY = panel.y + 426;
    fillRoundRect(ctx, pillX, pillY, pillW, pillH, pillH / 2, liveFill);
    if (info.tone === 'off') {
      strokeRoundRect(ctx, pillX, pillY, pillW, pillH, pillH / 2, 'rgba(255, 255, 255, 0.16)', 1);
    }
    drawText(ctx, info.liveText, centerX, pillY + pillH / 2 + 1, {
      size: 24,
      weight: 700,
      color: info.tone === 'off' ? COLORS.textDim : '#08140d',
      align: 'center',
      maxWidth: pillW - 24,
    });

    drawGoldButton(ctx, button.x, button.y, button.w, button.h, 26);
    drawText(ctx, '知道了', button.x + button.w / 2, button.y + button.h / 2 + 1, {
      size: 34,
      weight: 900,
      color: '#2a1c08',
      align: 'center',
      maxWidth: button.w - 32,
    });
  }

  // -------------------------------------------------------------------------
  // 屏幕：商店
  // -------------------------------------------------------------------------

  function drawOffer(view               , rect      )       {
    const radius = 18;
    const joker = view.kind === 'joker';
    const hue = view.hue ?? 165;
    const edge = view.recommended
      ? COLORS.gold
      : view.sold
      ? 'rgba(255, 255, 255, 0.10)'
      : joker
        ? view.rarity === 3
          ? COLORS.gold
          : view.rarity === 2
            ? '#cfdde6'
            : '#c0925f'
        : '#8ab7e8';

    const body = ctx.createLinearGradient(rect.x, rect.y, rect.x, rect.y + rect.h);
    if (joker) {
      body.addColorStop(0, `hsl(${hue}, 42%, 26%)`);
      body.addColorStop(0.6, `hsl(${hue}, 46%, 17%)`);
      body.addColorStop(1, `hsl(${hue}, 54%, 10%)`);
    } else {
      body.addColorStop(0, 'rgba(32, 62, 82, 0.96)');
      body.addColorStop(1, 'rgba(9, 24, 32, 0.98)');
    }
    fillRoundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius, body);
    const shine = ctx.createLinearGradient(rect.x, rect.y, rect.x, rect.y + rect.h * 0.5);
    shine.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    shine.addColorStop(1, 'rgba(255, 255, 255, 0)');
    fillRoundRect(ctx, rect.x + 2, rect.y + 2, rect.w - 4, rect.h * 0.45, radius - 2, shine);
    strokeRoundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, radius, edge, 2.5);

    const pad = 18;

    if (joker) {
      const sealR = Math.min(rect.w * 0.20, 46);
      const sealX = rect.x + rect.w / 2;
      const sealY = rect.y + 74;
      const seal = ctx.createRadialGradient(
        sealX - sealR * 0.3,
        sealY - sealR * 0.4,
        sealR * 0.1,
        sealX,
        sealY,
        sealR,
      );
      seal.addColorStop(0, `hsl(${hue}, 88%, 62%)`);
      seal.addColorStop(0.65, `hsl(${hue}, 74%, 44%)`);
      seal.addColorStop(1, `hsl(${hue}, 70%, 26%)`);
      ctx.beginPath();
      ctx.arc(sealX, sealY, sealR, 0, Math.PI * 2);
      ctx.fillStyle = seal;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255, 236, 196, 0.75)';
      ctx.stroke();
      drawText(ctx, view.glyph ?? '?', sealX, sealY + 2, {
        size: sealR * 1.1,
        weight: 800,
        color: '#fdf3dd',
        align: 'center',
      });

      drawText(ctx, view.title, rect.x + rect.w / 2, rect.y + 148, {
        size: Math.min(34, rect.w * 0.19),
        weight: 800,
        color: COLORS.text,
        align: 'center',
        maxWidth: rect.w - pad * 2,
      });
      drawPill(rect.x + rect.w / 2 - 55, rect.y + 170, 110, 30, view.subtitle, {
        size: 18,
        fill: 'rgba(0, 0, 0, 0.24)',
        color: edge,
      });

      ctx.save();
      ctx.font = font(20, 500);
      ctx.fillStyle = 'rgba(244, 236, 217, 0.82)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const lines = wrapText(ctx, view.text, rect.w - pad * 2, 4);
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], rect.x + rect.w / 2, rect.y + 214 + i * 26);
      }
      ctx.restore();
    } else {
      drawPill(rect.x + pad, rect.y + 20, 116, 32, view.recommended ? '推荐强化' : '牌型强化', {
        size: 18,
        fill: 'rgba(138, 183, 232, 0.16)',
        color: COLORS.chips,
      });
      drawText(ctx, view.title, rect.x + rect.w / 2, rect.y + 104, {
        size: Math.min(40, rect.w * 0.22),
        weight: 900,
        color: COLORS.text,
        align: 'center',
        maxWidth: rect.w - pad * 2,
      });
      // 等级提升仍是主信息，买后数值放在下一行；只改文案，不改任何数值。
      const levelGain = Math.max(0, (view.level ?? 1) - (view.currentLevel ?? 1));
      if (levelGain > 0) {
        drawText(ctx, '强化 +' + String(levelGain), rect.x + rect.w / 2, rect.y + 152, {
          size: 27,
          weight: 700,
          color: COLORS.chips,
          align: 'center',
          mono: true,
          maxWidth: rect.w - pad * 2,
        });
      }
      ctx.save();
      ctx.font = font(18, 500);
      ctx.fillStyle = COLORS.textDim;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = wrapText(ctx, view.text, rect.w - pad * 2, 2);
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], rect.x + rect.w / 2, rect.y + 190 + i * 24);
      }
      ctx.restore();
    }

    // 价格条
    const priceH = 52;
    const priceY = rect.y + rect.h - priceH - 12;
    fillRoundRect(ctx, rect.x + 12, priceY, rect.w - 24, priceH, priceH / 2, 'rgba(0, 0, 0, 0.34)');
    strokeRoundRect(
      ctx,
      rect.x + 12,
      priceY,
      rect.w - 24,
      priceH,
      priceH / 2,
      view.available ? COLORS.goldSoft : 'rgba(255, 255, 255, 0.10)',
      1,
    );
    drawText(
      ctx,
      view.sold ? '已售罄' : money(view.cost),
      rect.x + rect.w / 2,
      priceY + priceH / 2 + 1,
      {
        size: 30,
        weight: 900,
        color: view.sold
          ? COLORS.textFaint
          : !view.affordable
            ? '#f08d84'
            : COLORS.goldLight,
        align: 'center',
        mono: true,
      },
    );

    if (view.blockedReason && !view.sold) {
      drawText(ctx, view.blockedReason, rect.x + rect.w / 2, priceY - 18, {
        size: 18,
        weight: 700,
        color: '#f08d84',
        align: 'center',
        maxWidth: rect.w - 24,
      });
    }

    if (view.sold) {
      ctx.save();
      ctx.globalAlpha = 0.56;
      fillRoundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius, 'rgba(4, 12, 9, 0.86)');
      ctx.restore();
      ctx.save();
      ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
      ctx.rotate(-0.16);
      drawText(ctx, '已售罄', 0, 0, {
        size: Math.min(40, rect.w * 0.22),
        weight: 900,
        color: 'rgba(244, 236, 217, 0.80)',
        align: 'center',
      });
      ctx.restore();
    }
  }

  function drawEconomy(view          )       {
    const rect = view.layout.economy;
    if (rect.h < 108) return;
    const h = Math.min(278, rect.h);
    const y = rect.y + Math.max(0, (rect.h - h) * 0.35);
    drawPanel(ctx, rect.x, y, rect.w, h, 18);
    const left = rect.x + 24;
    const right = rect.x + rect.w - 24;
    // 利息延后：Ante 1 不写利息字样、不画“→ 下关利息”的空箭头；版式高度保持不变。
    const showInterest = view.ante >= 2;
    if (showInterest) {
      drawText(ctx, '存钱奖励 · 下一关', left, y + 30, {
        size: 22,
        weight: 800,
        color: COLORS.goldLight,
      });
      drawText(ctx, '每持有 ' + money(INTEREST.per) + ' 得 $1，最多 ' + money(INTEREST.max), left, y + 66, {
        size: 18,
        weight: 500,
        color: COLORS.textDim,
      });
    } else {
      drawText(ctx, '当前金钱', left, y + 30, {
        size: 22,
        weight: 800,
        color: COLORS.goldLight,
      });
    }

    const interest = Math.min(INTEREST.max, Math.floor(view.money / INTEREST.per));
    drawText(ctx, money(view.money), left, y + 116, {
      size: 36,
      weight: 900,
      color: COLORS.goldLight,
      mono: true,
    });
    if (showInterest) {
      drawText(ctx, '→ 下关存钱 +' + money(interest), left + 108, y + 118, {
        size: 24,
        weight: 800,
        color: interest > 0 ? COLORS.win : COLORS.textFaint,
      });
    }
    drawText(ctx, showInterest ? '留钱还是买跟班，这里是你每一关的取舍。' : '钱先留着，下一关再买跟班或强化。', left, y + 156, {
      size: 17,
      weight: 500,
      color: COLORS.textFaint,
      maxWidth: rect.w - 48,
    });

    if (view.next) {
      drawText(ctx, '下一关', left, y + 204, {
        size: 19,
        weight: 600,
        color: COLORS.textDim,
      });
      drawText(ctx, view.next.label + ' · 目标 ' + formatShort(view.next.target), right, y + 204, {
        size: 23,
        weight: 800,
        color: COLORS.text,
        align: 'right',
        maxWidth: rect.w * 0.62,
        mono: true,
      });
    }
    if (view.coach) {
      drawText(ctx, view.coach, left, y + h - 26, {
        size: 18,
        weight: 700,
        color: COLORS.gold,
        maxWidth: rect.w - 48,
      });
    }
  }

  function drawSettlement(view          )       {
    const settlement = view.settlement;
    if (!settlement) return;
    const panel = view.layout.settlementPanel;
    const before = settlement.moneyBefore;
    const after = settlement.moneyAfter;
    const reward = settlement.reward;

    ctx.save();
    ctx.fillStyle = 'rgba(2, 8, 6, 0.93)';
    ctx.fillRect(0, 0, currentSpec.width, currentSpec.height);
    ctx.restore();
    fillRoundRect(ctx, panel.x, panel.y, panel.w, panel.h, 28, '#081d14');
    drawPanel(ctx, panel.x, panel.y, panel.w, panel.h, 28, { glow: true });

    const cx = panel.x + panel.w / 2;
    const left = panel.x + 44;
    const right = panel.x + panel.w - 44;
    if (view.seed) {
      drawText(ctx, '本局种子 ' + view.seed, panel.x + panel.w - 40, panel.y + 22, {
        size: 18,
        weight: 600,
        color: COLORS.textDim,
        align: 'right',
        mono: true,
        maxWidth: 220,
      });
    }
    drawText(ctx, settlement.milestone ? '正式 12 关通关！' : settlement.blindLabel + ' 通过', cx, panel.y + 70, {
      size: 40,
      weight: 900,
      color: COLORS.goldLight,
      align: 'center',
    });
    drawText(ctx, money(before) + '  →  ' + money(after), cx, panel.y + 126, {
      size: 34,
      weight: 800,
      color: COLORS.text,
      align: 'center',
      mono: true,
    });
    // 结论后的小字：本关净增（不放“本关收入”字样，避免收起态提前泄露账本）。
    drawText(ctx, '+' + money(reward.total), cx, panel.y + 158, {
      size: 22,
      weight: 800,
      color: COLORS.win,
      align: 'center',
      mono: true,
    });

    // 收起态：一句人话提示；展开态：账本 + 合计 + 公式。
    if (!view.settlementDetail) {
      drawText(ctx, '钱是这几项加的，想看再点', cx, panel.y + 214, {
        size: 20,
        weight: 500,
        color: COLORS.textFaint,
        align: 'center',
        maxWidth: panel.w - 88,
      });
    } else {
      const rowY = panel.y + 188;
      const rowH = 44;
      const showInterest = view.ante >= 2;
      const rows                                   = [];
      // Ante 1 利息尚未解锁：把利息并进「基础奖励」，不出现利息字样，
      // 同时保证可见分项相加仍等于本关收入。
      rows.push(['基础奖励', showInterest ? reward.base : reward.base + reward.interest, false]);
      rows.push(['剩余出牌 ×' + String(settlement.handsLeft), reward.handsBonus, false]);
      if (showInterest) {
        rows.push([
          '存钱奖励  floor(' + money(before) + ' / ' + String(INTEREST.per) + ')',
          reward.interest,
          true,
        ]);
      }
      rows.push(['跟班加成', reward.jokerBonus, false]);
      for (let i = 0; i < rows.length; i++) {
        const [label, value, highlight] = rows[i];
        const y = rowY + i * rowH;
        drawText(ctx, label, left, y, {
          size: 24,
          weight: highlight ? 800 : 600,
          color: highlight ? COLORS.goldLight : COLORS.textDim,
          maxWidth: panel.w - 200,
        });
        drawText(ctx, (value > 0 ? '+' : '') + money(value), right, y, {
          size: highlight ? 26 : 24,
          weight: 800,
          color: value > 0 ? COLORS.win : COLORS.textFaint,
          align: 'right',
          mono: true,
        });
      }

      // 固定按 4 行预留，Ante1 少一行也不让分割线与总计上下跳。
      const totalY = rowY + 4 * rowH + 12;
      fillRoundRect(ctx, left, totalY - 24, panel.w - 88, 2, 1, 'rgba(255, 255, 255, 0.14)');
      drawText(ctx, '本关收入', left, totalY + 6, {
        size: 26,
        weight: 800,
        color: COLORS.text,
      });
      drawText(ctx, '+' + money(reward.total), right, totalY + 4, {
        size: 36,
        weight: 900,
        color: COLORS.goldLight,
        align: 'right',
        mono: true,
      });

      const rule = showInterest
        ? '每持有 ' + money(INTEREST.per) + ' 得 $1 存钱奖励，最多 ' + money(INTEREST.max) +
          '；按过关前的金钱结算，所以存钱基数是 ' + money(before) + '。'
        : '过关拿钱：关卡奖励 + 剩余出牌 + 跟班加成。';
      ctx.font = font(18, 500);
      const lines = wrapText(ctx, rule, panel.w - 88, 2);
      for (let i = 0; i < lines.length; i++) {
        drawText(ctx, lines[i], left, totalY + 48 + i * 24, {
          size: 18,
          weight: 500,
          color: COLORS.textDim,
          maxWidth: panel.w - 88,
        });
      }
    }

    // 次要按钮：整宽、与主按钮同宽域，位于主按钮上方且不重叠。
    const detail = view.layout.settlementDetail;
    drawGhostButton(ctx, detail.x, detail.y, detail.w, detail.h, 22, true);
    drawText(
      ctx,
      view.settlementDetail ? '收起明细' : '怎么算的？',
      detail.x + detail.w / 2,
      detail.y + detail.h / 2 + 1,
      {
        size: 28,
        weight: 800,
        color: COLORS.text,
        align: 'center',
        maxWidth: detail.w - 24,
      },
    );

    const button = view.layout.settlementButton;
    drawGoldButton(ctx, button.x, button.y, button.w, button.h, 26);
    drawText(ctx, '去商店', button.x + button.w / 2, button.y + button.h / 2 + 1, {
      size: 34,
      weight: 900,
      color: '#2a1c08',
      align: 'center',
    });
  }

  function drawShop(view          )       {
    const { layout } = view;
    drawBackground();

    // 顶部：金钱 + 进度
    drawPanel(ctx, layout.header.x, layout.header.y, layout.header.w, layout.header.h, PANEL_RADIUS);
    const left = layout.header.x + 24;
    const right = layout.header.x + layout.header.w - 24;
    drawText(ctx, '商店', left, layout.header.y + 32, {
      size: 38,
      weight: 900,
      color: COLORS.goldLight,
    });
    drawText(
      ctx,
      '第 ' + String(view.ante) + ' 轮 · ' + view.blind + '已过',
      left + 108,
      layout.header.y + 34,
      {
        size: 22,
        weight: 600,
        color: COLORS.textDim,
        maxWidth: layout.header.w - 260,
      },
    );
    drawText(ctx, money(view.money), right, layout.header.y + 34, {
      size: 40,
      weight: 900,
      color: COLORS.goldLight,
      align: 'right',
      mono: true,
    });
    drawText(ctx, '金钱', right - ctx.measureText(money(view.money)).width - 14, layout.header.y + 35, {
      size: 21,
      weight: 500,
      color: COLORS.textDim,
      align: 'right',
    });
    if (view.lastReward) {
      const r = view.lastReward;
      // Ante 1 利息尚未解锁：把利息并进「基础」，不出现利息字样且分项和仍等于总数。
      const baseShown = view.ante >= 2 ? r.base : r.base + r.interest;
      const rewardTail = view.ante >= 2
        ? ' · 出牌 ' + money(r.handsBonus) + ' · 存钱 ' + money(r.interest)
        : ' · 出牌 ' + money(r.handsBonus);
      drawText(
        ctx,
        '上一关奖励 +' + money(r.total) +
          '（基础 ' + money(baseShown) +
          ' · 跟班 ' + money(r.jokerBonus) +
          rewardTail + '）',
        left,
        layout.header.y + 84,
        {
          size: 19,
          weight: 500,
          color: COLORS.textFaint,
          maxWidth: layout.header.w - 48,
        },
      );
    } else {
      drawText(ctx, '买入跟班或强化牌型，再前往下一关。', left, layout.header.y + 84, {
        size: 19,
        weight: 500,
        color: COLORS.textFaint,
        maxWidth: layout.header.w - 48,
      });
    }

    for (let i = 0; i < layout.offers.length; i++) {
      const offer = view.offers[i];
      if (!offer) continue;
      drawOffer(offer, layout.offers[i]);
    }

    // 已拥有跟班：不开放出售时只展示，不写“点击出售”。
    drawText(ctx, view.showReroll ? '已拥有跟班 · 点击出售' : '已拥有跟班', layout.owned.x, layout.owned.y + 8, {
      size: 22,
      weight: 700,
      color: COLORS.textDim,
    });
    for (let i = 0; i < layout.slots.length; i++) {
      const slot = layout.slots[i];
      const joker = view.owned[i];
      if (!joker) {
        fillRoundRect(ctx, slot.x, slot.y, slot.w, slot.h, 14, 'rgba(0, 0, 0, 0.18)');
        strokeRoundRect(ctx, slot.x + 1, slot.y + 1, slot.w - 2, slot.h - 2, 14, 'rgba(255, 255, 255, 0.06)', 1);
        continue;
      }
      drawJoker(joker, slot);
      if (!view.showReroll) continue;
      const sell = Math.floor(joker.def.cost / 2);
      const badgeH = 38;
      fillRoundRect(
        ctx,
        slot.x + 4,
        slot.y + slot.h - badgeH - 4,
        slot.w - 8,
        badgeH,
        badgeH / 2,
        'rgba(6, 22, 16, 0.90)',
      );
      strokeRoundRect(
        ctx,
        slot.x + 4,
        slot.y + slot.h - badgeH - 4,
        slot.w - 8,
        badgeH,
        badgeH / 2,
        COLORS.goldSoft,
        1,
      );
      drawText(
        ctx,
        '售 ' + money(sell),
        slot.x + slot.w / 2,
        slot.y + slot.h - badgeH / 2 - 3,
        {
          size: 19,
          weight: 700,
          color: COLORS.goldLight,
          align: 'center',
          mono: true,
        },
      );
    }

    // 底部按钮：不开放重掷时「下一关」独占整行。
    if (view.showReroll) {
      drawGhostButton(ctx, layout.reroll.x, layout.reroll.y, layout.reroll.w, layout.reroll.h, 24, true);
      drawText(ctx, '重掷（' + money(view.rerollCost) + '）', layout.reroll.x + layout.reroll.w / 2, layout.reroll.y + layout.reroll.h / 2 + 1, {
        size: 32,
        weight: 800,
        color: COLORS.text,
        align: 'center',
        maxWidth: layout.reroll.w - 20,
      });
    }

    drawGoldButton(ctx, layout.next.x, layout.next.y, layout.next.w, layout.next.h, 24);
    drawText(ctx, '下一关', layout.next.x + layout.next.w / 2, layout.next.y + layout.next.h / 2 + 1, {
      size: 34,
      weight: 900,
      color: '#2a1c08',
      align: 'center',
      maxWidth: layout.next.w - 20,
    });

    drawEconomy(view);
    if (view.settlement) drawSettlement(view);
    // 结算层会盖住中部：托管结束时把结果提示挪到结算层之上、页头下方，保证看得见。
    if (view.hint) {
      drawHint(view.hint, view.settlement ? layout.header.y + layout.header.h + 30 : layout.owned.y - 36);
    }
  }

  // -------------------------------------------------------------------------
  // 屏幕：结算
  // -------------------------------------------------------------------------

  function drawResult(view            )       {
    const { layout } = view;
    drawBackground();

    ctx.save();
    ctx.fillStyle = 'rgba(2, 8, 6, 0.48)';
    ctx.fillRect(0, 0, currentSpec.width, currentSpec.height);
    ctx.restore();

    const panel = layout.panel;
    drawPanel(ctx, panel.x, panel.y, panel.w, panel.h, 30, { glow: true });

    const cx = panel.x + panel.w / 2;
    const left = panel.x + 40;
    const right = panel.x + panel.w - 40;

    const title = view.tutorial
      ? view.won
        ? '教学通关'
        : '教学失败'
      : view.won
        ? '通关'
        : view.endless
          ? '无尽止步'
          : '本局结束';
    drawText(ctx, title, cx, layout.verdict.y + 42, {
      size: 64,
      weight: 900,
      color: view.won ? COLORS.goldLight : COLORS.danger,
      align: 'center',
    });
    const verdictSub = view.tutorial && view.won
      ? '3 关全过 · 正式 12 关已解锁'
      : view.won
        ? '已通过第 ' + String(view.anteMax) + ' 轮关底'
        : view.loss
          ? (view.tutorial ? '教学局 · ' : '') +
            (view.baseCleared ? '正式 12 关已通过 · ' : '') +
            view.loss.blindLabel + ' · 打到 ' +
            formatShort(view.loss.score) + ' / ' + formatShort(view.loss.target) +
            '（差 ' + formatShort(view.loss.gap) + '）'
          : (view.baseCleared ? '正式 12 关已通过 · ' : '') +
            '在第 ' + String(view.ante) + ' 轮止步';
    drawText(ctx, verdictSub, cx, layout.verdict.y + 92, {
      size: view.loss ? 23 : 26,
      weight: 500,
      color: view.loss ? COLORS.danger : COLORS.textDim,
      align: 'center',
      maxWidth: panel.w - 80,
    });
    // 面板右上角：本局种子。位于标题（verdict.y + 42）上方，不压标题。
    if (view.seed) {
      drawText(ctx, '本局种子 ' + view.seed, panel.x + panel.w - 40, panel.y + 26, {
        size: 18,
        weight: 600,
        color: COLORS.textDim,
        align: 'right',
        mono: true,
        maxWidth: 220,
      });
    }

    // 轮次 / 教学进度
    drawText(
      ctx,
      view.tutorial ? '教学进度' : view.won ? '轮次进度' : '止步轮次',
      left,
      layout.ante.y + layout.ante.h / 2,
      {
        size: 23,
        weight: 600,
        color: COLORS.textFaint,
      },
    );
    drawText(
      ctx,
      view.tutorial
        ? String(view.blindsCleared) + ' / ' + String(view.anteMax * 3)
        : view.won
          ? String(view.ante) + ' / ' + String(view.anteMax)
          : String(view.ante),
      right,
      layout.ante.y + layout.ante.h / 2,
      {
      size: 27,
      weight: 800,
      color: COLORS.goldLight,
      align: 'right',
      mono: true,
      },
    );

    // 累计得分
    drawText(ctx, '累计得分', cx, layout.score.y + 16, {
      size: 23,
      weight: 600,
      color: COLORS.textFaint,
      align: 'center',
    });
    drawText(ctx, formatShort(view.totalScore), cx, layout.score.y + 66, {
      size: 66,
      weight: 900,
      color: view.won ? COLORS.goldLight : COLORS.text,
      align: 'center',
      mono: true,
    });

    drawText(ctx, '已过关卡', left, layout.blinds.y + layout.blinds.h / 2, {
      size: 23,
      weight: 500,
      color: COLORS.textFaint,
    });
    drawText(
      ctx,
      String(view.blindsCleared) + ' 关 · 出牌 ' + String(view.handsPlayed) + ' 次',
      right,
      layout.blinds.y + layout.blinds.h / 2,
      {
        size: 24,
        weight: 700,
        color: COLORS.text,
        align: 'right',
        mono: true,
      },
    );

    drawText(ctx, '最佳单次牌型', left, layout.best.y + layout.best.h / 2, {
      size: 23,
      weight: 500,
      color: COLORS.textFaint,
    });
    drawText(
      ctx,
      view.bestLabel + (view.bestTotal > 0 ? ' · ' + formatInt(view.bestTotal) : ''),
      right,
      layout.best.y + layout.best.h / 2,
      {
        size: 24,
        weight: 700,
        color: COLORS.text,
        align: 'right',
        maxWidth: panel.w * 0.6,
      },
    );

    drawText(ctx, '金钱', left, layout.money.y + layout.money.h / 2, {
      size: 23,
      weight: 500,
      color: COLORS.textFaint,
    });
    drawText(ctx, money(view.money), right, layout.money.y + layout.money.h / 2, {
      size: 25,
      weight: 700,
      color: COLORS.gold,
      align: 'right',
      mono: true,
    });

    drawText(ctx, '历史最佳', left, layout.bestScore.y + layout.bestScore.h / 2, {
      size: 23,
      weight: 500,
      color: COLORS.textFaint,
    });
    drawText(
      ctx,
      formatInt(view.bestScore) +
        (view.bestAnte > 0 ? ' · 最深 第 ' + String(view.bestAnte) + ' 轮' : ''),
      right,
      layout.bestScore.y + layout.bestScore.h / 2,
      {
        size: 24,
        weight: 800,
        color: COLORS.goldLight,
        align: 'right',
        mono: true,
        maxWidth: right - left,
      },
    );

    drawGoldButton(ctx, layout.restart.x, layout.restart.y, layout.restart.w, layout.restart.h, 30);
    if (view.tutorial && view.won) {
      drawText(ctx, '开始正式局', cx, layout.restart.y + 46, {
        size: 38,
        weight: 900,
        color: '#2a1c08',
        align: 'center',
      });
      drawText(ctx, '12 关 · 记录战绩', cx, layout.restart.y + 88, {
        size: 19,
        weight: 700,
        color: 'rgba(42, 28, 8, 0.72)',
        align: 'center',
      });
    } else if (!view.won && view.canRetry) {
      drawText(ctx, '重开本关', cx, layout.restart.y + 46, {
        size: 38,
        weight: 900,
        color: '#2a1c08',
        align: 'center',
      });
      drawText(ctx, '免费 · 回到本关开始', cx, layout.restart.y + 88, {
        size: 19,
        weight: 700,
        color: 'rgba(42, 28, 8, 0.72)',
        align: 'center',
      });
    } else {
      drawText(ctx, view.tutorial ? '再试一次' : '再来一局', cx, layout.restart.y + layout.restart.h / 2 + 1, {
        size: 40,
        weight: 900,
        color: '#2a1c08',
        align: 'center',
      });
    }

    drawGhostButton(ctx, layout.home.x, layout.home.y, layout.home.w, layout.home.h, 22);
    drawText(ctx, '回主页', layout.home.x + layout.home.w / 2, layout.home.y + layout.home.h / 2 + 1, {
      size: 28,
      weight: 700,
      color: COLORS.textDim,
      align: 'center',
    });

    // 降难度继续：次要按钮，放在「回主页」旁边，不抢主按钮。
    if (view.assistOffer) {
      const assist = layout.assist;
      const assistCx = assist.x + assist.w / 2;
      drawGhostButton(ctx, assist.x, assist.y, assist.w, assist.h, 22, true);
      drawText(ctx, '开启新手辅助继续', assistCx, assist.y + 38, {
        size: 24,
        weight: 800,
        color: COLORS.goldLight,
        align: 'center',
        maxWidth: assist.w - 24,
      });
      drawText(ctx, '+1 次出牌 · 目标 -20%', assistCx, assist.y + 72, {
        size: 17,
        weight: 600,
        color: COLORS.textDim,
        align: 'center',
        maxWidth: assist.w - 20,
      });
    }

    if (view.hint) drawHint(view.hint, layout.verdict.y + layout.verdict.h + 24);
  }

  // -------------------------------------------------------------------------
  // 横屏提示
  // -------------------------------------------------------------------------

  function drawRotate()       {
    const w = currentSpec.width;
    const h = currentSpec.height;
    // 横屏画布按真实视口比例设置（可能很矮），所有尺寸都按高度缩放
    const unit = Math.min(h / 500, 1.35);
    const cx = w / 2;
    const cy = h * 0.40;
    const iconH = 156 * unit * 0.86;
    const iconW = 88 * unit * 0.86;
    const ringR = Math.min(iconH * 0.86, h * 0.30);

    ctx.save();
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0b241a');
    grad.addColorStop(1, '#050f0b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    // 手机轮廓
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-Math.PI / 2 + 0.15);
    strokeRoundRect(ctx, -iconW / 2, -iconH / 2, iconW, iconH, 16 * unit, COLORS.gold, 3.5 * unit);
    fillRoundRect(
      ctx,
      -iconW * 0.32,
      -iconH * 0.36,
      iconW * 0.64,
      iconH * 0.6,
      6 * unit,
      'rgba(233, 181, 95, 0.16)',
    );
    ctx.beginPath();
    ctx.arc(0, iconH * 0.4, 7 * unit, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.goldSoft;
    ctx.fill();
    ctx.restore();

    // 旋转箭头
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = COLORS.goldLight;
    ctx.lineWidth = 5 * unit;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, -Math.PI * 0.15, Math.PI * 1.05);
    ctx.stroke();
    const ax = Math.cos(Math.PI * 1.05) * ringR;
    const ay = Math.sin(Math.PI * 1.05) * ringR;
    ctx.beginPath();
    ctx.moveTo(ax - 14 * unit, ay - 16 * unit);
    ctx.lineTo(ax + 10 * unit, ay + 6 * unit);
    ctx.lineTo(ax - 12 * unit, ay + 18 * unit);
    ctx.closePath();
    ctx.fillStyle = COLORS.goldLight;
    ctx.fill();
    ctx.restore();

    drawText(ctx, '请竖屏游玩', cx, h * 0.73, {
      size: Math.min(56, h * 0.13),
      weight: 900,
      color: COLORS.cream,
      align: 'center',
      maxWidth: w * 0.9,
    });
    drawText(ctx, '旋转设备，单手也能玩一局', cx, h * 0.89, {
      size: Math.min(26, h * 0.065),
      weight: 500,
      color: COLORS.textDim,
      align: 'center',
      maxWidth: w * 0.9,
    });
  }

  // -------------------------------------------------------------------------
  // 对外接口
  // -------------------------------------------------------------------------

  return {
    resize(nextSpec            , nextScale        )       {
      currentSpec = nextSpec;
      px = Math.max(0.4, nextScale);
      background = null;
      cardCache.clear();
      jokerCache.clear();
    },
    drawHome,
    drawLoadout,
    drawGame,
    drawShop,
    drawResult,
    drawRotate,
  };
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/ui/render.ts