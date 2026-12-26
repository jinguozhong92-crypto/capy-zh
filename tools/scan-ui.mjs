#!/usr/bin/env node
/**
 * 扫描运行中的 Capy 界面，收集「还没翻成中文」的英文文本。
 * 走 CDP：逐个切换 hash 路由，取叶子节点文本 + placeholder/title/aria-label。
 * 用法：node tools/scan-ui.mjs [--out work/ui-scan.json] [--port 9222]
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
function arg(name, def) {
  const i = argv.indexOf("--" + name);
  return i >= 0 ? argv[i + 1] : def;
}
const OUT = arg("out", "work/ui-scan.json");
const PORT = Number(arg("port", "9222"));
const WAIT = Number(arg("wait", "1100"));

function httpJson(p) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: "127.0.0.1", port: PORT, path: p }, (res) => {
        let b = "";
        res.on("data", (d) => (b += d));
        res.on("end", () => {
          try {
            resolve(JSON.parse(b));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on("error", reject);
  });
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    ws.addEventListener("message", (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.error) p.reject(new Error(JSON.stringify(m.error)));
      else p.resolve(m.result);
    });
    ws.addEventListener("error", (e) => reject(e));
    ws.addEventListener("open", () => {
      resolve({
        send(method, params) {
          const mid = ++id;
          return new Promise((res, rej) => {
            pending.set(mid, { resolve: res, reject: rej });
            ws.send(JSON.stringify({ id: mid, method, params }));
            setTimeout(() => {
              if (pending.has(mid)) {
                pending.delete(mid);
                rej(new Error("timeout " + method));
              }
            }, 30000);
          });
        },
        async evaluate(expr) {
          const r = await this.send("Runtime.evaluate", {
            expression: expr,
            expression: expr,
            awaitPromise: true,
            returnByValue: true,
          });
          if (r.exceptionDetails) {
            throw new Error(
              "eval: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)
            );
          }
          return r.result.value;
        },
        close() {
          ws.close();
        },
      });
    });
  });
}

const HARVEST = `(() => {
  const skip = new Set(['SCRIPT','STYLE','CODE','PRE','TEXTAREA','KBD','SAMP','svg','SVG']);
  const out = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (!n.nodeValue) return NodeFilter.FILTER_REJECT;
      const p = n.parentElement;
      if (!p || skip.has(p.tagName)) return NodeFilter.FILTER_REJECT;
      if (p.closest('[data-zh-skip], .monaco-editor, .cm-editor')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let n;
  while ((n = walker.nextNode())) {
    const t = n.nodeValue.replace(/\\s+/g, ' ').trim();
    if (t) out.add(t);
  }
  for (const el of document.querySelectorAll('[placeholder],[aria-label],[title],[alt]')) {
    for (const a of ['placeholder', 'aria-label', 'title', 'alt']) {
      const v = el.getAttribute(a);
      if (v && v.trim()) out.add(v.trim());
    }
  }
  return [...out];
})()`;

const HAS_EN = /[A-Za-z]{2,}/;
const HAS_ZH = /[\u4e00-\u9fff]/;

function keep(t) {
  if (t.length < 2 || t.length > 200) return false;
  if (!HAS_EN.test(t) || HAS_ZH.test(t)) return false;
  if (/^https?:\/\//.test(t)) return false;
  if (/^[\w.-]+@[\w.-]+$/.test(t)) return false;
  if (/^[0-9a-f]{8,}$/i.test(t)) return false;
  if (/^[A-Za-z0-9_-]{24,}$/.test(t)) return false;
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return false;
  return true;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const targets = await httpJson("/json/list");
  const page = targets.find(
    (t) => t.type === "page" && /capy:\/\/app/.test(t.url) && !/ghost|placeholder/i.test(t.url)
  );
  if (!page) throw new Error("找不到 Capy 页面，先用 --remote-debugging-port=9222 启动");
  const cdp = await connect(page.webSocketDebuggerUrl);
  await cdp.send("Runtime.enable");

  const found = new Map(); // text -> Set(hash)
  const add = (texts, hash) => {
    for (const t of texts) {
      if (!keep(t)) continue;
      if (!found.has(t)) found.set(t, new Set());
      found.get(t).add(hash);
    }
  };

  // 1) 侧栏是普通 <a href="/settings/...">，走 pushState + popstate 切路由
  const origin = await cdp.evaluate("location.origin + location.pathname");
  const routes = await cdp.evaluate(`(() => {
    const set = new Set();
    for (const a of document.querySelectorAll('a[href^="/"]')) {
      const h = a.getAttribute('href').split('?')[0];
      if (h.startsWith('/settings') || h === '/new' || h === '/skills') set.add(h);
    }
    return [...set];
  })()`);

  const list = ["/", "/new", ...routes];
  const seen = new Set();
  const report = [];
  for (const r of list) {
    if (seen.has(r)) continue;
    seen.add(r);
    const now = await cdp.evaluate(`(() => {
      const u = ${JSON.stringify(r)};
      history.pushState(null, '', u);
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
      return location.pathname;
    })()`);
    if (now !== r) {
      await cdp.evaluate(`location.assign(${JSON.stringify(r)}); true`);
      await sleep(WAIT + 1200);
    } else {
      await sleep(WAIT);
    }
    const texts = await cdp.evaluate(HARVEST);
    add(texts, r);
    report.push({ route: r, raw: texts.length });
  }

  const items = [...found.entries()]
    .map(([text, where]) => ({ text, routes: [...where].slice(0, 6) }))
    .sort((a, b) => b.text.length - a.text.length);

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ origin, routes: seen.size, items }, null, 1), "utf8");
  cdp.close();

  const byWords = items.filter((i) => /\s/.test(i.text)).length;
  console.log(
    `扫描 ${seen.size} 个路由，未翻译英文 ${items.length} 条（其中含空格 ${byWords} 条）→ ${OUT}`
  );
  console.log("路由清单：\n  " + [...seen].sort().join("\n  "));
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
