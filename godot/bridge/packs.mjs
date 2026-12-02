/**
 * 题包桥接层：把 godot/data/packs/*.json 接进引擎的词书体系。
 *
 * 引擎（wordbooks.mjs / choice-questions.mjs / session.mjs）只认识
 * {id, word, meaning, frequency, ...} 这种「单词记录」。本模块负责把
 * 我们的题目 Schema（stem / options / answer / point / rarity）投影成
 * 引擎可消费的形态，同时保留原始题目供后续 M2 的新交互使用。
 *
 * 设计约束（需求文档 §13.5）：
 *   - 旧三枚举保留，不删不改
 *   - 题包作为独立 book id 出现，不污染英语词书
 *   - 投影是有损的：drag_build / drag_sort / calc 无法用现有三模式承载，
 *     它们被标记 playable=false，留给 M2 的新 UI
 *
 * 双端加载：
 *   - Node（测试 / 脚本）：本模块直接读文件系统
 *   - 浏览器（esbuild 打包）：web/build.mjs 在 wordbooks.mjs 的 onLoad
 *     钩子里把题包 JSON 内联，不再打入本模块的文件系统调用
 */

/** 引擎现有答题模式（choice_ui.gd MODES） */
export const ENGINE_MODES = Object.freeze(['spelling', 'choose_meaning', 'choose_word']);

/**
 * 题型 → 引擎能否承载。
 * choice / compare 有现成选项，可映射到 choose_meaning；
 * calc / drag_* 需要数字键盘与拖拽 UI，M2 再做。
 */
export const TYPE_SUPPORT = Object.freeze({
  choice: {playable: true, mode: 'choose_meaning'},
  compare: {playable: true, mode: 'choose_meaning'},
  calc: {playable: true, mode: 'numkey'},
  drag_build: {playable: true, mode: 'drag'},
  drag_sort: {playable: true, mode: 'drag'},
});

/**
 * 注入式数据源（浏览器打包时由 build.mjs 注入）。
 * 形状：{packs: Record<string, packObject>, catalog: object[]}
 */
let INJECTED = null;

/** 设置题包数据源 */
export function setPackSource(source) {
  INJECTED = source && typeof source === 'object' ? source : null;
}

/** 是否已有注入数据源 */
export function hasInjectedSource() {
  return INJECTED !== null;
}

// ---------------------------------------------------------------- 注入源
// 浏览器与 Node 都用同一个注入接口。

/** 读取 catalog（仅注入源；Node 侧见 packs-node.mjs） */
export function loadCatalog() {
  return INJECTED && Array.isArray(INJECTED.catalog) ? INJECTED.catalog : [];
}

/** 列出全部题包 id（仅注入源；Node 侧见 packs-node.mjs） */
export function listPackIds() {
  return INJECTED ? Object.keys(INJECTED.packs || {}).sort() : [];
}

/** 读取单个题包（仅注入源；Node 侧见 packs-node.mjs） */
export function loadPack(id) {
  const pack = INJECTED && (INJECTED.packs || {})[id];
  if (!pack) return {pack: null, error: `题包不存在: ${id}`};
  if (!Array.isArray(pack.questions)) return {pack: null, error: `题包格式非法: ${id}`};
  return {pack, error: null};
}

// ---------------------------------------------------------------- 投影

/**
 * 题目 → 引擎单词记录（有损投影）。
 *
 * 映射规则：
 *   choice/compare：word 取题干，meaning 取正确选项文本，
 *   因此 choose_meaning 模式（给题干选答案）语义正好对上。
 */
export function toWordRecord(question, packId) {
  const support = TYPE_SUPPORT[question.type] || {playable: false, mode: null};
  const options = Array.isArray(question.options) ? question.options : [];
  const correctText = Number.isInteger(question.answer) ? options[question.answer] : undefined;

  // compare 题没有 options 数组，用比较符作为答案文本
  let meaning = correctText;
  if (question.type === 'compare') meaning = String(question.answer);

  return {
    id: question.id,
    word: question.stem,
    meaning: meaning ?? '',
    example: '',
    translation: '',
    pack: packId,
    phonetic: '',
    // 战区：GDD 的「据点」，与引擎的 chapter（每 100 词翻页）正交
    unit: question.unit ?? '',
    // 引擎按 frequency 排序取池；题包没有词频概念，统一给 0
    frequency: 0,
    // ---- 以下为保留字段，供 M2 使用 ----
    questionType: question.type,
    point: question.point ?? '',
    rarity: question.rarity ?? 'green',
    difficulty: question.difficulty ?? 1,
    playable: support.playable,
    engineMode: support.mode,
    // 数字键盘题需要原文答案
    ...(question.type === 'calc' ? {inputMode: 'numkey', answer: String(question.answer ?? '')} : {}),
    // 选择题：必须保留题目自带的选项与答案下标，
    // 否则引擎会从词池随机造干扰项，中文题会取到无关字甚至丢掉正确答案。
    ...(question.type === 'choice' && Array.isArray(question.options)
      ? {inputMode: 'choice', options: [...question.options], answer: question.answer}
      : {}),
    // 比大小题：answer 是 > < = 符号，选项固定为三者
    ...(question.type === 'compare'
      ? {inputMode: 'choice', options: ['>', '<', '='], answer: ['>', '<', '='].indexOf(question.answer)}
      : {}),
    // 拖拽题：把原题结构带到词记录上，供 createDrag 使用
    ...(question.type === 'drag_build'
      ? {inputMode: 'drag', slots: question.slots, dragOptions: question.options,
         answer: Array.isArray(question.answer) ? [...question.answer] : question.answer}
      : {}),
    ...(question.type === 'drag_sort'
      ? {inputMode: 'drag', items: question.items,
         answer: Array.isArray(question.answer) ? [...question.answer] : question.answer}
      : {}),
  };
}

/** 题包 → 引擎 book 条目（对应 wordbooks.mjs 的 BOOKS 元素形状） */
export function toBookEntry(pack) {
  return {
    id: pack.id,
    name: pack.name,
    count: pack.questions.length,
    subject: pack.subject,
    grade: pack.grade,
    semester: pack.semester,
    source_tag: `pack:${pack.subject}`,
    batchDefault: pack.batchDefault,
    units: pack.units ?? [],
  };
}

/**
 * 汇总全部题包，产出引擎可用的 BOOKS 增量与词池增量。
 * @returns {{books: object[], pools: Map<string, object[]>, errors: string[]}}
 */
export function loadAllPacks() {
  const books = [];
  const pools = new Map();
  const errors = [];

  for (const id of listPackIds()) {
    const {pack, error} = loadPack(id);
    if (error) {
      errors.push(error);
      continue;
    }
    if (pack.id !== id) {
      errors.push(`题包 ${id} 的 pack.id 为 ${pack.id}，与文件名不一致`);
      continue;
    }
    books.push(toBookEntry(pack));
    pools.set(
      id,
      pack.questions.map(q => toWordRecord(q, id)),
    );
  }

  return {books, pools, errors};
}

/** 统计某个题包有多少题能被现有引擎直接玩 */
export function playability(pack) {
  const total = pack.questions.length;
  const playable = pack.questions.filter(q => (TYPE_SUPPORT[q.type] || {}).playable).length;
  const byType = {};
  for (const q of pack.questions) {
    const t = q.type;
    if (!byType[t]) byType[t] = {total: 0, playable: 0};
    byType[t].total++;
    if ((TYPE_SUPPORT[t] || {}).playable) byType[t].playable++;
  }
  return {total, playable, blocked: total - playable, byType};
}
