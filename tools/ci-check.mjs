#!/usr/bin/env node
/**
 * CI 自检：不碰 Windows 装机逻辑，只做「仓库是否是好的」静态校验，任何平台都能跑。
 *  - 所有脚本语法（node --check）
 *  - 词典 JSON 合法、键值类型正确、条目数、冲突统计、占位（左右相同）统计
 *  - PowerShell 脚本必须带 UTF-8 BOM（不带就被 powershell 5.1 按 ANSI 读，中文全乱）
 *  - README 引用的截图必须存在
 *  - 不许把 work/ dev/ output/ 提交进来
 * 用法: node tools/ci-check.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)); // node 18 没有 import.meta.dirname

const root = path.resolve(here, "..");
const errors = [];
const warns = [];
const info = [];

const err = (m) => errors.push(m);
const warn = (m) => warns.push(m);

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

/* ---------- 1. 脚本语法 ---------- */
const scripts = [...walk(path.join(root, "tools")), path.join(root, "tools", "runtime-template.js")]
  .filter((f) => /\.(?:mjs|cjs|js)$/.test(f))
  .filter((f) => fs.existsSync(f));

let okSyntax = 0;
for (const f of new Set(scripts)) {
  const rel = path.relative(root, f);
  // runtime-template.js / js/grab.js 是注入到页面里的片段：语法要合法，但不能当模块执行
  try {
    execFileSync(process.execPath, ["--check", f], { stdio: "pipe" });
    okSyntax++;
  } catch (e) {
    const msg = (e.stderr || e.stdout || "").toString().split("\n").slice(0, 4).join("\n");
    err(`语法错误 ${rel}\n${msg}`);
  }
}
info.push(`脚本语法 ${okSyntax}/${new Set(scripts).size} 通过`);

/* ---------- 2. 词典 ---------- */
const dictDir = path.join(root, "dict");
const files = fs
  .readdirSync(dictDir)
  .filter((f) => f.endsWith(".json"))
  .sort();
const merged = new Map();
let raw = 0;
let placeholder = 0;
let conflicts = 0;
const conflictList = [];

for (const f of files) {
  const full = path.join(dictDir, f);
  let obj;
  try {
    obj = JSON.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, ""));
  } catch (e) {
    err(`dict/${f} 不是合法 JSON: ${e.message}`);
    continue;
  }
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) {
    if (f === "rules.json") continue; // 规则文件是 [正则, 替换] 数组
    err(`dict/${f} 顶层必须是对象`);
    continue;
  }
  let n = 0;
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith("__")) continue;
    if (!k.trim()) err(`dict/${f} 有空键`);
    if (k !== k.trim()) warn(`dict/${f} 键首尾有空白: ${JSON.stringify(k)}`);
    if (/[\r\n]/.test(k)) err(`dict/${f} 键里有换行: ${JSON.stringify(k.slice(0, 40))}`);
    if (typeof v !== "string") {
      err(`dict/${f} 的值必须是字符串: ${JSON.stringify(k)} → ${typeof v}`);
      continue;
    }
    if (v === k) placeholder++;
    else if (!v.trim()) warn(`dict/${f} 的空译文会被忽略（视为未翻译）: ${JSON.stringify(k)}`);
    n++;
    raw++;
    if (merged.has(k) && merged.get(k) !== v) {
      conflicts++;
      if (conflictList.length < 10) conflictList.push(`${JSON.stringify(k)}: "${merged.get(k)}" → "${v}" (${f})`);
    }
    merged.set(k, v);
  }
  info.push(`dict/${f} ${n} 条`);
}

if (!files.includes("08-common.json")) err("dict/08-common.json 缺失（运行时层词表）");
info.push(`词典 ${files.length} 个文件 / ${raw} 条原始 / ${merged.size} 个唯一键`);
const active = [...merged.entries()].filter(([k, v]) => v !== k).length;
if (placeholder) info.push(`占位未翻译 ${placeholder} 条（左右相同，安装时原样保留）`);

/* ---------- 2b. 文档声明的数字 ---------- */
const readme = path.join(root, "README.md");
if (fs.existsSync(readme)) {
  const text = fs.readFileSync(readme, "utf8");
  const ruleCount = (() => {
    const p = path.join(dictDir, "rules.json");
    if (!fs.existsSync(p)) return 0;
    const arr = JSON.parse(fs.readFileSync(p, "utf8"));
    return Array.isArray(arr) ? arr.length : 0;
  })();
  const wantKeys = /去重后\s*(\d+)\s*个唯一键/.exec(text);
  if (wantKeys && Number(wantKeys[1]) !== merged.size) {
    err(`README 写「去重后 ${wantKeys[1]} 个唯一键」，实际 ${merged.size}（改了词典要同步改 README）`);
  }
  const wantRules = /(\d+)\s*条正则(?:模板|规则)/.exec(text);
  if (wantRules && Number(wantRules[1]) !== ruleCount) {
    err(`README 写「${wantRules[1]} 条正则模板」，实际 ${ruleCount} 条`);
  }
  const wantRaw = /(\d+)\s*条词条/.exec(text);
  if (wantRaw && Number(wantRaw[1]) !== raw) {
    err(`README 写「${wantRaw[1]} 条词条」，实际 ${raw}`);
  }
  info.push(`文档声明核对：词条 ${raw}、唯一键 ${merged.size}、正则 ${ruleCount}`);
}
if (conflicts) {
  info.push(`后置覆盖 ${conflicts} 条（按文件名顺序，后者生效）`);
  for (const c of conflictList) info.push(`  ${c}`);
}
// 译文里出现半角英文句读基本是漏改，只提示不拦
for (const [k, v] of merged.entries()) {
  if (/[\u4e00-\u9fa5]/.test(v) && /[,;?!]$/.test(v)) {
    warn(`译文用了半角标点: ${JSON.stringify(k)} → ${JSON.stringify(v)}`);
    break;
  }
}

/* ---------- 3. PowerShell BOM ---------- */
for (const f of ["install.ps1", "uninstall.ps1", "verify.ps1"]) {
  const full = path.join(root, f);
  if (!fs.existsSync(full)) {
    err(`${f} 缺失`);
    continue;
  }
  const b = fs.readFileSync(full);
  const hasBom = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf;
  if (!hasBom) err(`${f} 缺 UTF-8 BOM（PowerShell 5.1 会按 ANSI 读，中文全乱）`);
  const text = b.toString("utf8");
  if (!/CapyZh|Capy|capy/i.test(text)) warn(`${f} 里没出现 Capy 相关字样，可能不是本项目的脚本`);
}

/* ---------- 4. 文档里的截图 ---------- */
const docs = ["README.md", "README.en.md"];
for (const d of docs) {
  const full = path.join(root, d);
  if (!fs.existsSync(full)) {
    err(`${d} 缺失`);
    continue;
  }
  const text = fs.readFileSync(full, "utf8");
  for (const m of text.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const p = m[1];
    if (/^https?:/.test(p)) continue;
    if (!fs.existsSync(path.join(root, p))) err(`${d} 引用了不存在的图片: ${p}`);
  }
  for (const m of text.matchAll(/\]\((docs\/[^)\s]+)\)/g)) {
    if (!fs.existsSync(path.join(root, m[1]))) err(`${d} 引用了不存在的文档: ${m[1]}`);
  }
}

/* ---------- 5. 不该入库的东西 ---------- */
const forbidden = ["work", "dev", "output", "node_modules"];
const inRepo = (() => {
  try {
    return execFileSync("git", ["rev-parse", "--is-inside-work-tree"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim() === "true";
  } catch {
    return false;
  }
})();
if (!inRepo) {
  info.push("不在 git 仓库内，跳过「不该入库」检查（解压 zip 或克隆外的目录属正常）");
} else {
  for (const d of forbidden) {
    const full = path.join(root, d);
    if (!fs.existsSync(full)) continue;
    const tracked = execFileSync("git", ["ls-files", "--", d], { cwd: root, encoding: "utf8" }).trim();
    if (tracked) err(`${d}/ 被提交进仓库了（应写在 .gitignore）: ${tracked.split("\n")[0]}`);
  }
}

/* ---------- 汇总 ---------- */
console.log("== capy-zh CI 自检 ==");
for (const line of info) console.log("  " + line);
for (const w of warns) console.log("  ! " + w);
if (errors.length) {
  console.log("\n== 失败 ==");
  for (const e of errors) console.log("  x " + e);
  process.exit(1);
}
console.log(`\n通过（${warns.length} 条提示，0 个错误）`);
