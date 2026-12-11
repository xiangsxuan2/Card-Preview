/**
 * Boss 图鉴（M1：固定 6 个）。
 *
 * `mods` 决定 GameSession 的实际规则，`targetMult` 由盲注引擎乘到基础目标上；
 * 具体数值与 docs/modules/06-盲注与Boss.md 一致。
 */
                                          

export const BOSSES            = [
  {
    id: 'bl_hook',
    name: '钩子',
    text: '每次出牌后随机弃掉 2 张手牌',
    mods: ['hook_discard_2'],
    targetMult: 1,
    hue: 280,
    glyph: '钩',
  },
  {
    id: 'bl_wall',
    name: '墙',
    text: '目标分数 ×2',
    mods: ['wall_target_x2'],
    targetMult: 2,
    hue: 220,
    glyph: '墙',
  },
  {
    id: 'bl_club',
    name: '梅花',
    text: '梅花牌不计分',
    mods: ['club_debuff'],
    targetMult: 1,
    hue: 150,
    glyph: '梅',
  },
  {
    id: 'bl_psychic',
    name: '通灵',
    text: '必须打满 5 张才计分',
    mods: ['psychic_require_5'],
    targetMult: 1,
    hue: 300,
    glyph: '灵',
  },
  {
    id: 'bl_needle',
    name: '针',
    text: '本关只有 1 次出牌',
    mods: ['needle_hands_1'],
    targetMult: 1,
    hue: 10,
    glyph: '针',
  },
  {
    id: 'bl_water',
    name: '水',
    text: '本关不能弃牌',
    mods: ['water_no_discard'],
    targetMult: 1,
    hue: 200,
    glyph: '水',
  },
];

export const BOSS_BY_ID                          = Object.fromEntries(
  BOSSES.map((b) => [b.id, b]),
);


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/core/bossData.ts