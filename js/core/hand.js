/**
 * 牌型判定。
 *
 * 优先级（高到低）：同花顺 > 四条 > 葫芦 > 同花 > 顺子 > 三条 > 两对 > 对子 > 高牌。
 * 不足 5 张只可能：四条 / 三条 / 两对 / 对子 / 高牌。
 * `scoring` 只含参与牌型的牌，并保留输入顺序；高牌只取最大的一张。
 * 基础值 = `HAND_TABLE` 表值 + (level - 1) × 每级增量。
 */

                                                           
import { HAND_TABLE } from './types.js';

const MAX_CARDS = 5;

function normalizeLevel(level        )         {
  if (!Number.isFinite(level)) return 1;
  return Math.max(1, Math.floor(level));
}

function groupByRank(cards                 )                      {
  const groups = new Map                ();
  for (const card of cards) {
    const group = groups.get(card.rank);
    if (group) group.push(card);
    else groups.set(card.rank, [card]);
  }
  return groups;
}

/** 5 张不同点数且连续；A 只作低（A-2-3-4-5）或只作高（10-J-Q-K-A）。 */
function isFiveCardStraight(cards                 )          {
  if (cards.length !== 5) return false;
  const ranks = [...new Set(cards.map((card) => card.rank))].sort((a, b) => a - b);
  if (ranks.length !== 5) return false;
  // 普通顺子：最小与最大相差 4 且点数互异。
  if (ranks[4] - ranks[0] === 4) return true;
  // 轮子顺子 A-2-3-4-5：排序后为 [2, 3, 4, 5, 14]。
  return ranks[0] === 2 && ranks[1] === 3 && ranks[2] === 4 && ranks[3] === 5 && ranks[4] === 14;
}

function cardsOfRank(cards                 , rank        )         {
  return cards.filter((card) => card.rank === rank);
}

/** 按输入顺序保留最高一张（并列取先出现者）。 */
function highestCard(cards                 )       {
  let best = cards[0];
  for (const card of cards) {
    if (card.rank > best.rank) best = card;
  }
  return best;
}

function makeEval(type          , scoring        , level        )           {
  const meta = HAND_TABLE[type];
  const upgrades = level - 1;
  return {
    type,
    label: meta.label,
    scoring,
    baseChips: meta.baseChips + meta.chipsPerLevel * upgrades,
    baseMult: meta.baseMult + meta.multPerLevel * upgrades,
    level,
  };
}

/**
 * 判定一手牌（1–5 张）。
 * 0 张或超过 5 张抛 `RangeError`；不修改入参。
 */
export function evaluateHand(cards                 , level = 1)           {
  const count = cards.length;
  if (count < 1 || count > MAX_CARDS) {
    throw new RangeError(`只能判定 1–5 张牌，收到 ${count} 张`);
  }

  const lv = normalizeLevel(level);
  const groups = [...groupByRank(cards).values()];
  const fourGroup = groups.find((group) => group.length === 4);
  const threeGroup = groups.find((group) => group.length === 3);
  const pairGroups = groups.filter((group) => group.length === 2);

  const all = cards.slice();
  const sameSuit = count === 5 && cards.every((card) => card.suit === cards[0].suit);
  const straight = isFiveCardStraight(cards);

  if (sameSuit && straight) return makeEval('straightFlush', all, lv);

  if (fourGroup) {
    return makeEval('four', cardsOfRank(cards, fourGroup[0].rank), lv);
  }

  if (count === 5 && threeGroup && pairGroups.length === 1) {
    return makeEval('fullHouse', all, lv);
  }

  if (sameSuit) return makeEval('flush', all, lv);

  if (straight) return makeEval('straight', all, lv);

  if (threeGroup) {
    return makeEval('three', cardsOfRank(cards, threeGroup[0].rank), lv);
  }

  if (pairGroups.length >= 2) {
    // 取最大的两对；踢脚不计分。
    const ranks = pairGroups
      .map((group) => group[0].rank)
      .sort((a, b) => b - a)
      .slice(0, 2);
    const scoring = cards.filter((card) => ranks.includes(card.rank));
    return makeEval('twoPair', scoring, lv);
  }

  if (pairGroups.length === 1) {
    return makeEval('pair', cardsOfRank(cards, pairGroups[0][0].rank), lv);
  }

  return makeEval('high', [highestCard(cards)], lv);
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/core/hand.ts