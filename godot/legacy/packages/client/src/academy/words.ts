export interface StudyWord { id: string; word: string; meaning: string; example: string; translation: string; pack: string }
// Removed curriculum entries are valid in historical records, never question candidates.
export const ARCHIVED_WORD_IDS = new Set<string>()
// 本项目只保留语文/数学题包；英语词表已整体移除。
// WORDS 保持为空数组，供引擎的历史记录读取路径继续工作。
const rows: Record<string, string> = {}
export const WORDS: StudyWord[] = Object.entries(rows).flatMap(([pack, text]) => text.split('\n').map(row => {
  const [word, meaning, example, translation] = row.split('|')
  return { id: word, word, meaning, example, translation, pack }
}))
export const SPIRITS = [
  { id: 'moon', name: '月芽', title: '初始伙伴 · 星月系', description: '把第一次勇敢尝试，收藏成一颗星。', requirement: '进入学院即可结伴', threshold: 0, color: '#8a74d6' },
  { id: 'leaf', name: '森铃', title: '森林守护者 · 自然系', description: '每学会一个新词，森林就多一片叶子。', requirement: '完成 2 场战斗', threshold: 2, color: '#4eaf93' },
  { id: 'spark', name: '星烁', title: '闪光旅伴 · 电光系', description: '让记忆中的单词，成为闪耀的力量。', requirement: '完成 5 场战斗', threshold: 5, color: '#5a96d4' },
  { id: 'sun', name: '曦羽', title: '晨曦使者 · 光明系', description: '陪你抵达每一个新的学习目的地。', requirement: '完成 10 场战斗', threshold: 10, color: '#e2a063' },
]
