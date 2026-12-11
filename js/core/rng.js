/**
 * 种子随机数（mulberry32）。
 *
 * - 字符串种子先经 FNV-1a 32 位散列转成 uint32，保证跨平台稳定、可复现。
 * - 不使用 Math.random、不读时间、不读全局状态，纯确定性。
 * - `shuffle` 返回新数组，不修改入参。
 */

                   
                     
                                        
               
  

/** FNV-1a（32 位）：把任意字符串稳定映射为 uint32。 */
function seedToUint32(seed        )         {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * 创建确定性 RNG。同一 seed 必然产生同一序列。
 * 返回的 `next()` 落在 [0, 1)，`int(max)` 落在 [0, max) 的整数。
 */
export function mulberry32(seed        )      {
  const normalized = seed == null ? '' : String(seed);
  let state = seedToUint32(normalized);

  const next = ()         => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (maxExclusive        )         => {
    if (!Number.isFinite(maxExclusive)) return 0;
    const max = Math.floor(maxExclusive);
    if (max <= 1) return 0;
    return Math.floor(next() * max);
  };

  return { next, int, seed: normalized };
}

/** Fisher-Yates 洗牌；返回新数组，原数组保持不变。 */
export function shuffle   (items              , rng     )      {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/core/rng.ts