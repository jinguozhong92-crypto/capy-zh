# 机制说明：两层文本来源与两条补丁链路

本文件解释补丁为什么必须分两层打、安装六步各自做了什么，以及为什么改一个词不需要重新打包 asar。

## 一、Capy 的界面文字来自两个地方

| 来源 | 位置 | 特征 | 只能用哪种手段 |
| --- | --- | --- | --- |
| 前端打包进去的英文 | `resources\renderer\assets\*.js` | 与页面结构一起随安装包固化，目录下共 1047 个 js 文件 | 静态替换：把字符串字面量换掉 |
| 服务端 / SSR 下发的文案 | 运行时才出现的 HTML 与属性值 | 侧栏、通用设置、探索市场的列表与详情在本地包里根本不存在 | 运行时替换：页面渲染后按词典改 DOM |

只做第一层，设置页与侧栏永远是英文；只做第二层，首屏按钮与菜单会闪一下英文再变中文。所以两层都要。

## 二、两条链路的全景

```text
安装时（一次性，约 20 秒）
  Capy\resources\
    ├─ app.asar ────────► 解包到 work\app
    │                      └─ 改 out\main\main.js：追加一段 hook
    │                      └─ 重新打包回 app.asar（英文原版约 5135203 → 注入后 5137244 bytes，随版本变化）
    ├─ renderer\assets\*.js ─► 先还原英文、再写入中文（命中 248 个文件 / 4860 处）
    └─ renderer\zh-runtime.js ◄─ 由 dict\*.json 生成（约 671.7 KB）

运行时（每次启动）
  main.js 里那段 hook
    └─ app.on("web-contents-created") → contents.on("dom-ready")
         └─ executeJavaScript(zh-runtime.js)
              ├─ walk(document.body) 全量扫描文本节点与 placeholder/aria-label/title/alt
              ├─ MutationObserver(childList, subtree, characterData) 跟进 SSR、异步市场数据与 SPA 改写的 <title>
              └─ 初次 30 ms 防抖合并 + 800 ms / 2500 ms 补扫（延迟挂载的 <title> 与 tooltip）
```

## 三、为什么运行时层要放在主进程里

渲染进程的页面由 Capy 自己控制，没有给外部脚本留入口；主进程入口 `out\main\main.js` 是唯一能稳定挂载的地方。注入的是追加的一段，不删改原有逻辑，并用标记注释保证幂等：

```js
const BEGIN = "/*capy-zh:begin*/";
const src = readFileSync(entry, "utf8");
if (src.includes(BEGIN)) { console.log("主进程已注入过，跳过:", entry); process.exit(0); }
```

挂载点选在 `web-contents-created` + `dom-ready`，因为它覆盖主窗口、设置独立窗口与后续新开的 webview，只写一次就全覆盖：

```js
__zhApp.on("web-contents-created", (_zhEvent, __zhContents) => {
  __zhContents.on("dom-ready", () => {
    __zhContents.executeJavaScript(__zhRuntimeCode, true).catch(() => {});
  });
});
```

运行时脚本自身也带重入保护，`executeJavaScript` 被重复调用不会叠加替换：

```js
if (window.__capyZh) return;
window.__capyZh = 1;
```

## 四、运行时替换的三个安全边界

替换只发生在「纯英文短文本」上，命中条件收得很紧，避免把代码、日志、用户内容改坏：

```js
var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, TEXTAREA: 1, KBD: 1, SAMP: 1 };
var SKIP_SELECTOR = '[data-zh-skip], .monaco-editor, .cm-editor, [contenteditable="true"]';
if (!s || s.length > 1100) return null;  // 超过上限视为正文，不翻（市场最长技能简介约 1020 字符）
if (CJK.test(s)) return null;            // 已含中文则不再处理，保证幂等
```

匹配顺序是「精确词典 → 日期时间结构化改写 → 正则模板」，命中即停。日期时间单独处理是因为它们由 `Intl` 拼出来，词表覆盖不到：

```js
function lookup(s) {
  if (Object.prototype.hasOwnProperty.call(DICT, s)) return DICT[s];
  var sp = special(s);                       // 2026年12月26日 周五 这类结构化改写
  if (sp !== null) return sp;
  for (var i = 0; i < RULES.length; i++) {   // 带变量的模板，如 ^Edit shortcut for (.+)$
    var r = RULES[i];
    if (r[0].test(s)) return s.replace(r[0], r[1]);
  }
  return null;
}
```

## 五、安装六步

| 步 | 动作 | 失败后果 | 脚本内对应 |
| --- | --- | --- | --- |
| 1 | 关闭 Capy 并等 3 秒 | `app.asar` 被占用，打包失败 | `install.ps1` 用 `Stop-Process -Force` |
| 2 | 把原始 `app.asar` 备份到 `%LOCALAPPDATA%\CapyZh\backup\<版本号>\app.asar.orig` | 无备份就无法回退 | 备份已存在则跳过，避免用已打补丁的包污染备份 |
| 3 | 解包 → 注入主进程 → 重新打包 | 打包中断会留下损坏的 asar | `reset-app.mjs` → `asar.js extract` → `inject-main.mjs` → `asar.js pack` |
| 4 | 由 `dict\*.json` 生成 `zh-runtime.js` | 运行时层拿不到词典，只剩静态层 | `build-runtime.mjs` |
| 5 | 先 `--restore` 再 `--apply` 改写前端资源 | 失败时前端可能停在中英混合 | `apply.mjs` 两种模式各跑一次 |
| 6 | 启动 Capy | 启动失败通常是 asar 损坏，走 `uninstall.ps1` | `Start-Process`（`-NoLaunch` 可跳过） |

## 六、幂等与回滚

- **注入幂等**：主进程靠 `/*capy-zh:begin*/` 标记跳过重复注入；解包目录每次安装前清空，不会累积。
- **替换幂等**：第 5 步固定「先还原再应用」。还原依据 `%LOCALAPPDATA%\CapyZh\backup\<版本号>\assets\` 里的逐文件原文件，所以重复安装永远不会把中文再当中文翻译一遍。
- **回滚**：`uninstall.ps1` 只用备份，不做逆向推理——盖回 `app.asar.orig`、把 assets 还原成英文、删掉 `zh-runtime.js`。备份在，就一定能回到英文原版。
- **不动的东西**：安装目录里的 exe、dll、`node_modules`、`tray`、`elevate.exe` 一律不碰，只改 `app.asar` 与 `renderer` 下的 js。

## 七、词典的覆盖顺序

`dict\` 下按文件名排序加载，后面的覆盖前面的，命中重复时打印一行冲突提示：

```text
01-core.json   通用界面、按钮、菜单
02-settings.json  设置页
03-ui.json     设置页补充
04-ssr.json    服务端下发文案
05-extra.json  兜底常用词
06-ssr-a.json  服务端文案批量 A
07-ssr-b.json  服务端文案批量 B
08-common.json 界面临时补词（改词首选，最安全）
08-marketplace.json  探索市场：标签、筛选、排序、搜索、空状态
09-listings.json     市场卡片：队长、插件、技能、主题的标题与简介
10-embedded-skills.json  插件详情内嵌技能的名称与说明
11-preview-variants.json 技能/插件预览的截断、省略号与标点变体
12-detail-dynamics.json  详情页动态文案：自动化、安装前提、输入项、版本说明
13-display-titles.json   详情页标题：插件、技能、MCP 条目的通用名、描述性标题与截断变体
rules.json     带变量的正则模板（91 条）
```

格式就是一个扁平对象 `"English": "中文"`，UTF-8 保存。想改任何一条，在自己新建的 json 里重写一次即可，不必去改原文件。

## 八、为什么 `zh-runtime.js` 单独存在

它是词典的唯一产物：`dict\*.json` → `zh-runtime.js`（约 671.7 KB，3066 条生效词条）→ 被主进程在 `dom-ready` 时执行。把它放在 `renderer\` 而不是塞进 asar 的好处是改词成本极低：

```text
改词：编辑 dict\08-common.json → node tools\build-runtime.mjs → 重启 Capy（秒级，不动 asar）
改按钮/菜单这类写死在资源包里的文案：编辑 dict\01-core.json → 重跑 install.ps1（约 20 秒）
```

代价是它必须和 `app.asar` 里的 hook 配套：hook 找不到该文件时会打一行 `[capy-zh] 未找到运行时词典` 并退化为只有静态层，不会让 Capy 起不来。
