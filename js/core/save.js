/**
 * 存档（M1 契约 §9）：解析 / 校验钳制 / 序列化 / 战绩累计 / 版本迁移。
 *
 * 设计约束：
 * - 纯核心逻辑：不访问宿主存储、UI 或平台接口；何时读写由 UI 决定。
 * - 解析永不抛异常：任何损坏都退化为可用存档（至少是空档）。
 * - 原则是“降级保留”：字段可钳制就钳制；本局结构不可用则只丢弃 run，
 *   保留仍然可用的 meta（历史最佳 / 场次 / 设置）。
 * - 版本：SAVE_VERSION = 1；M1 之前没有可迁移的格式，未来版本一律拒绝。
 * - 未知字段一律忽略，不写回。
 */
             
           
            
             
           
                  
           
            
           
           
            
           
          
            
            
                    
import { BOSS_BY_ID } from './bossData.js';
import { JOKER_BY_ID } from './jokerData.js';
import { ENDLESS, HAND_UPGRADABLE, M1 } from '../config.js';

export const SAVE_VERSION = 1;

/** 单个存档 key 序列化后的字节上限（契约 §9：< 100KB）。 */
export const SAVE_MAX_BYTES = 100 * 1024;

const HAND_TYPES                      = [
  'high',
  'pair',
  'twoPair',
  'three',
  'straight',
  'flush',
  'fullHouse',
  'four',
  'straightFlush',
];

const BLIND_KINDS                       = ['small', 'big', 'boss'];
const RUN_PHASES                      = ['blind', 'shop', 'result'];
const RUN_RESULTS                       = ['won', 'lost'];
const REWARD_FIELDS = ['base', 'jokerBonus', 'handsBonus', 'interest', 'total']         ;

                                           

                               
                 
                     
                        
  

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

function isPlainObject(value         )                       {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOneOf                  (pool              , value         )             {
  return typeof value === 'string' && (pool                     ).includes(value);
}

/** 只认自有键，避免把 Object.prototype 上的成员（如 toString）当成合法 id。 */
function hasKey   (record                   , key         )                {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(record, key);
}

/** 非负整数钳制；非数字 / 非有限值退回 fallback。 */
function toCount(value         , fallback = 0)         {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

/** 牌型等级钳制到 1..M1.handLevelMax。 */
function toLevel(value         )         {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.min(M1.handLevelMax, Math.max(1, Math.floor(value)));
}

/** Ante 钳制到 1..ENDLESS.anteLimit（正式里程碑仍是 M1.anteMax）。 */
function toAnte(value         )         {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.min(ENDLESS.anteLimit, Math.max(1, Math.floor(value)));
}

function note(reasons          , reason        )       {
  if (!reasons.includes(reason)) reasons.push(reason);
}

/** 多个修复原因合并成一句简短中文；最多列 3 条。 */
function joinReasons(reasons          )                {
  if (reasons.length === 0) return null;
  const head = reasons.slice(0, 3).join('；');
  return reasons.length > 3 ? `${head}等` : head;
}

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

function defaultStats()           {
  return {
    bestHand: null,
    maxScore: 0,
    blindsCleared: 0,
    jokersBought: 0,
    handsPlayed: 0,
  };
}

function utf8Length(text        )         {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      // 代理对，整体算 4 字节
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

// ---------------------------------------------------------------------------
// 空档
// ---------------------------------------------------------------------------

export function emptyMeta()           {
  return { version: SAVE_VERSION, bestScore: 0, bestAnte: 0, runs: 0, wins: 0, settings: {} };
}

export function emptySaveFile()           {
  return { v: SAVE_VERSION, meta: emptyMeta(), run: null };
}

// ---------------------------------------------------------------------------
// 校验与钳制
// ---------------------------------------------------------------------------

function normalizeMeta(input         , reasons          )           {
  if (!isPlainObject(input)) {
    note(reasons, '元数据损坏，已重置');
    return emptyMeta();
  }

  const bestScore = toCount(input.bestScore);
  // 旧档没有 bestAnte（无尽模式前）；缺字段静默补 0，只有值不合法才记修复原因。
  const hasBestAnte = Object.prototype.hasOwnProperty.call(input, 'bestAnte');
  const bestAnte = hasBestAnte
    ? Math.min(ENDLESS.anteLimit, toCount(input.bestAnte))
    : 0;
  const runs = toCount(input.runs);
  const wins = toCount(input.wins);
  if (bestScore !== input.bestScore) note(reasons, '最佳分已修正');
  if (hasBestAnte && bestAnte !== input.bestAnte) note(reasons, '最深轮次已修正');
  if (runs !== input.runs) note(reasons, '总场次已修正');
  if (wins !== input.wins) note(reasons, '胜场已修正');
  if (input.version !== SAVE_VERSION) note(reasons, '元数据版本已更新');

  let settings                          = {};
  if (isPlainObject(input.settings)) {
    settings = { ...input.settings };
  } else {
    note(reasons, '设置格式非法，已重置');
  }

  return { version: SAVE_VERSION, bestScore, bestAnte, runs, wins, settings };
}

function normalizeBestHand(input         , reasons          )                  {
  if (input === null || input === undefined) return null;
  if (!isPlainObject(input)) {
    note(reasons, '最佳牌型已重置');
    return null;
  }

  const type = input.type;
  const label = input.label;
  if (!isOneOf(HAND_TYPES, type) || typeof label !== 'string' || label.length === 0) {
    note(reasons, '最佳牌型已重置');
    return null;
  }

  const total = toCount(input.total);
  if (total !== input.total) note(reasons, '最佳牌型分数已修正');
  return { type, label, total };
}

function normalizeStats(input         , reasons          )           {
  if (!isPlainObject(input)) {
    note(reasons, '统计数据非法，已重置');
    return defaultStats();
  }

  const bestHand = normalizeBestHand(input.bestHand, reasons);
  const maxScore = toCount(input.maxScore);
  const blindsCleared = toCount(input.blindsCleared);
  const jokersBought = toCount(input.jokersBought);
  const handsPlayed = toCount(input.handsPlayed);
  if (
    maxScore !== input.maxScore ||
    blindsCleared !== input.blindsCleared ||
    jokersBought !== input.jokersBought ||
    handsPlayed !== input.handsPlayed
  ) {
    note(reasons, '统计数值已修正');
  }

  return { bestHand, maxScore, blindsCleared, jokersBought, handsPlayed };
}

function normalizeHandLevels(input         , reasons          )             {
  const levels = defaultHandLevels();
  if (!isPlainObject(input)) {
    note(reasons, '牌型等级非法，已重置');
    return levels;
  }

  let changed = false;
  for (const type of HAND_TYPES) {
    const raw = input[type];
    if (raw === undefined) continue; // 缺省补 1
    const level = toLevel(raw);
    if (level !== raw) changed = true;
    levels[type] = level;
  }
  if (changed) note(reasons, '牌型等级已修正');
  return levels;
}

function normalizeJokers(input         , reasons          )              {
  if (!Array.isArray(input)) {
    note(reasons, '跟班数据非法，已重置');
    return [];
  }

  const jokers              = [];
  const seen = new Set        ();
  let changed = false;

  for (const raw of input) {
    if (!isPlainObject(raw)) {
      changed = true;
      continue;
    }
    const id = raw.id;
    if (!hasKey(JOKER_BY_ID, id) || seen.has(id)) {
      changed = true;
      continue;
    }
    if (jokers.length >= M1.jokerSlots) {
      changed = true;
      break;
    }
    seen.add(id);
    const counter = toCount(raw.counter);
    if (counter !== raw.counter) changed = true;
    jokers.push({ id, counter });
  }

  if (changed) note(reasons, '跟班数据已修正');
  return jokers;
}

function normalizeReward(input         , reasons          )                         {
  if (input === null || input === undefined) return null;
  if (!isPlainObject(input)) {
    note(reasons, '奖励明细已重置');
    return null;
  }

  for (const field of REWARD_FIELDS) {
    const value = input[field];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      note(reasons, '奖励明细已重置');
      return null;
    }
  }

  const reward                  = {
    base: toCount(input.base),
    jokerBonus: toCount(input.jokerBonus),
    handsBonus: toCount(input.handsBonus),
    interest: toCount(input.interest),
    total: toCount(input.total),
  };
  let changed = false;
  for (const field of REWARD_FIELDS) {
    if (reward[field] !== input[field]) changed = true;
  }
  if (changed) note(reasons, '奖励明细已修正');
  return reward;
}

function normalizeOffer(input         )                   {
  if (!isPlainObject(input)) return null;
  if (typeof input.cost !== 'number' || !Number.isInteger(input.cost) || input.cost < 0) {
    return null;
  }
  if (typeof input.sold !== 'boolean') return null;

  if (input.kind === 'joker') {
    const id = input.id;
    if (!hasKey(JOKER_BY_ID, id)) return null;
    return { kind: 'joker', id, cost: input.cost, sold: input.sold };
  }

  if (input.kind === 'upgrade') {
    const id = input.id;
    const level = input.level;
    if (!isOneOf(HAND_UPGRADABLE, id)) return null;
    if (typeof level !== 'number' || !Number.isInteger(level)) return null;
    if (level < 2 || level > M1.handLevelMax) return null;
    return { kind: 'upgrade', id, cost: input.cost, sold: input.sold, level };
  }

  return null;
}

/** null 视为“商店待重新生成”；结构非法则 valid=false，由调用方丢弃整局。 */
function normalizeShop(input         )                                             {
  if (input === null || input === undefined) return { shop: null, valid: true };
  if (!isPlainObject(input)) return { shop: null, valid: false };

  const offers = input.offers;
  if (!Array.isArray(offers) || offers.length < 1 || offers.length > 3) {
    return { shop: null, valid: false };
  }

  const normalized              = [];
  for (const raw of offers) {
    const offer = normalizeOffer(raw);
    if (!offer) return { shop: null, valid: false };
    normalized.push(offer);
  }

  const rerollCost = input.rerollCost;
  if (typeof rerollCost !== 'number' || !Number.isInteger(rerollCost)) {
    return { shop: null, valid: false };
  }
  if (rerollCost < M1.rerollBase) return { shop: null, valid: false };

  const rerollCount = input.rerollCount;
  if (typeof rerollCount !== 'number' || !Number.isInteger(rerollCount) || rerollCount < 0) {
    return { shop: null, valid: false };
  }

  return { shop: { offers: normalized, rerollCost, rerollCount }, valid: true };
}

function normalizeRun(input             , reasons          )                 {
  const seed = typeof input.seed === 'string' ? input.seed.trim() : '';
  if (seed.length === 0) {
    note(reasons, '缺少有效种子，已丢弃本局');
    return null;
  }

  const blind = input.blind;
  if (!isOneOf(BLIND_KINDS, blind)) {
    note(reasons, '关卡类型非法，已丢弃本局');
    return null;
  }

  const phase = input.phase;
  if (!isOneOf(RUN_PHASES, phase)) {
    note(reasons, '阶段非法，已丢弃本局');
    return null;
  }

  // phase='result' 必须带 won / lost；其余阶段不允许残留结果。
  let result                   = null;
  if (phase === 'result') {
    if (!isOneOf(RUN_RESULTS, input.result)) {
      note(reasons, '结算结果非法，已丢弃本局');
      return null;
    }
    result = input.result;
  } else if (input.result !== null && input.result !== undefined) {
    note(reasons, '阶段与结果不一致，结果已清空');
  }

  const ante = toAnte(input.ante);
  if (ante !== input.ante) note(reasons, '轮次已修正');

  // 教学局标记是可选的；旧档没有这个字段，按正式局处理。
  const tutorial = input.tutorial === true;
  if (input.tutorial !== undefined && typeof input.tutorial !== 'boolean') {
    note(reasons, '教学局标记已修正');
  }

  const teaching = input.teaching === true;
  if (input.teaching !== undefined && typeof input.teaching !== 'boolean') {
    note(reasons, '带练标记已修正');
  }

  const rescueUsed = input.rescueUsed === true;
  if (input.rescueUsed !== undefined && typeof input.rescueUsed !== 'boolean') {
    note(reasons, '补一手标记已修正');
  }

  const autoplayUsed = input.autoplayUsed === true;
  if (input.autoplayUsed !== undefined && typeof input.autoplayUsed !== 'boolean') {
    note(reasons, '托管标记已修正');
  }

  // 旧档没有通关标记；缺字段视为未通过正式 12 关。
  const baseCleared = input.baseCleared === true;
  if (input.baseCleared !== undefined && typeof input.baseCleared !== 'boolean') {
    note(reasons, '通关标记已修正');
  }

  const assist = input.assist === true;
  if (input.assist !== undefined && typeof input.assist !== 'boolean') {
    note(reasons, '辅助标记已修正');
  }

  const money = toCount(input.money);
  if (money !== input.money) note(reasons, '金钱已修正');

  const totalScore = toCount(input.totalScore);
  if (totalScore !== input.totalScore) note(reasons, '累计分已修正');

  const jokers = normalizeJokers(input.jokers, reasons);
  const handLevels = normalizeHandLevels(input.handLevels, reasons);
  const stats = normalizeStats(input.stats, reasons);
  const lastReward = normalizeReward(input.lastReward, reasons);

  let bossId                = null;
  if (hasKey(BOSS_BY_ID, input.bossId)) {
    bossId = input.bossId;
  } else if (input.bossId !== null && input.bossId !== undefined) {
    note(reasons, 'Boss 记录已修正');
  }
  // 非 Boss 盲注不应残留 Boss；与 RunSession.restore 的口径保持一致。
  if (blind !== 'boss' && bossId !== null) {
    bossId = null;
    note(reasons, 'Boss 记录已修正');
  }

  const usedBossIds           = [];
  if (!Array.isArray(input.usedBossIds)) {
    if (input.usedBossIds !== undefined) note(reasons, 'Boss 记录已修正');
  } else {
    const seen = new Set        ();
    let changed = false;
    for (const raw of input.usedBossIds) {
      if (!hasKey(BOSS_BY_ID, raw) || seen.has(raw)) {
        changed = true;
        continue;
      }
      seen.add(raw);
      usedBossIds.push(raw);
    }
    if (changed) note(reasons, 'Boss 记录已修正');
  }

  const shopResult = normalizeShop(input.shop);
  if (!shopResult.valid) {
    note(reasons, '商店数据非法，已丢弃本局');
    return null;
  }
  let shop = shopResult.shop;
  if (phase === 'shop' && shop === null) {
    note(reasons, '商店数据缺失，进入后重新生成');
  } else if (phase !== 'shop' && shop !== null) {
    shop = null;
    note(reasons, '阶段不符，商店数据已清空');
  }

  return {
    seed,
    ...(tutorial ? { tutorial: true } : {}),
    ...(teaching ? { teaching: true } : {}),
    ...(rescueUsed ? { rescueUsed: true } : {}),
    ...(autoplayUsed ? { autoplayUsed: true } : {}),
    ...(baseCleared ? { baseCleared: true } : {}),
    ...(assist ? { assist: true } : {}),
    ante,
    blind,
    money,
    totalScore,
    jokers,
    handLevels,
    usedBossIds,
    bossId,
    phase,
    result,
    shop,
    stats,
    lastReward,
  };
}

/** v=1 文件的完整校验；顶层本身可用（已是普通对象）时不会返回 null。 */
function normalizeV1(input             )                                        {
  const reasons           = [];
  const meta = normalizeMeta(input.meta, reasons);

  let run                 = null;
  const rawRun = input.run;
  if (isPlainObject(rawRun)) {
    run = normalizeRun(rawRun, reasons);
  } else if (rawRun !== null && rawRun !== undefined) {
    note(reasons, '本局进度结构非法，已丢弃');
  }

  return { file: { v: SAVE_VERSION, meta, run }, reasons };
}

// ---------------------------------------------------------------------------
// 公开 API
// ---------------------------------------------------------------------------

/**
 * 解析存档字符串。
 * - null（无存档）→ 空档，recovered=false，reason=null。
 * - 非 JSON / 顶层非法 / 版本无法迁移 → 空档，recovered=true，reason 为简短中文原因。
 * - 字段可修复时钳制保留；本局结构非法时只丢弃 run，保留 meta。
 * 任何输入都不会抛异常。
 */
export function parseSave(raw               )                  {
  if (raw === null) {
    return { file: emptySaveFile(), recovered: false, reason: null };
  }
  if (typeof raw !== 'string') {
    return { file: emptySaveFile(), recovered: true, reason: '存档内容不是字符串' };
  }
  if (raw.trim() === '') {
    return { file: emptySaveFile(), recovered: true, reason: '存档内容为空' };
  }

  let parsed         ;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { file: emptySaveFile(), recovered: true, reason: '存档不是合法 JSON' };
  }

  if (!isPlainObject(parsed)) {
    return { file: emptySaveFile(), recovered: true, reason: '存档顶层结构非法' };
  }

  const version = parsed.v;
  if (typeof version !== 'number' || !Number.isFinite(version)) {
    return { file: emptySaveFile(), recovered: true, reason: '存档缺少合法版本号' };
  }
  if (!Number.isInteger(version)) {
    return { file: emptySaveFile(), recovered: true, reason: '存档版本不受支持' };
  }

  if (version === SAVE_VERSION) {
    const normalized = normalizeV1(parsed);
    return {
      file: normalized.file,
      recovered: normalized.reasons.length > 0,
      reason: joinReasons(normalized.reasons),
    };
  }

  if (version < SAVE_VERSION) {
    // 契约：旧版本走迁移入口；M1 之前没有任何可用格式，因此必然返回 null。
    const migrated = migrateSave(parsed);
    if (migrated) {
      return { file: migrated, recovered: true, reason: '存档已迁移到当前版本' };
    }
    return { file: emptySaveFile(), recovered: true, reason: '存档版本过旧，无法迁移' };
  }

  return { file: emptySaveFile(), recovered: true, reason: '存档版本过新，无法读取' };
}

/**
 * 序列化为单个 key 的 JSON 文本；超过 100KB 抛出清晰错误，便于 UI 直接提示。
 */
export function serializeSave(file          )         {
  const text = JSON.stringify(file);
  if (typeof text !== 'string') {
    throw new Error('存档序列化失败：内容不是可序列化的对象。');
  }
  const bytes = utf8Length(text);
  // 契约要求落盘内容必须 < 100KB，因此达到上限即拒绝。
  if (bytes >= SAVE_MAX_BYTES) {
    throw new Error(
      `存档过大（${bytes} 字节），超过单档 100KB（${SAVE_MAX_BYTES} 字节）上限，已拒绝写入。`,
    );
  }
  return text;
}

/**
 * 结算后累计战绩：runs+1；胜利时 wins+1；bestScore 取历史最大。
 * 纯函数：返回新对象，不修改入参。
 */
export function recordRun(meta          , run         )           {
  const source = isPlainObject(meta) ? meta : emptyMeta();
  const sourceSettings = isPlainObject(source.settings) ? source.settings : {};
  const totalScore = isPlainObject(run) ? toCount(run.totalScore) : 0;
  // 无尽模式下正式局不会再有 result='won'，用 baseCleared 判定「通过了正式 12 关」。
  const won =
    isPlainObject(run) && (run.result === 'won' || run.baseCleared === true);
  const runAnte = isPlainObject(run) ? toAnte(run.ante) : 0;

  return {
    version: SAVE_VERSION,
    bestScore: Math.max(toCount(source.bestScore), totalScore),
    bestAnte: Math.max(toCount(source.bestAnte), runAnte),
    runs: toCount(source.runs) + 1,
    wins: toCount(source.wins) + (won ? 1 : 0),
    settings: { ...sourceSettings },
  };
}

/**
 * 版本迁移入口：仅 v===SAVE_VERSION 可读（v=1 走完整校验）。
 * v<1 / 缺失 / 非数字 / v>SAVE_VERSION 一律返回 null（M1 前无存档格式）。
 * 未知字段忽略。
 */
export function migrateSave(input         )                  {
  if (!isPlainObject(input)) return null;

  const version = input.v;
  if (typeof version !== 'number' || !Number.isFinite(version)) return null;
  if (!Number.isInteger(version)) return null;
  if (version !== SAVE_VERSION) return null;

  return normalizeV1(input).file;
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/core/save.ts