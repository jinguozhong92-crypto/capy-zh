#!/usr/bin/env node
/* 把中文运行时注入到 Capy 主进程入口 out/main/main.js（幂等，可重复执行）。 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
}

const appDir = arg("--app", "work/app");
const entry = join(appDir, "out", "main", "main.js");
if (!existsSync(entry)) {
  console.error("找不到主进程入口:", entry);
  process.exit(1);
}

const BEGIN = "/*capy-zh:begin*/";
const src = readFileSync(entry, "utf8");
if (src.includes(BEGIN)) {
  console.log("主进程已注入过，跳过:", entry);
  process.exit(0);
}

const patch = `

${BEGIN}
import { app as __zhApp } from "electron";
import { readFileSync as __zhReadFileSync } from "node:fs";
import { join as __zhJoin } from "node:path";

const __zhRuntimePath = __zhJoin(process.resourcesPath, "renderer", "zh-runtime.js");
let __zhRuntimeCode = "";
try {
  __zhRuntimeCode = __zhReadFileSync(__zhRuntimePath, "utf8");
} catch {
  console.warn("[capy-zh] 未找到运行时词典:", __zhRuntimePath);
}
if (__zhRuntimeCode) {
  __zhApp.on("web-contents-created", (_zhEvent, __zhContents) => {
    __zhContents.on("dom-ready", () => {
      __zhContents.executeJavaScript(__zhRuntimeCode, true).catch(() => {});
    });
  });
  console.log("[capy-zh] 中文补丁已挂载");
}
/*capy-zh:end*/
`;

writeFileSync(entry, src + patch, "utf8");
console.log("已注入主进程:", entry, "追加", patch.length, "字节");
