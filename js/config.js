/** 《五张牌》全局配置。M1 起为 4 Ante / 12 关正式数值。 */
                                                           

export const DESIGN_WIDTH = 750;

export const M0 = {
  title: '五张牌',
  subtitle: 'M0 · 单盲注原型',
  version: '0.1.0',
  /** Ante 1 小盲 */
  target: 300,
  hands: 3,
  discards: 2,
  handSize: 8,
  maxPlay: 5,
  maxPickJokers: 3,
  /**
   * 教学局固定种子：保证第一次发牌就能凑出同花，用于“第 1 分钟我懂了”。
   * 其余每局由 core/seed.ts 的 randomRunSeed 现抽 8 位种子。
   * tests/game.test.ts 会断言该种子起手至少 5 张同花。
   */
  seed: 'wuchai-m0-v32',
  /** 推荐起手：一张 +倍率、一张 +筹码，第一手即可看到顺序差异 */
  presetJokers: ['j_heart', 'j_marble'],
  storageKey: 'wuchai.m0.v1',
}         ;

/** M1 一局与系统配置（docs/M1-接口契约.md） */
export const M1 = {
  title: '五张牌',
  subtitle: '正式 12 关 + 无尽',
  version: '0.2.0',
  /** 教学局固定种子：Ante1 小盲沿用，保证首手同花；正式局改为每局现抽。 */
  seed: 'wuchai-m0-v32',
  startMoney: 4,
  anteMax: 4,
  hands: 3,
  discards: 2,
  handSize: 8,
  maxPlay: 5,
  jokerSlots: 5,
  handLevelMax: 10,
  /**
   * 带练局数：教学局算第 1 局，再用 2 局完整局把推荐熟起来。
   * 第 4 局起只在“决定过关 / 明显更优”时推荐（见 core/game.ts RECOMMEND_RULES）。
   */
  teachingRuns: 3,
  rerollBase: 5,
  rerollStep: 1,
  upgradeCost: 3,
  /** 新局免费起手小丑（购买流程之外，保证首关可玩） */
  starterJoker: 'j_heart',
  storageKey: 'wuchai.m1.save.v1',
  backupKey: 'wuchai.m1.save.bak',
}         ;

/** 12 关目标分：行 = Ante-1，列 = 盲注 */
export const BLIND_TARGETS                                                     = [
  { small: 300, big: 450, boss: 600 },
  { small: 800, big: 1200, boss: 1600 },
  { small: 2000, big: 3000, boss: 4000 },
  { small: 5000, big: 7500, boss: 10000 },
];

/**
 * 无尽轮次：正式 12 关（4 轮）之后继续，直到本局失败才结束。
 * 目标分以第 4 轮小关为基数每轮 ×growth；anteLimit 只是状态机 / 存档的硬上限，
 * 不是目标表长度，也不代表玩家成长上限（跟班槽 5、牌型等级 10 不变）。
 */
export const ENDLESS = { growth: 2.5, bigFactor: 1.5, bossFactor: 2, anteLimit: 30 }         ;

/**
 * 第 ante 轮的三关目标分。
 * - 1–4 轮：原样沿用 BLIND_TARGETS，不改一个数字。
 * - 5+ 轮：base = 5000 × growth^(ante-4)，big / boss 都用同一未取整 base 相乘，
 *   避免逐轮取整累积误差。
 */
export function targetRow(ante        )                                      {
  const safeAnte = typeof ante === 'number' && Number.isFinite(ante)
    ? Math.max(1, Math.floor(ante))
    : 1;
  if (safeAnte <= M1.anteMax) return BLIND_TARGETS[safeAnte - 1];
  const base =
    BLIND_TARGETS[M1.anteMax - 1].small * ENDLESS.growth ** (safeAnte - M1.anteMax);
  return {
    small: Math.round(base),
    big: Math.round(base * ENDLESS.bigFactor),
    boss: Math.round(base * ENDLESS.bossFactor),
  };
}

export const BLIND_REWARD                                      = {
  small: 3,
  big: 4,
  boss: 5,
};

export const BLIND_LABEL                                      = {
  small: '小关',
  big: '大关',
  boss: '关底',
};

export const INTEREST = { per: 5, max: 5 }         ;

/** 新手辅助：多 1 次出牌、目标打 8 折。 */
export const ASSIST = { targetFactor: 0.8, extraHands: 1 }         ;

/** 商店稀有度权重：普通 70 / 罕见 25 / 稀有 5 */
export const RARITY_WEIGHT                                      = {
  1: 70,
  2: 25,
  3: 5,
};

/** 可升级牌型（同花顺除外） */
export const HAND_UPGRADABLE                      = [
  'four',
  'fullHouse',
  'flush',
  'straight',
  'three',
  'twoPair',
  'pair',
  'high',
];

/**
 * 每关牌堆种子：Ante1 小盲直接用 run seed，保证首关首手同花；
 * 其余盲注按 seed + 关卡派生，保证同 seed 可复现。
 */
export function blindSeed(runSeed        , ante        , blind           )         {
  if (ante === 1 && blind === 'small') return runSeed;
  return `${runSeed}:a${ante}:${blind}`;
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/config.ts