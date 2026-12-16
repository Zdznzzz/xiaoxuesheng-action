import {wordsAtDifficulty} from './wordbooks.mjs';
export const ANSWER_MODES=Object.freeze({spelling:'输入作答',choose_meaning:'看题干选答案',choose_word:'看答案选题干'});
export const isChoice=mode=>mode==='choose_meaning'||mode==='choose_word';
/**
 * 输入模式：numkey 表示用数字键盘作答（题包里的 calc 题）。
 * 它不属于原引擎的三枚举，由 packs 投影时写入 word.inputMode。
 */
export const INPUT_MODES=Object.freeze({numkey:'数字键盘'});
const normal=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const meanings=w=>new Set(normal(w.meaning).replace(/\b(?:n|v|vt|vi|adj|adv|a|prep|pron|conj|int)\./g,'').split(/[;；,，、\/\n]/).map(x=>x.trim()).filter(x=>x.length>=2));
const overlaps=(a,b)=>{const x=meanings(a),y=meanings(b);return [...x].some(k=>y.has(k));};
const shuffle=(rows,rng)=>{for(let i=rows.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[rows[i],rows[j]]=[rows[j],rows[i]];}return rows;};
export const shortMeaning=w=>String(w.meaning).split(/[;；]/)[0].split(/[,，、]/).slice(0,3).join("，").trim();
export function createNumKey(word,token){
  const expected=String(word.answer??word.meaning??'').trim();
  if(!expected)throw Error('这道题缺少答案，无法作答。');
  return {token,mode:'numkey',inputMode:'numkey',prompt:word.word,phonetic:'',
    options:[],answered:false,selected:null,entered:'',expected};
}
export function judgeNumKey(question,value){
  const got=String(value??'').trim();
  const want=String(question.expected??'').trim();
  // 数字题按数值比较，避免 "15" vs "015" 之类的格式差异
  const gn=Number(got),wn=Number(want);
  return Number.isFinite(gn)&&Number.isFinite(wn)?gn===wn:got===want;
}

/**
 * 拖拽题（drag_build / drag_sort）。
 *
 * 出题时不带 answer，玩家提交后由 judgeDrag 判定。
 * 注意：drag_sort 的 items 可能含重复项（如「横、横、撇、捺」），
 * 因此判题必须逐位比较，不能用 indexOf 判断归属。
 */
export function createDrag(word,token){
  // 兼容两种来源：原始题目用 type，投影后的词记录用 questionType
  const type=word.type??word.questionType;
  if(type==='drag_build'){
    if(!Array.isArray(word.slots)||!word.slots.length)throw Error('这道拖拽题缺少槽位。');
    return {token,mode:'drag_build',inputMode:'drag',prompt:word.stem??word.word,
      slots:[...word.slots],pool:word.options??word.dragOptions??{},
      placement:new Array(word.slots.length).fill(null),
      answered:false,selected:null};
  }
  if(type==='drag_sort'){
    if(!Array.isArray(word.items)||!word.items.length)throw Error('这道排序题缺少素材。');
    return {token,mode:'drag_sort',inputMode:'drag',prompt:word.stem??word.word,
      items:[...word.items],placement:[],answered:false,selected:null};
  }
  throw Error('不支持的拖拽题型：'+String(type));
}

/** 判题：placement 是玩家排好的结果 */
/**
 * 判题。placement 有两种形态，必须都支持：
 *   - drag_sort + UI   ：存 items 下标（0,1,2…），要映射回文字再比
 *   - drag_build / 直接调用：存的就是文字
 *
 * 修复前的缺陷：两种都按下标比，drag_sort 永远判错
 * （实测 placement=[0,1,2,3] vs answer=["横","横","撇","捺"]）。
 */
export function judgeDrag(word,placement){
  const answer=word.answer;
  if(!Array.isArray(answer)||!Array.isArray(placement))return false;
  if(placement.length!==answer.length)return false;

  const type=word.type??word.questionType;
  const items=Array.isArray(word.items)?word.items:null;

  for(let i=0;i<answer.length;i++){
    const got=placement[i];
    // 空槽位视为未答
    if(got===null||got===undefined)return false;

    // 判断这一位给的是「下标」还是「文字」：
    // drag_sort 且给了 items 时，优先按数字下标解析（UI 的形态）；
    // 若给的不是合法下标（例如直接传了文字），退回文字比较。
    if(type==='drag_sort'&&items){
      const asNum=Number(got);
      const isIndex=Number.isInteger(asNum)&&asNum>=0&&asNum<items.length;
      const value=isIndex?String(items[asNum]):String(got);
      if(value!==String(answer[i]))return false;
    }else{
      if(String(got)!==String(answer[i]))return false;
    }
  }
  return true;
}

export function publicDrag(question){
  if(!question)return null;
  const {answer,expected,correctId,...rest}=question;
  return {...rest,placement:[...(question.placement??[])]};
}

/**
 * 题包题：直接使用题目自带的 options / answer。
 * 英文题包的干扰项是运行时从词池随机取的，对中文题会取到完全不相关的字，
 * 甚至让正确答案被 shortMeaning 切碎而丢失（实测出现过选项里没有正确答案）。
 */
export function createPackChoice(word,token){
  const options=Array.isArray(word.options)?word.options:null;
  const answer=word.answer;
  if(!options||options.length<2)throw Error('这道题缺少选项。');
  if(typeof answer!=='number'||answer<0||answer>=options.length){
    throw Error('这道题的答案下标越界。');
  }
  const choices=options.map((label,index)=>({
    id:token+':'+index, label:String(label), correct:index===answer,
  }));
  return {token,mode:'choose_meaning',inputMode:'choice',prompt:word.stem??word.word,
    phonetic:'',options:choices,answered:false,selected:null,
    correctId:choices.find(o=>o.correct).id};
}

export function createChoice(word,book,mode,token,rng=Math.random,{profile,difficulty='all'}={}){
  if(!isChoice(mode))throw Error('请选择有效的选择题型。');
  const label=w=>normal(mode==='choose_meaning'?shortMeaning(w):w.word);
  const used=new Set([label(word)]),spellings=new Set([normal(word.word)]);
  const wrong=[];
  const addDistractors=rows=>{
    for(const candidate of shuffle([...rows],rng)){
      if(candidate.id===word.id||spellings.has(normal(candidate.word))||used.has(label(candidate))||!label(candidate)||overlaps(word,candidate)||wrong.some(w=>overlaps(w,candidate)))continue;
      used.add(label(candidate));spellings.add(normal(candidate.word));wrong.push(candidate);
      if(wrong.length===3)break;
    }
  };
  addDistractors(wordsAtDifficulty(book,profile,difficulty));
  if(wrong.length!==3)throw Error('当前范围没有足够的不同选项，请调整难度。');
  const choices=shuffle([word,...wrong],rng).map((w,index)=>({id:token+':'+index,label:mode==='choose_meaning'?shortMeaning(w):w.word,correct:w.id===word.id}));
  return {token,mode,prompt:mode==='choose_meaning'?word.word:shortMeaning(word),phonetic:mode==='choose_meaning'?word.phonetic??'':'',options:choices,
    answered:false,selected:null,correctId:choices.find(o=>o.correct).id};
}
export function publicChoice(question){
  if(!question)return null;
  const {correctId,expected,...rest}=question;
  return {...rest,options:question.options.map(({correct,...option})=>option),...(question.answered?{correctId}:{} )};
}
