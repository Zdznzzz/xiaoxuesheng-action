// 物资掉落与收藏（GDD §4.2.1）。
//
// 规则来源：用户确认「每题掉 1 件、大红 2–3 局一见、收藏室只收红档」。
// 概率表与 tools/loot-probability.mjs 必须保持一致，由 tools/loot-probability.test.mjs 校验。
//
// 本模块只负责「抽什么 + 记账」，不碰判题、经验、哈弗币。

/** 红档起始等级：Lv.6 起算（含 Lv.7） */
export const RED_MIN_GRADE = 6;

/** 红档单件掉落概率 —— 与 tools/loot-probability.mjs 的 RED_DROP_RATE 同步 */
export const RED_DROP_RATE = 0.06;

/** 非红档相对权重 —— 与 tools/loot-probability.mjs 的 TIER_WEIGHTS 同步 */
export const TIER_WEIGHTS = Object.freeze({0: 26, 1: 22, 2: 17, 3: 13, 4: 9, 5: 6});

export const GRADE_NAMES = Object.freeze({
  0: '白', 1: '灰', 2: '绿', 3: '蓝', 4: '紫', 5: '橙金', 6: '大红', 7: '深红',
});

/**
 * 建立掉落抽样器。
 * @param {Array<{id:string,name:string,grade:number}>} items 全量物资索引
 * @param {() => number} rng 返回 [0,1) 的随机源（测试可注入固定序列）
 */
export function createLooter(items, rng = Math.random) {
  if (!Array.isArray(items) || !items.length) throw new Error('物资索引为空，无法掉落。');

  const byGrade = new Map();
  for (const it of items) {
    const g = Number(it.grade);
    if (!byGrade.has(g)) byGrade.set(g, []);
    byGrade.get(g).push(it);
  }

  const redPool = [];
  for (const [g, rows] of byGrade) if (g >= RED_MIN_GRADE) redPool.push(...rows);

  // 非红档的加权表（预先算好，避免每次重算）
  const weighted = [];
  let weightSum = 0;
  for (const [g, w] of Object.entries(TIER_WEIGHTS)) {
    const grade = Number(g);
    const rows = byGrade.get(grade);
    if (!rows?.length) continue;
    weighted.push({grade, rows, weight: w});
    weightSum += w;
  }

  const pick = rows => rows[Math.floor(rng() * rows.length)];

  /** 抽一件，返回副本 */
  function roll() {
    if (rng() < RED_DROP_RATE && redPool.length) return {...pick(redPool)};
    if (!weighted.length) return null;
    let target = rng() * weightSum;
    for (const t of weighted) {
      target -= t.weight;
      if (target <= 0) return {...pick(t.rows)};
    }
    const last = weighted[weighted.length - 1];
    return {...pick(last.rows)};
  }

  /** 连续抽 n 件 */
  function rollMany(n) {
    const out = [];
    for (let i = 0; i < Math.max(0, Math.floor(n)); i++) {
      const it = roll();
      if (it) out.push(it);
    }
    return out;
  }

  return {roll, rollMany, total: items.length, redCount: redPool.length};
}

/** 空收藏结构 */
export const emptyLoot = () => ({version: 1, collected: {}, totalDropped: 0});

/** 归一化存档里的 loot 字段（老存档没有该字段） */
export function normalizeLoot(profile) {
  const raw = profile?.loot;
  if (!raw || typeof raw !== 'object' || !raw.collected || typeof raw.collected !== 'object') {
    return emptyLoot();
  }
  const collected = {};
  for (const [id, row] of Object.entries(raw.collected)) {
    if (!row || typeof row !== 'object') continue;
    const grade = Number(row.grade);
    if (!Number.isInteger(grade) || grade < 0 || grade > 7) continue;
    collected[id] = {
      name: String(row.name ?? '').slice(0, 60),
      grade,
      firstAt: typeof row.firstAt === 'string' ? row.firstAt : '',
      count: Number.isSafeInteger(row.count) && row.count > 0 ? row.count : 1,
    };
  }
  return {
    version: 1,
    collected,
    totalDropped: Number.isSafeInteger(raw.totalDropped) && raw.totalDropped >= 0 ? raw.totalDropped : 0,
  };
}

/**
 * 把一局的掉落结果记进收藏。
 * 只有红档（Lv.6/Lv.7）进入 collected；其他档位只计入 totalDropped。
 * @returns {{profile: object, collected: Array, dropped: Array}} collected 仅含红档
 */
export function recordDrops(profile, drops, now = new Date()) {
  const loot = normalizeLoot(profile);
  const collected = {...loot.collected};
  const stamped = typeof now === 'string' ? now : now.toISOString();
  const newReds = [];

  for (const it of drops) {
    if (!it?.id) continue;
    const grade = Number(it.grade);
    if (grade >= RED_MIN_GRADE) {
      const prev = collected[it.id];
      collected[it.id] = {
        name: String(it.name ?? prev?.name ?? ''),
        grade,
        firstAt: prev?.firstAt || stamped,
        count: (prev?.count ?? 0) + 1,
      };
      newReds.push({...it, isNew: !prev});
    }
  }

  const next = {
    ...profile,
    loot: {
      version: 1,
      collected,
      totalDropped: loot.totalDropped + drops.length,
    },
  };
  return {profile: next, collected: newReds, dropped: [...drops]};
}

/** 只返回红档收藏，供收藏室使用 */
export function redCollection(profile) {
  const loot = normalizeLoot(profile);
  return Object.entries(loot.collected)
    .filter(([, row]) => row.grade >= RED_MIN_GRADE)
    .map(([id, row]) => ({id, ...row}))
    .sort((a, b) => String(b.firstAt).localeCompare(String(a.firstAt)));
}
