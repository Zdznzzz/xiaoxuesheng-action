import {readFileSync, statSync} from "node:fs";

/**
 * 检查 Godot 导出包（.pck / .wasm）内部是否残留英语词书数据。
 * pck 是二进制打包文件，按原始字节搜索关键词。
 */
const targets = [
  "cet4", "cet6", "中考英语", "高考英语", "大学英语", "考研英语",
  "词汇行动", "拼写单词", "看单词选意思", "看意思选单词",
  "beginner", "environment",
];

const pck = "dist/index.pck";
const buf = readFileSync(pck);
console.log(`pck 大小: ${(statSync(pck).size / 1024 / 1024).toFixed(1)} MB`);
console.log();

let hits = 0;
for (const t of targets) {
  const needle = Buffer.from(t, "utf8");
  let idx = buf.indexOf(needle);
  const found = [];
  while (idx >= 0 && found.length < 3) {
    found.push(idx);
    idx = buf.indexOf(needle, idx + 1);
  }
  if (found.length) {
    hits++;
    console.log(`  命中 "${t}" 出现 ${found.length}+ 次，首个偏移 ${found[0]}`);
  }
}

// 短标识必须按 UTF-8 独立词判断，避免 lucky 之类误报；这里检查引号包裹形式
console.log();
console.log("短标识（作为独立键）检查:");
const shortJson = /"(zk|gk|ky)"\s*:/;
for (const enc of ["utf8"]) {
  const s = buf.toString(enc);
  for (const k of ["zk", "gk", "ky"]) {
    const re = new RegExp(`"${k}"`);
    const m = s.match(re);
    console.log(`  "${k}": ${m ? "命中" : "无"}`);
    if (m) hits++;
  }
}

console.log();
if (hits === 0) {
  console.log("  [PASS] 导出包内无英语词书残留。");
  process.exit(0);
}
console.log(`  [FAIL] 导出包内命中 ${hits} 类关键词。`);
process.exit(1);
