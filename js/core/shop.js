/**
 * 商店生成（M1 契约 §7）。
 *
 * 纯函数：不读全局状态、不推进全局 RNG；所有随机性来自
 * `mulberry32(`${seed}:shop:${ante}:${blind}:${rerollCount}`)`。
 *
 * - 3 格 = 2 个小丑 + 1 个牌型升级，位置随机。
 * - 带练期 Ante 1~2 减负为 2 格纯小丑（见 shopUnlock），Ante 3 起恢复 3 格。
 * - 小丑池按“未被拥有”过滤，同一商店内不重复。
 * - 稀有度按 RARITY_WEIGHT（70 / 25 / 5）加权，空桶重新归一，再在桶内均匀抽。
 * - 升级池为 HAND_UPGRADABLE 中等级 < 10 的牌型，均匀抽；
 *   若无可升级牌型，该格改为第三个小丑。
 */
                                                                                                  
import { M1, RARITY_WEIGHT, HAND_UPGRADABLE } from '../config.js';
import { mulberry32, shuffle } from './rng.js';
                                    
import { JOKERS } from './jokerData.js';

                         
               
               
                   
                      
                          
                         
                                 
                     
  

/** 本关商店的解锁档位：核心算出来交给 UI 展示 / 限制入口。 */
                          
                      
                    
                    
                        
                                    
                       
  

/**
 * 渐进解锁规则：带练期前两关减负（2 件纯小丑、不可重掷 / 出售），
 * 带练期 Ante 3 起与正式期一律恢复现状 3 格。
 * Ante 会钳制到 >= 1（非法输入按 1 处理）。
 */
export function shopUnlock(teaching         , ante        )             {
  const safeAnte =
    typeof ante === 'number' && Number.isFinite(ante) ? Math.max(1, Math.floor(ante)) : 1;
  if (teaching && safeAnte <= 2) {
    return { offerCount: 2, allowUpgrade: false, allowReroll: false };
  }
  return { offerCount: 3, allowUpgrade: true, allowReroll: true };
}

const RARITIES                           = [1, 2, 3];

/** 按稀有度权重抽一个小丑；空桶自动重新归一。 */
function drawJoker(pool            , rng     )                  {
  if (pool.length === 0) return null;

  const buckets = new Map                       ();
  for (const def of pool) {
    const bucket = buckets.get(def.rarity);
    if (bucket) bucket.push(def);
    else buckets.set(def.rarity, [def]);
  }

  const available = RARITIES.filter((rarity) => (buckets.get(rarity)?.length ?? 0) > 0);
  if (available.length === 0) return null;

  let total = 0;
  for (const rarity of available) total += RARITY_WEIGHT[rarity];
  let roll = rng.next() * total;
  let chosen = available[available.length - 1];
  for (const rarity of available) {
    roll -= RARITY_WEIGHT[rarity];
    if (roll < 0) {
      chosen = rarity;
      break;
    }
  }

  const bucket = buckets.get(chosen);
  if (!bucket || bucket.length === 0) return null;
  return bucket[rng.int(bucket.length)];
}

/** 生成一次商店的三个格子。 */
export function createShop(input           )            {
  const rng = mulberry32(`${input.seed}:shop:${input.ante}:${input.blind}:${input.rerollCount}`);
  const unlock = shopUnlock(input.teaching === true, input.ante);

  const owned = new Set(input.ownedJokerIds);
  const pool = JOKERS.filter((def) => !owned.has(def.id));
  const upgradePool = HAND_UPGRADABLE.filter(
    (type) => (input.handLevels[type] ?? 1) < M1.handLevelMax,
  );
  const hasUpgrade = upgradePool.length > 0;
  // 带练期前两关强制无升级格，其余维持“有可升级牌型才放升级格”。
  const wantUpgrade = unlock.allowUpgrade && hasUpgrade;

  const offers              = [];
  const jokerCount = wantUpgrade ? 2 : unlock.offerCount;
  for (let i = 0; i < jokerCount; i++) {
    const def = drawJoker(pool, rng);
    if (!def) break;
    const at = pool.findIndex((item) => item.id === def.id);
    if (at >= 0) pool.splice(at, 1);
    offers.push({ kind: 'joker', id: def.id, cost: def.cost, sold: false });
  }

  if (wantUpgrade) {
    const type           = upgradePool[rng.int(upgradePool.length)];
    offers.push({
      kind: 'upgrade',
      id: type,
      cost: M1.upgradeCost,
      sold: false,
      level: (input.handLevels[type] ?? 1) + 1,
    });
  }

  // 位置随机：打乱货架，升级格不固定在最右；2 格时小丑顺序同样随机。
  return {
    offers: shuffle(offers, rng),
    rerollCost: M1.rerollBase + input.rerollCount * M1.rerollStep,
    rerollCount: input.rerollCount,
  };
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/core/shop.ts