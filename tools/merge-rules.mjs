#!/usr/bin/env node
/** 把带变量的文案规则合并进 dict/rules.json（重复的以新为准）。 */
import fs from "node:fs";

const FILE = "dict/rules.json";
const NEW_RULES = [
  ["^(.+)'s workspace$", "$1 的工作区"],
  ["^(\\d+) more to unlock$", "还需 $1 个解锁"],
  ["^(\\d+)h vs last period$", "比上期 $1 小时"],
  ["^(\\d+)m vs last period$", "比上期 $1 分钟"],
  ["^(\\d+) vs last period$", "比上期 $1"],
  ["^(\\d+)% read from cache$", "$1% 来自缓存"],
  ["^(\\d+) touches? in (\\d+) days$", "$1 次触碰 / $2 天"],
  ["^touches? in (\\d+) days$", "$1 天内触碰"],
  ["^(\\d+)m ago$", "$1 分钟前"],
  ["^(\\d+)h ago$", "$1 小时前"],
  ["^(\\d+)d ago$", "$1 天前"],
  ["^(\\d+)s ago$", "$1 秒前"],
  ["^(\\d+) active members?$", "$1 名活跃成员"],
  ["^Reviews run on pull requests (.+) authors when the repository and filters allow$", "当仓库和筛选条件允许时，评审会在 $1 发起的拉取请求上运行"],
  ["^Filter to (.+)$", "筛选到 $1"],
  ["^Email a receipt to (.+) after each payment$", "每次付款后把收据发送到 $1"],
  ["^Up to (\\d+) letters before each issue number, blank for the default$", "每个议题编号前最多 $1 个字母，留空则用默认值"],
  ["^(\\d+) of (\\d+) GB$", "$1 / $2 GB"],
  ["^(\\d+)/(\\d+) (?:tokens|used)$", "$1 / $2"],
];

const rules = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : [];
const map = new Map(rules.map(([re, rep]) => [re, rep]));
for (const [re, rep] of NEW_RULES) map.set(re, rep);
const merged = [...map.entries()];
fs.writeFileSync(FILE, JSON.stringify(merged, null, 1) + "\n", "utf8");
console.log(`规则 ${rules.length} → ${merged.length} 条`);
