/**
 * 单盲注引擎（M1 契约 §5）。
 *
 * 只依赖 core 内部的纯逻辑：牌堆构建 / 洗牌 / 牌型判定 / 计分。
 * 不访问平台 API、UI、存储或网络。
 *
 * 约定：
 * - 所有随机性来自构造时按本盲注 seed 创建的同一个 RNG，保证同 seed + 同操作序列可复现。
 * - 手牌、牌堆、弃牌堆三者的牌 id 始终构成完整 52 张，不复制、不丢失。
 * - jokers / handLevels 与 RunSession 共享同一引用（成长计数与升级要回写）。
 * - 不负责 Ante / 商店 / 存档，也不发奖励（money 只是计分快照）。
 */
             
           
            
          
          
       
           
             
                
           
             
              
       
                    
                                    
import { mulberry32, shuffle } from './rng.js';
import { buildDeck } from './cards.js';
import { evaluateHand } from './hand.js';
import { scoreHand, scorePreview } from './score.js';
import { ASSIST } from '../config.js';

                           
               
                                    
                 
                
                   
                   
                  
                                     
                          
                         
                       
                                     
                 
                                    
                   
                 
                
                       
                    
  

                                                            

                          
               
               
                   
                        
                        
                 
                     
                
                                  
                
                    
                               
                     
                       
                   
                  
               
               
                      
                          
                         
               
                     
                                
                     
                            
                        
                        
                      
                       
  

                                                                                
                                                                                                 
/**
 * 推荐强度（只增不改既有分数口径）：
 * - decisive：只有这一手能过关，次优组合过不了 —— 必须提示；
 * - clear：最高分明显高于次优（比例 + 绝对差 + 下限都达标）—— 可以提示；
 * - none：最优与次优接近，或分数太低，推荐没有信息量 —— 不提示。
 */
                                                                     

/** 推荐阈值：集齐“比例、绝对差、最低分”三条才算明显更优。 */
export const RECOMMEND_RULES = {
  /** 最优 ≥ 次优 × 1.3 */
  leadRatio: 1.3,
  /** 且至少领先 50 分 */
  leadAbs: 50,
  /** 且本手至少 150 分（推荐 80 分的高牌没有意义） */
  minTotal: 150,
}         ;

/** 推荐出牌：得分最高的一组牌，并带上“值不值得主动推荐”的判断。 */
                                  
                
                 
                     
                                
                               
                                  
                      
                                       
  

/** 花色排序：黑桃 / 红桃 / 方块 / 梅花 */
const SUIT_ORDER                       = { S: 0, H: 1, D: 2, C: 3 };

function sortHandCards(cards                 , mode                 )         {
  const copy = cards.slice();
  copy.sort((a, b) => {
    if (mode === 'rank') {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    }
    if (SUIT_ORDER[a.suit] !== SUIT_ORDER[b.suit]) {
      return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    }
    return b.rank - a.rank;
  });
  return copy;
}

function hasMod(boss                , mod         )          {
  return boss !== null && boss.mods.includes(mod);
}

/**
 * 非计分触发器（弃牌成长 / 通关经济）的每计数换算。
 * scoring 系列不属于这两种触发器的语境，按 0 处理。
 */
function effectCount(
  per                      ,
  instance               ,
  discardedCount        ,
  jokerCount        ,
  handsLeft        ,
  handCount        ,
  money        ,
)         {
  switch (per) {
    case undefined:
    case 'none':
      return 1;
    case 'discardedCard':
      return discardedCount;
    case 'counter':
      return instance.counter;
    case 'jokerCount':
      return jokerCount;
    case 'handsLeft':
      return handsLeft;
    case 'handCard':
      return handCount;
    case 'money':
      return Math.floor(money / 5);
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

export class GameSession {
           state            ;
           boss                ;
           disabledSuits        ;
                   rng     ;

  constructor(config             ) {
    this.rng = mulberry32(config.seed);

    const boss = config.boss;
    const disabledSuits         = hasMod(boss, 'club_debuff') ? ['C'] : [];
    const baseTarget = config.target;
    const assist = config.assist === true;
    const target = Math.round(
      baseTarget * (boss ? boss.targetMult : 1) * (assist ? ASSIST.targetFactor : 1),
    );

    // Boss 对本关资源的改写（针 / 水）。
    // 新手辅助不削弱「针」的 1 次出牌，只把目标打折。
    const handsTotal = hasMod(boss, 'needle_hands_1')
      ? 1
      : config.hands + (assist ? ASSIST.extraHands : 0);
    const handsLeft = handsTotal;
    const discardsLeft = hasMod(boss, 'water_no_discard') ? 0 : config.discards;
    const requiredPlay = hasMod(boss, 'psychic_require_5') ? 5 : 0;

    this.boss = boss;
    this.disabledSuits = disabledSuits;

    const deck = shuffle(buildDeck(), this.rng);
    this.state = {
      seed: config.seed,
      ante: config.ante ?? 1,
      blind: config.blind ?? 'small',
      bossId: boss ? boss.id : null,
      target,
      baseTarget,
      score: 0,
      money: config.money ?? 0,
      handsLeft,
      handsTotal,
      discardsLeft,
      handSize: config.handSize,
      maxPlay: config.maxPlay,
      hand: [],
      deck,
      discardPile: [],
      // 契约：与 RunSession 共享同一数组。
      jokers: config.jokers,
      handLevels: config.handLevels,
      phase: 'select',
      selected: [],
      lastScore: null,
      lastPlayed: [],
      bestHand: null,
      lastMoneyGain: 0,
      disabledSuits,
      requiredPlay,
    };

    this.drawToHandSize();
    this.sortHand('rank');
  }

  /** 生效目标（含 Boss ×2）。 */
  get target()         {
    return this.state.target;
  }

  get selectedCards()         {
    const cards         = [];
    for (const id of this.state.selected) {
      const card = this.state.hand.find((c) => c.id === id);
      if (card) cards.push(card);
    }
    return cards;
  }

  isSelected(cardId        )          {
    return this.state.selected.includes(cardId);
  }

  toggleSelect(cardId        )          {
    if (this.state.phase !== 'select') return false;
    const card = this.state.hand.find((c) => c.id === cardId);
    if (!card) return false;

    const at = this.state.selected.indexOf(cardId);
    if (at >= 0) {
      this.state.selected.splice(at, 1);
      return false;
    }
    if (this.state.selected.length >= this.state.maxPlay) return false;
    this.state.selected.push(cardId);
    return true;
  }

  clearSelection()       {
    this.state.selected = [];
  }

  preview()                                                {
    const played = this.selectedCards;
    if (played.length === 0) return null;
    const evaluation = this.evaluateAtLevel(played);
    // 通灵：预览与出牌同口径，打出 < 5 张时显示 0 分。
    const blocked = this.state.requiredPlay > 0 && played.length < this.state.requiredPlay;
    const score = blocked
      ? this.psychicZeroResult(played.length)
      : scorePreview(this.scoreInput(played, evaluation));
    return { eval: evaluation, score };
  }

  /**
   * 推荐出牌：枚举 1..maxPlay 张的所有组合，取本手得分最高的一组。
   *
   * - 纯读取，不修改手牌 / selected / 小丑计数；
   * - 同分时优先张数更少（保留更多手牌），再保持枚举顺序稳定；
   * - Boss「通灵」要求 5 张时只枚举 5 张，避免推荐出 0 分的组合。
   */
  recommend()                            {
    const state = this.state;
    if (state.phase !== 'select') return null;
    const hand = state.hand;
    if (hand.length === 0) return null;

    const maxPlay = Math.min(state.maxPlay, hand.length);
    const minPlay = Math.max(1, Math.min(state.requiredPlay, maxPlay));
    if (minPlay > maxPlay) return null;

    let best                            = null;
    let runnerUpTotal                = null;
    const combo           = [];
    const consider = ()       => {
      const played = combo.map((index) => hand[index]);
      const evaluation = this.evaluateAtLevel(played);
      const score = scorePreview(this.scoreInput(played, evaluation));
      const better =
        best === null ||
        score.total > best.score.total ||
        (score.total === best.score.total && played.length < best.cards.length);
      if (better) {
        // 旧最优退居第二：它一定不弱于此前记录过的所有组合。
        if (best !== null) runnerUpTotal = best.score.total;
        best = {
          cards: played.slice(),
          eval: evaluation,
          score,
          runnerUpTotal: null,
          lead: null,
          confidence: 'none',
        };
      } else if (runnerUpTotal === null || score.total > runnerUpTotal) {
        runnerUpTotal = score.total;
      }
    };
    const walk = (start        )       => {
      if (combo.length >= minPlay) consider();
      if (combo.length >= maxPlay) return;
      for (let i = start; i < hand.length; i++) {
        combo.push(i);
        walk(i + 1);
        combo.pop();
      }
    };
    walk(0);
    if (best === null) return null;

    // 次优全等于最优时（如两套同分组合）不算“领先”，只保留 0 差距。
    const bestRec                     = best;
    const lead = runnerUpTotal === null ? null : bestRec.score.total - runnerUpTotal;
    const passes = state.score + bestRec.score.total >= state.target;
    const runnerUpPasses =
      runnerUpTotal !== null && state.score + runnerUpTotal >= state.target;
    const decisive = lead !== null && lead > 0 && passes && !runnerUpPasses;
    const clear =
      lead !== null &&
      lead > 0 &&
      bestRec.score.total >= RECOMMEND_RULES.minTotal &&
      bestRec.score.total >= (runnerUpTotal          ) * RECOMMEND_RULES.leadRatio &&
      lead >= RECOMMEND_RULES.leadAbs;
    bestRec.runnerUpTotal = runnerUpTotal;
    bestRec.lead = lead;
    bestRec.confidence = decisive ? 'decisive' : clear ? 'clear' : 'none';
    return best;
  }

  /** 把「推荐」牌直接设为当前选中；返回推荐内容，便于 UI 提示。 */
  applyRecommendation()                            {
    if (this.state.phase !== 'select') return null;
    const recommendation = this.recommend();
    if (!recommendation) return null;
    this.state.selected = recommendation.cards.map((card) => card.id);
    return recommendation;
  }

  play()                     {
    const state = this.state;
    if (state.phase !== 'select') return null;
    if (state.handsLeft <= 0) return null;

    const played = this.selectedCards;
    if (played.length === 0 || played.length > state.maxPlay) return null;

    const evaluation = this.evaluateAtLevel(played);
    // 通灵：打出 < 5 张时本次得分强制为 0，但仍消耗一次出牌。
    const blocked = state.requiredPlay > 0 && played.length < state.requiredPlay;
    const result              = blocked
      ? this.psychicZeroResult(played.length)
      : scoreHand(this.scoreInput(played, evaluation));

    state.score += result.total;
    state.handsLeft -= 1;
    state.phase = 'resolving';
    state.lastScore = result;
    state.lastPlayed = played;
    if (state.bestHand === null || result.total > state.bestHand.total) {
      state.bestHand = {
        type: evaluation.type,
        label: evaluation.label,
        total: result.total,
      };
    }

    const won = state.score >= state.target;
    return { result, played, won };
  }

  finishResolve()       {
    const state = this.state;
    if (state.phase !== 'resolving') return;

    const playedIds = new Set(state.lastPlayed.map((c) => c.id));
    state.hand = state.hand.filter((c) => !playedIds.has(c.id));
    state.discardPile.push(...state.lastPlayed);

    // 钩子：打出的牌进入弃牌堆后、补牌前，随机弃掉手牌 2 张（不足则全弃）。
    if (hasMod(this.boss, 'hook_discard_2')) {
      const count = Math.min(2, state.hand.length);
      for (let i = 0; i < count; i++) {
        const at = this.rng.int(state.hand.length);
        const [hooked] = state.hand.splice(at, 1);
        if (hooked) state.discardPile.push(hooked);
      }
    }

    if (state.score >= state.target) {
      let gain = 3;
      for (const joker of state.jokers) {
        for (const effect of joker.def.effects) {
          if (effect.trigger !== 'roundEnd' || effect.op !== 'money') continue;
          const count = effectCount(
            effect.per,
            joker,
            0,
            state.jokers.length,
            state.handsLeft,
            state.hand.length,
            state.money,
          );
          gain += effect.value * count;
        }
      }
      state.money += gain;
      state.lastMoneyGain = gain;
      state.phase = 'won';
      state.selected = [];
      return;
    }

    if (state.handsLeft === 0) {
      state.lastMoneyGain = 0;
      state.phase = 'lost';
      state.selected = [];
      return;
    }

    this.drawToHandSize();
    state.selected = [];
    state.lastMoneyGain = 0;
    state.phase = 'select';
  }

  /**
   * 「差一点补一手」：把已经判定失败的盲注挽救回 select，补 1 次出牌并补满手牌。
   * 只允许从 lost 调用；是否值得救由 RunSession 判断。
   */
  grantExtraHand()          {
    const state = this.state;
    if (state.phase !== 'lost') return false;
    state.handsLeft = 1;
    state.phase = 'select';
    state.selected = [];
    state.lastMoneyGain = 0;
    this.drawToHandSize();
    return true;
  }

  discard()                        {
    const state = this.state;
    if (state.phase !== 'select') return null;
    if (state.discardsLeft <= 0) return null;

    const discarded = this.selectedCards;
    if (discarded.length === 0 || discarded.length > state.maxPlay) return null;

    const discardedIds = new Set(discarded.map((c) => c.id));
    state.hand = state.hand.filter((c) => !discardedIds.has(c.id));
    state.discardPile.push(...discarded);
    state.discardsLeft -= 1;

    const growth                                       = [];
    for (const joker of state.jokers) {
      for (const effect of joker.def.effects) {
        if (effect.trigger !== 'discard' || effect.op !== 'growth') continue;
        const count = effectCount(
          effect.per,
          joker,
          discarded.length,
          state.jokers.length,
          state.handsLeft,
          state.hand.length,
          state.money,
        );
        const added = effect.value * count;
        joker.counter += added;
        growth.push({ id: joker.def.id, added });
      }
    }

    this.drawToHandSize();
    state.selected = [];
    return { discarded, growth };
  }

  reorderJoker(from        , to        )          {
    const jokers = this.state.jokers;
    if (!Number.isInteger(from) || !Number.isInteger(to)) return false;
    if (from < 0 || from >= jokers.length) return false;
    if (to < 0 || to >= jokers.length) return false;
    if (from === to) return true;

    const [moved] = jokers.splice(from, 1);
    jokers.splice(to, 0, moved);
    return true;
  }

  sortHand(mode                 )       {
    this.state.hand = sortHandCards(this.state.hand, mode);
  }

  /**
   * 把指定牌稳定地移到手牌最前（保持这些牌之间、其余牌之间的原有相对顺序）。
   * 只改手牌顺序：选中、牌堆、弃牌堆都不动；未知 id 忽略，空数组不做事。
   */
  prioritize(cardIds                   )       {
    if (cardIds.length === 0) return;
    const wanted = new Set(cardIds);
    const front         = [];
    const rest         = [];
    for (const card of this.state.hand) {
      if (wanted.has(card.id)) front.push(card);
      else rest.push(card);
    }
    this.state.hand = [...front, ...rest];
  }

  /** 先判定牌型，再按 handLevels 取等级重新判定。 */
          evaluateAtLevel(played                 )           {
    const base = evaluateHand(played);
    const level = this.state.handLevels[base.type] ?? 1;
    return evaluateHand(played, level);
  }

          scoreInput(played        , evaluation          )             {
    return {
      eval: evaluation,
      hand: this.state.hand,
      played,
      handsLeft: this.state.handsLeft,
      jokers: this.state.jokers,
      money: this.state.money,
      discardsLeft: this.state.discardsLeft,
      disabledSuits: this.state.disabledSuits,
    };
  }

          psychicZeroResult(playedCount        )              {
    const name = this.boss ? this.boss.name : 'Boss';
    return {
      chips: 0,
      mult: 0,
      total: 0,
      steps: [
        {
          source: 'boss',
          label: `${name}：未打满 ${this.state.requiredPlay} 张，本次 0 分`,
          chipsAfter: 0,
          multAfter: 0,
          detail: `打出 ${playedCount} 张`,
        },
      ],
    };
  }

          drawToHandSize()       {
    const state = this.state;
    while (state.hand.length < state.handSize) {
      if (state.deck.length === 0) {
        if (state.discardPile.length === 0) return;
        state.deck = shuffle(state.discardPile, this.rng);
        state.discardPile = [];
      }
      const card = state.deck.shift();
      if (!card) return;
      state.hand.push(card);
    }
  }
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/core/game.ts