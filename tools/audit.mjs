#!/usr/bin/env node
// 全量审计：列出每一处替换，并标出处在「比较/逻辑」上下文里的可疑命中。
// 用法: node tools/audit.mjs [--renderer <dir>] [--dict <dir>] [--out work/audit.txt]
import fs from "node:fs";
import path from "node:path";
import { scan, decode } from "./lexer.mjs";
import { loadDict, textPosition } from "./apply.mjs";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)); // node 18 没有 import.meta.dirname

const argv = process.argv.slice(2);
const val = (f, d) => {
  const i = argv.indexOf(f);
  return i > -1 ? argv[i + 1] : d;
};
const root =
  val("--renderer") ||
  path.join(process.env.LOCALAPPDATA || "", "Programs", "Capy", "resources", "renderer");
const dict = loadDict(val("--dict") || path.resolve(here, "..", "dict"));
const outFile = val("--out") || path.resolve(here, "..", "work", "audit.txt");

function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, acc);
    else if (e.name.endsWith(".js")) acc.push(full);
  }
  return acc;
}

const DANGER = /(?:===|!==|==|!=|\bcase\s*|\bswitch\s*\(|includes|indexOf|startsWith|endsWith)$/;
const SKIP_FILES = /(?:^|[\\/])(?:sheet\.worker|.*Loader|math|katex|pyodide|vendor|polyfill)-[\w.-]+\.js$/;
const lines = [];
let total = 0;
const danger = [];

for (const file of walk(path.join(root, "assets")).filter((f) => !SKIP_FILES.test(f))) {
  const code = fs.readFileSync(file, "utf8");
  const rel = path.relative(root, file);
  for (const lit of scan(code)) {
    if (lit.dynamic) continue;
    let text;
    try {
      text = decode(lit.raw);
    } catch {
      continue;
    }
    if (!Object.hasOwn(dict, text)) continue;
    if (!textPosition(code, lit)) continue;
    total++;
    const head = code.slice(Math.max(0, lit.start - 28), lit.start).replace(/\s+/g, " ");
    if (DANGER.test(head.trimEnd())) danger.push(`${rel}: ${JSON.stringify(head)} «${text}»`);
    lines.push(`${rel}\t${JSON.stringify(text)}\t${dict[text]}\t${head}`);
  }
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, lines.join("\n"), "utf8");
console.log(`替换点 ${total} 处，明细 → ${outFile}`);
console.log(`上下文可疑 ${danger.length} 处`);
for (const d of danger.slice(0, 40)) console.log("  " + d);
