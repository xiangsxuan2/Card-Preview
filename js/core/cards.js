/**
 * 牌组与牌面工具。
 *
 * - 52 张标准牌：4 花色 × 13 点数。
 * - rank 取值 2..14（A = 14），id 形如 `S_A`、`H_10`。
 * - 牌面筹码：A = 11，J / Q / K = 10，其余按点数。
 */

                                             

/** 花色固定顺序：黑桃、红桃、方块、梅花。 */
const SUITS                  = ['S', 'H', 'D', 'C'];

const SUIT_ORDER                       = { S: 0, H: 1, D: 2, C: 3 };

const SUIT_SYMBOL                       = { S: '♠', H: '♥', D: '♦', C: '♣' };

const SUIT_NAME                       = { S: '黑桃', H: '红桃', D: '方块', C: '梅花' };

const RANK_LABEL                         = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

const MIN_RANK = 2;
const MAX_RANK = 14;

/** 2..10 返回自身，11..14 返回 J / Q / K / A。 */
export function rankLabel(rank        )         {
  if (!Number.isInteger(rank) || rank < MIN_RANK || rank > MAX_RANK) {
    throw new RangeError(`非法点数：${rank}（应为 2..14 的整数）`);
  }
  return RANK_LABEL[rank] ?? String(rank);
}

/** 构建 52 张牌组，id 唯一。 */
export function buildDeck()         {
  const deck         = [];
  for (const suit of SUITS) {
    for (let rank = MIN_RANK; rank <= MAX_RANK; rank++) {
      deck.push({ id: `${suit}_${rankLabel(rank)}`, suit, rank });
    }
  }
  return deck;
}

/** 单张牌的面值筹码。 */
export function cardChips(card      )         {
  if (card.rank === 14) return 11;
  if (card.rank >= 11) return 10;
  return card.rank;
}

export function suitSymbol(suit      )         {
  return SUIT_SYMBOL[suit];
}

export function suitName(suit      )         {
  return SUIT_NAME[suit];
}

/** 红桃 / 方块为红色。 */
export function isRed(suit      )          {
  return suit === 'H' || suit === 'D';
}

/**
 * 复制后排序，不修改入参。
 * - `rank`：点数降序，同点按 S H D C。
 * - `suit`：花色按 S H D C 分组，同组点数降序。
 */
export function sortCards(cards                 , mode                 )         {
  const out = cards.slice();
  if (mode === 'suit') {
    out.sort((a, b) => SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || b.rank - a.rank);
  } else {
    out.sort((a, b) => b.rank - a.rank || SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit]);
  }
  return out;
}

/** 牌面筹码合计。 */
export function totalChips(cards                 )         {
  let sum = 0;
  for (const card of cards) sum += cardChips(card);
  return sum;
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/core/cards.ts