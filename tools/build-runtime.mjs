#!/usr/bin/env node
// 把 dict/*.json 合并进运行时翻译器模板，输出 <renderer>/zh-runtime.js
// 用法: node tools/build-runtime.mjs [--renderer <renderer目录>] [--dict <词典目录>] [--out <文件路径>]
// 说明: 只改词典 → 重跑本脚本 → 重启 Capy 即可，不需要重打包 app.asar。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)); // node 18 没有 import.meta.dirname

const args = process.argv.slice(2);
const val = (f, d) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : d;
};

function defaultRenderer() {
  const base = path.join(process.env.LOCALAPPDATA || "", "Programs", "Capy", "resources", "renderer");
  return fs.existsSync(base) ? base : null;
}

const renderer = val("--renderer", "") || process.env.CAPY_RENDERER || defaultRenderer();
const dictDir = path.resolve(val("--dict", "") || "dict");
const outArg = val("--out", "");
const out = outArg || (renderer ? path.join(renderer, "zh-runtime.js") : "");

if (!out) {
  console.error("找不到 renderer 目录，请用 --renderer <目录> 或 --out <文件路径> 指定。");
  process.exit(2);
}
if (!fs.existsSync(dictDir)) {
  console.error("找不到词典目录：" + dictDir);
  process.exit(2);
}

const merged = Object.create(null);
for (const f of fs.readdirSync(dictDir).sort()) {
  if (!f.endsWith(".json") || f === "rules.json") continue;
  const obj = JSON.parse(fs.readFileSync(path.join(dictDir, f), "utf8"));
  for (const [k, v] of Object.entries(obj)) {
    // 左右相同 = dict-diff 生成的待翻译占位；空译文同理跳过
    if (typeof v === "string" && v && k && v !== k) merged[k] = v;
  }
}

// 规则：/正则/ 源字符串 + 替换串，用于 “Edit shortcut for X” 这类模板句
const rulesFile = path.join(dictDir, "rules.json");
const rules = fs.existsSync(rulesFile) ? JSON.parse(fs.readFileSync(rulesFile, "utf8")) : [];

const tplPath = path.resolve(path.join(here, "runtime-template.js"));
const tpl = fs.readFileSync(tplPath, "utf8");
const code = tpl
  .replace("/*__DICT__*/ {}", () => JSON.stringify(merged))
  .replace("/*__RULES__*/ []", () =>
    "[" +
    rules
      .map((r) => `[${JSON.stringify(r[0])}, ${JSON.stringify(r[1])}]`)
      .join(",\n    ") +
    "]"
  );

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, code, "utf8");
console.log(`词条 ${Object.keys(merged).length} 条，规则 ${rules.length} 条 → ${out}`);
console.log(`文件大小 ${(Buffer.byteLength(code) / 1024).toFixed(1)} KB`);
