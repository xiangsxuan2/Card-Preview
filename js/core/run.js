/**
 * 一局编排（M1 契约 §8）：正式 4 Ante / 12 关，之后进入无尽轮次直到失败。
 *
 * 负责 Ante / 盲注顺序 / Boss 轮换 / 经济 / 商店 / 小丑与牌型等级，
 * 把单盲注规则全部代理给 GameSession。不写存档、不访问平台 API。
 *
 * - 一局内 Boss 不重复：`mulberry32(`${seed}:boss:${ante}`)` 从未使用的 Boss 中抽 1 个。
 * - 经济：盲注通过奖励 + 剩余出牌 + 利息（基于发奖前 money，上限 5）。
 * - snapshot() 是纯 JSON；phase='blind' 时保存本关开始状态（不保存中途手牌）。
 */
             
           
            
          
       
           
             
           
              
                
           
           
            
           
                  
            
          
              
            
                    
             
              
                 
              
                     
                   
import { GameSession } from './game.js';
import { createShop } from './shop.js';
import { BOSSES, BOSS_BY_ID } from './bossData.js';
import { JOKER_BY_ID } from './jokerData.js';
import { mulberry32 } from './rng.js';
import {
  BLIND_LABEL,
  BLIND_REWARD,
  ENDLESS,
  INTEREST,
  M1,
  blindSeed,
  targetRow,
} from '../config.js';

                         
               
                                           
                     
                                 
                     
                            
                   
  

                        
               
                                 
                    
                         
                    
                                 
                      
                               
                        
                                             
                       
                    
                  
                                      
               
                   
                
                     
                          
                         
                        
                         
                        
                  
                           
                  
                                     
  

function defaultHandLevels()             {
  return {
    high: 1,
    pair: 1,
    twoPair: 1,
    three: 1,
    straight: 1,
    flush: 1,
    fullHouse: 1,
    four: 1,
    straightFlush: 1,
  };
}

function emptyStats()           {
  return {
    bestHand: null,
    maxScore: 0,
    blindsCleared: 0,
    jokersBought: 0,
    handsPlayed: 0,
  };
}

function clampLevel(level         )         {
  if (typeof level !== 'number' || !Number.isFinite(level)) return 1;
  return Math.min(M1.handLevelMax, Math.max(1, Math.floor(level)));
}

function normalizeHandLevels(input                                               )             {
  const levels = defaultHandLevels();
  if (!input) return levels;
  for (const key of Object.keys(levels)              ) {
    levels[key] = clampLevel(input[key]);
  }
  return levels;
}

function cloneBestHand(best                 )                  {
  return best ? { type: best.type, label: best.label, total: best.total } : null;
}

function cloneShop(shop           )            {
  return {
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
    rerollCost: shop.rerollCost,
    rerollCount: shop.rerollCount,
  };
}

function cloneReward(reward                        )                         {
  return reward
    ? {
        base: reward.base,
        jokerBonus: reward.jokerBonus,
        handsBonus: reward.handsBonus,
        interest: reward.interest,
        total: reward.total,
      }
    : null;
}

/**
 * roundEnd + money 效果的每计数方式；口径与 M0 game.ts 一致。
 * handsLeft / jokerCount / counter / money 之外的 per 一律按 0 计。
 */
function roundEndPerCount(
  per                      ,
  effect             ,
  instance               ,
  jokerCount        ,
  handsLeft        ,
  money        ,
)         {
  switch (per) {
    case undefined:
    case 'none':
      return 1;
    case 'handsLeft':
      return handsLeft;
    case 'jokerCount':
      return jokerCount;
    case 'counter':
      return instance.counter;
    case 'money':
      return Math.floor(money / 5);
    case 'discardedCard':
    case 'handCard':
    case 'handSuit':
    case 'discardsLeft':
    case 'scoringCard':
    case 'scoringSuit':
    case 'faceCard':
      return 0;
    default:
      return 0;
  }
}

/** 胜利时所有小丑的 roundEnd money 合计（发奖前 money 参与 per='money'）。 */
function roundEndJokerBonus(
  jokers                          ,
  handsLeft        ,
  money        ,
)         {
  let bonus = 0;
  for (const instance of jokers) {
    for (const effect of instance.def.effects) {
      if (effect.trigger !== 'roundEnd' || effect.op !== 'money') continue;
      const count = roundEndPerCount(
        effect.per,
        effect,
        instance,
        jokers.length,
        handsLeft,
        money,
      );
      bonus += effect.value * count;
    }
  }
  return bonus;
}

const RUN_PHASES                      = ['blind', 'shop', 'result'];
const RUN_RESULTS                       = ['won', 'lost'];
const BLIND_KINDS                       = ['small', 'big', 'boss'];

function isRunPhase(value         )                    {
  return typeof value === 'string' && (RUN_PHASES                     ).includes(value);
}

function isRunResult(value         )                     {
  return typeof value === 'string' && (RUN_RESULTS                     ).includes(value);
}

function isBlindKind(value         )                     {
  return typeof value === 'string' && (BLIND_KINDS                     ).includes(value);
}

export class RunSession {
           state          ;
          currentBlind                     = null;
          shopState                   = null;
  /** phase='blind' 时快照要回退到本关开始，避免恢复后重复计数。 */
          blindStartTotalScore = 0;
          blindStartStats           = emptyStats();
          blindStartJokers              = [];
          blindStartMoney = 0;
          blindStartHandLevels             = defaultHandLevels();
  /** 失败免费重开次数（按局计；不写入存档）。 */
          retriesLeft = 3;
  /** 本关开始快照是否可用；result 存档续玩时为 false，避免回滚到空状态。 */
          retryAllowed = false;

  constructor(config           ) {
    this.state = {
      seed: config.seed,
      tutorial: config.tutorial === true,
      teaching: config.teaching === true || config.tutorial === true,
      rescueUsed: false,
      autoplayUsed: false,
      baseCleared: false,
      assist: config.assist === true,
      ante: 1,
      blind: 'small',
      money: M1.startMoney,
      totalScore: 0,
      jokers: [],
      handLevels: defaultHandLevels(),
      usedBossIds: [],
      bossId: null,
      phase: 'blind',
      result: null,
      stats: emptyStats(),
      lastReward: null,
    };
    // 免费起手小丑（M1.starterJoker；未知 id 时跳过）。
    const starter = JOKER_BY_ID[M1.starterJoker];
    if (starter) this.state.jokers.push({ def: starter, counter: 0 });
    this.startBlind();
  }

  /** 续玩：phase=blind 时按 blindSeed 重建盲注（不恢复中途手牌）。 */
  static fromSave(run         )             {
    const session = new RunSession({
      seed: run.seed,
      tutorial: run.tutorial === true,
      teaching: run.teaching === true,
      assist: run.assist === true,
    });
    session.restore(run);
    return session;
  }

  /** phase === 'blind' 时非 null。 */
  get blind()                     {
    return this.state.phase === 'blind' ? this.currentBlind : null;
  }

  /** phase === 'shop' 时非 null。 */
  get shop()                   {
    return this.state.phase === 'shop' ? this.shopState : null;
  }

  get target()         {
    return this.currentBlind ? this.currentBlind.target : 0;
  }

  /** 本局总共几轮 Ante：教学局 1，正式局 4。 */
  get anteMax()         {
    return this.state.tutorial ? 1 : M1.anteMax;
  }

  /** 无尽模式的状态机 / 存档硬上限：教学局 1，正式局 ENDLESS.anteLimit。 */
  get anteLimit()         {
    return this.state.tutorial ? 1 : ENDLESS.anteLimit;
  }

  get tutorial()          {
    return this.state.tutorial;
  }

  get blindLabel()         {
    return `Ante ${this.state.ante} · ${BLIND_LABEL[this.state.blind]}`;
  }

  // -------------------------------------------------------------------------
  // 盲注操作代理：转发给当前 GameSession，同时维护 totalScore / stats
  // -------------------------------------------------------------------------

  get selectedCards()         {
    return this.blind ? this.blind.selectedCards : [];
  }

  isSelected(cardId        )          {
    return this.blind ? this.blind.isSelected(cardId) : false;
  }

  toggleSelect(cardId        )          {
    return this.blind ? this.blind.toggleSelect(cardId) : false;
  }

  clearSelection()       {
    if (this.blind) this.blind.clearSelection();
  }

  preview()                                                {
    return this.blind ? this.blind.preview() : null;
  }

  /** 当前手牌的最高分组合；非选牌阶段为 null。 */
  recommend()                            {
    return this.blind ? this.blind.recommend() : null;
  }

  /** 一键选中推荐牌。 */
  applyRecommendation()                            {
    return this.blind ? this.blind.applyRecommendation() : null;
  }

  play()                     {
    const blind = this.blind;
    if (!blind) return null;
    const outcome = blind.play();
    if (!outcome) return null;

    const state = this.state;
    const total = outcome.result.total;
    state.totalScore += total;
    state.stats.handsPlayed += 1;
    if (total > state.stats.maxScore) state.stats.maxScore = total;
    this.mergeBestHand(blind.state.bestHand);
    return outcome;
  }

  /**
   * 结算一次出牌。若刚好打光出牌且离目标只差一点（≥90%），
   * 自动补 1 次出牌（每局最多 1 次），返回 'rescued' 供 UI 提示。
   */
  finishResolve()                   {
    const blind = this.blind;
    if (!blind) return null;
    blind.finishResolve();

    if (
      blind.state.phase === 'lost' &&
      !this.state.rescueUsed &&
      blind.state.score >= Math.ceil(blind.state.target * 0.9)
    ) {
      if (blind.grantExtraHand()) {
        this.state.rescueUsed = true;
        return 'rescued';
      }
    }
    return null;
  }

  /**
   * 标记本局已用过「托管一关」：每局 1 次。
   * 返回 true 表示本次标记成功；已经用过时返回 false。
   */
  markAutoplayUsed()          {
    if (this.state.autoplayUsed) return false;
    this.state.autoplayUsed = true;
    return true;
  }

  discard()                        {
    return this.blind ? this.blind.discard() : null;
  }

  reorderJoker(from        , to        )          {
    return this.blind ? this.blind.reorderJoker(from, to) : false;
  }

  sortHand(mode                 )       {
    if (this.blind) this.blind.sortHand(mode);
  }

  // -------------------------------------------------------------------------
  // 关卡结算
  // -------------------------------------------------------------------------

  /** 仅当盲注 phase 为 won / lost 时有效。 */
  finishBlind()                                 {
    const blind = this.currentBlind;
    if (!blind) return null;
    const blindPhase = blind.state.phase;
    if (blindPhase !== 'won' && blindPhase !== 'lost') return null;

    this.mergeBestHand(blind.state.bestHand);

    if (blindPhase === 'lost') {
      this.currentBlind = null;
      this.shopState = null;
      this.state.phase = 'result';
      this.state.result = 'lost';
      this.state.lastReward = null;
      return 'lost';
    }

    const state = this.state;
    // 利息基于发奖前的 money；剩余出牌每 1 次 +$1；盲注基础奖励见 BLIND_REWARD；
    // 小丑的 roundEnd money 也在此结算（契约 RewardBreakdown.jokerBonus）。
    const interest = Math.min(INTEREST.max, Math.floor(state.money / INTEREST.per));
    const handsBonus = blind.state.handsLeft;
    const base = BLIND_REWARD[state.blind];
    const jokerBonus = roundEndJokerBonus(state.jokers, blind.state.handsLeft, state.money);
    const total = base + jokerBonus + handsBonus + interest;
    state.money += total;
    state.stats.blindsCleared += 1;
    state.lastReward = { base, jokerBonus, handsBonus, interest, total };

    this.currentBlind = null;

    // 正式 12 关的关底只是里程碑：记下 baseCleared 后照常进商店，进入无尽轮次。
    if (state.blind === 'boss' && !state.tutorial && state.ante === M1.anteMax) {
      state.baseCleared = true;
    }
    // 理论不可达的保底：真的到达无尽硬上限才按通关收尾。
    if (state.blind === 'boss' && state.ante >= this.anteLimit) {
      this.shopState = null;
      state.phase = 'result';
      state.result = 'won';
      return 'won';
    }

    state.phase = 'shop';
    this.shopState = createShop({
      seed: state.seed,
      ante: state.ante,
      blind: state.blind,
      rerollCount: 0,
      ownedJokerIds: state.jokers.map((joker) => joker.def.id),
      handLevels: state.handLevels,
      teaching: state.teaching,
    });
    return 'shop';
  }

  /** 失败后是否还能免费重开本关。 */
  get canRetry()          {
    return (
      this.state.phase === 'result' &&
      this.state.result === 'lost' &&
      this.retryAllowed &&
      this.retriesLeft > 0
    );
  }

  get retriesRemaining()         {
    return this.retriesLeft;
  }

  /**
   * 失败后免费重开本关：把金钱 / 累计分 / 统计 / 小丑 / 牌型等级回滚到本关开始，
   * 再用同一个 blindSeed 重建盲注（因此手牌和 Boss 都不变）。
   */
  retryBlind()          {
    if (!this.canRetry) return false;
    const state = this.state;

    state.phase = 'blind';
    state.result = null;
    state.lastReward = null;
    state.totalScore = this.blindStartTotalScore;
    state.money = this.blindStartMoney;
    state.stats = this.cloneStats(this.blindStartStats);
    state.handLevels = { ...this.blindStartHandLevels };
    state.jokers = this.blindStartJokers
      .map((saved) => {
        const def = JOKER_BY_ID[saved.id];
        return def ? { def, counter: saved.counter } : null;
      })
      .filter((joker)                         => joker !== null);

    this.retriesLeft -= 1;
    this.shopState = null;
    this.currentBlind = this.createBlindSession();
    return true;
  }

  // -------------------------------------------------------------------------
  // 商店
  // -------------------------------------------------------------------------

  buy(index        )          {
    const shop = this.shop;
    if (!shop) return false;
    if (!Number.isInteger(index) || index < 0 || index >= shop.offers.length) return false;

    const offer = shop.offers[index];
    if (offer.sold) return false;

    const state = this.state;
    if (state.money < offer.cost) return false;

    if (offer.kind === 'joker') {
      if (state.jokers.length >= M1.jokerSlots) return false;
      const def = JOKER_BY_ID[offer.id];
      if (!def) return false;
      state.money -= offer.cost;
      offer.sold = true;
      state.jokers.push({ def, counter: 0 });
      state.stats.jokersBought += 1;
      return true;
    }

    if ((state.handLevels[offer.id] ?? 1) >= M1.handLevelMax) return false;
    state.money -= offer.cost;
    offer.sold = true;
    state.handLevels[offer.id] = Math.min(
      M1.handLevelMax,
      (state.handLevels[offer.id] ?? 1) + 1,
    );
    return true;
  }

  sell(index        )          {
    if (!this.shop) return false;
    const state = this.state;
    if (!Number.isInteger(index) || index < 0 || index >= state.jokers.length) return false;
    const joker = state.jokers[index];
    state.money += Math.floor(joker.def.cost / 2);
    state.jokers.splice(index, 1);
    return true;
  }

  reroll()          {
    const shop = this.shop;
    if (!shop) return false;
    const state = this.state;
    if (state.money < shop.rerollCost) return false;

    state.money -= shop.rerollCost;
    const rerollCount = shop.rerollCount + 1;
    this.shopState = createShop({
      seed: state.seed,
      ante: state.ante,
      blind: state.blind,
      rerollCount,
      ownedJokerIds: state.jokers.map((joker) => joker.def.id),
      handLevels: state.handLevels,
      teaching: state.teaching,
    });
    return true;
  }

  /** 从商店进入下一盲注；phase !== 'shop' 返回 false。 */
  nextBlind()          {
    if (this.state.phase !== 'shop') return false;

    const state = this.state;
    if (state.blind === 'small') {
      state.blind = 'big';
    } else if (state.blind === 'big') {
      state.blind = 'boss';
    } else {
      if (state.ante >= this.anteLimit) return false;
      state.ante += 1;
      state.blind = 'small';
    }

    state.result = null;
    state.lastReward = null;
    state.bossId = null;
    this.shopState = null;
    this.startBlind();
    return true;
  }

  /** 纯 JSON，字段与 SaveRun 完全一致。 */
  snapshot()          {
    const state = this.state;
    const atBlindStart = state.phase === 'blind';
    return {
      seed: state.seed,
      ...(state.tutorial ? { tutorial: true } : {}),
      ...(state.teaching ? { teaching: true } : {}),
      ...(state.rescueUsed ? { rescueUsed: true } : {}),
      ...(state.autoplayUsed ? { autoplayUsed: true } : {}),
      ...(state.baseCleared ? { baseCleared: true } : {}),
      ...(state.assist ? { assist: true } : {}),
      ante: state.ante,
      blind: state.blind,
      money: atBlindStart ? this.blindStartMoney : state.money,
      // 契约：phase='blind' 保存本关开始状态（不保存中途手牌），
      // 累计分、统计、小丑成长计数、金钱与牌型等级也回退到本关开始。
      totalScore: atBlindStart ? this.blindStartTotalScore : state.totalScore,
      jokers: atBlindStart
        ? this.blindStartJokers.map((joker) => ({ ...joker }))
        : state.jokers.map((joker) => ({ id: joker.def.id, counter: joker.counter })),
      handLevels: atBlindStart ? { ...this.blindStartHandLevels } : { ...state.handLevels },
      usedBossIds: state.usedBossIds.slice(),
      bossId: state.bossId,
      phase: state.phase,
      result: state.result,
      shop: state.phase === 'shop' && this.shopState ? cloneShop(this.shopState) : null,
      stats: {
        bestHand: atBlindStart
          ? cloneBestHand(this.blindStartStats.bestHand)
          : cloneBestHand(state.stats.bestHand),
        maxScore: atBlindStart ? this.blindStartStats.maxScore : state.stats.maxScore,
        blindsCleared: atBlindStart
          ? this.blindStartStats.blindsCleared
          : state.stats.blindsCleared,
        jokersBought: atBlindStart
          ? this.blindStartStats.jokersBought
          : state.stats.jokersBought,
        handsPlayed: atBlindStart
          ? this.blindStartStats.handsPlayed
          : state.stats.handsPlayed,
      },
      lastReward: cloneReward(state.lastReward),
    };
  }

  // -------------------------------------------------------------------------
  // 内部
  // -------------------------------------------------------------------------

          startBlind()       {
    const state = this.state;
    state.phase = 'blind';
    state.result = null;
    this.shopState = null;
    this.blindStartTotalScore = state.totalScore;
    this.blindStartStats = this.cloneStats(state.stats);
    this.blindStartJokers = state.jokers.map((joker) => ({
      id: joker.def.id,
      counter: joker.counter,
    }));
    this.blindStartMoney = state.money;
    this.blindStartHandLevels = { ...state.handLevels };
    this.retryAllowed = true;

    if (state.blind === 'boss') {
      const boss = this.pickBoss();
      state.bossId = boss.id;
      if (!state.usedBossIds.includes(boss.id)) state.usedBossIds.push(boss.id);
    } else {
      state.bossId = null;
    }

    this.currentBlind = this.createBlindSession();
  }

          pickBoss()          {
    const state = this.state;
    // 6 个 Boss 用尽后开新周期：保留最近一个 Boss 作为「不连续重复」的边界，
    // 清空记录后再从其余 Boss 抽，保证同周期不重复、跨周期不连续撞同一个。
    if (state.usedBossIds.length >= BOSSES.length) {
      const recent = state.usedBossIds[state.usedBossIds.length - 1];
      state.usedBossIds = [];
      if (recent !== undefined && BOSS_BY_ID[recent]) state.usedBossIds.push(recent);
    }
    const available = BOSSES.filter((boss) => !state.usedBossIds.includes(boss.id));
    const pool = available.length > 0 ? available : BOSSES;
    const rng = mulberry32(`${state.seed}:boss:${state.ante}`);
    return pool[rng.int(pool.length)];
  }

          createBlindSession()              {
    const state = this.state;
    const row = targetRow(state.ante);
    const boss =
      state.blind === 'boss' && state.bossId ? (BOSS_BY_ID[state.bossId] ?? null) : null;

    const config              = {
      seed: blindSeed(state.seed, state.ante, state.blind),
      target: row[state.blind],
      hands: M1.hands,
      discards: M1.discards,
      handSize: M1.handSize,
      maxPlay: M1.maxPlay,
      jokers: state.jokers,
      handLevels: state.handLevels,
      boss,
      money: state.money,
      assist: state.assist,
      ante: state.ante,
      blind: state.blind,
    };
    return new GameSession(config);
  }

          mergeBestHand(best                 )       {
    if (!best) return;
    const current = this.state.stats.bestHand;
    if (current === null || best.total > current.total) {
      this.state.stats.bestHand = {
        type: best.type,
        label: best.label,
        total: best.total,
      };
    }
  }

          restore(run         )       {
    const state = this.state;

    state.seed = typeof run.seed === 'string' ? run.seed : state.seed;
    state.tutorial = run.tutorial === true;
    state.teaching = run.teaching === true || run.tutorial === true;
    state.rescueUsed = run.rescueUsed === true;
    state.autoplayUsed = run.autoplayUsed === true;
    state.baseCleared = run.baseCleared === true;
    state.assist = run.assist === true;
    state.ante = Math.min(this.anteLimit, Math.max(1, Math.floor(run.ante) || 1));
    state.blind = isBlindKind(run.blind) ? run.blind : 'small';
    state.money = Number.isFinite(run.money) ? Math.max(0, Math.floor(run.money)) : 0;
    state.totalScore = Number.isFinite(run.totalScore)
      ? Math.max(0, Math.floor(run.totalScore))
      : 0;
    state.jokers = Array.isArray(run.jokers)
      ? run.jokers
          .map((saved) => {
            const def = JOKER_BY_ID[saved.id];
            if (!def) return null;
            return {
              def,
              counter: Number.isFinite(saved.counter) ? Math.max(0, Math.floor(saved.counter)) : 0,
            };
          })
          .filter((joker)                         => joker !== null)
      : [];
    state.handLevels = normalizeHandLevels(run.handLevels);
    state.usedBossIds = Array.isArray(run.usedBossIds)
      ? run.usedBossIds.filter((id) => typeof id === 'string' && Boolean(BOSS_BY_ID[id]))
      : [];
    state.bossId = typeof run.bossId === 'string' && BOSS_BY_ID[run.bossId] ? run.bossId : null;
    state.phase = isRunPhase(run.phase) ? run.phase : 'blind';
    state.result = isRunResult(run.result) ? run.result : null;
    state.stats = this.normalizeStats(run.stats);
    state.lastReward = cloneReward(run.lastReward ?? null);

    this.currentBlind = null;
    this.shopState = null;
    this.retryAllowed = false;

    if (state.phase === 'blind') {
      if (state.blind === 'boss') {
        const boss = this.restoreBoss();
        state.bossId = boss.id;
        if (!state.usedBossIds.includes(boss.id)) state.usedBossIds.push(boss.id);
      } else {
        state.bossId = null;
      }
      this.blindStartTotalScore = state.totalScore;
      this.blindStartStats = this.cloneStats(state.stats);
      this.blindStartJokers = state.jokers.map((joker) => ({
        id: joker.def.id,
        counter: joker.counter,
      }));
      this.blindStartMoney = state.money;
      this.blindStartHandLevels = { ...state.handLevels };
      this.retryAllowed = true;
      this.currentBlind = this.createBlindSession();
      return;
    }

    if (state.phase === 'shop') {
      this.shopState = run.shop
        ? cloneShop(run.shop)
        : createShop({
            seed: state.seed,
            ante: state.ante,
            blind: state.blind,
            rerollCount: 0,
            ownedJokerIds: state.jokers.map((joker) => joker.def.id),
            handLevels: state.handLevels,
            teaching: state.teaching,
          });
      return;
    }

    // result：不再有盲注与商店。
  }

          restoreBoss()          {
    const state = this.state;
    if (state.bossId && BOSS_BY_ID[state.bossId]) return BOSS_BY_ID[state.bossId];
    return this.pickBoss();
  }

          normalizeStats(input                      )           {
    if (!input) return emptyStats();
    const number = (value         )         =>
      typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
    return {
      bestHand: cloneBestHand(input.bestHand ?? null),
      maxScore: number(input.maxScore),
      blindsCleared: number(input.blindsCleared),
      jokersBought: number(input.jokersBought),
      handsPlayed: number(input.handsPlayed),
    };
  }

          cloneStats(input          )           {
    return {
      bestHand: cloneBestHand(input.bestHand),
      maxScore: input.maxScore,
      blindsCleared: input.blindsCleared,
      jokersBought: input.jokersBought,
      handsPlayed: input.handsPlayed,
    };
  }
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/core/run.ts