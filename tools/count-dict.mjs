#!/usr/bin/env node
// 按与 build-runtime 完全相同的规则统计生效词条数，供 verify.ps1 调用。
// 之所以不用 PowerShell ConvertFrom-Json：Windows PowerShell 5.1 的 PSCustomObject
// 键名不区分大小写，会把仅大小写不同的合法词条（如 "A project" / "a project"）误判为重复键。
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const i = args.indexOf("--dict");
const dictDir = path.resolve(i >= 0 ? args[i + 1] : "dict");
if (!fs.existsSync(dictDir)) {
  console.error("找不到词典目录：" + dictDir);
  process.exit(2);
}

const merged = Object.create(null);
for (const f of fs.readdirSync(dictDir).sort()) {
  if (!f.endsWith(".json") || f === "rules.json") continue;
  const full = path.join(dictDir, f);
  let obj;
  try {
    obj = JSON.parse(fs.readFileSync(full, "utf8"));
  } catch (e) {
    console.error("词典解析失败 " + f + ": " + e.message);
    process.exit(1);
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    console.error("词典顶层必须是对象：" + f);
    process.exit(1);
  }
  for (const [k, v] of Object.entries(obj)) {
    // 与 build-runtime 一致：跳过占位（左右相同）与空译文，区分大小写。
    if (typeof v === "string" && v && k && v !== k) merged[k] = v;
  }
}
process.stdout.write(String(Object.keys(merged).length));
