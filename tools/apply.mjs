#!/usr/bin/env node
// Capy 汉化补丁引擎：在 renderer 的静态 bundle 里做「字面量级」替换。
// 只在字典精确命中时替换，并跳过比较、对象键、模块说明符、CSS 类等上下文。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { scan, decode } from "./lexer.mjs";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)); // node 18 没有 import.meta.dirname

const SKIP_PROPS = new Set([
  "op", "prop", "tag",
  "id", "key", "value", "defaultValue", "type", "role", "className", "class", "clsx", "cx", "cn",
  "twMerge", "href", "src", "url", "path", "dir", "lang", "rel", "target", "method", "action",
  "accept", "htmlFor", "variant", "size", "as", "side", "align", "position", "placement", "slot",
  "testid", "to", "from", "shape", "color", "name", "kind", "mode", "channel", "encoding",
  "mimeType", "contentType", "namespace", "scope", "format", "locale", "domain", "host", "owner",
  "repo", "branch", "sha", "tag", "version", "uid", "slug", "code", "status", "event", "source",
]);

// Effect / schema 的内部标签：会以 op: 或构造实参出现并参与运行时比较，翻一个字界面就废。
export const DENY = new Set([
  "Success", "Fail", "Failure", "None", "Some", "Empty", "Die", "Interrupt",
  "Sequential", "Parallel", "MissingKey", "UnexpectedKey", "Defect", "Abort",
  "Zombie", "Exit", "Cause", "Value",
]);

// 第三方库 bundle：里面的字符串不是 Capy 的界面文案（SheetJS 的格式名、three.js 的属性名等）。
const SKIP_FILES = /(?:^|[\\/])(?:sheet\.worker|.*Loader|math|katex|pyodide|vendor|polyfill)-[\w.-]+\.js$/;

const CMP_OPS = new Set(["===", "!==", "==", "!=", ">", ">=", "<", "<="]);

// 这些调用的实参通常是枚举值或选择器，不是给人看的文案。
const CALL_SKIP =
  /(?:^|[^.\w$])(?:includes|indexOf|lastIndexOf|startsWith|endsWith|has|get|match|matchAll|test|split|join|replace|replaceAll|querySelector|querySelectorAll|getElementById|getElementsByClassName|createElement|insertAdjacentHTML|dispatchEvent|postMessage|open|fetch|setItem|getItem|removeItem|fromCharCode|parse|stringify|at|slice)\s*\(\s*$/;

const IDENT_TAIL = /[A-Za-z0-9_$\u00A0-\uFFFF)\]]$/;

function front(code, i, n = 260) {
  return code.slice(Math.max(0, i - n), i);
}
function back(code, i, n = 180) {
  return code.slice(i, i + n);
}

// 判断一个字面量是否处于「只做显示」的位置。
export function textPosition(code, lit) {
  const before = front(code, lit.start).replace(/\s+$/, "");
  const after = back(code, lit.end).replace(/^\s+/, "");
  const last = before.slice(-1);
  const m = after.match(/^(?:[A-Za-z_$][\w$]*|\$\{|[^A-Za-z0-9_$\s])/);
  const next = m ? m[0] : "";

  // 模块说明符：import x from "..."、import("...")、require("...")
  if (/(?:^|[^.\w$])(?:from|import|require)\s*\(?\s*$/.test(before)) return false;

  // 计算成员访问 obj["key"]：开括号前紧跟标识符、括号或字面量
  if (last === "[" && next === "]") {
    const prev = before.slice(0, -1);
    if (IDENT_TAIL.test(prev.trimEnd())) return false;
  }

  // 对象键 { "a": 1 } 与 { b, "c": 1 }
  if (next === ":" && (last === "{" || last === ",")) return false;

  // switch/case 分支
  if (/(?:^|[^.\w$])case\s*$/.test(before)) return false;

  // 比较与算术上下文
  if (CMP_OPS.has(next)) return false;
  if (/(?:===|!==|==|!=|>=|<=)\s*$/.test(before)) return false;
  if (CALL_SKIP.test(before)) return false;

  // 已知属性名（id/key/className/href…）的值一律不动；下划线开头是库的内部字段（Effect 的 _tag/_op、schema 的 _id）
  const prop = before.match(/([A-Za-z_$][\w$]*)\s*[:=]\s*$/);
  if (prop && (SKIP_PROPS.has(prop[1]) || prop[1].startsWith("_"))) return false;

  // 库内部 tag 通常作为构造实参传入：super(`Fail`,t,e) 是 Effect 的 Cause tag，翻了判定就废
  if (/\bsuper\s*\(\s*$/.test(before)) return false;
  if (/\bnew\s+[A-Za-z_$][\w$]*\s*\(\s*$/.test(before)) return false;

  return true;
}

function requote(value, quote) {
  if (quote === "`") {
    return value.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
  }
  if (quote === '"') {
    return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, "\\n");
  }
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\r?\n/g, "\\n");
}

// 返回 { code, hits, missed:[文本] }
export function translate(code, dict, stats) {
  const lits = scan(code).filter((l) => !l.dynamic);
  const edits = [];
  for (const lit of lits) {
    let text;
    try {
      text = decode(lit.raw);
    } catch {
      continue;
    }
    if (!Object.hasOwn(dict, text)) continue;
    if (DENY.has(text)) continue;
    if (!textPosition(code, lit)) continue;
    const out = dict[text];
    if (out === "" || out === text) continue;
    edits.push({ start: lit.contentStart, end: lit.contentEnd, value: requote(out, lit.quote), text });
  }
  if (!edits.length) return { code, hits: 0, missed: [] };
  let result = code;
  for (let i = edits.length - 1; i >= 0; i--) {
    const e = edits[i];
    result = result.slice(0, e.start) + e.value + result.slice(e.end);
    if (stats) stats.byText.set(e.text, (stats.byText.get(e.text) || 0) + 1);
  }
  return { code: result, hits: edits.length, missed: [] };
}

export function loadDict(dictDir) {
  const dict = Object.create(null);
  const verbose = process.argv.includes("--verbose");
  let conflicts = 0;
  const files = fs
    .readdirSync(dictDir)
    // 08-* 是运行时层专用词表（状态枚举等），只在 DOM 上生效，不进前端 bundle 替换。
    .filter((f) => f.endsWith(".json") && !f.startsWith("08-"))
    .sort();
  for (const f of files) {
    const raw = fs.readFileSync(path.join(dictDir, f), "utf8");
    const obj = JSON.parse(raw);
    for (const [k, v] of Object.entries(obj)) {
      if (k.startsWith("__") || typeof v !== "string") continue;
      // 左右相同 = 占位未翻译（dict-diff 生成的 09-* 骨架用这种写法），不参与替换
      if (v === k) continue;
      if (Object.hasOwn(dict, k) && dict[k] !== v) {
        conflicts++;
        if (verbose) console.log(`  冲突: "${k}" 在 ${f} 覆盖为 "${v}"（原 "${dict[k]}"）`);
      }
      dict[k] = v;
    }
  }
  if (conflicts && !verbose) {
    console.log(`  词典内有 ${conflicts} 条后置覆盖（按文件顺序生效，可用 --verbose 查看明细）`);
  }
  return dict;
}

function syntaxOk(file) {
  const tmp = path.join(os.tmpdir(), `capyzh-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
  fs.writeFileSync(tmp, fs.readFileSync(file));
  try {
    execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  } finally {
    try {
      fs.unlinkSync(tmp);
    } catch {}
  }
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

function uiFilter(s) {
  if (s.length < 2 || s.length > 220) return false;
  if (/[\n\r\t]/.test(s)) return false;
  if (!/[A-Za-z]/.test(s)) return false;
  if (s.includes("://") || s.includes("${")) return false;
  if (/^[a-z0-9-]+(?:\/[A-Za-z0-9-]+)+.*(?:#|\[)/.test(s)) return false;
  if (/^[#./]/.test(s)) return false;
  if (/[{};=<>]/.test(s)) return false;
  const hasUpper = /[A-Z]/.test(s);
  const hasSpace = /\s/.test(s);
  if (!hasUpper && !hasSpace) return false;
  if (!hasSpace && !/^[A-Z][a-z]{2,}$/.test(s)) return false;
  if (/^(?:data-|aria-|role$|true$|false$|none$|module$|__)/.test(s)) return false;
  return true;
}

function main(argv) {
  const args = new Set(argv.slice(2));
  const withValue = (flag) => {
    const i = argv.indexOf(flag);
    return i > -1 ? argv[i + 1] : null;
  };

  const root = withValue("--renderer") || process.env.CAPY_RENDERER || defaultRenderer();
  if (!root || !fs.existsSync(root)) {
    console.error(`找不到 renderer 目录：${root}`);
    return 2;
  }
  const dictDir = withValue("--dict") || path.resolve(here, "..", "dict");
  const dict = loadDict(dictDir);
  const entries = Object.keys(dict).length;

  const mode = args.has("--apply")
    ? "apply"
    : args.has("--restore")
      ? "restore"
      : args.has("--coverage")
        ? "coverage"
        : args.has("--dry-run")
          ? "dry"
          : "dry";

  const backupRoot =
    withValue("--backup") ||
    path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "CapyZh", "backup", version(root));

  const files = walk(path.join(root, "assets")).filter((f) => !SKIP_FILES.test(f));

  if (mode === "restore") {
    let restored = 0;
    for (const f of files) {
      const rel = path.relative(root, f);
      const bak = path.join(backupRoot, rel);
      if (!fs.existsSync(bak)) continue;
      fs.copyFileSync(bak, f);
      restored++;
    }
    console.log(`已还原本地化文件 ${restored} 个（备份目录 ${backupRoot}）`);
    return 0;
  }

  const stats = { byText: new Map() };
  const changed = [];
  const results = [];

  for (const f of files) {
    const code = fs.readFileSync(f, "utf8");
    const { code: out, hits } = translate(code, dict, stats);
    if (!hits || out === code) continue;
    const rel = path.relative(root, f);
    results.push({ rel, hits });
    if (mode === "apply") {
      const bak = path.join(backupRoot, rel);
      if (!fs.existsSync(bak)) {
        fs.mkdirSync(path.dirname(bak), { recursive: true });
        fs.writeFileSync(bak, code);
      }
      fs.writeFileSync(f, out);
      if (!syntaxOk(f)) {
        fs.writeFileSync(f, code);
        console.error(`  语法校验失败，已回滚：${rel}`);
        continue;
      }
      changed.push(rel);
    }
  }

  const totalHits = results.reduce((a, b) => a + b.hits, 0);

  if (mode === "coverage") {
    const seen = new Map();
    for (const f of files) {
      const code = fs.readFileSync(f, "utf8");
      for (const lit of scan(code)) {
        if (lit.dynamic) continue;
        let t;
        try {
          t = decode(lit.raw);
        } catch {
          continue;
        }
        if (!uiFilter(t) || Object.hasOwn(dict, t)) continue;
        if (!textPosition(code, lit)) continue;
        seen.set(t, (seen.get(t) || 0) + 1);
      }
    }
    const list = [...seen.entries()].sort((a, b) => b[1] - a[1]);
    const out = path.resolve(here, "..", "work", "coverage.txt");
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, list.map(([t, n]) => `${n}\t${t}`).join("\n"), "utf8");
    console.log(`字典未覆盖的候选文案 ${list.length} 条 → ${out}`);
    console.log("前 30 条:");
    for (const [t, n] of list.slice(0, 30)) console.log(`  ${n}\t${t}`);
    return 0;
  }

  results.sort((a, b) => b.hits - a.hits);
  console.log(`字典条目 ${entries}，扫描 ${files.length} 个 bundle`);
  console.log(`${mode === "apply" ? "已写入" : "将修改"} ${results.length} 个文件，共 ${totalHits} 处`);
  if (mode === "dry") console.log("（预演：未写入任何文件，加 --apply 才会写入）");
  for (const r of results.slice(0, 12)) console.log(`  ${r.hits}\t${r.rel}`);
  if (results.length > 12) console.log(`  …其余 ${results.length - 12} 个文件`);
  return 0;
}

function version(root) {
  if (process.env.CAPY_VERSION) return process.env.CAPY_VERSION;
  try {
    const pkg = path.join(root, "..", "app.asar");
    if (fs.existsSync(pkg)) {
      const installDir = path.dirname(path.dirname(pkg));
      for (const entry of fs.readdirSync(installDir)) {
        const m = entry.match(/^v?(\d+\.\d+\.\d+)/);
        if (m) return m[1];
      }
    }
  } catch {}
  try {
    const report = path.join(root, "assets", "..", "bundle-report.json");
    if (fs.existsSync(report)) {
      const j = JSON.parse(fs.readFileSync(report, "utf8"));
      if (j.version) return String(j.version);
    }
  } catch {}
  return "0.0.0";
}

function defaultRenderer() {
  const base = path.join(process.env.LOCALAPPDATA || "", "Programs", "Capy", "resources", "renderer");
  return fs.existsSync(base) ? base : null;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exit(main(process.argv));
}
