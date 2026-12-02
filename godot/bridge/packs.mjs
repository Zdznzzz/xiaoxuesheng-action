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
 */

import {readFileSync, readdirSync, existsSync} from 'node:fs';

const PACKS_DIR_URL = new URL('../data/packs/', import.meta.url);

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
  calc: {playable: false, mode: null},
  drag_build: {playable: false, mode: null},
  drag_sort: {playable: false, mode: null},
});

const isStr = v => typeof v === 'string' && v.trim() !== '';

/**
 * 把单个题包读成内存结构。
 * @returns {{pack: object|null, error: string|null}}
 */
export function loadPack(id) {
  const url = new URL(id + '.json', PACKS_DIR_URL);
  if (!existsSync(url)) return {pack: null, error: `题包不存在: ${id}`};
  try {
    const pack = JSON.parse(readFileSync(url, 'utf8'));
    if (!pack || !Array.isArray(pack.questions)) {
      return {pack: null, error: `题包格式非法: ${id}`};
    }
    return {pack, error: null};
  } catch (e) {
    return {pack: null, error: `题包解析失败: ${id} (${e.message})`};
  }
}

/** 读取 catalog.json（没有就返回空数组） */
export function loadCatalog() {
  const url = new URL('catalog.json', PACKS_DIR_URL);
  if (!existsSync(url)) return [];
  try {
    const rows = JSON.parse(readFileSync(url, 'utf8'));
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

/** 列出目录下全部题包 id */
export function listPackIds() {
  if (!existsSync(PACKS_DIR_URL)) return [];
  return readdirSync(PACKS_DIR_URL)
    .filter(f => f.endsWith('.json') && f !== 'catalog.json')
    .map(f => f.replace(/\.json$/, ''))
    .sort();
}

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

  // compare 题没有 options 数组，用三个比较符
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
    // 引擎按 frequency 排序取池；题包没有词频概念，统一给 0
    frequency: 0,
    // ---- 以下为保留字段，供 M2 使用 ----
    questionType: question.type,
    point: question.point ?? '',
    rarity: question.rarity ?? 'green',
    difficulty: question.difficulty ?? 1,
    playable: support.playable,
    engineMode: support.mode,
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
  const playable = pack.questions.filter(
    q => (TYPE_SUPPORT[q.type] || {}).playable,
  ).length;
  const byType = {};
  for (const q of pack.questions) {
    const t = q.type;
    if (!byType[t]) byType[t] = {total: 0, playable: 0};
    byType[t].total++;
    if ((TYPE_SUPPORT[t] || {}).playable) byType[t].playable++;
  }
  return {total, playable, blocked: total - playable, byType};
}
