/**
 * 计分纯函数（M1 契约 §6）。
 *
 * 归因顺序固定为：牌型基础 → 逐张计分牌点数 → 跟班从左到右。
 * 本文件不得访问平台 / UI，也不得修改任何入参（含 JokerInstance.counter）。
 *
 * M1 新增：
 * - disabledSuits：被 Boss 禁用的花色不计点数、不产生归因，也不参与
 *   scoringCard / scoringSuit / faceCard 计数（牌型判定不受影响）。
 * - discardsLeft / handSize / handCard / handSuit / money 计数。
 * - handSizeLte / moneyLte 条件。
 */
             
       
           
                 
              
                
           
             
              
            
       
                    
import { cardChips, rankLabel, suitName } from './cards.js';

/** 计分内真正生效的操作；money / growth 由 game 处理。 */
const SCORE_OPS = ['chips', 'mult', 'xmult', 'retrigger']         ;

                                                        

function isScoreOp(op                   )                {
  return (SCORE_OPS                     ).includes(op);
}

const NO_SUITS                  = [];

/** 条件同时存在时取与；不存在的条件不约束。 */
function conditionMet(
  condition                            ,
  evalResult          ,
  playedCount        ,
  handsLeft        ,
  handSize        ,
  money        ,
)          {
  if (!condition) return true;
  if (condition.handType && condition.handType.length > 0) {
    if (!condition.handType.includes(evalResult.type)) return false;
  }
  if (typeof condition.playedLte === 'number' && playedCount > condition.playedLte) {
    return false;
  }
  if (typeof condition.lastHand === 'boolean') {
    if ((handsLeft === 1) !== condition.lastHand) return false;
  }
  if (typeof condition.handSizeLte === 'number' && handSize > condition.handSizeLte) {
    return false;
  }
  if (typeof condition.moneyLte === 'number' && money > condition.moneyLte) {
    return false;
  }
  return true;
}

/**
 * per 计数。契约 §6：
 * jokerCount = jokers.length；scoringCard / scoringSuit / faceCard 只统计启用花色的
 * 计分牌；counter = 该实例 counter；handsLeft = input.handsLeft；
 * handCard = 计分前手牌张数；handSuit = 手牌中 effect.suit 的张数；
 * discardsLeft = 本关剩余弃牌；money = floor(当前金钱 / 5)。
 * discardedCard 不在计分中生效，按 0 计。
 */
function perCount(
  per                      ,
  effect             ,
  instance               ,
  input            ,
  scoring                 ,
  handSize        ,
)         {
  switch (per ?? 'none') {
    case 'none':
      return 1;
    case 'jokerCount':
      return input.jokers.length;
    case 'scoringCard':
      return scoring.length;
    case 'scoringSuit':
      return scoring.filter((card) => card.suit === effect.suit).length;
    case 'faceCard':
      return scoring.filter((card) => card.rank >= 11 && card.rank <= 13).length;
    case 'counter':
      return instance.counter;
    case 'discardedCard':
      return 0;
    case 'handsLeft':
      return input.handsLeft;
    case 'handCard':
      return handSize;
    case 'handSuit':
      return input.hand.filter((card) => card.suit === effect.suit).length;
    case 'discardsLeft':
      return input.discardsLeft ?? 0;
    case 'money':
      return Math.floor(input.money / 5);
  }
}

function cardStepLabel(card      , chips        )         {
  return `${suitName(card.suit)}${rankLabel(card.rank)} +${chips}`;
}

function jokerStepLabel(name        , effect             , amount        )         {
  switch (effect.op) {
    case 'chips':
      return `${name} +${amount} 点数`;
    case 'mult':
      return `${name} +${amount} 倍率`;
    case 'xmult':
      return `${name} ×${effect.value}`;
    case 'retrigger':
      return `${name} 重触发 +${amount} 点数`;
    default:
      return name;
  }
}

/**
 * 计算一手牌的得分与逐步归因。
 * 纯函数：只读取入参，返回全新的 steps；不修改 eval / played / jokers。
 */
export function scoreHand(input            )              {
  const evalResult = input.eval;
  const disabled = input.disabledSuits ?? NO_SUITS;
  // 禁用花色的计分牌不计点数、不进归因、不参与 scoring 系列计数。
  const scoring =
    disabled.length === 0
      ? evalResult.scoring
      : evalResult.scoring.filter((card) => !disabled.includes(card.suit));
  const handSize = input.handSize ?? input.hand.length;

  let chips = 0;
  let mult = 0;
  const steps              = [];

  // 1. 牌型基础
  chips += evalResult.baseChips;
  mult += evalResult.baseMult;
  steps.push({
    source: 'hand',
    label: evalResult.label,
    chips: evalResult.baseChips,
    mult: evalResult.baseMult,
    chipsAfter: chips,
    multAfter: mult,
  });

  // 2. 逐张计分牌（保持 eval.scoring 顺序，跳过禁用花色）
  for (const card of scoring) {
    const amount = cardChips(card);
    chips += amount;
    steps.push({
      source: `card:${card.id}`,
      label: cardStepLabel(card, amount),
      chips: amount,
      chipsAfter: chips,
      multAfter: mult,
    });
  }

  // 3. 跟班从左到右；同一跟班的效果按定义顺序各产生一步
  for (const instance of input.jokers) {
    for (const effect of instance.def.effects) {
      if (effect.trigger !== 'score' || !isScoreOp(effect.op)) continue;
      if (
        !conditionMet(
          effect.condition,
          evalResult,
          input.played.length,
          input.handsLeft,
          handSize,
          input.money,
        )
      ) {
        continue;
      }

      const count = perCount(effect.per, effect, instance, input, scoring, handSize);
      // per 计数为 0 时没有实际效果，不产生归因步骤。
      if (count === 0) continue;

      if (effect.op === 'retrigger') {
        // 契约：重触发取首张启用花色的计分牌。
        const first = scoring[0];
        if (!first) continue;
        const amount = cardChips(first);
        chips += amount;
        steps.push({
          source: `joker:${instance.def.id}`,
          label: jokerStepLabel(instance.def.name, effect, amount),
          chips: amount,
          chipsAfter: chips,
          multAfter: mult,
          detail: `重触发首张计分牌 ${first.id}`,
        });
        continue;
      }

      if (effect.op === 'xmult') {
        // 契约：xmult 在当前 mult 上乘，顺序会改变结果。
        mult *= effect.value;
        steps.push({
          source: `joker:${instance.def.id}`,
          label: jokerStepLabel(instance.def.name, effect, effect.value),
          xmult: effect.value,
          chipsAfter: chips,
          multAfter: mult,
        });
        continue;
      }

      const amount = effect.value * count;
      if (effect.op === 'chips') {
        chips += amount;
        steps.push({
          source: `joker:${instance.def.id}`,
          label: jokerStepLabel(instance.def.name, effect, amount),
          chips: amount,
          chipsAfter: chips,
          multAfter: mult,
        });
      } else {
        mult += amount;
        steps.push({
          source: `joker:${instance.def.id}`,
          label: jokerStepLabel(instance.def.name, effect, amount),
          mult: amount,
          chipsAfter: chips,
          multAfter: mult,
        });
      }
    }
  }

  return {
    chips,
    mult,
    total: Math.floor(chips) * Math.floor(mult),
    steps,
  };
}

/** 预览：与 scoreHand 完全一致，且不产生任何副作用。 */
export function scorePreview(input            )              {
  return scoreHand(input);
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/core/score.ts