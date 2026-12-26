#!/usr/bin/env node
/**
 * 覆盖率差分：把 scan-ui.mjs 抓到的「页面上还露着的英文」和现有词典对比，
 * 输出真实待翻条目、按路由分布，并可按模板生成 dict/09-*.json 骨架（左右相同 = 待翻译占位）。
 *
 * 隐私：默认丢弃首页/新线程页，并按邮箱、路径、时间戳、数字、域名等规则剔除本机数据，
 *       生成的报告可以直接提交到公开仓库。需要看原始清单时加 --allow-private（报告别提交）。
 *
 * 用法：
 *   node tools/dict-diff.mjs --scan work/ui-scan.json --report docs/coverage.md
 *   node tools/dict-diff.mjs --scan work/ui-scan.json --write-json dict/09-scan.json --label scan
 *   node tools/dict-diff.mjs --scan work/ui-scan.json --fail-under 95   # CI 阈值闸门
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)); // node 18 没有 import.meta.dirname

const root = path.resolve(here, "..");
const argv = process.argv.slice(2);
const val = (name, def) => {
  const i = argv.indexOf("--" + name);
  return i >= 0 ? argv[i + 1] : def;
};
const flag = (name) => argv.includes("--" + name);

const SCAN = val("scan", "work/ui-scan.json");
const DICT = val("dict", path.join(root, "dict"));
const REPORT = val("report", "");
const WRITE = val("write-json", "");
const LABEL = val("label", "scan");
const FAIL_UNDER = val("fail-under", "");
const PUBLIC_ONLY = !flag("allow-private");

/* ---------- 词典与规则 ---------- */
function loadDict(dir) {
  const dict = new Map();
  for (const f of fs
    .readdirSync(dir)
    .filter((x) => x.endsWith(".json") && x !== "rules.json")
    .sort()) {
    const obj = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8").replace(/^\uFEFF/, ""));
    for (const [k, v] of Object.entries(obj)) {
      if (k.startsWith("__") || typeof v !== "string" || v === k || !v.trim()) continue;
      dict.set(k, v);
    }
  }
  return dict;
}

function loadRules(dir) {
  const p = path.join(dir, "rules.json");
  if (!fs.existsSync(p)) return [];
  return JSON.parse(fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "")).map(([src, repl]) => ({
    src,
    repl,
    re: new RegExp(src),
  }));
}

const dict = loadDict(DICT);
const rules = loadRules(DICT);

function covered(text) {
  if (dict.has(text)) return "dict";
  for (const r of rules) if (r.re.test(text)) return "rule";
  return "";
}

/* ---------- 扫描结果 ---------- */
if (!fs.existsSync(SCAN)) {
  console.error(`找不到扫描结果 ${SCAN}`);
  console.error("先带调试端口启动 Capy，再跑：node tools/scan-ui.mjs --out " + SCAN);
  process.exit(1);
}
const scan = JSON.parse(fs.readFileSync(SCAN, "utf8").replace(/^\uFEFF/, ""));
const items = Array.isArray(scan.items) ? scan.items : [];
if (!items.length) {
  console.error(`${SCAN} 里没有 items，扫描可能失败`);
  process.exit(1);
}

// 首页、新线程页会渲染本机的工作区名/线程标题，整页丢弃；设置页按下面规则逐条筛。
const PRIVATE_ROUTES = new Set(["/", "/new", "/threads", "/drive"]);
const PII = [
  /@/, // 邮箱与句柄
  /(?:[A-Za-z]:\\|\/(?:Users|home)\/)/, // 本地绝对路径
  /'s workspace$/i, // “X 的工作区”
  /^(?:https?:|mailto:|ftp:)/i, // 链接
  /\b[A-Za-z0-9_-]{20,}\b/, // token / 长 id
  /\b\d{4}-\d{2}-\d{2}/, // 日期
  /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+$/, // 人名
  /\.(?:com|cn|net|org|io|dev)\b/i, // 域名
  /^[\w.-]{1,32}\s+workspace$/i,
  /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},/, // 时间戳
  /\b\d{3,}\b/, // 用量、计数
  /\b\d{1,2}(?:m|h|d)\s+ago\b/i, // 相对时间
];
const isPrivate = (it) =>
  it.routes.some((r) => PRIVATE_ROUTES.has(r)) || PII.some((re) => re.test(it.text));

const gaps = [];
let hitDict = 0;
let hitRule = 0;
let skipped = 0;
for (const it of items) {
  if (PUBLIC_ONLY && isPrivate(it)) {
    skipped++;
    continue;
  }
  const how = covered(it.text);
  if (how === "dict") hitDict++;
  else if (how === "rule") hitRule++;
  else gaps.push({ text: it.text, routes: it.routes || [] });
}

const total = hitDict + hitRule + gaps.length;
const gapCount = gaps.length;
const pct = total ? ((total - gapCount) / total) * 100 : 100;
const rulePct = total ? (hitRule / total) * 100 : 0;
const dictPct = total ? (hitDict / total) * 100 : 0;

/* ---------- 分类：该翻的句子 vs 该保留的专名 ---------- */
// 产品名/主题名/代码片段翻成中文反而更难认；真正要补的是「像句子的界面文案」。
function kind(text) {
  if (!/\s/.test(text)) return /^[a-z]/.test(text) || /[._/]/.test(text) ? "fragment" : "proper";
  return /\b[a-z]{3,}\b/.test(text) ? "sentence" : "proper";
}
const realGaps = gaps.filter((g) => kind(g.text) === "sentence");
const kept = gaps.filter((g) => kind(g.text) !== "sentence");

/* ---------- 按路由聚合缺口 ---------- */
const byRoute = new Map();
for (const g of gaps) {
  const where = g.routes.length ? g.routes : ["(未标注)"];
  for (const r of where) {
    if (!byRoute.has(r)) byRoute.set(r, []);
    byRoute.get(r).push(g.text);
  }
}
const routeRows = [...byRoute.entries()]
  .map(([route, texts]) => ({ route, n: texts.length, sample: texts.slice(0, 4) }))
  .sort((a, b) => b.n - a.n);

/* ---------- 终端摘要 ---------- */
console.log(`扫描条目 ${total} 条`);
if (skipped) console.log(`  已剔除疑似本机数据 ${skipped} 条（不写入报告；--allow-private 可关闭过滤）`);
console.log(`  词典命中 ${hitDict}（${dictPct.toFixed(1)}%）`);
console.log(`  规则命中 ${hitRule}（${rulePct.toFixed(1)}%）`);
console.log(`  仍未翻译 ${gapCount}：真实待翻 ${realGaps.length} 条，按设计保留英文 ${kept.length} 条`);
if (realGaps.length) {
  console.log("  真实待翻示例：");
  for (const g of realGaps.slice(0, 10)) console.log(`    ${JSON.stringify(g.text)}  ← ${g.routes.join(", ")}`);
}
if (routeRows.length) {
  console.log("  缺口最多的路由：");
  for (const r of routeRows.slice(0, 6)) console.log(`    ${r.route}  ${r.n} 条`);
}

/* ---------- 骨架 json ---------- */
if (WRITE) {
  const out = {
    __note: `由 tools/dict-diff.mjs 生成（${new Date().toISOString().slice(0, 10)}）：左侧是页面上仍露出的英文，右侧写译文。左右相同表示未翻译，安装时会原样保留。`,
  };
  for (const g of [...gaps].sort((a, b) => b.text.length - a.text.length)) out[g.text] = g.text;
  const full = path.isAbsolute(WRITE) ? WRITE : path.join(root, WRITE);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(out, null, 1) + "\n", "utf8");
  console.log(`  骨架 → ${path.relative(root, full)}（${gapCount} 条）`);
}

/* ---------- Markdown 报告 ---------- */
if (REPORT) {
  const full = path.isAbsolute(REPORT) ? REPORT : path.join(root, REPORT);
  const esc = (s) => s.replace(/\|/g, "\\|");
  const row = (i, g) =>
    `| ${i + 1} | \`${esc(g.text)}\` | ${g.routes.map((r) => "`" + r + "`").join(" ")} |`;
  const md = [];
  md.push(`# 汉化覆盖率报告（${LABEL}）`);
  md.push("");
  md.push(
    `> 由 \`node tools/dict-diff.mjs --scan ${SCAN.replace(/\\/g, "/")} --report ${REPORT}\` 生成。` +
      `数字随词典增长变化，重跑即更新。报告默认已剔除本机个人信息（工作区名、账号、用量与时间戳、本地路径、域名），可直接公开。`
  );
  md.push("");
  md.push("## 总览");
  md.push("");
  md.push("| 指标 | 数值 |");
  md.push("|---|---|");
  md.push(`| 扫描路由数 | ${scan.routes ?? "—"} |`);
  md.push(`| 页面上露出的英文条目 | ${total} |`);
  md.push(`| 词典精确命中 | ${hitDict}（${dictPct.toFixed(1)}%） |`);
  md.push(`| 正则规则命中 | ${hitRule}（${rulePct.toFixed(1)}%） |`);
  md.push(`| **真实待翻（成句的界面文案）** | **${realGaps.length}** |`);
  md.push(`| 按设计保留英文（产品名/主题名/碎片） | ${kept.length} |`);
  md.push("");
  md.push(
    "「词典命中」= 静态层或运行时层有精确条目；「规则命中」= 命中 `dict/rules.json` 的正则模板（含变量的文案）。"
  );
  md.push("");
  md.push("## 真实待翻");
  md.push("");
  md.push(realGaps.length ? "界面上仍然成句的英文，属于该补的部分。" : "无 —— 界面上成句的文案已经全部是中文。");
  md.push("");
  if (realGaps.length) {
    md.push("| # | 英文 | 出现路由 |");
    md.push("|---|---|---|");
    realGaps
      .slice()
      .sort((a, b) => b.text.length - a.text.length)
      .forEach((g, i) => md.push(row(i, g)));
    md.push("");
  }
  md.push("## 按设计保留英文");
  md.push("");
  md.push(
    "模型名、第三方集成名、配色主题名，以及从代码块与资源路径里切出来的碎片。翻它们只会让界面更难认，所以不进词典。下表是当时的完整清单，供核对："
  );
  md.push("");
  if (kept.length) {
    md.push("| # | 条目 | 出现路由 |");
    md.push("|---|---|---|");
    kept
      .slice()
      .sort((a, b) => a.text.localeCompare(b.text))
      .forEach((g, i) => md.push(row(i, g)));
    md.push("");
  }
  md.push("## 怎么补");
  md.push("");
  md.push("```powershell");
  md.push("# 1. 带调试端口启动 Capy，扫描界面");
  md.push("Capy.exe --remote-debugging-port=9222");
  md.push("node tools\\scan-ui.mjs --out work\\ui-scan.json");
  md.push("# 2. 把缺口写成骨架（左右相同 = 待翻译，安装时原样保留）");
  md.push("node tools\\dict-diff.mjs --scan work\\ui-scan.json --write-json dict\\09-scan.json");
  md.push("# 3. 手工把右侧改成中文，然后重装");
  md.push("node tools\\build-runtime.mjs --renderer <Capy>\\resources\\renderer --dict dict");
  md.push("powershell -ExecutionPolicy Bypass -File .\\install.ps1");
  md.push("```");
  md.push("");
  md.push("生成报告：`node tools\\dict-diff.mjs --scan work\\ui-scan.json --report docs\\coverage.md`。");
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, md.join("\n") + "\n", "utf8");
  console.log(`  报告 → ${path.relative(root, full)}（真实待翻 ${realGaps.length}，保留英文 ${kept.length}）`);
}

if (FAIL_UNDER && realGaps.length > 0) {
  console.error(`仍有 ${realGaps.length} 条真实待翻，未达到阈值 ${FAIL_UNDER}%`);
  process.exit(2);
}
