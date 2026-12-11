/**
 * 一局种子（run seed）：可读、可复现、可展示。
 *
 * 这是唯一的熵入口——本局的一切随机（洗牌、Boss 抽取、商店）都由这一个 seed
 * 派生（见 `config.blindSeed` / `run.ts` 的 `${seed}:boss:` / `shop.ts` 的
 * `${seed}:shop:`），种子之后不再引入新的熵。
 *
 * 纯函数：不读时间、不用 Math.random；熵由调用方传入
 * （`app.ts` 传 `pal.now()` 与 `Math.random()`），因此同输入必然同输出。
 */
import { mulberry32 } from './rng.js';

/** 去掉易混的 I O 0 1，共 24 字母 + 8 数字。 */
export const RUN_SEED_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const RUN_SEED_LENGTH = 8;

/** 去掉空格 / 连字符并转大写；非字符串返回 null。 */
function compact(value         )                {
  if (typeof value !== 'string') return null;
  return value.replace(/[\s-]+/g, '').toUpperCase();
}

/** 压缩后是否恰好是 8 位字母表字符（大小写与空格 / 连字符都接受）。 */
export function isRunSeed(value         )          {
  const text = compact(value);
  if (text === null || text.length !== RUN_SEED_LENGTH) return false;
  for (const char of text) {
    if (!RUN_SEED_ALPHABET.includes(char)) return false;
  }
  return true;
}

/** 合法 -> 'ABCD-EFGH'；非法（含旧串 `wuchai-m0-v32`）-> null。 */
export function formatRunSeed(value         )                {
  if (!isRunSeed(value)) return null;
  const text = compact(value)          ;
  return text.slice(0, 4) + '-' + text.slice(4);
}

/** 对非有限熵做 0 兜底，保证调用方传 NaN 也不会炸。 */
function finiteOrZero(value        )         {
  return Number.isFinite(value) ? value : 0;
}

/**
 * 由调用方提供的熵生成 8 位可读种子。
 * 同一 (now, random) 必然得到同一 seed；不同熵在绝大多数情况下不同。
 */
export function randomRunSeed(now        , random        )         {
  const clock = Math.floor(finiteOrZero(now));
  const entropy = finiteOrZero(random);
  const rng = mulberry32('run-seed:' + String(clock) + ':' + String(entropy));
  let out = '';
  for (let i = 0; i < RUN_SEED_LENGTH; i++) {
    out += RUN_SEED_ALPHABET[rng.int(RUN_SEED_ALPHABET.length)];
  }
  return out;
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/core/seed.ts