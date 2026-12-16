import {readFileSync} from 'node:fs';
import {WORDS,ARCHIVED_WORD_IDS} from '../legacy/packages/client/src/academy/words.ts';
import {activeCustomWords,CUSTOM_BOOK_ID,getCustomBook,hasCustomBook} from './custom-book.mjs';
import {loadAllPacks, initNodePacks} from './packs-node.mjs';

// 英语题包数据已整体移除（godot/data/books/*.json 已删除），
// 这里只保留读取历史归档所需的容错读取；缺失即视为空表。
const read=(name,fallback)=>{
  try{return JSON.parse(readFileSync(new URL('../data/books/'+name,import.meta.url),'utf8'));}
  catch{return fallback;}
};
for(const id of read('archived-words.json',[]))ARCHIVED_WORD_IDS.add(id);

// 本项目题包（godot/data/packs）就是全部题库来源。
initNodePacks();
const packData=loadAllPacks();
export const PACK_ERRORS=Object.freeze([...packData.errors]);
export const BOOKS=[...packData.books];
const pools=new Map();
for(const [id,rows] of packData.pools)pools.set(id,rows);

/**
 * 题包战区索引（纯数据，供 session 使用）。
 * 只依赖已加载的 BOOKS / pools，不再触碰文件系统，
 * 因此可以安全地进入浏览器产物。
 * 形状：Map<bookId, {units: [{id,name,codename,count}], idsByUnit: Map<unitId, Set<qid>>, total}>
 */
/**
 * 题包原始词记录（纯数据）。远征关卡经 selectWords 裁剪后只剩
 * 英语 StudyWord 字段，需要按 id 回查完整记录才能答题。
 * 形状：{packId: wordRecord[]}
 */
export const PACK_WORDS={};
for(const [id,rows] of packData.pools)PACK_WORDS[id]=rows;

export const PACK_UNITS=new Map();
for(const book of packData.books){
  const rows=pools.get(book.id)??[];
  const idsByUnit=new Map();
  for(const row of rows){
    const unit=row.unit??'';
    if(!unit)continue;
    if(!idsByUnit.has(unit))idsByUnit.set(unit,new Set());
    idsByUnit.get(unit).add(row.id);
  }
  PACK_UNITS.set(book.id,{units:book.units??[],idsByUnit,total:rows.length});
}
// The original engine intentionally reads its extensible StudyWord array at runtime.
// Extend its contents without changing any source file, function or record schema.
const known=new Set(WORDS.map(word=>word.id));
for(const pool of pools.values())for(const word of pool){
  if(known.has(word.id))continue;
  const {id,meaning,example,translation,pack}=word;
  WORDS.push({id,word:word.word,meaning,example,translation,pack});known.add(id);
}
const basicWords=new Set([...pools.values()].flatMap(rows=>rows.filter(w=>w.frequency>0&&w.frequency<=2000).map(w=>w.word.toLowerCase())));
let builtInMeanings;
export function lookupBuiltInMeaning(term) {
  if (!builtInMeanings) {
    builtInMeanings = new Map();
    for (const word of WORDS) {
      const key=word.word.toLowerCase();
      if (word.meaning && !builtInMeanings.has(key)) builtInMeanings.set(key,word.meaning);
    }
  }
  return builtInMeanings.get(term);
}
export const WORD_DIFFICULTIES=Object.freeze({all:'全部词汇',basic:'只练基础',skip_basic:'跳过基础'});
export const matchesDifficulty=(word,difficulty)=>{
  if(difficulty==='all')return true;
  const basic=basicWords.has(word.word.toLowerCase());
  return difficulty==='basic'?basic:!basic;
};
export function requireBook(id,profile){
  if(id===CUSTOM_BOOK_ID){
    const book=getCustomBook(profile);
    if(book)return {id,name:book.name,count:book.words.length};
  }
  const book=BOOKS.find(x=>x.id===id);
  if(!book)throw Error('请选择可用的题包，或先保存自编练习册。');
  return book;
}
export function allBookWords(id,profile){
  requireBook(id,profile);
  return id===CUSTOM_BOOK_ID?activeCustomWords(profile):pools.get(id);
}
export function wordsAtDifficulty(id,profile,difficulty='all'){
  const rows=allBookWords(id,profile);
  return difficulty==='all'?rows:rows.filter(w=>matchesDifficulty(w,difficulty));
}
export function bookPool(id,profile,count=60,difficulty='all'){
  return [...wordsAtDifficulty(id,profile,difficulty)].sort((a,b)=>(profile.words[a.id]?.due??0)-(profile.words[b.id]?.due??0)||a.frequency-b.frequency||a.word.localeCompare(b.word)).slice(0,count);
}
export function bookCatalog(profile,study=null){
  const books=hasCustomBook(profile)?[...BOOKS,requireBook(CUSTOM_BOOK_ID,profile)]:BOOKS;
  return books.map(book=>{
    const rows=allBookWords(book.id,profile),cards=study?.data.cards??{},now=study?.now()??new Date();
    const seen=w=>!!cards[w.id]||!!profile.words[w.id];
    return {...book,basicCount:rows.filter(w=>matchesDifficulty(w,'basic')).length,seen:rows.filter(seen).length,
      mastered:rows.filter(w=>(cards[w.id]?.stability??0)>=21||(profile.words[w.id]?.streak??0)>=3).length,
      due:rows.filter(w=>seen(w)&&new Date(cards[w.id]?.due??profile.words[w.id]?.due??0)<=now).length,
      preview:bookPool(book.id,profile,6).map(w=>({word:w.word,meaning:w.meaning,phonetic:w.phonetic})),
      // 题包战区的已学进度（英文题包无 units，返回空数组）
      units:(book.units??[]).map(u=>{
        const unitRows=rows.filter(w=>w.unit===u.id);
        return {id:u.id,name:u.name,codename:u.codename??'',count:unitRows.length,
          seen:unitRows.filter(seen).length,
          mastered:unitRows.filter(w=>(cards[w.id]?.stability??0)>=21||(profile.words[w.id]?.streak??0)>=3).length};
      })};
  });
}
