import * as esbuild from 'esbuild';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {stampHtml,assetRefs,STAMPED_ASSETS} from './stamp-html.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const game=path.resolve(here,'../godot');
mkdirSync(path.join(here,'../dist'),{recursive:true});
const shims={
  'node:fs':path.join(here,'./storage.mjs'),
  'node:path':path.join(here,'./path-shim.mjs'),
  'node:crypto':path.join(here,'./crypto-shim.mjs'),
};
await esbuild.build({entryPoints:[path.join(here,'entry.mjs')],bundle:true,format:'iife',platform:'browser',target:'es2022',minify:true,outfile:path.join(here,'../dist/learning.js'),plugins:[{
 name:'native-to-browser-storage',setup(build){
  build.onResolve({filter:/^node:/},args=>({path:shims[args.path]??args.path}));
  build.onLoad({filter:/[\\/]bridge[\\/]session\.mjs$/},args=>{
    let code=readFileSync(args.path,'utf8').replace("import './loader.mjs';",'');
    const names=['duel','learning','expedition','data','words','growth','combat','notebook','audio','chars'];
    const files=['duel-engine','learning-core','expedition-core','expedition-data','words','growth-core','combat-skills','notebook-data','audio-library-data','character-data'];
    code=code.replace(/const root = [\s\S]*?\.map\(name => import\(root \+ name \+ '\.ts'\)\)\);/,names.map((n,i)=>`import * as ${n} from '../legacy/packages/client/src/academy/${files[i]}.ts';`).join('\n'));
    // 题包数据由 wordbooks.mjs 统一内联（PACK_UNITS），session 不再读文件系统，
    // 因此这里不需要再做注入替换。
    return {contents:code,loader:'js',resolveDir:path.dirname(args.path)};
  });
  build.onLoad({filter:/[\\/]bridge[\\/]wordbooks\.mjs$/},args=>{
    let code=readFileSync(args.path,'utf8').replace("import {readFileSync} from 'node:fs';",'');
    const catalog=JSON.parse(readFileSync(path.join(game,'data/books/catalog.json'),'utf8'));
    const imports=[
      "import catalog from '../data/books/catalog.json';",
      "import archivedWords from '../data/books/archived-words.json';",
      ...catalog.map((book,i)=>`import pool${i} from '../data/books/${book.id}.json';`),
    ];
    code=code.replace(/const read=name=>[^\n]+/,`const bundled={'catalog.json':catalog,'archived-words.json':archivedWords,${catalog.map((book,i)=>`'${book.id}.json':pool${i}`).join(',')}};\nconst read=name=>bundled[name];`);
    // 题包：浏览器端不能读文件系统，因此在这里把题包 JSON 内联进产物，
    // 并把 loadAllPacks() 换成由内联数据直接构造的等价结果。
    const packsDir=path.join(game,'data/packs');
    const packIds=existsSync(packsDir)
      ? readdirSync(packsDir).filter(f=>f.endsWith('.json')&&f!=='catalog.json').map(f=>f.replace(/\.json$/,'')).sort()
      : [];
    const packImports=packIds.map((id,i)=>`import pack${i} from '../data/packs/${id}.json';`);
    const packEntries=packIds.map((id,i)=>`${JSON.stringify(id)}:pack${i}`).join(',');
    code=code.replace(/import \{loadAllPacks, initNodePacks\} from '\.\/packs-node\.mjs';/,
      `import {setPackSource,toBookEntry,toWordRecord} from './packs.mjs';\nconst PACKS={${packEntries}};`);
    code=code.replace(/initNodePacks\(\);\s*const packData=loadAllPacks\(\);/,
      `setPackSource({packs:PACKS,catalog:null});\nconst packData={errors:[],books:Object.values(PACKS).map(toBookEntry),pools:new Map(Object.entries(PACKS).map(([id,pack])=>[id,pack.questions.map(q=>toWordRecord(q,id))]))};`);
    return {contents:imports.concat(packImports).join('\n')+'\n'+code,loader:'js',resolveDir:path.dirname(args.path)};
  });
 }}]});
const out=path.resolve(here,'../dist');
const htmlFile=path.join(out,'index.html');
// Godot 4.5.1 的 Web 导出写的是
//   <script src="learning.js"></script><script src="index.js"></script>
// 不再有 learningFile='learning.js?v=...' 变量。旧的整段正则匹配不到新格式，
// 导致版本号永远刷不进去（v1 遗留问题 #2）。现在交给 stamp-html.mjs 处理，
// 它同时兼容新旧两种写法，并且幂等：内容没变时不动文件（保留 mtime，Pages 不会无谓重传）。
if(existsSync(htmlFile)&&existsSync(path.join(out,'index.js'))&&existsSync(path.join(out,'learning.js'))){
  const html=readFileSync(htmlFile,'utf8');
  const versions=Object.fromEntries(STAMPED_ASSETS.map(name=>
    [name,createHash('sha256').update(readFileSync(path.join(out,name))).digest('hex').slice(0,16)]));
  const present=assetRefs(html);
  const updated=stampHtml(html,versions);
  if(updated!==html)writeFileSync(htmlFile,updated);
  const missing=STAMPED_ASSETS.filter(name=>!present.includes(name));
  const changed=updated!==html;
  console.log(`index.html 资源版本号：${STAMPED_ASSETS.map(n=>`${n}?v=${versions[n]}${present.includes(n)?'':'(未在 HTML 中出现)'}`).join('，')}；${changed?'已更新 index.html':'内容未变，未改写文件'}`);
  if(missing.length)console.log(`警告：index.html 里没找到 ${missing.join('、')} 的引用，哈希无从应用（检查 Godot 导出格式）。`);
}
console.log('GitHub browser bundle built from latest Godot gameplay source.');
