/**
 * UI 应用层：M1 屏幕状态机（主页 / 局内 / 商店 / 结算）+ 输入 + 动画 + 存档。
 *
 * 只通过 Pal 接触平台能力（视口、输入、时间、震动、存储、帧循环），
 * 只通过 RunSession 接触规则；不直接访问 window / tt / localStorage。
 */
             
          
       
           
           
           
                
           
              
            
                          
import { HAND_TABLE } from '../core/types.js';
import { RunSession } from '../core/run.js';
                                               
import { shopUnlock } from '../core/shop.js';
                                                          
import { cardChips } from '../core/cards.js';
import { JOKER_BY_ID } from '../core/jokerData.js';
import { formatRunSeed, randomRunSeed } from '../core/seed.js';
import {
  emptySaveFile,
  parseSave,
  recordRun,
  serializeSave,
} from '../core/save.js';
import {
  appendTelemetryEvent,
  markBlindOutcome,
  normalizeTelemetryEvents,
  summarizeTelemetry,
  telemetryChecks,
} from '../core/telemetry.js';
                                                           
import { ASSIST, BLIND_LABEL, DESIGN_WIDTH, ENDLESS, INTEREST, M1, targetRow } from '../config.js';
                                                                      
import {
  computeGameLayout,
  computeHomeLayout,
  computeResultLayout,
  computeShopLayout,
  isLandscape,
  rectContains,
  toDesignPoint,
  viewportSpec,
} from './layout.js';
             
             
             
             
               
             
                     
import { createRenderer } from './render.js';
             
           
           
          
           
              
             
                 
           
                     

// ---------------------------------------------------------------------------
// 契约类型（docs/M1-接口契约.md §10）
// ---------------------------------------------------------------------------

                          
                
                 
                                                                   
  

                                                                      

                                                             

/** 选牌预览（供 E2E 断言牌型与预估分） */
                           
                 
                
                
               
                
  

                         
                     
                                    
                 
                                      
                              
                 
                     
  

                       
                   
                         
  

                                                                     

                     
                              
                
                  
                            
                      
                                                   
                
                     
                   
                
                 
                
                      
  

// 回合动画常量
const RESOLVE_CAP_MS = 3200;
const RESOLVE_FIRST_CAP_MS = 5200;
const RESOLVE_TAIL_MS = 240;
/** 策略 6：结算动画默认 1.5 倍速（每步时长 /1.5，总时长约为原来的 2/3）。 */
const RESOLVE_DEFAULT_SPEED = 1.5;
/** 缩放后每步至少保留 60ms，避免步骤太多时动画被压成 0。 */
const RESOLVE_MIN_STEP_MS = 60;
const HINT_MS = 1600;
/** 托管每手之间的间隔：留出看 hint 的时间，不在一帧里打完全程。 */
const AUTOPLAY_STEP_MS = 900;
/** 托管单次最多自动出牌手数，兜底防止任何状态异常导致死循环。 */
const AUTOPLAY_MAX_HANDS = 60;
const FRAME_SAMPLE_COUNT = 40;
const DEGRADE_THRESHOLD_MS = 24;

                        
                     
                                              
                      
                     
                    
                                         
                     
  

/** Boss 关前预告卡（第 6 关起）：它会干什么 + 你该怎么打。 */
                         
               
               
              
                 
                    
  

/** 首次出牌确认卡：null = 未打开；否则记录待确认的预览分与牌型。 */
                         
                       
                
  

                                                              

                 
                     
                 
                
              
  

// ---------------------------------------------------------------------------
// 小丑「本手是否生效」提示（纯展示，不改规则）
// ---------------------------------------------------------------------------

                                                                   

function compactNumber(value        )         {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function liveTextOf(sum              )         {
  const parts           = [];
  if (sum.chips > 0) parts.push('+' + compactNumber(sum.chips) + ' 点数');
  if (sum.mult > 0) parts.push('+' + compactNumber(sum.mult) + ' 倍率');
  if (sum.xmult > 1) parts.push('×' + compactNumber(sum.xmult));
  if (parts.length <= 1) return '本手 ' + (parts[0] ?? '生效');
  return parts.join(' ');
}

function effectBlockReason(
  effect                             ,
  evalResult                 ,
  playedCount        ,
  handsLeft        ,
  handSize        ,
  money        ,
)                {
  const condition = effect.condition;
  if (!condition) return null;
  if (condition.handType && condition.handType.length > 0) {
    if (!evalResult || !condition.handType.includes(evalResult.type)) {
      return '要' + HAND_TABLE[condition.handType[0]].label;
    }
  }
  if (typeof condition.playedLte === 'number' && playedCount > condition.playedLte) {
    return '要≤' + String(condition.playedLte) + '张';
  }
  if (typeof condition.lastHand === 'boolean' && (handsLeft === 1) !== condition.lastHand) {
    return condition.lastHand ? '要最后一手' : '不能最后一手';
  }
  if (typeof condition.handSizeLte === 'number' && handSize > condition.handSizeLte) {
    return '手牌≤' + String(condition.handSizeLte) + '张';
  }
  if (typeof condition.moneyLte === 'number' && money > condition.moneyLte) {
    return '钱≤$' + String(condition.moneyLte);
  }
  return null;
}

function perBlockReason(
  effect                             ,
  money        ,
  discardsLeft        ,
)                {
  if (effect.per === 'money' && Math.floor(money / 5) === 0) return '钱不足$5';
  if (effect.per === 'counter') return '还没成长';
  if (effect.per === 'discardsLeft' && discardsLeft <= 0) return '没弃牌了';
  return null;
}

/** 成长 / 过关型小丑没有「本手」加成时，用一句话说明它在干嘛。 */
function passiveTextOf(def          )                {
  let moneyGain = 0;
  let growth                = null;
  for (const effect of def.effects) {
    if (effect.trigger === 'roundEnd' && effect.op === 'money') moneyGain += effect.value;
    if (effect.trigger === 'discard' && effect.op === 'growth') growth = effect.value;
  }
  if (moneyGain > 0) return '过关 +$' + String(moneyGain);
  if (growth !== null) return '弃牌 +' + String(growth) + '/张';
  return null;
}

function inactiveTextOf(
  def          ,
  evalResult                 ,
  playedCount        ,
  handsLeft        ,
  handSize        ,
  money        ,
  discardsLeft        ,
)         {
  for (const effect of def.effects) {
    if (effect.trigger !== 'score') continue;
    const reason = effectBlockReason(effect, evalResult, playedCount, handsLeft, handSize, money);
    if (reason) return reason;
    const perReason = perBlockReason(effect, money, discardsLeft);
    if (perReason) return perReason;
  }
  return '本手未生效';
}

function jokerLiveViews(
  jokers                          ,
  breakdown                                                    ,
  evalResult                 ,
  playedCount        ,
  handsLeft        ,
  handSize        ,
  money        ,
  discardsLeft        ,
)                                                       {
  return jokers.map((joker) => {
    const sum = breakdown ? breakdown.jokerById[joker.def.id] : undefined;
    if (sum && (sum.chips > 0 || sum.mult > 0 || sum.xmult > 1)) {
      return { text: liveTextOf(sum), tone: 'on'          };
    }
    const passive = passiveTextOf(joker.def);
    if (passive) return { text: passive, tone: 'info'          };
    if (!breakdown) return { text: '待选牌', tone: 'off'          };
    return {
      text: inactiveTextOf(
        joker.def,
        evalResult,
        playedCount,
        handsLeft,
        handSize,
        money,
        discardsLeft,
      ),
      tone: 'off'         ,
    };
  });
}

/** Boss 关的「所以我现在该怎么做」，写成一句能直接照做的话。 */
function bossTipOf(
  boss                ,
  target        ,
  handsLeft        ,
  hand                 ,
)                {
  if (!boss) return null;
  const mods = boss.mods;
  if (mods.includes('club_debuff')) {
    const clubs = hand.filter((card) => card.suit === 'C').length;
    return clubs > 0 ? '别选梅花（手里 ' + String(clubs) + ' 张）' : '梅花不算分，别选梅花';
  }
  if (mods.includes('wall_target_x2')) {
    const perHand = Math.ceil(target / Math.max(1, handsLeft));
    return '目标翻倍，每手要打 ' + String(perHand) + ' 分';
  }
  if (mods.includes('psychic_require_5')) return '必须打满 5 张，少打 = 0 分';
  if (mods.includes('needle_hands_1')) return '只有 1 次出牌，这一手必须过';
  if (mods.includes('water_no_discard')) return '不能弃牌，选牌前想清楚';
  if (mods.includes('hook_discard_2')) return '出牌后会随机弃 2 张，先打要用的';
  return null;
}

export function createApp(canvas            , pal     , onReady             )          {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法获取 2D 画布上下文');

  // -------------------------------------------------------------------------
  // 画布 / 设计坐标
  // -------------------------------------------------------------------------

  let screenInfo             = pal.getScreen();
  let designSpec             = viewportSpec(screenInfo);
  /** 物理像素 / 设计像素（dpr 上限 2） */
  let pxScale = 1;
  let renderer                  = null;

  /**
   * 竖屏时设计高 = 750 * 视口高 / 视口宽（clamp 1200–1800）。
   * 横屏只画“请竖屏游玩”，此时必须让画布比例与视口一致，否则内容会被压扁。
   */
  function specFor(info            )             {
    const base = viewportSpec(info);
    if (!isLandscape(info)) return base;
    const rawHeight = Math.max(
      300,
      Math.round((DESIGN_WIDTH * info.height) / Math.max(1, info.width)),
    );
    return {
      width: DESIGN_WIDTH,
      height: rawHeight,
      safeTop: 0,
      safeBottom: 0,
      safeLeft: 0,
      safeRight: 0,
    };
  }

  function applyCanvasSize()       {
    const dpr = Math.min(Math.max(1, screenInfo.dpr || 1), 2);
    designSpec = specFor(screenInfo);
    pxScale = (Math.max(1, screenInfo.width) / DESIGN_WIDTH) * dpr;
    canvas.width = Math.max(1, Math.round(DESIGN_WIDTH * pxScale));
    canvas.height = Math.max(1, Math.round(designSpec.height * pxScale));
    ctx.setTransform(pxScale, 0, 0, pxScale, 0, 0);
    if (renderer) {
      renderer.resize(designSpec, pxScale);
    } else {
      // 离屏表面优先走 Pal 能力（Web / 抖音都能给），缺失时 render 内部再兜底
      const factory = pal.createSurface
        ? (w        , h        ) => pal.createSurface (w, h)
        : undefined;
      renderer = createRenderer(ctx, designSpec, pxScale, factory);
    }
    invalidateLayout();
  }

  /** 旋转 / 改窗口后同步视口（Pal 没有 resize 事件，只能低频轮询）。 */
  function syncScreen()       {
    const info = pal.getScreen();
    if (
      info.width === screenInfo.width &&
      info.height === screenInfo.height &&
      info.dpr === screenInfo.dpr &&
      info.safeTop === screenInfo.safeTop &&
      info.safeBottom === screenInfo.safeBottom &&
      info.safeLeft === screenInfo.safeLeft &&
      info.safeRight === screenInfo.safeRight
    ) {
      return;
    }
    screenInfo = info;
    applyCanvasSize();
    lastFrameAt = 0;
    dirty = true;
  }

  // -------------------------------------------------------------------------
  // 状态
  // -------------------------------------------------------------------------

  let screen             = 'home';
  let saveFile           = emptySaveFile();
  let run                    = null;
  let howtoOpen = false;
  let howtoPage = 0;
  let hintText = '';
  let hintUntil = 0;
  let resolve                      = null;
  let settlement                         = null;
  /** 结算层「怎么算的？」是否展开；每次新结算 / 关闭时重置为收起。 */
  let settlementDetail = false;
  let tutorial                       = null;
  let lastLoss                  = null;
  /** 结算只累计一次战绩；从 result 存档续玩时为 true。 */
  let resultRecorded = false;
  /** 埋点缓冲：随存档持久化，只保留最近 TELEMETRY_CAP 条。 */
  let telemetry                   = [];
  /** 本次选牌开始的时刻，用于 hand_play 的 decisionMs。 */
  let selectStartedAt = 0;
  /** 托管进行中的下一次动作时刻与已自动出牌手数；null = 未托管。 */
  let autoplay                                           = null;
  /** Boss 关前预告；null = 不显示（已关闭 / 非 Boss / Ante1）。 */
  let bossPreview                          = null;
  /** 首次手动出牌的确认卡；null = 不显示。 */
  let playConfirm                          = null;
  /** 当前打开的跟班详情卡下标；null = 不显示。 */
  let jokerInfo                = null;
  /** 本次进店推荐的商品下标；-1 表示没有推荐。 */
  let shopRecommendedIndex = -1;
  /** 打开玩法说明的时刻，关闭时补停留时长。 */
  let howtoOpenedAt = 0;

  let layoutCache                   = null;

  function invalidateLayout()       {
    layoutCache = null;
  }

  function getLayout()            {
    if (layoutCache) return layoutCache;
    const spec = designSpec;
    let next           ;
    if (screen === 'home') {
      next = computeHomeLayout(spec, howtoOpen, Boolean(saveFile.run));
    } else if (screen === 'game') {
      const blind = run ? run.blind : null;
      const game = computeGameLayout(spec, {
        cardIds: blind ? blind.state.hand.map((c) => c.id) : [],
        jokerCount: run ? run.state.jokers.length : 0,
        topSlot: gameTopSlot(),
      });
      // 预告打开时整屏只有主按钮一个有效热区：其它键交给 onTap 统一拦截。
      if (bossPreview) game.targets.bossPreview = game.bossPreviewButton;
      // 确认卡打开时两个按钮优先命中，避免被底下的 skip / 手牌热区吃掉。
      else if (playConfirm) {
        game.targets = {
          confirmPlay: game.confirmPlay,
          confirmCancel: game.confirmCancel,
          ...game.targets,
        };
        // 确认期间不保留「点击跳过」热区，避免被误认为还能跳过结算。
        delete game.targets.skip;
      } else if (jokerInfo !== null) {
        // 详情卡打开时把主按钮放到最前，避免被背后同位置的手牌 / 跳过热区吃掉；
        // 其余热区保留，由 onTap 统一拦截（不能穿透到出牌 / 选牌）。
        game.targets = { jokerInfo: game.jokerInfoClose, ...game.targets };
      }
      next = game;
    } else if (screen === 'shop') {
      const unlock = shopUnlock(run ? run.state.teaching : false, run ? run.state.ante : 1);
      next = computeShopLayout(spec, {
        offerCount: run && run.shop ? run.shop.offers.length : unlock.offerCount,
        // 不开放出售时不生成 sell 热区；小丑仍照常展示。
        ownedCount: run && unlock.allowReroll ? run.state.jokers.length : 0,
        showReroll: unlock.allowReroll,
        settlementOpen: Boolean(settlement),
        settlementDetailOpen: Boolean(settlement) && settlementDetail,
      });
    } else {
      next = computeResultLayout(spec, { assistOffer: assistOfferVisible() });
    }
    layoutCache = next;
    return next;
  }

  // -------------------------------------------------------------------------
  // 存储（只经 Pal）
  // -------------------------------------------------------------------------

  function loadSave()       {
    let raw                = null;
    try {
      raw = pal.storage.get(M1.storageKey);
    } catch {
      raw = null;
    }
    const parsed = parseSave(raw);
    saveFile = parsed.file;
    telemetry = normalizeTelemetryEvents(saveFile.meta.settings.telemetry);
    if (parsed.recovered && raw) {
      try {
        pal.storage.set(M1.backupKey, raw);
      } catch {
        // 备份失败不影响继续；原始坏档不再使用。
      }
      showHint(parsed.reason ? '存档已修复：' + parsed.reason : '存档已修复并备份', 2600);
    }
  }

  /** 把当前 run（或空档）写回 storage；失败只提示，不打断游戏。 */
  function writeSave()       {
    try {
      saveFile.run = run ? run.snapshot() : null;
      // 埋点跟着存档走：超出上限由 core/telemetry 截断，不额外膨胀。
      saveFile.meta.settings.telemetry = telemetry;
      pal.storage.set(M1.storageKey, serializeSave(saveFile));
    } catch {
      showHint('存档写入失败', 2200);
    }
  }

  // -------------------------------------------------------------------------
  // 埋点（docs/新手傻瓜化改造方案.md §6；只做记录，不参与规则）
  // -------------------------------------------------------------------------

  /** 记一条事件；自动带上当前 Ante / 盲注与 `b`（本关标记），便于回填“过没过”。 */
  function record(
    name        ,
    data                                                   = {},
  )       {
    const fields                                                   = {};
    if (run) {
      fields.ante = run.state.ante;
      fields.blindKind = run.state.blind;
      fields.b = String(run.state.ante) + ':' + run.state.blind;
    }
    telemetry = appendTelemetryEvent(telemetry, {
      n: name,
      t: Math.round(pal.now()),
      ...fields,
      ...data,
    });
  }

  // -------------------------------------------------------------------------
  // 循环 / 帧统计
  // -------------------------------------------------------------------------

  let rafId = 0;
  let stopped = false;
  let lastFrameAt = 0;
  let lastPaintAt = 0;
  let frames = 0;
  let avgFrameMs = 16.7;
  let degraded = false;
  const frameSamples           = [];
  let sampleSum = 0;
  let dirty = true;
  let frameTick = 0;

  function pushFrameSample(dt        )       {
    frameSamples.push(dt);
    sampleSum += dt;
    if (frameSamples.length > FRAME_SAMPLE_COUNT) {
      const removed = frameSamples.shift();
      if (removed !== undefined) sampleSum -= removed;
    }
    if (frameSamples.length === 0) return;
    avgFrameMs = sampleSum / frameSamples.length;
    if (!degraded && frameSamples.length >= 12 && avgFrameMs > DEGRADE_THRESHOLD_MS) {
      degraded = true;
    }
  }

  function update(now        )       {
    if (hintText && now >= hintUntil) {
      hintText = '';
      dirty = true;
    }
    if (autoplay) stepAutoplay(now);
    if (!resolve) return;

    const elapsed = (now - resolve.startAt) * resolve.speed;
    const total = resolve.steps.length;
    if (total === 0) {
      resolve.done = true;
      resolve.doneAt = now;
      finishResolve();
      return;
    }
    let index = 0;
    let acc = 0;
    while (index < resolve.durations.length && elapsed >= acc + resolve.durations[index]) {
      acc += resolve.durations[index];
      index += 1;
    }
    const progress = index < resolve.durations.length
      ? Math.max(0, Math.min(1, (elapsed - acc) / resolve.durations[index]))
      : 1;
    resolve.progress = progress;
    if (index !== resolve.index) {
      resolve.index = index;
      dirty = true;
    }
    if (!resolve.done && index >= total) {
      resolve.done = true;
      resolve.doneAt = now;
      dirty = true;
    }
    if (resolve.done) {
      if (now - resolve.doneAt >= RESOLVE_TAIL_MS) finishResolve();
    }
  }

  function frame()       {
    if (stopped) return;
    rafId = pal.raf(frame);
    const now = pal.now();
    frameTick += 1;
    if (frameTick % 45 === 0) syncScreen();
    if (lastFrameAt > 0) {
      const dt = now - lastFrameAt;
      if (dt > 0 && dt < 500) pushFrameSample(dt);
    }
    lastFrameAt = now;

    update(now);

    if (dirty || resolve) {
      const minGap = degraded ? 30 : 13;
      if (now - lastPaintAt >= minGap) {
        paint();
        lastPaintAt = now;
      }
    }
  }

  // -------------------------------------------------------------------------
  // 视图组装
  // -------------------------------------------------------------------------

  function levelOf(ante        , blind                   )         {
    const index = blind === 'small' ? 1 : blind === 'big' ? 2 : 3;
    return (ante - 1) * 3 + index;
  }

  function interestFor(money        )         {
    return Math.min(INTEREST.max, Math.floor(money / INTEREST.per));
  }

  function nextBlindInfo(state          )                                           {
    const factor = state.assist ? ASSIST.targetFactor : 1;
    const scaled = (value        )         => Math.round(value * factor);
    if (state.blind === 'small') {
      return {
        label: '第 ' + String(state.ante) + ' 轮 · 大关',
        target: scaled(targetRow(state.ante).big),
      };
    }
    if (state.blind === 'big') {
      return {
        label: '第 ' + String(state.ante) + ' 轮 · 关底',
        target: scaled(targetRow(state.ante).boss),
      };
    }
    if (state.ante >= ENDLESS.anteLimit) return null;
    const nextAnte = state.ante + 1;
    return {
      label: '第 ' + String(nextAnte) + ' 轮 · 小关' + (nextAnte > M1.anteMax ? ' · 无尽' : ''),
      target: scaled(targetRow(nextAnte).small),
    };
  }

  function buildBreakdown(result             )                 {
    const cardChipsById                         = {};
    const jokerById                                                                 = {};
    let baseChips = 0;
    let baseMult = 0;
    let cardChips = 0;
    let jokerChips = 0;
    let jokerMult = 0;
    let xmult = 1;
    for (const step of result.steps) {
      if (step.source === 'hand') {
        baseChips = step.chips ?? 0;
        baseMult = step.mult ?? 0;
        continue;
      }
      if (step.source.startsWith('card:')) {
        const id = step.source.slice('card:'.length);
        const amount = step.chips ?? 0;
        cardChips += amount;
        cardChipsById[id] = (cardChipsById[id] ?? 0) + amount;
        continue;
      }
      if (step.source.startsWith('joker:')) {
        const id = step.source.slice('joker:'.length);
        const entry = jokerById[id] ?? { chips: 0, mult: 0, xmult: 1 };
        if (step.chips !== undefined) {
          entry.chips += step.chips;
          jokerChips += step.chips;
        }
        if (step.mult !== undefined) {
          entry.mult += step.mult;
          jokerMult += step.mult;
        }
        if (step.xmult !== undefined) {
          entry.xmult *= step.xmult;
          xmult *= step.xmult;
        }
        jokerById[id] = entry;
      }
    }
    return {
      steps: result.steps,
      baseChips,
      baseMult,
      cardChips,
      jokerChips,
      jokerMult,
      xmult,
      chips: result.chips,
      mult: result.mult,
      total: result.total,
      cardChipsById,
      jokerById,
    };
  }

  function baseStepDuration(step           )         {
    if (step.source === 'hand') return 460;
    if (step.source.startsWith('card:')) return 250;
    if (step.source.startsWith('joker:')) return 560;
    if (step.source === 'boss') return 640;
    return 380;
  }

  function makeDurations(steps                      , slow         )           {
    const factor = slow ? 1.75 : 1;
    let durations = steps.map((step) => Math.round(baseStepDuration(step) * factor));
    const cap = slow ? RESOLVE_FIRST_CAP_MS : RESOLVE_CAP_MS;
    const total = durations.reduce((sum, value) => sum + value, 0);
    if (total > cap) {
      const scale = cap / total;
      durations = durations.map((value) => Math.max(90, Math.round(value * scale)));
    }
    // 默认 1.5 倍速放在 cap 之后：cap 仍按原速上限限制，最终总时长约为原来的 2/3。
    durations = durations.map((value) =>
      Math.max(RESOLVE_MIN_STEP_MS, Math.round(value / RESOLVE_DEFAULT_SPEED)),
    );
    return durations;
  }

  function tutorialCardIds()           {
    if (!tutorial || tutorial.stage !== 'select' || !run || !run.blind) return [];
    if (run.blind.state.selected.length > 0) return [];
    return run.blind.state.hand
      .filter((card) => card.suit === 'D')
      .slice(0, 5)
      .map((card) => card.id);
  }

  /** 已完成带练局数；老档没有这个字段时按“已过带练期”处理，避免老玩家突然被接管。 */
  function guidedRunsDone()         {
    const raw = saveFile.meta.settings.guidedRuns;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return Math.min(M1.teachingRuns, Math.max(0, Math.floor(raw)));
    }
    return saveFile.meta.settings.tutorialDone ? M1.teachingRuns : 0;
  }

  /** 连续失败局数：旧档缺省 0；非数字 / 负数 / 小数统一规范化。 */
  function failStreak()         {
    const raw = saveFile.meta.settings.failStreak;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return Math.max(0, Math.floor(raw));
    }
    return 0;
  }

  function bumpFailStreak(delta        )       {
    saveFile.meta.settings.failStreak = Math.max(0, failStreak() + delta);
  }

  /** 失败页是否提供「开启新手辅助继续」：连续 2 次失败，且本局没开辅助。 */
  function assistOfferVisible()          {
    if (screen !== 'result' || !run) return false;
    return run.state.result === 'lost' && run.state.assist === false && failStreak() >= 2;
  }

  /** 当前是否处于带练期：本局标记优先，其次是本局还没开始时的存档进度。 */
  function teachingActive()          {
    if (run) return run.state.teaching || run.state.tutorial;
    return !saveFile.meta.settings.tutorialDone || guidedRunsDone() < M1.teachingRuns;
  }

  /** 是否把推荐展示给玩家：带练期全给；之后只有“决定过关 / 明显更优”。 */
  function recommendationVisible(rec                           )                            {
    if (!rec) return false;
    return teachingActive() || rec.confidence !== 'none';
  }

  /** 展示档位：带练期统一记 teaching，之后按 confidence。 */
  function recommendationTier(
    rec                           ,
  )                                             {
    if (teachingActive()) return 'teaching';
    return rec ? rec.confidence : 'none';
  }

  /**
   * 中部右上角槽位同一时刻只放一个热区：
   * 有推荐 → recommend；正式期无推荐且本局没用过 → autoplay；否则留空。
   * 托管进行中槽位仍是 autoplay（点击 = 停止托管）。
   */
  function gameTopSlot()                                    {
    if (screen !== 'game' || !run || !run.blind) return 'none';
    if (autoplay) return 'autoplay';
    if (resolve) return 'none';
    if (run.blind.state.phase !== 'select') return 'none';
    const recommendation = run.recommend();
    if (recommendationVisible(recommendation)) return 'recommend';
    if (!recommendation) return 'none';
    if (teachingActive() || run.state.autoplayUsed) return 'none';
    return 'autoplay';
  }

  /** 推荐被选中后，把这组牌稳定移到手牌最前，让玩家一眼看出这是一手。 */
  function prioritizeRecommended(picked                           )       {
    if (!picked || !run || !run.blind) return;
    run.blind.prioritize(picked.cards.map((card) => card.id));
  }

  /**
   * 默认选中推荐牌：带练期、或这一手“不按推荐就过不了”时才自动选中。
   * 普通局面下只显示推荐角标，不替玩家做决定。
   */
  function autoSelectRecommended()       {
    selectStartedAt = pal.now();
    if (!run) return;
    const recommendation = run.recommend();
    if (!recommendation) return;
    // 托管不是玩家决策：不写推荐展示 / 隐藏事件，避免污染 §6 的正式期决策点。
    if (!autoplay) {
      if (recommendationVisible(recommendation)) {
        record('recommend_show', {
          tier: recommendationTier(recommendation),
          best: recommendation.score.total,
          runnerUp: recommendation.runnerUpTotal ?? 0,
          lead: recommendation.lead ?? 0,
          teaching: teachingActive(),
        });
      } else {
        record('recommend_hidden', {
          tier: recommendation.confidence,
          best: recommendation.score.total,
          runnerUp: recommendation.runnerUpTotal ?? 0,
          lead: recommendation.lead ?? 0,
        });
      }
    }
    const decisive =
      teachingActive() || recommendation.confidence === 'decisive';
    if (!decisive) return;
    const picked = run.applyRecommendation();
    if (!picked) return;
    prioritizeRecommended(picked);
    invalidateLayout();
    dirty = true;
  }

  /**
   * 进入 Boss 关（Ante ≥ 2，即第 6 关起）时先盖一张「关底预告」。
   * 教学局 / 第 1 个 Boss 不弹，避免过早；只在进关与续玩恢复时触发。
   */
  function maybeShowBossPreview()       {
    if (screen !== 'game' || !run || !run.blind) return;
    if (run.state.blind !== 'boss' || run.state.ante < 2) return;
    const blind = run.blind;
    const boss = blind.boss;
    if (!boss) return;
    const tip = bossTipOf(boss, blind.target, blind.state.handsLeft, blind.state.hand);
    bossPreview = {
      name: boss.name,
      text: boss.text,
      tip: tip ?? '先看上面这条限制，再决定怎么打',
      target: blind.target,
      handsLeft: blind.state.handsLeft,
    };
    invalidateLayout();
    dirty = true;
  }

  /** 关掉预告卡；玩家确认后才恢复选牌 / 出牌。 */
  function dismissBossPreview()       {
    if (!bossPreview) return;
    bossPreview = null;
    invalidateLayout();
    pal.vibrate('light');
    dirty = true;
  }

  /**
   * 打开跟班详情卡：只在局内选牌阶段、且没有其它遮罩 / 托管时允许。
   * 与拖动换位区分：只有「按下抬起未移动」的轻点才会走到这里。
   */
  function openJokerInfo(index        )       {
    if (screen !== 'game' || !run || resolve || autoplay || bossPreview || playConfirm) return;
    if (!run.blind || run.blind.state.phase !== 'select') return;
    if (!Number.isInteger(index) || index < 0 || index >= run.state.jokers.length) return;
    jokerInfo = index;
    invalidateLayout();
    pal.vibrate('light');
    dirty = true;
  }

  function closeJokerInfo()       {
    if (jokerInfo === null) return;
    jokerInfo = null;
    invalidateLayout();
    pal.vibrate('light');
    dirty = true;
  }

  function hudView(liveScore        , projected               )          {
    const state = run ? run.state : null;
    const blind = run ? run.blind : null;
    const boss = blind ? blind.boss : null;
    const water = boss ? boss.mods.includes('water_no_discard') : false;
    return {
      ante: state ? state.ante : 1,
      blind: state ? BLIND_LABEL[state.blind] : '小关',
      levelIndex: state ? levelOf(state.ante, state.blind) : 1,
      levelTotal: (run ? run.anteMax : M1.anteMax) * 3,
      endless: Boolean(state && state.ante > M1.anteMax),
      target: blind ? blind.target : run ? run.target : 0,
      score: liveScore,
      assist: state ? state.assist : false,
      money: state ? state.money : 0,
      // 利息延后展示：Ante 1 不出现「利息 +0」，但结算照常计算。
      interest: state && state.ante >= 2 ? interestFor(state.money) : 0,
      projected,
      lastHand: blind ? blind.state.handsLeft === 1 : false,
      handsLeft: blind ? blind.state.handsLeft : 0,
      handsTotal: blind ? blind.state.handsTotal : M1.hands,
      discardsLeft: blind ? blind.state.discardsLeft : 0,
      discardsTotal: water ? 0 : M1.discards,
      bossName: boss ? boss.name : null,
      bossText: boss ? boss.text : null,
      jokerCount: state ? state.jokers.length : 0,
      seed: formatRunSeed(state ? state.seed : ''),
    };
  }

  function resolveView()                     {
    if (!resolve) return null;
    const total = resolve.steps.length;
    const current = total > 0
      ? resolve.steps[resolve.done ? total - 1 : Math.min(resolve.index, total - 1)]
      : null;
    let currentCardId                = null;
    let currentJokerIndex = -1;
    if (current && current.source.startsWith('card:')) {
      currentCardId = current.source.slice('card:'.length);
    } else if (current && current.source.startsWith('joker:') && run) {
      const id = current.source.slice('joker:'.length);
      currentJokerIndex = run.state.jokers.findIndex((joker) => joker.def.id === id);
    }
    return {
      steps: resolve.steps,
      index: resolve.index,
      progress: resolve.done ? 1 : resolve.progress,
      done: resolve.done,
      current,
      currentCardId,
      currentJokerIndex,
      speed: resolve.speed,
    };
  }

  function buildGameView(layout            )           {
    const blind = run ? run.blind : null;
    const state = blind ? blind.state : null;
    const preview = run ? run.preview() : null;
    let chips = 0;
    let mult = 0;
    let total = 0;
    let projected                = null;
    let evalLabel = '选择手牌';
    let previewOn = false;
    let scoringIds           = [];
    let liveScore = state ? state.score : 0;
    let breakdown                        = null;
    let coach                = null;
    let liveEval                  = null;
    let livePlayedCount = 0;
    const rawRecommendation =
      !resolve && state && state.phase === 'select' && run ? run.recommend() : null;
    const recommendation = recommendationVisible(rawRecommendation)
      ? rawRecommendation
      : null;

    if (resolve) {
      const steps = resolve.steps;
      const step = resolve.done
        ? steps[steps.length - 1]
        : steps[Math.min(resolve.index, steps.length - 1)];
      chips = step ? step.chipsAfter : 0;
      mult = step ? step.multAfter : 0;
      total = Math.floor(chips) * Math.floor(mult);
      if (resolve.done) total = resolve.result.total;
      evalLabel = resolve.label || '计分中';
      previewOn = true;
      scoringIds = steps
        .filter((item) => item.source.startsWith('card:'))
        .map((item) => item.source.slice('card:'.length));
      breakdown = buildBreakdown(resolve.result);
      livePlayedCount = state ? state.lastPlayed.length : 0;
      if (state) liveScore = state.score - resolve.result.total + total;
    } else if (preview) {
      chips = preview.score.chips;
      mult = preview.score.mult;
      total = preview.score.total;
      // 玩家不关心「Lv.」；只显示强化了几次（Lv.1 = 未强化，不加后缀）。
      evalLabel = preview.eval.level > 1
        ? preview.eval.label + ' · 强化+' + String(preview.eval.level - 1)
        : preview.eval.label;
      previewOn = true;
      scoringIds = preview.score.steps
        .filter((item) => item.source.startsWith('card:'))
        .map((item) => item.source.slice('card:'.length));
      breakdown = buildBreakdown(preview.score);
      liveEval = preview.eval;
      livePlayedCount = state ? state.selected.length : 0;
      projected = liveScore + total;
    }

    if (!resolve && tutorial && tutorial.stage === 'select' && state) {
      if (state.selected.length === 0) {
        coach = '先点高亮的 5 张方块，凑成同花';
      } else if (preview && projected !== null && blind && projected >= blind.target) {
        coach = '这一手就能过关，点「出牌」';
      } else {
        coach = '再凑大一点的牌型，或点「出牌」';
      }
    }

    const liveViews = jokerLiveViews(
      run ? run.state.jokers : [],
      breakdown ?? (recommendation ? buildBreakdown(recommendation.score) : null),
      liveEval ?? recommendation?.eval ?? null,
      livePlayedCount || (recommendation ? recommendation.cards.length : 0),
      state ? state.handsLeft : 0,
      state ? state.hand.length : 0,
      run ? run.state.money : 0,
      state ? state.discardsLeft : 0,
    );
    const infoJoker =
      jokerInfo !== null && run ? run.state.jokers[jokerInfo] ?? null : null;
    const infoLive = infoJoker && jokerInfo !== null ? liveViews[jokerInfo] : null;

    return {
      layout,
      hud: hudView(liveScore, projected),
      jokers: run ? run.state.jokers : [],
      hand: state ? state.hand : [],
      selectedIds: state ? state.selected : [],
      scoringIds,
      evalLabel,
      chips,
      mult,
      total,
      projected,
      previewOn,
      breakdown,
      resolve: resolveView(),
      drag:
        pointer.dragging && pointer.dragFrom >= 0
          ? { from: pointer.dragFrom, x: pointer.x, y: pointer.y }
          : null,
      coach,
      tutorialIds: tutorialCardIds(),
      jokerLive: liveViews,
      jokerInfo: infoJoker && infoLive
        ? {
            name: infoJoker.def.name,
            text: infoJoker.def.text,
            liveText: infoLive.text,
            tone: infoLive.tone,
            hue: infoJoker.def.hue,
            glyph: infoJoker.def.glyph,
          }
        : null,
      recommend: recommendation
        ? { label: recommendation.eval.label, total: recommendation.score.total }
        : null,
      autoplay: autoplay ? 'active' : layout.topSlot === 'autoplay' ? 'idle' : null,
      bossPreview: bossPreview ? { ...bossPreview } : null,
      playConfirm: playConfirm ? { ...playConfirm } : null,
      // 预告卡里的「你该怎么打」已经复用同一句应对，遮罩下不再重复画左上角提示。
      bossTip: bossPreview
        ? null
        : bossTipOf(
            blind ? blind.boss : null,
            blind ? blind.target : 0,
            state ? state.handsLeft : 0,
            state ? state.hand : [],
          ),
      hint: hintText || null,
    };
  }

  function homeSaveSummary()                   {
    const saved = saveFile.run;
    if (!saved) return null;
    return {
      ante: saved.ante,
      tutorial: saved.tutorial === true,
      blindLabel: BLIND_LABEL[saved.blind],
      totalScore: saved.totalScore,
      money: saved.money,
      blindsCleared: saved.stats.blindsCleared,
      blindTotal: (saved.tutorial ? 1 : M1.anteMax) * 3,
      endless: !saved.tutorial && saved.ante > M1.anteMax,
    };
  }

  /**
   * 商店推荐：最多一件。
   * 带练期教学优先，保证新手一定买得起、一定买到；
   * 正式期必须「买完仍 ≥$5」且是「小丑 / 某牌型第一次升级」，否则留白。
   */
  function shopRecommendationIndex(
    shop                                 ,
    money        ,
    jokerCount        ,
    teaching         ,
  )         {
    let recommended = -1;
    let bestScore = -1;
    for (let i = 0; i < shop.offers.length; i++) {
      const offer = shop.offers[i];
      if (offer.sold || offer.cost > money) continue;
      let score        ;
      if (offer.kind === 'joker') {
        if (jokerCount >= M1.jokerSlots) continue;
        const def = JOKER_BY_ID[offer.id];
        const rarity = def ? def.rarity : 1;
        if (teaching) {
          score = 100 + rarity * 10 + offer.cost / 100;
        } else {
          if (money - offer.cost < INTEREST.per) continue;
          score = rarity * 10 - offer.cost / 10;
        }
      } else {
        const currentLevel = Math.max(1, offer.level - 1);
        if (currentLevel >= M1.handLevelMax) continue;
        if (teaching) {
          score = 40 + offer.level + offer.cost / 100;
        } else {
          // 只推荐第一次升级（Lv.1 → Lv.2）；继续堆等级不再主动提示。
          if (currentLevel > 1) continue;
          if (money - offer.cost < INTEREST.per) continue;
          score = 5 - offer.cost / 10;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        recommended = i;
      }
    }
    return recommended;
  }

  function buildShopView(layout            )           {
    const state = run ? run.state : null;
    const shop = run ? run.shop : null;
    const offers                     = [];
    if (shop) {
      for (let i = 0; i < shop.offers.length; i++) {
        const offer = shop.offers[i];
        if (offer.kind === 'joker') {
          const def = JOKER_BY_ID[offer.id];
          const full = state ? state.jokers.length >= M1.jokerSlots : false;
          const affordable = state ? state.money >= offer.cost : false;
          offers.push({
            index: i,
            kind: 'joker',
            title: def ? def.name : offer.id,
            text: def ? def.text : '',
            subtitle: def
              ? def.rarity === 3
                ? '稀有'
                : def.rarity === 2
                  ? '罕见'
                  : '普通'
              : '',
            rarity: def ? def.rarity : 1,
            hue: def ? def.hue : 160,
            glyph: def ? def.glyph : '?',
            cost: offer.cost,
            sold: offer.sold,
            affordable,
            available: !offer.sold && affordable && !full,
            blockedReason: offer.sold
              ? '已售罄'
              : !affordable
                ? '金币不足'
                : full
                  ? '跟班槽已满'
                  : null,
          });
        } else {
          const meta = HAND_TABLE[offer.id];
          const affordable = state ? state.money >= offer.cost : false;
          const current = Math.max(1, offer.level - 1);
          const maxed = current >= M1.handLevelMax;
          const gainLevels = Math.max(0, offer.level - current);
          // 结果导向：直接告诉玩家买完这一级会多多少点数 / 倍率。
          const text = !meta
            ? '强化 +' + String(gainLevels)
            : maxed
              ? '已满级'
              : '买后：基础点数 +' +
                String(meta.chipsPerLevel * gainLevels) +
                ' · 基础倍率 +' +
                String(meta.multPerLevel * gainLevels);
          offers.push({
            index: i,
            kind: 'upgrade',
            title: meta ? meta.label : offer.id,
            text,
            subtitle: '牌型强化',
            cost: offer.cost,
            sold: offer.sold,
            currentLevel: current,
            level: offer.level,
            affordable,
            available: !offer.sold && affordable && !maxed,
            blockedReason: offer.sold
              ? '已售罄'
              : !affordable
                ? '金币不足'
                : maxed
                  ? '牌型已满级'
                  : null,
          });
        }
      }
    }

    // 只推荐一件。带练期总给一件；之后只推荐“买完还留得住利息”的明确好货。
    const recommendedIndex =
      shop && state
        ? shopRecommendationIndex(shop, state.money, state.jokers.length, teachingActive())
        : -1;
    for (let i = 0; i < offers.length; i++) {
      offers[i].recommended = i === recommendedIndex;
      if (offers[i].recommended && offers[i].kind === 'joker') {
        offers[i].subtitle = '推荐 · ' + offers[i].subtitle;
      }
    }
    const recommendation =
      recommendedIndex >= 0 ? offers[recommendedIndex] : null;
    const ante = state ? state.ante : 1;
    const showInterest = ante >= 2;
    const coach = settlement
      ? null
      : tutorial && tutorial.stage === 'shop'
        ? recommendation
          ? showInterest
            ? '先买带「推荐」的「' + recommendation.title + '」，或留钱拿存钱奖励。'
            : '先买带「推荐」的「' + recommendation.title + '」吧。'
          : showInterest
            ? '第一次过关：先买一张跟班，或留钱拿存钱奖励。'
            : '第一次过关：先买一张跟班吧。'
        : recommendation
          ? showInterest
            ? '推荐买「' + recommendation.title + '」；钱不够就留钱拿存钱奖励。'
            : '推荐买「' + recommendation.title + '」。'
          : null;

    return {
      layout,
      money: state ? state.money : 0,
      ante,
      blind: state ? BLIND_LABEL[state.blind] : '',
      offers,
      owned: run ? run.state.jokers : [],
      showReroll: layout.showReroll,
      rerollCost: shop ? shop.rerollCost : M1.rerollBase,
      lastReward: state ? state.lastReward : null,
      interest: state && showInterest ? interestFor(state.money) : 0,
      next: state ? nextBlindInfo(state) : null,
      settlement,
      settlementDetail,
      recommendation: recommendation
        ? { index: recommendedIndex, title: recommendation.title }
        : null,
      coach,
      hint: hintText || null,
      seed: formatRunSeed(state ? state.seed : ''),
    };
  }

  function buildResultView(layout              )                    {
    if (!run) return null;
    const state = run.state;
    const best = state.stats.bestHand;
    return {
      layout,
      won: state.result === 'won',
      ante: state.ante,
      anteMax: run.anteMax,
      tutorial: run.tutorial,
      baseCleared: state.baseCleared,
      endless: !run.tutorial && state.ante > M1.anteMax,
      totalScore: state.totalScore,
      blindsCleared: state.stats.blindsCleared,
      bestLabel: best ? best.label : '—',
      bestTotal: best ? best.total : 0,
      money: state.money,
      bestScore: saveFile.meta.bestScore,
      bestAnte: saveFile.meta.bestAnte,
      handsPlayed: state.stats.handsPlayed,
      loss: state.result === 'lost' ? lastLoss : null,
      canRetry: run.canRetry,
      assistOffer: assistOfferVisible(),
      seed: formatRunSeed(state.seed),
      hint: hintText || null,
    };
  }

  function paint()       {
    if (!renderer) return;
    if (isLandscape(screenInfo)) {
      renderer.drawRotate();
      frames += 1;
      dirty = false;
      return;
    }
    // 每次重绘先清屏：弹层 / 页签切换时避免上一帧的文字透出来。
    ctx.clearRect(0, 0, designSpec.width, designSpec.height);
    const layout = getLayout();
    if (screen === 'home') {
      const view           = {
        layout: layout              ,
        howtoOpen,
        howtoPage,
        title: M1.title,
        subtitle: M1.subtitle,
        startLabel: saveFile.meta.settings.tutorialDone ? '开始新局' : '开始教学',
        assistOn: saveFile.meta.settings.assist !== false,
        version: M1.version,
        hasSave: Boolean(saveFile.run),
        save: homeSaveSummary(),
        bestAnte: saveFile.meta.bestAnte,
        bestScore: saveFile.meta.bestScore,
        runs: saveFile.meta.runs,
        wins: saveFile.meta.wins,
        hint: hintText || null,
      };
      renderer.drawHome(view);
    } else if (screen === 'game') {
      renderer.drawGame(buildGameView(layout              ));
    } else if (screen === 'shop') {
      renderer.drawShop(buildShopView(layout              ));
    } else {
      const view = buildResultView(layout                );
      if (!view) {
        // 理论不可达；兜底回主页，避免白屏
        screen = 'home';
        invalidateLayout();
        dirty = true;
        return;
      }
      renderer.drawResult(view);
    }
    frames += 1;
    dirty = false;
  }

  // -------------------------------------------------------------------------
  // 输入
  // -------------------------------------------------------------------------

  const pointer = {
    active: false,
    startX: 0,
    startY: 0,
    x: 0,
    y: 0,
    moved: false,
    dragFrom: -1,
    dragging: false,
    tapKey: null                 ,
    pointerId: -1,
  };

  function designPoint(p            )                           {
    const pt = toDesignPoint(screenInfo, p.x, p.y);
    return {
      x: Math.max(0, Math.min(designSpec.width, pt.x)),
      y: Math.max(0, Math.min(designSpec.height, pt.y)),
    };
  }

  function targetAt(layout           , x        , y        )                {
    for (const key of Object.keys(layout.targets)) {
      const rect = layout.targets[key];
      // 选中的手牌会上浮 16px，命中框同步向上扩一点，避免点空
      if (key.startsWith('card:')) {
        if (x >= rect.x && x <= rect.x + rect.w && y >= rect.y - 16 && y <= rect.y + rect.h) {
          return key;
        }
        continue;
      }
      if (rectContains(rect, x, y)) return key;
    }
    return null;
  }

  function jokerSlotAt(layout            , x        , y        )         {
    if (!run) return -1;
    const count = run.state.jokers.length;
    for (let i = 0; i < count && i < layout.slots.length; i++) {
      if (rectContains(layout.slots[i], x, y)) return i;
    }
    return -1;
  }

  function nearestSlot(layout            , x        )         {
    if (!run) return 0;
    const count = run.state.jokers.length;
    let best = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < count; i++) {
      const slot = layout.slots[i];
      const d = Math.abs(slot.x + slot.w / 2 - x);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  function showHint(text        , ms = HINT_MS)       {
    hintText = text;
    hintUntil = pal.now() + ms;
    dirty = true;
  }

  // -------------------------------------------------------------------------
  // 托管一关（正式期、无推荐可展示时可用；每局 1 次）
  // -------------------------------------------------------------------------

  function startAutoplay()       {
    if (!run || screen !== 'game' || resolve) return;
    if (gameTopSlot() !== 'autoplay') {
      if (run.state.autoplayUsed) showHint('本局托管已用过', 1800);
      return;
    }
    if (!run.markAutoplayUsed()) {
      showHint('本局托管已用过', 1800);
      return;
    }
    autoplay = { nextAt: pal.now(), hands: 0 };
    selectStartedAt = pal.now();
    record('autoplay', { action: 'start', hands: 0 });
    showHint('托管中：点任意位置可接管', 1400);
    writeSave();
    pal.vibrate('medium');
    invalidateLayout();
    dirty = true;
  }

  function stopAutoplay(reason        , message         , ms = 2400)       {
    const active = autoplay;
    if (!active) return;
    autoplay = null;
    record('autoplay', { action: 'stop', hands: active.hands, reason });
    if (message) showHint(message, ms);
    writeSave();
    invalidateLayout();
    dirty = true;
  }

  /** 与 scripts/sim.mjs 一致：不在最优组合里、筹码最低的最多 5 张。 */
  function autoplayDiscardIds(hand                 , rec                    )           {
    const keep = new Set(rec.cards.map((card) => card.id));
    const candidates                                                     = [];
    for (const card of hand) {
      if (keep.has(card.id)) continue;
      candidates.push({ id: card.id, chips: cardChips(card), rank: card.rank });
    }
    candidates.sort((a, b) => a.chips - b.chips || a.rank - b.rank);
    return candidates.slice(0, 5).map((item) => item.id);
  }

  function selectCardsById(ids                   )       {
    if (!run) return;
    run.clearSelection();
    for (const id of ids) run.toggleSelect(id);
  }

  function stepAutoplay(now        )       {
    const active = autoplay;
    if (!active) return;
    if (now < active.nextAt) return;
    if (screen !== 'game' || !run) {
      stopAutoplay('screen');
      return;
    }
    if (resolve) return; // 托管出牌后会立即结算，正常不会停在这里。
    const blind = run.blind;
    if (!blind || blind.state.phase !== 'select') {
      stopAutoplay('state');
      return;
    }
    const state = blind.state;
    const recommendation = run.recommend();
    if (!recommendation) {
      stopAutoplay('no-hand', '托管结束：无牌可打', 2400);
      return;
    }

    // 与 scripts/sim.mjs 同口径：本手最优 + 当前分 < 目标、还剩多手、还有弃牌时，
    // 弃掉不在最优组合里的低筹码牌，把机会留给下一手；否则直接打最优。
    const shouldDiscard =
      state.handsLeft > 1 &&
      state.discardsLeft > 0 &&
      recommendation.score.total + state.score < blind.target;
    if (shouldDiscard) {
      const picks = autoplayDiscardIds(state.hand, recommendation);
      if (picks.length > 0) {
        const discardsBefore = state.discardsLeft;
        selectCardsById(picks);
        doDiscard();
        if (blind.state.discardsLeft < discardsBefore) {
          showHint('托管：弃 ' + String(picks.length) + ' 张找更大牌型', 1200);
          active.nextAt = now + AUTOPLAY_STEP_MS;
          dirty = true;
          return;
        }
      }
    }

    // 选推荐牌 → 出牌：复用现有 doPlay / finishResolve，不复制第二套结算逻辑。
    selectCardsById([]);
    run.applyRecommendation();
    const rescueBefore = run.state.rescueUsed;
    doPlay();
    const played = resolve;
    if (!played) {
      const blindAfterFail = run.blind;
      const stillSelecting = blindAfterFail !== null && blindAfterFail.state.phase === 'select';
      stopAutoplay('no-play', stillSelecting ? '托管结束：无牌可打' : undefined, 2400);
      return;
    }
    const total = played.result.total;
    const handLabel = played.label || recommendation.eval.label;
    // 托管跳过逐张动画：立即结算，随后只在 hint 里报一句结果。
    finishResolve();
    active.hands += 1;

    if (active.hands >= AUTOPLAY_MAX_HANDS) {
      stopAutoplay('limit', '托管结束：已到自动出牌上限', 2400);
      return;
    }
    if (screen === 'shop') {
      stopAutoplay('passed', '托管结束：本关过了', 2800);
      return;
    }
    if (screen === 'result') {
      if (run.state.result === 'won') {
        stopAutoplay('won', '托管结束：通关', 2800);
      } else {
        const gap = lastLoss ? lastLoss.gap : 0;
        stopAutoplay('lost', '托管结束：还差 ' + String(gap) + ' 分', 2800);
      }
      return;
    }
    const nextBlindSession = run.blind;
    if (!nextBlindSession || nextBlindSession.state.phase !== 'select') {
      stopAutoplay('state');
      return;
    }
    const rescueText = run.state.rescueUsed && !rescueBefore ? ' · 补一手' : '';
    showHint('托管：' + handLabel + ' ' + String(total) + ' 分' + rescueText, 1200);
    active.nextAt = now + AUTOPLAY_STEP_MS;
    dirty = true;
  }

  /** 关闭玩法说明并记录停留时长（§6 howto_open）。 */
  function closeHowto()       {
    if (!howtoOpen) return;
    howtoOpen = false;
    record('howto_open', {
      page: howtoPage,
      dwellMs: howtoOpenedAt > 0 ? Math.max(0, Math.round(pal.now() - howtoOpenedAt)) : 0,
    });
    howtoOpenedAt = 0;
    invalidateLayout();
    dirty = true;
  }

  function dismissSettlement()       {
    if (!settlement) return;
    settlement = null;
    settlementDetail = false;
    invalidateLayout();
    pal.vibrate('light');
    dirty = true;
  }

  function onDown(p            )       {
    if (stopped) return;
    const pt = designPoint(p);
    pointer.active = true;
    pointer.startX = pt.x;
    pointer.startY = pt.y;
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.moved = false;
    pointer.dragFrom = -1;
    pointer.dragging = false;
    pointer.tapKey = null;
    pointer.pointerId = p.id;

    if (isLandscape(screenInfo)) return;

    const layout = getLayout();
    if (screen === 'game' && !resolve && !playConfirm && jokerInfo === null && run) {
      const slot = jokerSlotAt(layout              , pt.x, pt.y);
      if (slot >= 0) {
        pointer.dragFrom = slot;
      }
    }
    if (resolve) {
      pointer.tapKey = 'skip';
    } else if (settlement) {
      // 结算层：只有「怎么算的？ / 收起明细」例外，点其它任何位置都关闭浮层进商店。
      pointer.tapKey = targetAt(layout, pt.x, pt.y) === 'settlementDetail'
        ? 'settlementDetail'
        : 'settlement';
    } else {
      pointer.tapKey = targetAt(layout, pt.x, pt.y);
    }
    // 详情卡打开时，点空白处 / 遮罩也需要走 onTap 关闭，不能被当作“没点到东西”。
    if (jokerInfo !== null && !pointer.tapKey) pointer.tapKey = 'jokerInfoOutside';
  }

  function onMove(p            )       {
    if (!pointer.active || stopped) return;
    if (p.id !== pointer.pointerId) return;
    const pt = designPoint(p);
    pointer.x = pt.x;
    pointer.y = pt.y;
    const dx = pt.x - pointer.startX;
    const dy = pt.y - pointer.startY;
    if (!pointer.moved && dx * dx + dy * dy > 14 * 14) pointer.moved = true;

    if (pointer.dragFrom >= 0 && pointer.moved) {
      if (!pointer.dragging) {
        pointer.dragging = true;
        pointer.tapKey = null;
      }
      dirty = true;
    }
  }

  function onUp(p            )       {
    if (!pointer.active || stopped) return;
    if (p.id !== pointer.pointerId) return;
    // 托管期间点屏幕任意位置（含托管按钮 / 空白处）= 立即接管，
    // 不再把这次点击派发成出牌、弃牌或跳过，避免误触。
    if (autoplay) {
      pointer.active = false;
      pointer.dragging = false;
      pointer.dragFrom = -1;
      pointer.tapKey = null;
      pointer.moved = false;
      stopAutoplay('takeover', '已接管', 1800);
      return;
    }
    const pt = designPoint(p);
    const layout = getLayout();

    if (pointer.dragging && pointer.dragFrom >= 0 && screen === 'game' && run) {
      const gameLayout = layout              ;
      const inRow =
        pt.y >= gameLayout.jokers.y - 40 &&
        pt.y <= gameLayout.jokers.y + gameLayout.jokers.h + 40;
      if (inRow) {
        const to = nearestSlot(gameLayout, pt.x);
        if (to !== pointer.dragFrom && run.reorderJoker(pointer.dragFrom, to)) {
          pal.vibrate('medium');
          invalidateLayout();
          dirty = true;
        } else {
          dirty = true;
        }
      } else {
        dirty = true;
      }
    } else if (pointer.tapKey) {
      onTap(pointer.tapKey, pt.x, pt.y);
    }

    pointer.active = false;
    pointer.dragging = false;
    pointer.dragFrom = -1;
    pointer.tapKey = null;
    pointer.moved = false;
  }

  function onCancel()       {
    pointer.active = false;
    pointer.dragging = false;
    pointer.dragFrom = -1;
    pointer.tapKey = null;
    pointer.moved = false;
    dirty = true;
  }

  function onTap(key        , x        , y        )       {
    if (isLandscape(screenInfo)) return;

    // 跟班详情卡打开时整屏被遮罩：只有「知道了」/ 再点同一张跟班能关，
    // 点卡片外任意位置也关闭；所有点击都不穿透到选牌 / 出牌 / 弃牌 / 推荐 / 托管。
    if (jokerInfo !== null) {
      const sameJoker =
        key.startsWith('joker:') &&
        Number(key.slice('joker:'.length)) === jokerInfo;
      const layout = getLayout()              ;
      if (key === 'jokerInfo' || sameJoker || !rectContains(layout.jokerInfoPanel, x, y)) {
        closeJokerInfo();
      }
      return;
    }

    // 关底预告打开时整屏被遮罩：只有主按钮能关闭，其它点击一律不穿透。
    if (bossPreview) {
      if (key === 'bossPreview') dismissBossPreview();
      return;
    }

    // 首次出牌确认卡打开时只有「取消 / 打出」有效，其它点击一律不穿透。
    if (playConfirm) {
      if (key === 'confirmPlay') acceptPlayConfirm();
      else if (key === 'confirmCancel') cancelPlayConfirm();
      return;
    }

    if (screen === 'game') {
      if (resolve) {
        skipResolve();
        return;
      }
      if (!run) return;
      if (key.startsWith('joker:')) {
        // 拖动换位由 onUp 的 dragging 分支处理；这里只接「按下抬起未移动」的轻点。
        if (pointer.dragging) return;
        openJokerInfo(Number(key.slice('joker:'.length)));
        return;
      }
      if (key.startsWith('card:')) {
        toggleCard(key.slice('card:'.length));
        return;
      }
      if (key === 'play') {
        requestPlay();
        return;
      }
      if (key === 'discard') {
        doDiscard();
        return;
      }
      if (key === 'sortRank') {
        run.sortHand('rank');
        pal.vibrate('light');
        invalidateLayout();
        dirty = true;
        return;
      }
      if (key === 'sortSuit') {
        run.sortHand('suit');
        pal.vibrate('light');
        invalidateLayout();
        dirty = true;
        return;
      }
      if (key === 'recommend') {
        applyRecommendedSelection();
        return;
      }
      if (key === 'autoplay') {
        startAutoplay();
        return;
      }
      return;
    }

    if (screen === 'home') {
      if (howtoOpen) {
        const layout = getLayout()              ;
        if (key === 'howtoTab:0') {
          howtoPage = 0;
          dirty = true;
          return;
        }
        if (key === 'howtoTab:1') {
          howtoPage = 1;
          dirty = true;
          return;
        }
        // 点面板外或关闭按钮都关掉
        if (key === 'closeHowto' || !rectContains(layout.howtoPanel, x, y)) {
          closeHowto();
        }
        return;
      }
      if (key === 'start') {
        startNewRun();
        return;
      }
      if (key === 'continue') {
        continueRun();
        return;
      }
      if (key === 'howto') {
        howtoOpen = true;
        howtoPage = 0;
        howtoOpenedAt = pal.now();
        invalidateLayout();
        dirty = true;
        return;
      }
      if (key === 'assist') {
        toggleAssist();
        return;
      }
      return;
    }

    if (screen === 'shop') {
      if (!run) return;
      if (settlement) {
        if (key === 'settlementDetail') {
          settlementDetail = !settlementDetail;
          pal.vibrate('light');
          invalidateLayout();
          dirty = true;
          return;
        }
        dismissSettlement();
        return;
      }
      if (key.startsWith('buy:')) {
        buyOffer(Number(key.slice('buy:'.length)));
        return;
      }
      if (key.startsWith('sell:')) {
        sellJoker(Number(key.slice('sell:'.length)));
        return;
      }
      if (key === 'reroll') {
        rerollShop();
        return;
      }
      if (key === 'next') {
        nextBlind();
        return;
      }
      return;
    }

    if (screen === 'result') {
      if (key === 'assist') {
        startAssistContinue();
        return;
      }
      if (key === 'restart') {
        if (run && run.canRetry) {
          retryRunBlind();
          return;
        }
        startNewRun();
        return;
      }
      if (key === 'home') {
        goHome();
        return;
      }
    }
  }

  // -------------------------------------------------------------------------
  // 流程 / 动作
  // -------------------------------------------------------------------------

  /** 失败页「开启新手辅助继续」：写设置、清零连续失败，立刻开一局新的辅助局。 */
  function startAssistContinue()       {
    if (!assistOfferVisible()) return;
    saveFile.meta.settings.assist = true;
    saveFile.meta.settings.failStreak = 0;
    // 复用现有 retry 事件，来源枚举里的「降难度」。
    record('retry', { source: 'assist' });
    startNewRun();
  }

  function startNewRun()       {
    const tutorialRun = !saveFile.meta.settings.tutorialDone;
    const teaching = tutorialRun || guidedRunsDone() < M1.teachingRuns;
    // 教学局沿用固定种子（首手同花 664 的验收锚点）；其余每局新抽 8 位种子。
    const previousSeed = run ? run.state.seed : null;
    let seed = tutorialRun ? M1.seed : randomRunSeed(pal.now(), Math.random());
    // 快速重开可能落在同一毫秒：与上一局撞种子时再抽，最多 4 次。
    for (let i = 0; i < 4 && previousSeed !== null && seed === previousSeed; i++) {
      seed = randomRunSeed(pal.now() + i, Math.random());
    }
    run = new RunSession({
      seed,
      tutorial: tutorialRun,
      teaching,
      assist: saveFile.meta.settings.assist !== false,
    });
    resultRecorded = false;
    autoplay = null;
    bossPreview = null;
    playConfirm = null;
    jokerInfo = null;
    resolve = null;
    settlement = null;
    settlementDetail = false;
    lastLoss = null;
    tutorial = tutorialRun ? { stage: 'select' } : null;
    howtoOpen = false;
    howtoPage = 0;
    screen = 'game';
    record('run_start', {
      first: tutorialRun,
      tutorial: tutorialRun,
      teaching,
      guidedRuns: guidedRunsDone(),
      assist: saveFile.meta.settings.assist !== false,
    });
    autoSelectRecommended();
    writeSave();
    pal.vibrate('medium');
    invalidateLayout();
    dirty = true;
  }

  function continueRun()       {
    if (!saveFile.run) return;
    try {
      run = RunSession.fromSave(saveFile.run);
    } catch {
      saveFile.run = null;
      writeSave();
      showHint('存档无法读取，请开始新局', 2200);
      invalidateLayout();
      dirty = true;
      return;
    }
    autoplay = null;
    bossPreview = null;
    playConfirm = null;
    jokerInfo = null;
    resolve = null;
    settlement = null;
    settlementDetail = false;
    lastLoss = null;
    tutorial = null;
    howtoOpen = false;
    const phase = run.state.phase;
    if (phase === 'shop') {
      screen = 'shop';
      resultRecorded = false;
    } else if (phase === 'result') {
      screen = 'result';
      resultRecorded = true;
    } else {
      screen = 'game';
      resultRecorded = false;
    }
    if (screen === 'game') {
      autoSelectRecommended();
      maybeShowBossPreview();
    }
    pal.vibrate('light');
    invalidateLayout();
    dirty = true;
  }

  function goHome()       {
    run = null;
    saveFile.run = null;
    resultRecorded = false;
    autoplay = null;
    bossPreview = null;
    playConfirm = null;
    jokerInfo = null;
    resolve = null;
    settlement = null;
    settlementDetail = false;
    lastLoss = null;
    tutorial = null;
    howtoOpen = false;
    howtoPage = 0;
    screen = 'home';
    writeSave();
    invalidateLayout();
    dirty = true;
  }

  /** 主页新手辅助开关：只影响下一局新开的 run，不中途改当前局。 */
  function toggleAssist()       {
    const on = saveFile.meta.settings.assist !== false;
    saveFile.meta.settings.assist = !on;
    const suffix = saveFile.run ? ' · 下一局生效' : '';
    showHint(
      !on
        ? '新手辅助已开：+1 出牌 · 目标 -20%' + suffix
        : '新手辅助已关：原难度' + suffix,
      2600,
    );
    writeSave();
    pal.vibrate('light');
    invalidateLayout();
    dirty = true;
  }

  function toggleCard(id        )       {
    if (!run) return;
    const was = run.isSelected(id);
    run.toggleSelect(id);
    if (!was && !run.isSelected(id)) {
      showHint('最多选 5 张牌');
      pal.vibrate('heavy');
      return;
    }
    pal.vibrate('light');
    dirty = true;
  }

  /**
   * 手动点「出牌」的入口：
   * - 选牌为空 / 无出牌次数 / 托管 / 预告打开 → 沿用原有提示或直接出牌；
   * - 未确认过且本手有预览分 → 先弹一次确认卡；
   * - 已确认过 → 直接走原出牌流程。
   */
  function requestPlay()       {
    if (!run || screen !== 'game' || resolve) return;
    // 托管自动出牌不弹确认：stepAutoplay 本来就直接调 doPlay，这里再兜一层。
    if (autoplay || bossPreview) return;
    const preview = run.preview();
    if (!preview) {
      // 没选牌时不弹卡，让现有 doPlay 给出「先选 1–5 张牌」。
      doPlay();
      return;
    }
    if (saveFile.meta.settings.playConfirmed === true) {
      doPlay();
      return;
    }
    playConfirm = { total: preview.score.total, label: preview.eval.label };
    invalidateLayout();
    pal.vibrate('light');
    dirty = true;
  }

  /** 确认卡点「打出」：先落盘 playConfirmed，再执行原有出牌流程。 */
  function acceptPlayConfirm()       {
    if (!playConfirm) return;
    playConfirm = null;
    saveFile.meta.settings.playConfirmed = true;
    writeSave();
    invalidateLayout();
    pal.vibrate('medium');
    dirty = true;
    doPlay();
  }

  /** 确认卡点「取消」：只关闭卡片，不消耗状态、不写出牌、不写 playConfirmed。 */
  function cancelPlayConfirm()       {
    if (!playConfirm) return;
    playConfirm = null;
    invalidateLayout();
    pal.vibrate('light');
    dirty = true;
  }

  function doPlay()       {
    if (!run) return;
    // 出牌即进入结算：详情卡属于选牌阶段的临时浮层，必须立即收起。
    jokerInfo = null;
    const blindBefore = run.blind;
    const handsBefore = blindBefore ? blindBefore.state.handsLeft : 0;
    const firstPlay = Boolean(tutorial) && run.state.stats.handsPlayed === 0;

    // 记录决策质量：是否照着推荐选、有没有改选更低分的组合、想了多久。
    const recommendation = run.recommend();
    const shown = recommendationVisible(recommendation);
    const tier = shown ? recommendationTier(recommendation) : 'none';
    const selectedIds = new Set(run.selectedCards.map((card) => card.id));
    const recommendedIds = shown && recommendation ? recommendation.cards : [];
    const accepted =
      recommendedIds.length > 0 &&
      recommendedIds.length === selectedIds.size &&
      recommendedIds.every((card) => selectedIds.has(card.id));
    // 托管节奏由程序控制，不算玩家决策耗时。
    const decisionMs = autoplay
      ? 0
      : selectStartedAt > 0
        ? Math.max(0, Math.round(pal.now() - selectStartedAt))
        : 0;
    const previewBefore = run.preview();

    const outcome = run.play();
    if (!outcome) {
      showHint(
        blindBefore && blindBefore.state.handsLeft <= 0 ? '没有出牌次数了' : '先选 1–5 张牌',
      );
      pal.vibrate('heavy');
      return;
    }

    const bestTotal = recommendation ? recommendation.score.total : outcome.result.total;
    record('hand_play', {
      type: previewBefore ? previewBefore.eval.type : '',
      total: outcome.result.total,
      handsLeft: handsBefore,
      decisionMs,
      tier,
      accepted,
      choseBelow: shown && outcome.result.total < bestTotal,
      best: bestTotal,
      ...(autoplay ? { autoplay: true } : {}),
    });
    if (shown) {
      record('recommend_accept', {
        tier,
        accepted,
        best: bestTotal,
        chosen: outcome.result.total,
      });
    }

    const preview = previewBefore;
    const steps = outcome.result.steps;
    const durations = makeDurations(steps, firstPlay);
    resolve = {
      steps,
      index: 0,
      startAt: pal.now(),
      durations,
      speed: 1,
      progress: 0,
      done: false,
      doneAt: 0,
      label: preview
        ? preview.eval.level > 1
          ? preview.eval.label + ' · 强化+' + String(preview.eval.level - 1)
          : preview.eval.label
        : '',
      result: outcome.result,
    };
    if (steps.length === 0) {
      resolve.done = true;
      resolve.doneAt = pal.now();
    }
    // Boss 通灵：打出不足 5 张时本次 0 分，给一条可读提示。
    if (
      blindBefore &&
      blindBefore.state.requiredPlay > 0 &&
      outcome.played.length < blindBefore.state.requiredPlay
    ) {
      showHint('通灵：未打满 5 张，本次 0 分', 2200);
    }
    if (tutorial && tutorial.stage === 'select') tutorial = { stage: 'resolve' };
    pal.vibrate('medium');
    invalidateLayout();
    dirty = true;
  }

  function skipResolve()       {
    if (!resolve) return;
    if (resolve.done) {
      resolve.doneAt = pal.now() - RESOLVE_TAIL_MS;
      finishResolve();
      return;
    }
    if (resolve.speed === 1) {
      const now = pal.now();
      const elapsed = (now - resolve.startAt) * resolve.speed;
      resolve.speed = 2;
      resolve.startAt = now - elapsed / 2;
      dirty = true;
      return;
    }
    resolve.index = resolve.steps.length;
    resolve.progress = 1;
    resolve.done = true;
    resolve.doneAt = pal.now() - RESOLVE_TAIL_MS;
    finishResolve();
  }

  function finishResolve()       {
    const active = resolve;
    resolve = null;
    hintText = '';
    if (!run || !active) {
      dirty = true;
      return;
    }
    const rescued = run.finishResolve();
    if (rescued === 'rescued') {
      record('retry', { source: 'rescue' });
      showHint('差一点！再补一手', 2800);
      pal.vibrate('heavy');
    }
    const blind = run.blind;
    const blindKey = String(run.state.ante) + ':' + run.state.blind;
    const blindInfo = blind
      ? {
          blindLabel: '第 ' + String(run.state.ante) + ' 轮 · ' + BLIND_LABEL[run.state.blind],
          target: blind.target,
          score: blind.state.score,
          handsLeft: blind.state.handsLeft,
        }
      : null;

    // 本关真的结束才回填“过没过”；「差一点补一手」把本关救回来时还在同一关。
    if (blind && (blind.state.phase === 'won' || blind.state.phase === 'lost')) {
      telemetry = markBlindOutcome(telemetry, blindKey, blind.state.phase === 'won');
    }

    if (blind && (blind.state.phase === 'won' || blind.state.phase === 'lost')) {
      const outcome = run.finishBlind();
      if (outcome === 'shop') {
        const milestone = run.state.ante === M1.anteMax && run.state.blind === 'boss';
        const reward = run.state.lastReward;
        settlement = blindInfo && reward
          ? {
              blindLabel: blindInfo.blindLabel,
              reward,
              moneyBefore: run.state.money - reward.total,
              moneyAfter: run.state.money,
              handsLeft: blindInfo.handsLeft,
              milestone,
            }
          : null;
        // 每次新结算浮层默认收起「怎么算的？」。
        settlementDetail = false;
        if (milestone) showHint('正式 12 关通关！继续挑战无尽', 3200);
        screen = 'shop';
        resultRecorded = false;
        if (tutorial) tutorial = { stage: 'shop' };
        record('shop_enter', { money: run.state.money, offers: run.shop ? run.shop.offers.length : 0 });
        shopRecommendedIndex = run.shop
          ? shopRecommendationIndex(
              run.shop,
              run.state.money,
              run.state.jokers.length,
              teachingActive(),
            )
          : -1;
        const shopOffer = shopRecommendedIndex >= 0 && run.shop
          ? run.shop.offers[shopRecommendedIndex]
          : null;
        if (shopOffer) {
          record('shop_recommend_show', {
            kind: shopOffer.kind,
            id: shopOffer.id,
            cost: shopOffer.cost,
            money: run.state.money,
          });
        }
        writeSave();
        pal.vibrate('medium');
      } else if (outcome === 'won' || outcome === 'lost') {
        settlement = null;
        settlementDetail = false;
        if (outcome === 'lost' && blindInfo) {
          record('blind_fail', {
            blindLabel: blindInfo.blindLabel,
            gap: Math.max(0, blindInfo.target - blindInfo.score),
            score: blindInfo.score,
            target: blindInfo.target,
            discardsLeft: blind ? blind.state.discardsLeft : 0,
          });
        }
        lastLoss = outcome === 'lost' && blindInfo
          ? {
              blindLabel: blindInfo.blindLabel,
              target: blindInfo.target,
              score: blindInfo.score,
              gap: Math.max(0, blindInfo.target - blindInfo.score),
            }
          : null;
        if (tutorial) tutorial = null;
        if (run.tutorial) {
          // 教学局不计入 runs / wins；通关后解锁完整 12 关。
          if (outcome === 'won') {
            const priorGuidedRuns = guidedRunsDone();
            saveFile.meta.settings.tutorialDone = true;
            // 教学局算带练期的第 1 局；老档已过带练期则保持 3。
            saveFile.meta.settings.guidedRuns = Math.min(
              M1.teachingRuns,
              Math.max(1, priorGuidedRuns),
            );
            resultRecorded = true;
          }
        } else if (!resultRecorded) {
          saveFile.meta = recordRun(saveFile.meta, run.snapshot());
          if (run.state.teaching) {
            saveFile.meta.settings.guidedRuns = Math.min(
              M1.teachingRuns,
              guidedRunsDone() + 1,
            );
          }
          // 只有正式结算（非教学局、计入战绩）才更新连续失败：输了 +1，赢了归零。
          if (outcome === 'won') {
            saveFile.meta.settings.failStreak = 0;
          } else {
            bumpFailStreak(1);
          }
          resultRecorded = true;
        }
        record('run_end', {
          won: outcome === 'won',
          tutorial: run.tutorial,
          teaching: run.state.teaching,
          totalScore: run.state.totalScore,
          blindsCleared: run.state.stats.blindsCleared,
          ante: run.state.ante,
          baseCleared: run.state.baseCleared,
          endless: !run.tutorial && run.state.ante > M1.anteMax,
          guidedRuns: guidedRunsDone(),
        });
        screen = 'result';
        writeSave();
        pal.vibrate(outcome === 'won' ? 'heavy' : 'medium');
      }
    } else if (rescued) {
      // 补一手优先：不要被钩子 / 引导提示覆盖掉“差一点”的反馈。
      if (tutorial && tutorial.stage === 'resolve') tutorial = { stage: 'select' };
    } else if (blind && blind.boss && blind.boss.mods.includes('hook_discard_2')) {
      showHint('钩子：随机弃掉 2 张手牌', 1800);
      if (tutorial && tutorial.stage === 'resolve') tutorial = { stage: 'select' };
    } else if (tutorial && tutorial.stage === 'resolve') {
      tutorial = { stage: 'select' };
    }

    if (screen === 'game' && run && run.blind && run.blind.state.phase === 'select') {
      autoSelectRecommended();
    }
    // 每手落一次档：埋点与“差一点补一手”都要能在刷新后续上。
    writeSave();
    invalidateLayout();
    dirty = true;
  }

  function doDiscard()       {
    if (!run) return;
    const tier = recommendationTier(run.recommend());
    const outcome = run.discard();
    if (!outcome) {
      const blind = run.blind;
      showHint(blind && blind.state.discardsLeft <= 0 ? '没有弃牌次数了' : '先选 1–5 张牌');
      pal.vibrate('heavy');
      return;
    }
    record('discard', { count: outcome.discarded.length, tier });
    const growth = outcome.growth.filter((g) => g.added !== 0);
    if (growth.length > 0) {
      const parts           = [];
      for (const item of growth) {
        const def = JOKER_BY_ID[item.id];
        parts.push((def ? def.name : item.id) + ' +' + item.added);
      }
      showHint(parts.join(' · '), 1800);
    }
    autoSelectRecommended();
    pal.vibrate('medium');
    invalidateLayout();
    dirty = true;
  }

  function buyOffer(index        )       {
    if (!run || !run.shop) return;
    const shop = run.shop;
    const offer = shop.offers[index];
    if (!offer) return;
    const recommended = index === shopRecommendedIndex;
    const kind = offer.kind;
    const cost = offer.cost;
    if (offer.sold) {
      showHint('该商品已售罄');
      return;
    }
    if (run.state.money < offer.cost) {
      showHint('金币不足');
      pal.vibrate('heavy');
      return;
    }
    if (offer.kind === 'joker' && run.state.jokers.length >= M1.jokerSlots) {
      showHint('跟班槽已满');
      pal.vibrate('heavy');
      return;
    }
    if (offer.kind === 'upgrade' && (run.state.handLevels[offer.id] ?? 1) >= M1.handLevelMax) {
      showHint('牌型已满级');
      pal.vibrate('heavy');
      return;
    }
    if (!run.buy(index)) {
      showHint('暂时无法购买');
      pal.vibrate('heavy');
      return;
    }
    record('shop_buy', {
      kind,
      cost,
      money: run.state.money,
      recommended,
    });
    if (recommended) record('shop_recommend_accept', { kind, cost });
    writeSave();
    pal.vibrate('medium');
    invalidateLayout();
    dirty = true;
  }

  function sellJoker(index        )       {
    if (!run || !run.shop) return;
    if (!run.sell(index)) {
      showHint('无法出售该跟班');
      return;
    }
    writeSave();
    pal.vibrate('light');
    invalidateLayout();
    dirty = true;
  }

  function rerollShop()       {
    if (!run) return;
    if (!run.shop) return;
    const rerollCost = run.shop.rerollCost;
    if (run.state.money < rerollCost) {
      showHint('金币不足');
      pal.vibrate('heavy');
      return;
    }
    if (!run.reroll()) {
      showHint('暂时无法重掷');
      pal.vibrate('heavy');
      return;
    }
    record('shop_reroll', {
      cost: rerollCost,
      count: run.shop ? run.shop.rerollCount : 0,
    });
    shopRecommendedIndex = run.shop
      ? shopRecommendationIndex(
          run.shop,
          run.state.money,
          run.state.jokers.length,
          teachingActive(),
        )
      : -1;
    const rerolled = shopRecommendedIndex >= 0 && run.shop ? run.shop.offers[shopRecommendedIndex] : null;
    if (rerolled) {
      record('shop_recommend_show', {
        kind: rerolled.kind,
        id: rerolled.id,
        cost: rerolled.cost,
        money: run.state.money,
      });
    }
    writeSave();
    pal.vibrate('medium');
    invalidateLayout();
    dirty = true;
  }

  function nextBlind()       {
    if (!run) return;
    const leaveData = {
      money: run.state.money,
      jokers: run.state.jokers.length,
      rerolled: run.shop ? run.shop.rerollCount : 0,
      bought: run.state.stats.jokersBought,
    };
    record('shop_leave', leaveData);
    if (!run.nextBlind()) {
      showHint('已经没有下一关了');
      pal.vibrate('heavy');
      return;
    }
    screen = 'game';
    autoplay = null;
    bossPreview = null;
    playConfirm = null;
    jokerInfo = null;
    resolve = null;
    settlement = null;
    settlementDetail = false;
    if (tutorial) {
      tutorial = null;
    }
    autoSelectRecommended();
    maybeShowBossPreview();
    writeSave();
    pal.vibrate('medium');
    invalidateLayout();
    dirty = true;
  }

  /** 失败页「重开本关」：回滚到本关开始，保留小丑、金钱与已解锁进度。 */
  function retryRunBlind()       {
    if (!run || !run.retryBlind()) {
      showHint('没有可用的重开次数', 1800);
      pal.vibrate('heavy');
      return;
    }
    screen = 'game';
    autoplay = null;
    bossPreview = null;
    playConfirm = null;
    jokerInfo = null;
    resolve = null;
    settlement = null;
    settlementDetail = false;
    lastLoss = null;
    tutorial = null;
    resultRecorded = false;
    // 失败时已经记过一次 runs；重开本关不算新的一局，回退这次计数。
    saveFile.meta.runs = Math.max(0, saveFile.meta.runs - 1);
    // 这一局的失败刚记过 failStreak，同样回退；教学局不计入，不能减。
    if (!run.state.tutorial) bumpFailStreak(-1);
    // 带练局数也只在“本局确实被计入带练”时回退；教学局不计入，不能减。
    if (run.state.teaching && !run.state.tutorial) {
      saveFile.meta.settings.guidedRuns = Math.max(0, guidedRunsDone() - 1);
    }
    record('retry', { source: 'free', remaining: run.retriesRemaining });
    autoSelectRecommended();
    writeSave();
    pal.vibrate('medium');
    invalidateLayout();
    dirty = true;
  }

  /** 点「推荐」：直接选中最高分组合，并告诉玩家这手多少分。 */
  function applyRecommendedSelection()       {
    if (!run) return;
    // 推荐角标不可见时（none），右上角不应成为一个隐形外挂。
    if (!recommendationVisible(run.recommend())) return;
    const picked = run.applyRecommendation();
    if (!picked) return;
    prioritizeRecommended(picked);
    showHint('已按推荐选好 · ' + String(picked.score.total) + ' 分', 1800);
    pal.vibrate('light');
    invalidateLayout();
    dirty = true;
  }

  // -------------------------------------------------------------------------
  // 测试钩子
  // -------------------------------------------------------------------------

  function debug()            {
    const layout = getLayout();
    const targets                           = {};
    for (const key of Object.keys(layout.targets)) {
      const rect = layout.targets[key];
      targets[key] = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
    }
    let preview                     = null;
    if (run && screen === 'game') {
      const current = run.preview();
      if (current) {
        preview = {
          type: current.eval.type,
          label: current.eval.label,
          chips: current.score.chips,
          mult: current.score.mult,
          total: current.score.total,
        };
      }
    }

    const blind = run ? run.blind : null;
    const shop = run ? run.shop : null;
    const telemetrySummary = summarizeTelemetry(telemetry);
    const state = {
      screen,
      assistOffer: assistOfferVisible(),
      hasSave: Boolean(saveFile.run),
      howtoPage,
      settlement: Boolean(settlement),
      settlementDetail: Boolean(settlement) && settlementDetail,
      tutorial: tutorial ? tutorial.stage : null,
      autoplay: {
        active: Boolean(autoplay),
        used: run ? run.state.autoplayUsed : false,
      },
      bossPreview: bossPreview ? { name: bossPreview.name } : null,
      playConfirm: Boolean(playConfirm),
      jokerInfo: jokerInfo !== null,
      settings: {
        playConfirmed: saveFile.meta.settings.playConfirmed === true,
      },
      lastLoss,
      resolve: resolve
        ? {
            index: resolve.index,
            total: resolve.steps.length,
            speed: resolve.speed,
            done: resolve.done,
          }
        : null,
      meta: {
        bestScore: saveFile.meta.bestScore,
        bestAnte: saveFile.meta.bestAnte,
        runs: saveFile.meta.runs,
        wins: saveFile.meta.wins,
        guidedRuns: guidedRunsDone(),
        failStreak: failStreak(),
      },
      telemetry: {
        count: telemetry.length,
        summary: telemetrySummary,
        checks: telemetryChecks(telemetrySummary),
      },
      save: saveFile.run
        ? {
            ante: saveFile.run.ante,
            blind: saveFile.run.blind,
            phase: saveFile.run.phase,
            money: saveFile.run.money,
            totalScore: saveFile.run.totalScore,
            endless: Boolean(
              saveFile.run && !saveFile.run.tutorial && saveFile.run.ante > M1.anteMax,
            ),
          }
        : null,
        run: run
          ? {
              seed: run.state.seed,
              assist: run.state.assist,
              tutorial: run.state.tutorial,
              teaching: run.state.teaching,
              autoplayUsed: run.state.autoplayUsed,
              anteMax: run.anteMax,
              anteLimit: run.anteLimit,
              baseCleared: run.state.baseCleared,
              phase: run.state.phase,
              ante: run.state.ante,
              blind: run.state.blind,
              money: run.state.money,
              totalScore: run.state.totalScore,
              result: run.state.result,
              jokers: run.state.jokers.map((joker) => ({
                id: joker.def.id,
                counter: joker.counter,
              })),
              stats: {
                bestHand: run.state.stats.bestHand
                  ? { ...run.state.stats.bestHand }
                  : null,
                maxScore: run.state.stats.maxScore,
                blindsCleared: run.state.stats.blindsCleared,
                jokersBought: run.state.stats.jokersBought,
                handsPlayed: run.state.stats.handsPlayed,
              },
              shop: shop
                ? {
                    rerollCost: shop.rerollCost,
                    rerollCount: shop.rerollCount,
                    offers: shop.offers.map((offer) =>
                      offer.kind === 'joker'
                        ? { kind: 'joker', id: offer.id, cost: offer.cost, sold: offer.sold }
                        : {
                            kind: 'upgrade',
                            id: offer.id,
                            cost: offer.cost,
                            sold: offer.sold,
                            level: offer.level,
                          },
                    ),
                  }
                : null,
              blindState: blind
                ? {
                    seed: blind.state.seed,
                    score: blind.state.score,
                    target: blind.target,
                    baseTarget: blind.state.baseTarget,
                    handsLeft: blind.state.handsLeft,
                    handsTotal: blind.state.handsTotal,
                    discardsLeft: blind.state.discardsLeft,
                    phase: blind.state.phase,
                    requiredPlay: blind.state.requiredPlay,
                    bossId: blind.state.bossId,
                    disabledSuits: blind.state.disabledSuits.slice(),
                    hand: blind.state.hand.map((card) => card.id),
                    selected: blind.state.selected.slice(),
                  }
                : null,
            }
        : null,
      preview,
    };

    return {
      screen,
      targets,
      state,
      preview,
      frames,
      avgFrameMs: Math.round(avgFrameMs * 100) / 100,
    };
  }

  function stop()       {
    stopped = true;
    if (rafId) {
      pal.cancelRaf(rafId);
      rafId = 0;
    }
  }

  // -------------------------------------------------------------------------
  // 启动
  // -------------------------------------------------------------------------

  applyCanvasSize();
  loadSave();

  pal.bindInput({
    down: onDown,
    move: onMove,
    up: onUp,
    cancel: onCancel,
  });

  pal.onShow(() => {
    syncScreen();
    if (!stopped && !rafId) rafId = pal.raf(frame);
    dirty = true;
  });

  // 切后台：主动取消挂起的 rAF 并清零句柄。部分小游戏宿主在 onHide 后不会再
  // 触发已排队的回调，仅靠 onShow 的 !rafId 判断会导致回到前台后永久停帧。
  pal.onHide(() => {
    if (rafId) {
      pal.cancelRaf(rafId);
      rafId = 0;
    }
    if (autoplay) stopAutoplay('hidden');
    if (bossPreview) {
      bossPreview = null;
      invalidateLayout();
    }
    if (playConfirm) {
      playConfirm = null;
      invalidateLayout();
    }
    if (jokerInfo !== null) {
      jokerInfo = null;
      invalidateLayout();
    }
    lastFrameAt = 0;
    // 盲注中不写档：保留本关开始档，避免把中途手牌 / 未结算分数写进去。
    if (run && run.state.phase !== 'blind') writeSave();
  });

  paint();
  onReady?.();
  rafId = pal.raf(frame);

  return { stop, debug };
}

// 供调试时读取类型（不参与运行）
                                       
                           
                                     


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/ui/app.ts