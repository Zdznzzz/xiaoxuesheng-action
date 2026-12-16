/**
 * 战区（units）推进。
 *
 * 题包里的 units 对应 GDD 的「战区 / 据点」：
 *   {id:'u1', name:'汉语拼音（一）', codename:'代号：拼音突袭', count:52}
 *
 * 重要：不复用引擎已有的 chapter 字段。
 * chapter 在 study.mjs 里是「每 100 词翻一页」的分页概念
 * （Math.ceil(rows.length/100)），而战区是教材单元维度。
 * 两者正交，混用会让 52 题的一册被算成 1 页而丢掉战区语义。
 */

/** 题目记录上表示战区的字段名 */
export const UNITS_FIELD = 'unit';

/** 从题包读出战区列表 */
export function listUnits(pack) {
  const units = Array.isArray(pack?.units) ? pack.units : [];
  const questions = Array.isArray(pack?.questions) ? pack.questions : [];
  return units.map(u => {
    const actual = questions.filter(q => q[UNITS_FIELD] === u.id).length;
    return {
      id: u.id,
      name: u.name ?? u.id,
      codename: u.codename ?? '',
      count: typeof u.count === 'number' ? u.count : actual,
      actual,
    };
  });
}

/**
 * 按战区过滤题目。
 * unitId 为 null / undefined 时返回全部（视为「整册」）。
 */
export function filterByUnit(questions, unitId) {
  if (!Array.isArray(questions)) return [];
  if (unitId === null || unitId === undefined) return [...questions];
  return questions.filter(q => q[UNITS_FIELD] === unitId);
}

/**
 * 战区进度。
 * @param {object} pack 题包
 * @param {object} cards 卡片记录（键为题目 id，值含 due 等）
 * @param {string} unitId 战区 id
 * @returns {{total:number, seen:number, ratio:number, mastered:number}}
 */
export function unitProgress(pack, cards, unitId) {
  const questions = Array.isArray(pack?.questions) ? pack.questions : [];
  const rows = filterByUnit(questions, unitId);
  const table = cards && typeof cards === 'object' ? cards : {};
  let seen = 0;
  let mastered = 0;
  for (const q of rows) {
    const card = table[q.id];
    if (!card) continue;
    seen++;
    // 掌握口径与引擎一致：stability >= 21
    if (typeof card.stability === 'number' && card.stability >= 21) mastered++;
  }
  return {
    total: rows.length,
    seen,
    mastered,
    ratio: rows.length ? seen / rows.length : 0,
  };
}

/**
 * 把任意输入解析成合法战区 id；非法时回退到第一个战区。
 * 题包没有 units 时返回 null（调用方应视为「整册」）。
 */
export function resolveUnit(pack, wanted) {
  const units = listUnits(pack);
  if (!units.length) return null;
  if (typeof wanted === 'string' && units.some(u => u.id === wanted)) return wanted;
  return units[0].id;
}

/** 汇总全部战区的进度（用于书目卡片上的总览） */
export function allUnitsProgress(pack, cards) {
  return listUnits(pack).map(u => ({...u, ...unitProgress(pack, cards, u.id)}));
}
