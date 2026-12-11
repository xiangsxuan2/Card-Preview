/**
 * 布局：纯函数，输入视口 / 设计坐标，输出所有矩形与命中框。
 * 不访问 ctx / DOM / 平台 API，便于 Node 单测（tests/layout.test.ts）。
 *
 * 设计坐标系：宽固定 750，高 = 750 * 视口高 / 视口宽，clamp 1200–1800。
 */
import { DESIGN_WIDTH } from '../config.js';

                                                                  
                                           

/** 平台层给回来的视口信息（CSS 像素）。 */
                            
                
                 
               
                   
                      
                    
                     
  

/** 换算后的设计坐标规格。 */
                          
                
                 
                  
                     
                   
                    
  

export const MIN_DESIGN_HEIGHT = 1200;
export const MAX_DESIGN_HEIGHT = 1800;
/** 触控最小热区（设计像素，约等于 22 CSS px @375 宽；实际按钮远大于此）。 */
export const MIN_TOUCH = 44;
/** 手牌最小宽度。 */
export const MIN_CARD_WIDTH = 70;

/** 设计宽 / 视口宽 = 设计坐标 -> CSS 坐标的比例。 */
export function designScale(viewport              )         {
  const w = Math.max(1, viewport.width || 1);
  return DESIGN_WIDTH / w;
}

/** 高度随视口比例变化，clamp 1200–1800。 */
export function designHeight(viewport              )         {
  const w = Math.max(1, viewport.width || 1);
  const h = Math.max(1, viewport.height || 1);
  const raw = (DESIGN_WIDTH * h) / w;
  return Math.round(Math.min(MAX_DESIGN_HEIGHT, Math.max(MIN_DESIGN_HEIGHT, raw)));
}

/** 视口 CSS 坐标 -> 设计坐标。 */
export function toDesignPoint(
  viewport              ,
  x        ,
  y        ,
)                           {
  const scale = designScale(viewport);
  return { x: x * scale, y: y * scale };
}

export function isLandscape(viewport              )          {
  return (viewport.width || 0) > (viewport.height || 0);
}

/** CSS 视口信息 -> 设计坐标布局规格（安全区也按同一比例换算）。 */
export function viewportSpec(viewport              )             {
  const scale = designScale(viewport);
  const height = designHeight(viewport);
  const safeTop = Math.max(0, (viewport.safeTop ?? 0) * scale);
  const safeBottom = Math.max(0, (viewport.safeBottom ?? 0) * scale);
  const safeLeft = Math.max(0, (viewport.safeLeft ?? 0) * scale);
  const safeRight = Math.max(0, (viewport.safeRight ?? 0) * scale);
  return {
    width: DESIGN_WIDTH,
    height,
    safeTop: Math.min(safeTop, height * 0.16),
    safeBottom: Math.min(safeBottom, height * 0.14),
    safeLeft: Math.min(safeLeft, DESIGN_WIDTH * 0.12),
    safeRight: Math.min(safeRight, DESIGN_WIDTH * 0.12),
  };
}

/** 屏幕可用区（安全区内再留一圈呼吸边距）。 */
export function contentRect(spec            , padX = 20, padY = 14)       {
  const x = spec.safeLeft + padX;
  const y = spec.safeTop + padY;
  const w = spec.width - spec.safeLeft - spec.safeRight - padX * 2;
  const h = spec.height - spec.safeTop - spec.safeBottom - padY * 2;
  return { x, y, w: Math.max(200, w), h: Math.max(400, h) };
}

export function rectContains(rect      , x        , y        )          {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function rectCenter(rect      )                           {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

/** 两个矩形是否重叠（仅接触不算）。 */
export function rectsOverlap(a      , b      )          {
  return (
    a.x + a.w > b.x + 0.001 &&
    b.x + b.w > a.x + 0.001 &&
    a.y + a.h > b.y + 0.001 &&
    b.y + b.h > a.y + 0.001
  );
}

/** 矩形是否完全落在安全区内（允许 eps 容差）。 */
export function insideSafeArea(rect      , spec            , eps = 0.5)          {
  return (
    rect.x >= spec.safeLeft - eps &&
    rect.y >= spec.safeTop - eps &&
    rect.x + rect.w <= spec.width - spec.safeRight + eps &&
    rect.y + rect.h <= spec.height - spec.safeBottom + eps
  );
}

function inset(rect      , dx        , dy        )       {
  return { x: rect.x + dx, y: rect.y + dy, w: rect.w - dx * 2, h: rect.h - dy * 2 };
}

// ---------------------------------------------------------------------------
// 主页
// ---------------------------------------------------------------------------

                          
                   
                
              
                 
                    
             
                                  
                
              
                                  
                 
              
                                
               
               
                   
                           
                  
                  
                  
                   
                   
  

export function computeHomeLayout(
  spec            ,
  howtoOpen = false,
  hasSave = false,
)             {
  const content = contentRect(spec);
  const title       = { x: content.x, y: content.y + content.h * 0.07, w: content.w, h: 112 };
  const subtitle       = { x: content.x, y: title.y + title.h + 4, w: content.w, h: 40 };
  const best       = {
    x: content.x,
    y: subtitle.y + subtitle.h + 30,
    w: content.w,
    h: 40,
  };
  const startW = Math.min(440, content.w * 0.74);
  const startX = content.x + (content.w - startW) / 2;
  const startH = 124;

  let summary      ;
  let continueBtn      ;
  let start      ;

  if (hasSave) {
    const summaryW = Math.min(560, content.w - 20);
    summary = {
      x: content.x + (content.w - summaryW) / 2,
      y: content.y + content.h * 0.42,
      w: summaryW,
      h: 104,
    };
    continueBtn = {
      x: startX,
      y: summary.y + summary.h + 16,
      w: startW,
      h: 104,
    };
    start = {
      x: startX,
      y: continueBtn.y + continueBtn.h + 18,
      w: startW,
      h: startH,
    };
  } else {
    // 无存档：摘要与续玩热区都不产生，开始按钮保持 M0 的大按钮位置感。
    summary = { x: content.x, y: best.y + best.h + 10, w: 0, h: 0 };
    continueBtn = { x: startX, y: content.y + content.h * 0.55, w: startW, h: 0 };
    start = {
      x: startX,
      y: content.y + content.h * 0.55,
      w: startW,
      h: startH,
    };
  }

  const howtoW = Math.min(320, content.w * 0.56);
  const howto       = {
    x: content.x + (content.w - howtoW) / 2,
    y: start.y + start.h + 18,
    w: howtoW,
    h: 104,
  };
  const footer       = { x: content.x, y: content.y + content.h - 40, w: content.w, h: 40 };
  const assistW = Math.min(440, content.w * 0.66);
  const assist       = {
    x: content.x + (content.w - assistW) / 2,
    y: Math.min(howto.y + howto.h + 14, footer.y - 114),
    w: assistW,
    h: 104,
  };
  const panelW = Math.min(620, content.w - 10);
  const panelH = Math.min(840, content.h * 0.86);
  const howtoPanel       = {
    x: content.x + (content.w - panelW) / 2,
    y: content.y + (content.h - panelH) / 2,
    w: panelW,
    h: panelH,
  };
  const tabGap = 12;
  const tabW = Math.floor((howtoPanel.w - 80 - tabGap) / 2);
  const howtoTab0       = {
    x: howtoPanel.x + 40,
    y: howtoPanel.y + 118,
    w: tabW,
    h: 56,
  };
  const howtoTab1       = {
    x: howtoTab0.x + tabW + tabGap,
    y: howtoTab0.y,
    w: tabW,
    h: 56,
  };
  const howtoBody       = {
    x: howtoPanel.x + 40,
    y: howtoTab0.y + howtoTab0.h + 18,
    w: howtoPanel.w - 80,
    h: 0,
  };
  const howtoClose       = {
    x: howtoPanel.x + howtoPanel.w - 136,
    y: howtoPanel.y + howtoPanel.h - 132,
    w: 112,
    h: 104,
  };
  howtoBody.h = Math.max(120, howtoClose.y - howtoBody.y - 16);
  const targets          = { start, howto };
  if (hasSave) targets.continue = continueBtn;
  if (!howtoOpen) targets.assist = assist;
  if (howtoOpen) {
    targets.closeHowto = howtoClose;
    targets['howtoTab:0'] = howtoTab0;
    targets['howtoTab:1'] = howtoTab1;
    // 面板背景放在页签之后，避免 targetAt 先命中整块面板。
    targets.howtoPanel = howtoPanel;
  }
  return {
    spec,
    content,
    title,
    subtitle,
    best,
    summary,
    start,
    continue: continueBtn,
    howto,
    assist,
    footer,
    howtoPanel,
    howtoTab0,
    howtoTab1,
    howtoBody,
    howtoClose,
    targets,
  };
}

// ---------------------------------------------------------------------------
// 选小丑
// ---------------------------------------------------------------------------

                             
                   
                
               
             
              
             
             
                
              
                   
  

export const LOADOUT_COLUMNS = 2;

export function computeLoadoutLayout(spec            , jokerIds                   )                {
  const content = contentRect(spec);
  const back       = { x: content.x, y: content.y, w: 96, h: 64 };
  const header       = { x: content.x, y: content.y, w: content.w, h: 120 };
  const title       = { x: content.x + 110, y: content.y + 8, w: content.w - 120, h: 54 };
  const hint       = { x: content.x, y: content.y + 62, w: content.w, h: 40 };

  const beginH = 120;
  const begin       = {
    x: content.x + content.w * 0.1,
    y: content.y + content.h - beginH,
    w: content.w * 0.8,
    h: beginH,
  };

  const gridTop = content.y + 112;
  const gridBottom = begin.y - 18;
  const grid       = {
    x: content.x,
    y: gridTop,
    w: content.w,
    h: Math.max(200, gridBottom - gridTop),
  };

  const count = Math.max(1, jokerIds.length);
  const cols = LOADOUT_COLUMNS;
  const rows = Math.ceil(count / cols);
  const gapX = 14;
  const gapY = 12;
  const cellW = Math.floor((grid.w - gapX * (cols - 1)) / cols);
  const cellH = Math.max(
    96,
    Math.floor((grid.h - gapY * (rows - 1)) / rows),
  );
  const cells         = [];
  for (let i = 0; i < jokerIds.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    cells.push({
      x: grid.x + col * (cellW + gapX),
      y: grid.y + row * (cellH + gapY),
      w: cellW,
      h: cellH,
    });
  }

  const targets          = { begin, back };
  for (let i = 0; i < jokerIds.length; i++) {
    targets['pick:' + jokerIds[i]] = cells[i];
  }

  return { spec, content, header, back, title, hint, grid, cells, begin, targets };
}

// ---------------------------------------------------------------------------
// 局内
// ---------------------------------------------------------------------------

                                 
                              
                      
     
                  
                                 
                                  
                         
     
                                              
  

                          
                   
                
            
               
                
               
                         
                  
                                          
                                             
                                                
                         
                                               
                        
                          
                          
                                              
                     
                    
                    
                     
                      
                                            
                       
                     
                       
             
                
               
             
                
                 
                 
             
                   
  

/** 手牌列数（两行 4+4）。 */
export const HAND_COLUMNS = 4;
/** 选中上浮高度。 */
export const CARD_LIFT = 16;

export function computeGameLayout(spec            , opts                    = {})             {
  const content = contentRect(spec);

  const gapX = 12;
  const cardW = Math.floor((content.w - gapX * (HAND_COLUMNS - 1)) / HAND_COLUMNS);
  const lift = CARD_LIFT;
  const rowGap = 14;

  let cardAspect = 1.36;
  // HUD 需要容纳 Ante/盲注、Boss 横幅、分数/目标、进度与出牌/弃牌计数。
  let hudH = 168;
  let jokerH = 168;
  let centerH = 152;
  let bottomH = 140;
  let topGap = 12;
  let midGap = 14;
  let handGap = 18;
  let bottomGap = 18;

  const cardHeight = ()         => Math.round(cardW * cardAspect);
  const handHeight = ()         => lift + cardHeight() * 2 + rowGap;
  const totalHeight = ()         =>
    hudH + topGap + jokerH + midGap + centerH + handGap + handHeight() + bottomGap + bottomH;

  // 先保证装得下：极端矮屏（含刘海）按优先级压缩，永不重叠、永不溢出安全区。
  let guard = 0;
  while (totalHeight() > content.h && guard++ < 600) {
    if (bottomGap > 8) bottomGap -= 1;
    else if (handGap > 10) handGap -= 1;
    else if (midGap > 9) midGap -= 1;
    else if (topGap > 8) topGap -= 1;
    else if (cardAspect > 1.18) cardAspect = Math.max(1.18, cardAspect - 0.02);
    else if (jokerH > 132) jokerH -= 4;
    else if (centerH > 116) centerH -= 4;
    else if (hudH > 150) hudH -= 4;
    else break;
  }

  // 再把剩余高度铺回去：先区块间距，再手牌高度，最后面板高度。
  // 避免高比屏出现“HUD 与小丑之间一条大空洞”。
  let extra = content.h - totalHeight();
  if (extra > 0) {
    const gapGrow = Math.min(34, extra / 4);
    topGap += gapGrow;
    midGap += gapGrow;
    handGap += gapGrow;
    bottomGap += gapGrow;
    extra -= gapGrow * 4;

    const aspectGrow = Math.min(1.52 - cardAspect, extra / (2 * cardW));
    if (aspectGrow > 0) {
      cardAspect += aspectGrow;
      extra -= aspectGrow * 2 * cardW;
    }

    const hudGrow = Math.min(30, extra);
    hudH += hudGrow;
    extra -= hudGrow;
    const jokerGrow = Math.min(22, extra);
    jokerH += jokerGrow;
    extra -= jokerGrow;
    const centerGrow = Math.min(58, extra);
    centerH += centerGrow;
    extra -= centerGrow;

    // 超长屏第二轮成长
    const aspectGrow2 = Math.min(1.62 - cardAspect, extra / (2 * cardW));
    if (aspectGrow2 > 0) {
      cardAspect += aspectGrow2;
      extra -= aspectGrow2 * 2 * cardW;
    }
    const hudGrow2 = Math.min(10, extra);
    hudH += hudGrow2;
    extra -= hudGrow2;
    const jokerGrow2 = Math.min(10, extra);
    jokerH += jokerGrow2;
    extra -= jokerGrow2;
    const centerGrow2 = Math.min(20, extra);
    centerH += centerGrow2;
    extra -= centerGrow2;

    // 还不完的平摊到中部三条间距（底栏贴近拇指，保持不动）
    if (extra > 0.5) {
      topGap += extra / 3;
      midGap += extra / 3;
      handGap += extra / 3;
    }
  }

  const bottomY = content.y + content.h - bottomH;
  const handH = handHeight();
  const handY = bottomY - bottomGap - handH;
  const centerY = handY - handGap - centerH;
  const jokerY = centerY - midGap - jokerH;
  const hudY = content.y;
  const cardH = cardHeight();

  const hud       = { x: content.x, y: hudY, w: content.w, h: hudH };
  const jokers       = { x: content.x, y: jokerY, w: content.w, h: jokerH };
  const center       = { x: content.x, y: centerY, w: content.w, h: centerH };
  const recommend       = {
    x: center.x + center.w - 128,
    y: center.y + 8,
    w: 104,
    h: 104,
  };
  const hand       = { x: content.x, y: handY, w: content.w, h: handH };
  const bottom       = { x: content.x, y: bottomY, w: content.w, h: bottomH };

  const slotGap = 10;
  const slotW = Math.floor((content.w - slotGap * 4) / 5);
  const slots         = [];
  for (let i = 0; i < 5; i++) {
    slots.push({
      x: content.x + i * (slotW + slotGap),
      y: jokerY + 4,
      w: slotW,
      h: jokerH - 8,
    });
  }

  const cards         = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < HAND_COLUMNS; col++) {
      cards.push({
        x: content.x + col * (cardW + gapX),
        y: handY + lift + row * (cardH + rowGap),
        w: cardW,
        h: cardH,
      });
    }
  }

  const btnH = Math.min(bottomH - 20, 112);
  const btnY = bottomY + (bottomH - btnH) / 2;
  // 排序按钮热区 ≥ 104 设计像素（320 CSS 宽下 ≈ 44 CSS px）
  const sortSize = 104;
  const sortGap = 10;
  const middleNeed = sortSize * 2 + sortGap + 24;
  const btnW = Math.max(120, Math.min(250, Math.floor((content.w - middleNeed) / 2)));
  const discard       = { x: content.x, y: btnY, w: btnW, h: btnH };
  const play       = { x: content.x + content.w - btnW, y: btnY, w: btnW, h: btnH };

  const sortCenterX = content.x + content.w / 2;
  const sortRank       = {
    x: Math.round(sortCenterX - sortGap / 2 - sortSize),
    y: Math.round(btnY + (btnH - sortSize) / 2),
    w: sortSize,
    h: sortSize,
  };
  const sortSuit       = {
    x: Math.round(sortCenterX + sortGap / 2),
    y: sortRank.y,
    w: sortSize,
    h: sortSize,
  };

  const topSlot = opts.topSlot ?? 'recommend';

  // Boss 关前预告：居中面板，宽度不超过 620，高度尽量不超过内容高 - 40；
  // 主按钮 ≥104 设计 px，与面板边缘留 36 设计 px，文字区不与按钮重叠。
  const previewW = Math.min(620, content.w - 20);
  const previewH = Math.min(620, content.h - 40);
  const bossPreviewPanel       = {
    x: content.x + (content.w - previewW) / 2,
    y: content.y + (content.h - previewH) / 2,
    w: previewW,
    h: previewH,
  };
  const previewPad = 36;
  const previewButtonH = 104;
  const bossPreviewButton       = {
    x: bossPreviewPanel.x + previewPad,
    y: bossPreviewPanel.y + bossPreviewPanel.h - previewPad - previewButtonH,
    w: bossPreviewPanel.w - previewPad * 2,
    h: previewButtonH,
  };
  const bossPreviewBody       = {
    x: bossPreviewPanel.x + previewPad,
    y: bossPreviewPanel.y + previewPad,
    w: bossPreviewPanel.w - previewPad * 2,
    h: bossPreviewButton.y - 24 - (bossPreviewPanel.y + previewPad),
  };

  // 首次出牌确认卡：居中面板；两个按钮并排、面板内居中、间距 16、各 ≥104 设计 px。
  const confirmPad = 32;
  const confirmW = Math.min(560, content.w - 24);
  const confirmH = Math.min(400, content.h - 40);
  const confirmPanel       = {
    x: content.x + (content.w - confirmW) / 2,
    y: content.y + (content.h - confirmH) / 2,
    w: confirmW,
    h: confirmH,
  };
  const confirmGap = 16;
  const confirmButtonH = 104;
  const confirmButtonW = Math.floor((confirmW - confirmPad * 2 - confirmGap) / 2);
  const confirmButtonY = confirmPanel.y + confirmPanel.h - confirmPad - confirmButtonH;
  const confirmCancel       = {
    x: confirmPanel.x + confirmPad,
    y: confirmButtonY,
    w: confirmButtonW,
    h: confirmButtonH,
  };
  const confirmPlay       = {
    x: confirmCancel.x + confirmButtonW + confirmGap,
    y: confirmButtonY,
    w: confirmButtonW,
    h: confirmButtonH,
  };

  // 跟班详情卡：居中面板，宽度不超过 620；主按钮 ≥104 设计 px，
  // 与面板边缘留 32 设计 px，320×568 也不能溢出。
  const infoPad = 32;
  const infoW = Math.min(620, content.w - 20);
  const infoH = Math.min(620, content.h - 40);
  const jokerInfoPanel       = {
    x: content.x + (content.w - infoW) / 2,
    y: content.y + (content.h - infoH) / 2,
    w: infoW,
    h: infoH,
  };
  const jokerInfoClose       = {
    x: jokerInfoPanel.x + infoPad,
    y: jokerInfoPanel.y + jokerInfoPanel.h - infoPad - 104,
    w: jokerInfoPanel.w - infoPad * 2,
    h: 104,
  };

  const targets          = {
    play,
    discard,
    sortRank,
    sortSuit,
  };
  if (topSlot !== 'none') targets[topSlot] = recommend;
  // 中部整块是「点击加速 / 跳过」热区，必须排在右上角槽位之后，
  // 否则 targetAt 会先命中 center，把推荐 / 托管按钮吃掉。
  targets.skip = center;

  const cardIds = opts.cardIds ?? [];
  for (let i = 0; i < cards.length; i++) {
    const id = cardIds[i];
    if (id) targets['card:' + id] = cards[i];
  }
  const jokerCount = Math.max(0, Math.min(5, opts.jokerCount ?? 0));
  for (let i = 0; i < jokerCount; i++) {
    targets['joker:' + i] = slots[i];
  }

  return {
    spec,
    content,
    hud,
    jokers,
    slots,
    center,
    recommend,
    topSlot,
    bossPreviewPanel,
    bossPreviewBody,
    bossPreviewButton,
    confirmPanel,
    confirmPlay,
    confirmCancel,
    jokerInfoPanel,
    jokerInfoClose,
    hand,
    cards,
    bottom,
    play,
    discard,
    sortRank,
    sortSuit,
    skip: center,
    targets,
  };
}

// ---------------------------------------------------------------------------
// 商店
// ---------------------------------------------------------------------------

                                 
                  
                      
                                         
                      
     
                                           
                            
     
                       
                                    
                           
                                             
                                 
  

                          
                   
                
                                   
               
                 
                         
              
                
                          
                
                                 
                        
                         
                                               
                         
                                           
                                
                                           
                      
               
             
                   
  

export function computeShopLayout(
  spec            ,
  opts                    = {},
)             {
  const content = contentRect(spec);
  const header       = { x: content.x, y: content.y, w: content.w, h: 120 };

  const gap = 14;
  const showReroll = opts.showReroll !== false;
  const offerCount = Math.max(0, Math.min(3, opts.offerCount ?? 3));
  // 2 件时按实际件数铺满，避免留下第三格空洞；默认 3 件时几何与之前完全一致。
  const offerW = offerCount > 0
    ? Math.floor((content.w - gap * (offerCount - 1)) / offerCount)
    : 0;
  const offerH = Math.round(Math.min(420, Math.max(300, content.h * 0.30)));
  const offerY = content.y + header.h + 16;
  const offers         = [];
  for (let i = 0; i < offerCount; i++) {
    offers.push({
      x: content.x + i * (offerW + gap),
      y: offerY,
      w: offerW,
      h: offerH,
    });
  }

  const ownedH = 236;
  const owned       = {
    x: content.x,
    y: offerY + offerH + 28,
    w: content.w,
    h: ownedH,
  };
  const slotGap = 10;
  const slotW = Math.floor((content.w - slotGap * 4) / 5);
  const slots         = [];
  for (let i = 0; i < 5; i++) {
    slots.push({
      x: content.x + i * (slotW + slotGap),
      y: owned.y + 24,
      w: slotW,
      h: ownedH - 32,
    });
  }

  const bottomH = 120;
  const btnH = 112;
  const btnY = content.y + content.h - bottomH + (bottomH - btnH) / 2;
  const btnW = Math.floor((content.w - gap) / 2);
  // 不开放重掷时不生成 reroll 热区（零尺寸仅占位），「下一盲注」独占整行。
  const reroll       = showReroll
    ? { x: content.x, y: btnY, w: btnW, h: btnH }
    : { x: content.x, y: btnY, w: 0, h: 0 };
  const next       = showReroll
    ? { x: content.x + content.w - btnW, y: btnY, w: btnW, h: btnH }
    : { x: content.x, y: btnY, w: content.w, h: btnH };

  const economyTop = owned.y + owned.h + 18;
  const economyBottom = btnY - 18;
  const economy       = {
    x: content.x,
    y: economyTop,
    w: content.w,
    h: Math.max(0, economyBottom - economyTop),
  };

  const settlementW = Math.min(620, content.w - 20);
  const settlementH = Math.min(760, content.h - 40);
  const settlementPanel       = {
    x: content.x + (content.w - settlementW) / 2,
    y: content.y + (content.h - settlementH) / 2,
    w: settlementW,
    h: settlementH,
  };
  const settlementButton       = {
    x: settlementPanel.x + 36,
    y: settlementPanel.y + settlementPanel.h - 136,
    w: settlementPanel.w - 72,
    h: 104,
  };
  // 次要按钮：与主按钮保持 16 设计 px 间距，宽度对齐账本文字内边距（面板内宽 - 88）。
  // 收起 / 展开两态复用同一矩形，避免展开时主按钮上下跳。
  const settlementDetail       = {
    x: settlementPanel.x + 44,
    y: settlementButton.y - 16 - 104,
    w: settlementPanel.w - 88,
    h: 104,
  };

  const ownedCount = Math.max(0, Math.min(5, opts.ownedCount ?? 5));
  const targets          = { next };
  if (showReroll) targets.reroll = reroll;
  if (opts.settlementOpen) {
    // 结算层打开时只保留结算层热区，避免误触底下的商店。
    targets.settlement = settlementButton;
    targets.settlementDetail = settlementDetail;
    targets.settlementPanel = settlementPanel;
  } else {
    for (let i = 0; i < offerCount; i++) targets['buy:' + i] = offers[i];
    for (let i = 0; i < ownedCount; i++) targets['sell:' + i] = slots[i];
  }

  return {
    spec,
    content,
    header,
    offers,
    owned,
    slots,
    economy,
    settlementPanel,
    settlementButton,
    settlementDetail,
    settlementDetailOpen: opts.settlementDetailOpen === true,
    showReroll,
    reroll,
    next,
    targets,
  };
}

// ---------------------------------------------------------------------------
// 结算
// ---------------------------------------------------------------------------

                            
                   
                
              
                
             
              
               
             
              
                  
                
             
                                         
               
                   
  

                                   
                                                
                        
  

export function computeResultLayout(
  spec            ,
  opts                      = {},
)               {
  const content = contentRect(spec);
  const panelW = Math.min(620, content.w - 20);
  const panelH = Math.min(880, content.h - 40);
  const panel       = {
    x: content.x + (content.w - panelW) / 2,
    y: content.y + (content.h - panelH) / 2,
    w: panelW,
    h: panelH,
  };

  const pad = 32;
  const inner = inset(panel, pad, pad);
  const verdict       = { x: inner.x, y: panel.y + 52, w: inner.w, h: 96 };
  const ante       = { x: inner.x, y: verdict.y + verdict.h + 12, w: inner.w, h: 54 };
  const score       = { x: inner.x, y: ante.y + ante.h + 8, w: inner.w, h: 116 };
  const blinds       = { x: inner.x, y: score.y + score.h + 6, w: inner.w, h: 50 };
  const best       = { x: inner.x, y: blinds.y + blinds.h + 6, w: inner.w, h: 50 };
  const money       = { x: inner.x, y: best.y + best.h + 6, w: inner.w, h: 50 };
  const bestScore       = { x: inner.x, y: money.y + money.h + 6, w: inner.w, h: 50 };

  const restartH = 118;
  const homeH = 104;
  const restart       = {
    x: inner.x,
    y: panel.y + panel.h - pad - homeH - 18 - restartH,
    w: inner.w,
    h: restartH,
  };
  const homeY = panel.y + panel.h - pad - homeH;
  // 默认保持原有整宽「回主页」几何；只有提供降难度时才和它并排。
  const assistOffer = opts.assistOffer === true;
  const gap = 16;
  const halfW = (inner.w - gap) / 2;
  const home       = assistOffer
    ? { x: inner.x + inner.w - halfW, y: homeY, w: halfW, h: homeH }
    : { x: inner.x, y: homeY, w: inner.w, h: homeH };
  const assist       = assistOffer
    ? { x: inner.x, y: homeY, w: halfW, h: homeH }
    : { x: 0, y: 0, w: 0, h: 0 };
  const targets          = { restart, home };
  if (assistOffer) targets.assist = assist;

  return {
    spec,
    content,
    panel,
    verdict,
    ante,
    score,
    blinds,
    best,
    money,
    bestScore,
    restart,
    home,
    assist,
    targets,
  };
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/ui/layout.ts