import { rmSync, mkdirSync } from "node:fs";
const dir = process.argv[2];
if (!dir) { console.error("usage: node reset-app.mjs <dir>"); process.exit(2); }
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
console.log("cleared " + dir);