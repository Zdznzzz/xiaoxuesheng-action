import './loader.mjs';
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import {BOOKS,requireBook,bookPool,bookCatalog,allBookWords,lookupBuiltInMeaning,WORD_DIFFICULTIES,wordsAtDifficulty} from './wordbooks.mjs';
import {activeCustomWords,attachCustomBook,customBookEditor,CUSTOM_BOOK_ID,editCustomBook,getCustomBook,hasCustomBook,previewCustomBook} from './custom-book.mjs';
import {StudyPlanner} from './study.mjs';
import {StudyMission} from './study-mission.mjs';
import {migrateProgression,progressionSummary,claimLevels,setSupplyEnabled,applyLevelPerks,recordWallet,learningLevel,leaderboardWorshipStatus,claimLeaderboardWorship} from './progression.mjs';
import {migrateRecruitment,recruitmentSummary,awardRecall,awardRecognition,isUnlocked,recruit,drawRecruit,buySupply,deploySupplies} from './recruitment.mjs';
import {createChoice,publicChoice,isChoice,createNumKey,judgeNumKey,createDrag,judgeDrag,publicDrag,createPackChoice} from './choice-questions.mjs';
import {resolveUnit,filterByUnit,listUnits,unitProgress} from './units.mjs';
import {PACK_UNITS,PACK_WORDS} from './wordbooks.mjs';
import {DIRECTOR_RULES,directorPool,createDirector,directorCast,advanceDirector,directorIntent,directorSnapshot} from './director-boss.mjs';
import {createLooter,recordDrops,redCollection,normalizeLoot} from './loot.mjs';
const root = '../legacy/packages/client/src/academy/';
const [duel, learning, expedition, data, words, growth, combat, notebook, audio, chars] = await Promise.all([
  'duel-engine', 'learning-core', 'expedition-core', 'expedition-data', 'words', 'growth-core',
  'combat-skills', 'notebook-data', 'audio-library-data', 'character-data'
].map(name => import(root + name + '.ts')));
const FAVORITES_PAGE_SIZE=6;
const favoriteBookWords=new Map(BOOKS.flatMap(book=>allBookWords(book.id).map(word=>[word.id,word])));
export class Session {
  constructor(savePath,{drawOnly=false}={}) {
    this.savePath = savePath;
    this.drawOnly = drawOnly;
    this.profile = savePath && existsSync(savePath) ? learning.parseBackup(readFileSync(savePath, 'utf8')) : learning.emptyProfile();
    this.customBookPath=savePath?savePath+'.custom-book.json':null;
    if(this.customBookPath&&existsSync(this.customBookPath)){
      const saved=JSON.parse(readFileSync(this.customBookPath,'utf8'));
      this.customBook={name:saved.name,words:saved.rows.map(([id,word,meaning,example='',translation=''])=>({id,word,meaning,example,translation,pack:CUSTOM_BOOK_ID}))};
    }else this.customBook=getCustomBook(this.profile);
    attachCustomBook(this.profile,this.customBook);
    const available=id=>BOOKS.some(b=>b.id===id)||(id===CUSTOM_BOOK_ID&&hasCustomBook(this.profile));
    // 默认书：本项目的语文题包（小学生行动的唯一题库来源）。
    // 英语题包已移除，没有题包时留空，由 UI 提示导入题包。
    const preferred=['yw-g1-s1','sx-g1-s1'].find(id=>available(id))??'';
    this.bookSettings={selected:preferred,recall:false,unit:null,point:null};
    if(savePath&&existsSync(savePath+'.books.json')){
      const stored=JSON.parse(readFileSync(savePath+'.books.json','utf8'));
      if(available(stored.selected))this.bookSettings={selected:stored.selected,recall:!!stored.recall,unit:stored.unit??null,point:stored.point??null};
    }
    this.study=new StudyPlanner(savePath?savePath+'.study.json':null);
    if(available(this.study.data.settings.selectedBook))this.bookSettings.selected=this.study.data.settings.selectedBook;
    const migrated=migrateProgression(migrateRecruitment(this.profile,this.study));
    if(migrated!==this.profile)this.save(migrated);
    this.learningRewards={xp:0,coins:0,newWords:0,reviewWords:0};
    this.deployedSupplies=[];
    this.state = null; this.stage = null; this.pool = []; this.index = 0;
    this.attempts = []; this.result = null; this.peak = 0; this.lesson=null;
    this.lastAnswer=null;this.memoryWord='';this.memoryPage=0;this.favoritesPage=0;this.mission=null;
    this.choiceQuestion=null;
    // 每次「换题」只 +1，客户端据此判断是否需要重建题目面板，保证一次切题只刷新一次。
    this.choiceRevision=0;
    this.hinted = false; this.wrong = false; this.chanting = false;
    this.heard = false; this.playing = false; this.paused = false; this.cooldown = 0;
  }
  save(next,label='行动结算') {
    next=recordWallet(this.profile,next,label,this.study?.now()??new Date());
    if (this.savePath) {
      mkdirSync(dirname(this.savePath), {recursive:true});
      writeFileSync(this.savePath + '.tmp', JSON.stringify(next, null, 2));
      renameSync(this.savePath + '.tmp', this.savePath);
    }
    this.profile = attachCustomBook(next,this.customBook);
  }
  get word() { return this.mission?.item(this.index).word??this.pool[this.index % this.pool.length]; }
  get recalling() { return this.mission?this.mission.item(this.index).mode!=='learn':!!this.stage?.recall; }
  get stopped() { return this.paused || (!this.choiceMode && this.stage?.lesson === 'listening' && (!this.heard || this.playing)); }
  get expected() { return this.chanting ? combat.CHARACTER_SKILLS[this.state.avatar].chant : this.stage?.lesson === 'sentence' ? this.word?.example : this.word?.word; }
  get phoneMode(){
    const {mobileAnswerMode,answerMode}=this.study.data.settings;
    return isChoice(mobileAnswerMode)?mobileAnswerMode:answerMode==='choose_word'?'choose_word':'choose_meaning';
  }
  get choiceMode(){
    // 题包题目：calc/drag 自带输入方式，choice/compare 走选择题。
    // 只要当前词来自题包（有 questionType），无论题书训练还是远征关卡，
    // 都必须进入答题 UI —— 英语词表已移除，三枚举模式不再适用于任何题目。
    if(this.word?.questionType)return true;
    return false;
  }
  choice(){
    if(!this.choiceMode||this.chanting||!this.word)return null;
    const token=this.id+':'+this.index;
    if(this.choiceQuestion?.token!==token){
      // 题包里的 calc 题走数字键盘，不生成四选一选项
      let question;
      if(this.word.inputMode==='numkey'){
        question=createNumKey(this.word,token);
      // 题包里的拖拽题走拖拽 UI
      }else if(this.word.inputMode==='drag'){
        question=createDrag(this.word,token);
      }else{
        const active=this.stage.bookMode?this.stage.pack:this.bookSettings.selected;
        const book=!this.stage.bookMode&&active===CUSTOM_BOOK_ID?'':active;
        // 题包题：必须用题目自带的选项。英文词库的干扰项是从整个词池随机取的，
        // 对中文题会取到无关汉字，且 shortMeaning 会切碎正确答案（实测丢过答案）。
        if(this.word.questionType && this.word.options){
          question=createPackChoice(this.word,token);
        }else{
          question=createChoice(this.word,book,this.stage.answerMode,token,undefined,{profile:this.profile,difficulty:this.stage.difficulty});
        }
      }
      // revision 只在「题目对象变化」时 +1：换题一次、答错重开一次。
      // 客户端据此判断当前题目是否真的换了，保证一次切题只加载并显示一道题。
      // wordId 让界面能自检「题干与当前题目」是否成对，避免切题时显示两道题。
      this.choiceQuestion={...question,revision:this.choiceRevision++,wordId:this.word.id};
    }
    return this.choiceQuestion;
  }
  start(id) {
    if(id.startsWith('boss:director:'))return this.startBoss({id:id.split(':')[2],recall:this.stage?.recall??true});
    if(id.startsWith('book:'))return this.startBook(id.slice(5),this.bookSettings.recall);
    const stage = data.EXPEDITION.find(s => s.id === id);
    if (!stage || !expedition.stageUnlocked(this.profile, id)) throw Error('请先完成前一段航路。');
    const listening = stage.lesson === 'listening';
    const pool = (stage.pack === 'human' ? words.WORDS.filter(w => audio.humanClip(w.word)) : learning.selectWords(this.profile, stage.pack, 60))
      .filter(w => (!stage.maxLength || w.word.length <= stage.maxLength) && (listening ? words.WORDS.some(o => o.id === w.id && o.pack !== 'beginner') : stage.lesson === 'sentence' ? !!w.example : true));
    if (!pool.length) throw Error('这个主题暂没有可练习的内容。');
    const avatar = this.profile.avatar ?? 'mage';
    const companion = words.SPIRITS.find(s => s.id === this.profile.companion && learning.profileStats(this.profile).battles >= s.threshold)?.id ?? 'moon';
    this.stage = this.phoneLayout?{...stage,lesson:'vocabulary',touchChoices:true,answerMode:this.phoneMode}:stage;
    // selectWords 会按英语 StudyWord 结构裁剪字段，题包题需要的
    // questionType / inputMode / options / answer 会丢失。
    // 从题包原始词池按 id 补回，远征关卡才能用题包答题。
    const enriched = pool.map(w => {
      const full = this._packWord(w.id);
      return full ? {...full, ...w, questionType: full.questionType, inputMode: full.inputMode,
        options: full.options, answer: full.answer, rarity: full.rarity, point: full.point} : w;
    });
    this.pool = enriched; this.index = 0; this.attempts = []; this.result = null; this.peak = 0; this.lesson=null;this.lastAnswer=null;this.mission=null;
    this.hinted = false; this.wrong = false; this.chanting = false; this.heard = false; this.playing = false; this.paused = false; this.cooldown = 0;
    this.id = `expedition:${id}:${randomUUID()}`;
    this.choiceQuestion=null;
    this.learningRewards={xp:0,coins:0,newWords:0,reviewWords:0};
    this.state = duel.createDuel(stage.difficulty, avatar, companion, growth.heroBond(this.profile, avatar).rank,
      growth.spiritBond(this.profile, companion).rank, !!stage.seal,
      { monster: stage.monster, hp: stage.hp, elite: stage.boss, rune: expedition.activeRune(this.profile) });
    this.state=applyLevelPerks(this.profile,this.state);
    const deployment=deploySupplies(this.profile,this.state);
    this.state=deployment.state;this.deployedSupplies=deployment.used;
    if(deployment.profile!==this.profile)this.save(deployment.profile);
  }
  selectBook(id,recall=this.bookSettings.recall){
    requireBook(id,this.profile);
    const switching=id!==this.bookSettings.selected;
    if(switching)
      this.study.configure({selectedBook:id,chapter:0},this.profile);
    // 换书时重置战区；同书内保留当前战区
    this.bookSettings={selected:id,recall:!!recall,unit:switching?null:this.bookSettings.unit,point:switching?null:this.bookSettings.point};
    if(this.savePath){
      mkdirSync(dirname(this.savePath),{recursive:true});
      writeFileSync(this.savePath+'.books.json.tmp',JSON.stringify(this.bookSettings));
      renameSync(this.savePath+'.books.json.tmp',this.savePath+'.books.json');
    }
  }
  /** 切战区；非法 id 回退到该题包第一个战区 */
  selectUnit(unit){
    const id=this.bookSettings.selected;
    const entry=PACK_UNITS.get(id);
    if(!entry) throw Error('当前内容不是题包，没有战区可选。');
    this.bookSettings={...this.bookSettings,unit:resolveUnit({units:entry.units},unit)};
    if(this.savePath){
      writeFileSync(this.savePath+'.books.json.tmp',JSON.stringify(this.bookSettings));
      renameSync(this.savePath+'.books.json.tmp',this.savePath+'.books.json');
    }
  }
  /** 当前题包的知识点列表（带题量） */
  points(id=this.bookSettings.selected){
    const rows=PACK_WORDS[id]??[];
    const map=new Map();
    for(const w of rows){
      const k=w.point??'';
      if(!k)continue;
      if(!map.has(k))map.set(k,{point:k,count:0,unit:w.unit??''});
      map.get(k).count++;
    }
    return [...map.values()].sort((a,b)=>a.point.localeCompare(b.point));
  }
  /**
   * 按知识点筛选。point 为空表示不筛选（整册/整战区）。
   * 题量不足时自动回退到不筛选，避免筛出空局。
   */
  selectPoint(point){
    const id=this.bookSettings.selected;
    if(!point){
      this.bookSettings={...this.bookSettings,point:null};
    }else{
      const exists=this.points(id).some(p=>p.point===point);
      if(!exists)throw Error('这个知识点不在当前题包里。');
      this.bookSettings={...this.bookSettings,point:String(point)};
    }
    if(this.savePath){
      writeFileSync(this.savePath+'.books.json.tmp',JSON.stringify(this.bookSettings));
      renameSync(this.savePath+'.books.json.tmp',this.savePath+'.books.json');
    }
  }
  saveBookPlan({id,batch,goal,difficulty}){
    requireBook(id,this.profile);
    if(![5,10,15].includes(batch)||![5,10,20,30].includes(goal))throw Error('请选择支持的每轮词数与每日目标。');
    // The study file is authoritative for the saved plan. The book file remains a legacy mirror.
    this.study.configure({selectedBook:id,batch,goal,difficulty,chapter:0,planMode:'daily'},this.profile);
    this.bookSettings={...this.bookSettings,selected:id,unit:id!==this.bookSettings.selected?null:this.bookSettings.unit,point:id!==this.bookSettings.selected?null:this.bookSettings.point};
    if(this.savePath){
      writeFileSync(this.savePath+'.books.json.tmp',JSON.stringify(this.bookSettings));
      renameSync(this.savePath+'.books.json.tmp',this.savePath+'.books.json');
    }
  }
  /**
   * 当前激活题包的战区列表（非题包返回空数组）。
   * 战区与 chapter 正交：chapter 是每 100 词翻页，战区是教材单元。
   */
  /** 按 id 从题包原始词池里取完整记录（含 questionType/options 等） */
  _packWord(id){
    if(!this._packIndex){
      this._packIndex=new Map();
      for(const [packId,rows] of Object.entries(PACK_WORDS))for(const w of rows)this._packIndex.set(w.id,w);
    }
    return this._packIndex.get(id)??null;
  }
  units(id=this.bookSettings.selected){
    const entry=PACK_UNITS.get(id);
    return entry?entry.units:[];
  }
  /**
   * 把词池收敛到某个战区。
   * 必须在「全量」上过滤后再切片，否则先取 60 条再过滤会因样本不含该战区而落空。
   * 未指定战区、或题包本身没有战区时原样返回。
   */
  unitPool(id,rows,unit){
    const entry=PACK_UNITS.get(id);
    if(!entry||!unit||!entry.units.length)return rows;
    const ids=entry.idsByUnit.get(unit);
    return ids?rows.filter(w=>ids.has(w.id)):[];
  }
  startBook(id,recall=false,keepPlan=false,difficulty=this.study.data.settings.difficulty){
    const book=requireBook(id,this.profile);
    if(!keepPlan)this.selectBook(id,recall);
    // 题书训练不需要先走一遍远征关卡（那道关依赖英语词表，已移除）。
    // 直接建一个最小 stage 与战斗状态即可。
    // monster 必须给：character_gifs.queue_battle(avatar, monster) 靠它取敌人形象，
    // 缺了会导致战斗界面没有敌人。study 模式统一用 crystal（与远征首关一致）。
    this.stage={id:'book:'+id,name:book.name,region:'题包训练',pack:id,bookMode:true,
      difficulty,recall:!!recall,reward:0,monster:'crystal',hp:60,
      answerMode:this.phoneLayout?this.phoneMode:this.study.data.settings.answerMode??'spelling'};
    this.index=0;this.attempts=[];this.result=null;this.peak=0;this.lesson=null;
    this.lastAnswer=null;this.mission=null;this.choiceQuestion=null;
    this.hinted=false;this.wrong=false;this.chanting=false;this.heard=false;
    this.playing=false;this.paused=false;this.cooldown=0;
    this.learningRewards={xp:0,coins:0,newWords:0,reviewWords:0};
    // 题书训练只关心题目难度（all/basic），战斗难度固定用合法值 'normal'
    this.state=duel.createDuel('normal',this.profile.avatar??'mage','moon',0,0,false,
      {monster:'crystal',hp:60,elite:false,rune:null});
    this.state=applyLevelPerks(this.profile,this.state);
    const deployment=deploySupplies(this.profile,this.state);
    this.state=deployment.state;this.deployedSupplies=deployment.used;
    const scoped=this.unitPool(id,wordsAtDifficulty(id,this.profile,difficulty),this.bookSettings.unit);
    this.pool=[...scoped].sort((a,b)=>(this.profile.words[a.id]?.due??0)-(this.profile.words[b.id]?.due??0)||a.frequency-b.frequency||a.word.localeCompare(b.word)).slice(0,60);
    this.id='wordbook:'+id+':'+randomUUID();
  }
  startStudy(retry=false,planned=null){
    const selected=planned??(retry?{pool:this.pool.filter(w=>this.mission?.summary(this.index).weakWords.some(x=>x.id===w.id)),settings:{source:'session',recall:true},sourceLabel:'本局薄弱词'}:this.study.selection(this.bookSettings.selected,this.profile));
    // study.selection 不认识「战区」：它按 batch 先从整册取 10 道，
    // 之后按战区过滤会只剩零星几道。正确顺序是「先限定战区，再按 batch 取」。
    let pool=[...selected.pool];
    // 知识点筛选：必须用「知识点全集」重新组卷。
    // 不能只在 selected.pool（按 batch 截断后的 10 道）里过滤，
    // 那样命中率极低，实测多数知识点只剩 0~2 道甚至串出别的知识点的题。
    const wantPoint=this.bookSettings.point;
    if(wantPoint&&!retry){
      const rows=(PACK_WORDS[this.bookSettings.selected]??[]).filter(w=>String(w.point??'')===String(wantPoint));
      if(rows.length){
        const batch=Math.max(1,this.study.data.settings.batch??10);
        // 优先沿用 selection 里的同知识点题（保留到期优先的排序），再补全集
        const prefer=pool.filter(w=>String(w.point??'')===String(wantPoint));
        const ids=new Set(prefer.map(w=>w.id));
        const rest=rows.filter(w=>!ids.has(w.id));
        pool=[...prefer,...rest].slice(0,batch);
        if(!pool.length)pool=rows.slice(0,batch);
      }
    }
    const unit=this.bookSettings.unit;
    if(unit&&!retry){
      const entry=PACK_UNITS.get(this.bookSettings.selected);
      const ids=entry?.idsByUnit?.get(unit);
      if(ids){
        const all=PACK_WORDS[this.bookSettings.selected]??[];
        // 战区内的全部题，按与 selection 相同的排序口径（到期优先、再按原顺序）
        const bias=selected.settings.source;
        const inUnit=all.filter(w=>ids.has(w.id));
        // 优先沿用 selection 里同源的题，其次是战区内其余题
        const preferred=pool.filter(w=>ids.has(w.id));
        const rest=inUnit.filter(w=>!preferred.some(p=>p.id===w.id));
        const batch=Math.max(1,this.study.data.settings.batch??10);
        pool=[...preferred,...rest].slice(0,batch);
        if(!pool.length)pool=inUnit.slice(0,batch);
      }
    }
    if(!pool.length)throw Error('当前范围没有可练题目，请调整难度或学习范围。');
    const recall=selected.settings.recall,id=retry?this.stage.pack:this.bookSettings.selected;
    const difficulty=selected.settings.source==='saved'?'all':retry?this.stage.difficulty:selected.settings.difficulty;
    this.startBook(id,recall,selected.settings.source==='saved',difficulty);this.pool=pool;
    this.stage={...this.stage,studyMode:true,name:selected.settings.source==='saved'?selected.sourceLabel:requireBook(id,this.profile).name+' · '+selected.sourceLabel,region:'学习行动'};
    this.id='study:'+id+':'+randomUUID();
    this.mission=new StudyMission(pool,recall,this.stage.answerMode);
    this.lesson={total:this.mission.items.length,completed:0,wave:1,source:selected.settings.source,recall,words:pool.map(w=>w.id)};
  }
  favorites(){
    const ids=this.profile.notebook?.saved??[];
    if(this.favoriteCache?.profile!==this.profile){
      const legacyIds=new Set(ids.filter(id=>!favoriteBookWords.has(id)));
      const legacy=new Map(legacyIds.size?notebook.allStudyWords(this.profile).filter(word=>legacyIds.has(word.id)).map(word=>[word.id,word]):[]);
      const rows=[...ids].reverse().map(id=>favoriteBookWords.get(id)??legacy.get(id)).filter(Boolean);
      this.favoriteCache={profile:this.profile,rows};
    }
    const all=this.favoriteCache.rows,count=all.length,pages=Math.max(1,Math.ceil(count/FAVORITES_PAGE_SIZE));
    const page=Math.min(this.favoritesPage,pages-1);
    return {count,page,pages,rows:all.slice(page*FAVORITES_PAGE_SIZE,(page+1)*FAVORITES_PAGE_SIZE)};
  }
  startBoss({id=this.bookSettings.selected,recall=true,difficulty=this.study.data.settings.difficulty}={}){
    if(!Object.hasOwn(WORD_DIFFICULTIES,difficulty))throw Error('请选择有效的词汇难度。');
    const pool=directorPool(id,this.study,this.profile,undefined,difficulty);
    this.startBook(id,recall,false,difficulty);
    this.pool=pool;
    this.stage={...this.stage,id:'boss:director:'+id,name:DIRECTOR_RULES.name+' · 百词挑战',region:'总监试炼',monster:'director',boss:true,bossMode:true,recall:!!recall,hp:DIRECTOR_RULES.hp};
    this.state=createDirector(this.state);
    this.id='director:'+id+':'+randomUUID();
    this.lesson={total:100,completed:0,wave:1,source:'director',recall:!!recall,words:pool.map(w=>w.id)};
  }
  _settleLoot(count){
    const items=this._lootIndex();
    if(!items.length||count<=0)return {dropped:[],reds:[],total:0};
    try{
      const looter=this._looter??(this._looter=createLooter(items));
      const drops=looter.rollMany(count);
      const {profile,collected}=recordDrops(this.profile,drops,this.study?.now()??new Date());
      // 与其它奖励一致：先写存档，再返回本局结果。
      if(profile!==this.profile)this.save(profile,'缴获物资');
      return {dropped:drops,reds:collected,total:drops.length};
    }catch{ return {dropped:[],reds:[],total:0}; }
  }
  _lootIndex(){
    if(this.__lootIndex!==undefined)return this.__lootIndex;
    try{
      const raw=readFileSync(new URL('../data/loot-index.json',import.meta.url),'utf8');
      const rows=JSON.parse(raw);
      this.__lootIndex=Array.isArray(rows)?rows:[];
    }catch{ this.__lootIndex=[]; }
    return this.__lootIndex;
  }
  settle() {
    const s = this.state;
    if (!s?.outcome || this.result) return;
    const sentence = this.stage.lesson === 'sentence';
    const record = { ...(this.stage.bookMode?{}:{expedition: {stage:this.stage.id, hp:s.playerHp}}), id:this.id, avatar:s.avatar, companion:s.companion,
      kind:this.stage.lesson, outcome:s.outcome, title:`${this.stage.region} · ${this.stage.name} · ${s.outcome === 'victory' ? '决斗胜利' : '决斗落败'}`,
      date:new Date().toISOString(), correct:s.hits, total:s.hits+s.mistakes, duration:Math.max(1,Math.round(s.elapsed/1000)),
      ultimates:s.ultimateUses, xp:(s.hits-s.ultimateUses)*(sentence?8:5)+s.ultimateUses*8+(s.outcome==='victory'?20:s.hits>0?5:0), words:[...this.attempts] };
    if(this.stage.bookMode){
      record.xp=this.learningRewards.xp;
      record.rewards={...this.learningRewards,credited:true};
      const before=this.profile;
      const next=learning.recordResult(before,record);
      // Word rewards are saved immediately; settlement records them without paying twice.
      this.save({...next,xp:before.xp,growth:{...before.growth,settled:next.growth.settled}});
    }else this.save(learning.recordResult(this.profile, record));
    // 物资掉落：每题 1 件，题数取本局实际作答次数（答对才计入 lesson.completed）。
    // 掉落规则见 bridge/loot.mjs，概率表见 tools/loot-probability.mjs。
    const dropCount=Math.max(0,(record.words??[]).filter(w=>w.correct).length);
    record.loot=this._settleLoot(dropCount);
    // Keep the on-screen review out of the saved record and cloud payload.
    const sourceWords=new Map(this.pool.map(word=>[word.id,word]));
    const review=new Map();
    for(const {id,correct} of this.attempts){
      if(!review.has(id)){
        const {word,meaning,example}=sourceWords.get(id);
        review.set(id,{word,meaning,expected:sentence?example:'',mistakes:0,lastCorrect:false});
      }
      const row=review.get(id);
      row.mistakes+=Number(!correct);
      row.lastCorrect=correct;
    }
    this.result = {...record,review:[...review.values()]};
  }
  command(action, p = {}) {
    // The Toy host can report a mobile container after a mission has already started.
    if(this.phoneLayout&&this.stage&&!this.stage.touchChoices&&!this.state?.outcome){
      this.stage={...this.stage,touchChoices:true,answerMode:this.phoneMode,lesson:'vocabulary'};
      this.chanting=false;
      if(!this.choiceQuestion?.answered)this.choiceQuestion=null;
      if(this.mission&&!this.mission.choice){
        this.mission.choice=true;this.mission.answerMode=this.phoneMode;
      }
    }
    let choiceAnswer=null;
    if(action==='choose'){
      const q=this.choice();
      if(!q||q.token!==p.token)throw Error('题目已更新，请选择当前选项。');
      // 拖拽题：p.placement 为玩家排好的数组
      if(q.inputMode==='drag'){
        if(q.answered||this.stopped||this.state?.outcome||this.cooldown>0)return this._cooldownSnapshot();
        const placement=Array.isArray(p.placement)?p.placement:[];
        const ok=judgeDrag(this.word,placement);
        q.answered=true;q.placement=placement;q.correct=ok;q.selected=null;
        choiceAnswer={correct:ok};
        action='submit';p={text:ok?this.expected:'__incorrect_choice__'};
      }else if(q.inputMode==='numkey'){
        // 数字键盘题：p.value 为玩家输入的数字串
        if(q.answered||this.stopped||this.state?.outcome||this.cooldown>0)return this._cooldownSnapshot();
        const ok=judgeNumKey(q,p.value);
        q.answered=true;q.entered=String(p.value??'');q.selected=null;q.correct=ok;
        choiceAnswer={correct:ok};
        action='submit';p={text:ok?this.expected:'__incorrect_choice__'};
      }else{
        const selected=q.options.find(o=>o.id===p.option);
        if(!selected)throw Error('请选择当前题目的一个选项。');
        if(q.answered||this.stopped||this.state?.outcome||this.cooldown>0)return this._cooldownSnapshot();
        q.answered=true;q.selected=selected.id;q.correct=selected.correct;
        choiceAnswer=selected;action='submit';p={text:selected.correct?this.expected:'__incorrect_choice__'};
      }
    }else if(action==='submit'&&this.choiceMode&&!this.chanting)throw Error('当前为选择题，请点选答案。');
    // 拖拽题的排列进度同步：placement 只有客户端在改，
    // 若不写回服务端的问题对象，每次 tick 的快照都会把它覆盖成初始空数组，
    // 表现为「排好的顺序过一会儿就清空、提交被判错」。
    if(action==='drag_sync'){
      const q=this.choice();
      if(q&&q.inputMode==='drag'&&String(q.token)===String(p.token)&&Array.isArray(p.placement)){
        q.placement=[...p.placement];
        if(p.sel&&typeof p.sel==='object')q.sel={...p.sel};
      }
      return this.snapshot();
    }
    if (action === 'start') this.start(p.id);
    if (action === 'leaderboard_worship') {
      if(!this.leaderboardWorshipEnabled)throw Error('请在已登录的 B 站 Toy 内领取膜拜奖励。');
      this.save(claimLeaderboardWorship(this.profile,p.rank,this.study.now()),'排行榜膜拜');
    }
    if (action === 'book_select') {
      this.selectBook(p.id,p.recall??this.bookSettings.recall);
      if(p.unit!==undefined) this.selectUnit(p.unit);
    }
    if (action === 'unit_select') this.selectUnit(p.unit);
    if (action === 'point_select') this.selectPoint(p.point);
    if (action === 'book_plan_save') this.saveBookPlan(p);
    if (action === 'custom_book_preview') {
      let result;
      try {
        result = previewCustomBook(this.customBook,p.text,lookupBuiltInMeaning);
      } catch (error) {
        result = {error:error.message};
      }
      return {...this.snapshot(),customBookPreview:{...result,requestId:p.requestId}};
    }
    if (action === 'custom_book_save') {
      if(this.state&&!this.state.outcome)throw Error('请先完成当前行动，再编辑自编练习册。');
      const book=editCustomBook(this.customBook,p,lookupBuiltInMeaning);
      if(this.customBookPath){
        mkdirSync(dirname(this.customBookPath),{recursive:true});
        const saved={name:book.name,rows:book.words.map(w=>w.example||w.translation?
          [w.id,w.word,w.meaning,w.example,w.translation]:[w.id,w.word,w.meaning])};
        writeFileSync(this.customBookPath+'.tmp',JSON.stringify(saved));
        renameSync(this.customBookPath+'.tmp',this.customBookPath);
      }
      this.customBook=book;
      const previous=this.profile.notebook??notebook.emptyNotebook();
      this.save({...this.profile,notebook:{...previous,customBookLocal:true}});
    }
    if (action === 'start_book') {
      const id=p.id??this.bookSettings.selected;
      if(!wordsAtDifficulty(id,this.profile,this.study.data.settings.difficulty).length)throw Error('当前难度没有词条，请调整筛选。');
      this.startBook(id,!!p.recall);
    }
    if (action === 'study_settings') this.study.configure(p,this.profile);
    if (action === 'study_start') this.startStudy(false,p.includeStudied?
      this.study.selection(this.bookSettings.selected,this.profile,{source:'all',pos:'all',chapter:0}):null);
    if (action === 'daily_start') {
      // Never replace a live mission when the user changes planning settings.
      if(this.state&&!this.state.outcome)throw Error('请先继续并完成当前行动，再开始新的计划。');
      const plan=this.study.dailySelection(this.bookSettings.selected,this.profile);
      if(!['learn','review'].includes(plan.action))throw Error(plan.detail);
      this.startStudy(false,plan);
    }
    if (action === 'boss_start') this.startBoss(p);
    if (action === 'retry_study') {
      if(!this.mission||!this.state?.outcome)throw Error('请先完成本轮学习，再复测薄弱词。');
      this.startStudy(true);
    }
    if (action === 'review_start') {this.study.configure({source:'due',pos:'all',chapter:0,recall:true});this.startStudy();}
    if (action === 'memory_select') this.memoryWord=String(p.id??'');
    if (action === 'memory_page') this.memoryPage=Math.max(0,Math.floor(Number(p.page)||0));
    if (action === 'favorites_page') this.favoritesPage=Math.max(0,Math.floor(Number(p.page)||0));
    if (action === 'favorite_review') {
      if(this.state&&!this.state.outcome)throw Error('请先完成当前行动，再开始收藏复习。');
      const {rows}=this.favorites();
      if(!rows.length)throw Error('还没有可复习的收藏题目。');
      this.startStudy(false,{pool:rows,settings:{source:'saved',recall:true},sourceLabel:'收藏题目复习'});
    }
    if (action === 'check_in') {
      if(this.state&&!this.state.outcome)throw Error('请先完成当前行动，再完成今日打卡。');
      this.study.checkIn();
    }
    if (action==='tick' && this.state?.outcome && this.choiceMode && this.choiceQuestion?.answered && !this.paused){
      this.cooldown=Math.max(0,this.cooldown-Math.max(0,Math.min(Number(p.delta)||0,500)));
    }else if (action === 'tick' && this.state && !this.state.outcome) {
      const dt = Math.max(0,Math.min(Number(p.delta)||0,500));
      const choiceRecap=this.choiceMode&&this.choice()?.answered&&!this.chanting;
      const recap=(this.stage?.studyMode||choiceRecap)&&this.cooldownKind==='word'&&this.cooldown>0;
      if (!this.stopped) this.state = this.stage.bossMode
        ? advanceDirector(this.state,dt)
        : duel.advanceDuel(this.state,recap?Math.max(0,dt-this.cooldown):dt);
      const pauseFeedback=choiceRecap?this.paused:(this.stage?.studyMode||this.stage?.bossMode)&&this.stopped;
      if (this.cooldown > 0 && !pauseFeedback) {
        this.cooldown = Math.max(0,this.cooldown-dt);
        if (this.cooldown <= 0 && !this.state.outcome) {
          if (this.cooldownKind === 'ultimate') this.chanting=false;
          // 答对（或拼写模式答错）才换下一题；选择题答错必须留在本题重答。
          else if (this._advanceAllowed()) { this.index++; this.heard=false; this.hinted=false; this.wrong=false; }
          else this._reopenQuestion();
        }
      }
    }
    if (action === 'submit' && this.state && !this.state.outcome && !this.stopped && this.cooldown<=0 && p.text?.trim()) {
      const previous = this.state;
      const assisted = choiceAnswer?this.hinted:this.chanting || this.hinted || (this.stage.lesson !== 'listening' && !this.recalling);
      this.state = this.chanting ? duel.castUltimate(previous,p.text) : duel.castWord(previous,p.text,this.expected,this.stage.lesson==='sentence'?'sentence':'word');
      if(this.stage.bossMode)this.state=directorCast(previous,this.state,this.chanting);
      const success = this.state.hits > previous.hits;
      if (!this.chanting) {
        this.attempts.push({id:this.word.id, correct:success, hinted:!!choiceAnswer||assisted||this.wrong});
        // answerMode 必须真实反映「是否选择题」：题包的 numkey / drag / choice
        // 都不在英文三枚举里，如果传 this.stage.answerMode（可能是 spelling），
        // study.record 会判成「非选择题」→ recognized=false、independent=true，
        // 既拿不到辨认奖励也走不通回忆奖励（实测哈弗币恒为 0）。
        const isPackQuestion=!!this.word.questionType;
        const recordMode=choiceAnswer?(isPackQuestion?'choose_meaning':this.stage.answerMode):'spelling';
        this.lastAnswer=this.study.record(this.word,success,assisted||this.wrong,{attempt:`${this.id}:${this.index}`,recall:!choiceAnswer&&(this.recalling||this.stage.lesson==='listening'),corrected:this.wrong,answerMode:recordMode});
        if(this.stage.bookMode){
          const credited=(choiceAnswer?awardRecognition:awardRecall)(this.profile,this.word,this.lastAnswer,this.study.now(),this.state.avatar);
          this.lastAnswer.reward=credited.reward;
          if(credited.profile!==this.profile){
            this.save(credited.profile,credited.reward.reason+' · '+this.word.word);
            this.learningRewards.xp+=credited.reward.xp;this.learningRewards.coins+=credited.reward.coins;
            this.learningRewards[credited.reward.kind==='new'?'newWords':'reviewWords']++;
          }
        }
        if(this.mission){
          this.mission.record(this.index,this.lastAnswer);
          this.lesson.total=this.mission.items.length;
          if(success&&!choiceAnswer)this.lastAnswer.message=this.lastAnswer.independent?(this.lastAnswer.accepted?'独立回忆成功 · 复习排期已更新':'本局回忆成功 · 长期复习排期保留'):this.recalling?(this.mission.items.slice(this.index+1).some(x=>x.word.id===this.word.id)?'已校正拼写 · 稍后再遮住答案复测':'本词仍需巩固 · 保留后续复习任务'):'建立印象完成 · 稍后进入独立回忆';
        }
        this.memoryWord=this.word.id;
        // 只有答对才计入本轮完成数：答错留在本题重答，否则一轮题量会把错题算成已完成。
        if(success&&this.lesson)this.lesson.completed++;
        // 答错不再把题目塞回池尾：现在答错就停在本题重答，
        // 再塞一份等于同一道题被加载两次（总监挑战的「错题复现」也由重答承担）。
      }
      if (success) { this.peak=Math.max(this.peak,this.state.combo); this.cooldown=this.chanting?850:this.stage.bossMode?DIRECTOR_RULES.feedbackMs:this.stage.studyMode?1600:420; this.cooldownKind=this.chanting?'ultimate':'word'; }
      else if (!this.chanting) this.wrong=true;
      if(choiceAnswer){this.cooldown=success?350:700;this.cooldownKind='word';}
    }
    if (action === 'pause') this.paused = !!p.value;
    if (action === 'heard') { this.heard=true; this.playing=false; }
    if (action === 'audio') this.playing=true;
    if (action === 'audio_stop') this.playing=false;
    if (action === 'hint' && !this.stopped) this.hinted=true;
    if (action === 'hint' && this.stage?.lesson === 'listening' && !this.paused) this.hinted=true;
    const active = this.state && !this.state.outcome && !this.stopped && this.cooldown<=0;
    if (action === 'prepare' && active && !this.chanting) {
      if (![null,'surge','ward'].includes(p.spell)) throw Error('无效战技。');
      this.state=duel.prepareSpell(this.state,p.spell);
    }
    if (action === 'tactic' && active && !this.chanting) this.state=duel.castTactic(this.state);
    if (action === 'chant' && active && this.state.energy>=100) {
      if(this.stage.touchChoices){
        const before=this.state;
        this.state=duel.castUltimate(before,combat.CHARACTER_SKILLS[before.avatar].chant);
        if(this.stage.bossMode)this.state=directorCast(before,this.state,true);
        this.peak=Math.max(this.peak,this.state.combo);
      }else{
        this.chanting=!this.chanting; this.state=duel.prepareSpell(this.state,null);
      }
    }
    if (action === 'companion') {
      const spirit=words.SPIRITS.find(s=>s.id===p.id);
      if (!spirit || learning.profileStats(this.profile).battles<spirit.threshold) throw Error('完成更多战斗后解锁。');
      this.save({...this.profile,companion:p.id});
    }
    if (action === 'avatar') {
      if (!chars.ALL_OPERATOR_IDS.includes(p.id)) throw Error('无效角色。');
      if(!isUnlocked(this.profile,p.id))throw Error('这位干员尚未解锁。');
      this.save({...this.profile,avatar:p.id});
    }
    if(action==='claim_levels')this.save(claimLevels(this.profile),'学习升级奖励');
    if(action==='supply_enabled')this.save(setSupplyEnabled(this.profile,p.id,p.enabled));
    if(action==='recruit_draw'){
      const next=drawRecruit(this.profile,p.expectedSerial,Math.random,this.drawOnly);
      if(next!==this.profile){
        const draw=next.growth.recruitment.gacha.lastDraw;
        this.save(next,draw.isNew?'招募新干员':draw.version===2?'招募返币':'招募重复干员 · 已返还哈弗币');
      }
    }
    if(action==='unlock_avatar'){
      if(this.drawOnly)throw Error('请前往干员招募进行抽卡。');
      this.save(recruit(this.profile,p.id),'永久招募干员');
    }
    if(action==='buy_supply')this.save(buySupply(this.profile,p.id),'购买'+(p.id==='armor'?'防护补给':'战术电池'));
    if (action === 'upgrade') {
      if(p.kind==='hero'&&!isUnlocked(this.profile,p.id))throw Error('请先解锁这位干员。');
      try{this.save(growth.upgradeBond(this.profile,p.kind,p.id),p.kind==='hero'?'干员进阶':'支援进阶');}
      catch(error){throw Error(error.message.replaceAll('星砂','哈弗币'));}
    }
    if (action === 'rune') this.save(expedition.improveRune(this.profile,p.id),'装备进阶');
    if (action === 'equip_rune') this.save(expedition.equipRune(this.profile,p.id));
    if (action === 'claim') this.save(expedition.claimCommission(this.profile,p.id),'行动委托奖励');
    if (action === 'bookmark') {
      const book=this.profile.notebook??notebook.emptyNotebook(), id=p.id??this.word?.id;
      const exists=book.saved.includes(id);
      if(id&&(id===this.word?.id||(exists&&p.saved===false))){
        const keep=p.saved??!exists;
        if(keep&&!exists&&book.saved.length>=1000)throw Error('已收藏 1000 道题目，请先移除部分收藏。');
        if(keep!==exists){
          const definition=keep&&this.word?.pack===CUSTOM_BOOK_ID&&!book.custom.some(w=>w.id===id)?this.word:null;
          const removeDefinition=!keep&&book.customBookLocal&&id.startsWith('custom:term-')&&!Object.hasOwn(book.notes,id);
          const custom=definition?[...book.custom,definition]:removeDefinition?book.custom.filter(w=>w.id!==id):book.custom;
          this.save({...this.profile,notebook:{...book,custom,
            saved:keep?[...book.saved,id]:book.saved.filter(wordId=>wordId!==id)}});
        }
      }
    }
    if(this.lesson&&!this.stage?.bossMode&&this.state?.outcome!=='defeat'){
      if(this.lesson.completed>=this.lesson.total)this.state={...this.state,outcome:'victory'};
      else if(this.state.outcome==='victory'){
        // A defeated enemy yields to reinforcements until the selected word list is complete.
        // Damage, energy, character skills and the original twelve stages remain unchanged.
        this.lesson.wave++;
        this.state={...this.state,outcome:null,botHp:this.state.enemyMaxHp};
      }
    }
    this.settle(); return this.snapshot();
  }
  /** 冷却期内的重复提交：返回快照，但去掉上一题残留的奖励提示 */
  _cooldownSnapshot(){
    if(this.lastAnswer&&typeof this.lastAnswer==='object')this.lastAnswer={...this.lastAnswer,reward:null};
    return this.snapshot();
  }
  /**
   * 反馈冷却结束时是否允许换下一题。
   *
   * 选择题（choice / numkey / drag）答错后必须停留在本题重答：
   * 原来一律 this.index++，实测表现为「答错直接跳下一题」，
   * 而且本轮学习里还要再塞一份 choice_retry 副本，等于一题错两遍之后又跳过。
   * 只有答对、或非选择题（拼写/回忆）的错答才按原逻辑前进。
   */
  _advanceAllowed(){
    const q=this.choiceQuestion;
    if(!this.choiceMode||!q?.answered)return true;
    return !!q.correct;
  }
  /**
   * 答错后重开当前题：清空已选答案 / 输入 / 排列，保留题号与 token。
   *
   * token 不变是刻意的——同一道题重考，旧答案必须被抹掉而不是换一道新题。
   * revision 会 +1，客户端据此把题目面板重建一次（且只重建一次）。
   */
  _reopenQuestion(){
    const q=this.choiceQuestion;
    this.hinted=false;this.wrong=false;this.heard=false;
    if(!q)return;
    if(q.inputMode==='drag')q.placement=Array.isArray(q.items)&&q.mode==='drag_sort'?[]:new Array((q.slots??[]).length).fill(null);
    q.answered=false;q.selected=null;
    delete q.correct;
    if(q.inputMode==='numkey')q.entered='';
    q.revision=this.choiceRevision++;
    q.wordId=this.word?.id;
  }
  snapshot() {
    const derived=this.profileSnapshot(), s=this.state;
    // Commit the last word immediately, then keep its feedback on screen for the same short interval.
    const finalFeedback=!!s?.outcome&&this.choiceMode&&this.choiceQuestion?.answered&&this.cooldownKind==='word'&&this.cooldown>0;
    return {...derived,profile:this.profile,state:finalFeedback?{...s,outcome:null}:s,stage:this.stage?{...this.stage,recall:this.recalling}:null,word:this.word??null,
      learningRewards:this.learningRewards,bookSettings:this.bookSettings,deployedSupplies:this.deployedSupplies,
      leaderboardWorship:this.leaderboardWorshipEnabled?leaderboardWorshipStatus(this.profile,this.study.now()):null,
      study:this.study.summary(this.bookSettings.selected,this.profile),lesson:this.lesson,learningMission:this.mission?.summary(this.index)??null,
      memory:this.study.memorySummary(this.bookSettings.selected,this.profile,this.memoryWord,this.memoryPage),lastAnswer:this.lastAnswer,
      ...(this.drawOnly?{favorites:this.favorites(),wordSaved:(this.profile.notebook?.saved??[]).includes(this.word?.id)}:{}),
      boss:this.stage?.bossMode?directorSnapshot(s,this.attempts):null,
      answerFeedback:!!((this.stage?.studyMode||this.stage?.bossMode)&&this.cooldownKind==='word'&&this.cooldown>0&&this.lastAnswer?.correct&&!this.chanting),
      choice:this.choice()?.inputMode==='drag'?publicDrag(this.choice()):publicChoice(this.choice()),
      prompt:this.chanting||this.hinted||(this.stage?.lesson!=='listening'&&!this.recalling)?this.expected??'':this.stage?.lesson==='sentence'?this.word?.translation:this.stage?.lesson==='listening'?'听音后拼写':this.word?.meaning,
      index:this.index, chanting:this.chanting, hinted:this.hinted, heard:this.heard, playing:this.playing, paused:this.paused, stopped:this.stopped, cooldown:this.cooldown,
      attempts:this.attempts, peak:this.peak, result:finalFeedback?null:this.result, intent:s?(this.stage?.bossMode?directorIntent(s):duel.enemyIntent(s)):null,
      audio:this.word?(this.stage?.pack==='human'?audio.humanClip(this.word.word)?.file:`/audio/${this.stage?.lesson==='sentence'?'sentence':'word'}-${this.word.id}.wav`):null,
      collection:this.collectionSnapshot()};
  }
  profileSnapshot(){
    const revision=this.study.revision,epoch=Math.floor(this.study.now().getTime()/60000);
    if(this.profileCache?.profile===this.profile&&this.profileCache.revision===revision&&this.profileCache.epoch===epoch)return this.profileCache.value;
    const stats=learning.profileStats(this.profile);
    const level=learningLevel(this.profile.xp);
    Object.assign(stats,{level:level.level,levelProgress:level.progress,levelRequired:level.required});
    const recruitment=recruitmentSummary(this.profile,this.drawOnly);
    const value={stats,progression:progressionSummary(this.profile),recruitment,books:bookCatalog(this.profile,this.study),customBook:customBookEditor(this.profile),
      stages:data.EXPEDITION.map(x=>({...x,unlocked:expedition.stageUnlocked(this.profile,x.id),stars:this.profile.expedition?.clears[x.id]?.stars??0})),
      spirits:words.SPIRITS.map(x=>({...x,unlocked:stats.battles>=x.threshold,bond:growth.spiritBond(this.profile,x.id),skill:combat.SPIRIT_SKILLS[x.id]})),
      avatars:chars.ALL_OPERATOR_IDS.filter(id=>this.drawOnly||id!=='wildfire'||isUnlocked(this.profile,id)).map(id=>({id,...chars.CHARACTERS[id],...combat.CHARACTER_SKILLS[id],bond:growth.heroBond(this.profile,id)})),
      runes:Object.entries(data.RUNES).map(([id,r])=>({id,...r,rank:this.profile.expedition?.runes[id]??0})),
      commissions:expedition.COMMISSIONS.map(c=>({id:c.id,name:c.name,detail:c.detail,reward:c.reward,progress:c.progress(this.profile),target:c.target,claimed:this.profile.expedition?.claims.includes(c.id)??false}))};
    this.profileCache={profile:this.profile,revision,epoch,value};return value;
  }
  collectionSnapshot(){
    const epoch=Math.floor(this.study.now().getTime()/1000),revision=this.study.revision;
    if(this.collectionCache?.profile===this.profile&&this.collectionCache.epoch===epoch&&this.collectionCache.revision===revision)return this.collectionCache.value;
    const saved=new Set(this.profile.notebook?.saved??[]);
    const seen=w=>this.profile.words[w.id]||this.study.data.cards[w.id]||saved.has(w.id);
    const wordsById=new Map([...notebook.allStudyWords(this.profile),...activeCustomWords(this.profile)]
      .filter(seen).map(w=>[w.id,w]));
    const value=[...wordsById.values()].map(w=>{
        const memory=this.study.wordStatus(w,this.profile);
        return {...w,attempts:0,correct:0,streak:0,...this.profile.words[w.id],memoryStatus:memory.status,reviewIn:memory.reviewIn,needsReview:!memory.stable};
      });
    this.collectionCache={profile:this.profile,epoch,revision,value};return value;
  }
}
