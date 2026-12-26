/* Capy 运行时汉化层：由 tools/build-runtime.mjs 生成，勿手改。
   注入方式：主进程 dom-ready 时 executeJavaScript。只在 DOM 上换文字，不碰业务逻辑。 */
(function () {
  if (window.__capyZh) return;
  window.__capyZh = 1;

  var DICT = /*__DICT__*/ {};
  var RULES = /*__RULES__*/ [];
  for (var ri = 0; ri < RULES.length; ri++) RULES[ri][0] = new RegExp(RULES[ri][0]);

  var CJK = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;
  var ATTRS = ["placeholder", "aria-label", "title", "alt"];
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, TEXTAREA: 1, KBD: 1, SAMP: 1 };
  var SKIP_SELECTOR = '[data-zh-skip], .monaco-editor, .cm-editor, [contenteditable="true"]';

  // 日期/时间由 Intl 或固定模板拼出来，词表覆盖不到，单独做结构化改写。
  var MON = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
  var WD = { Monday: "周一", Tuesday: "周二", Wednesday: "周三", Thursday: "周四", Friday: "周五", Saturday: "周六", Sunday: "周日" };

  function special(t) {
    var m;
    if ((m = t.match(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), ([A-Z][a-z]{2}) (\d{1,2}), (\d{4})(?: \(([^)]+)\))?(?:, (\d+) touch(?:es)?)?$/))) {
      var s = m[4] + "年" + (MON[m[2]] || m[2]) + "月" + Number(m[3]) + "日 " + WD[m[1]];
      if (m[5]) s += "（" + m[5] + "）";
      if (m[6] != null) s += "，" + m[6] + " 次触碰";
      return s;
    }
    if ((m = t.match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{1,2}):(\d{2}) (AM|PM)( GMT[+-]\d+)?$/))) {
      var h = Number(m[3]) % 12;
      if (m[5] === "PM") h += 12;
      return (MON[m[1]] || m[1]) + "月" + Number(m[2]) + "日 " + (h < 10 ? "0" + h : h) + ":" + m[4] + (m[6] || "");
    }
    if ((m = t.match(/^([A-Z][a-z]{2}) (\d{1,2}) – ([A-Z][a-z]{2}) (\d{1,2})$/))) {
      return (MON[m[1]] || m[1]) + "月" + Number(m[2]) + "日 – " + (MON[m[3]] || m[3]) + "月" + Number(m[4]) + "日";
    }
    if ((m = t.match(/^([A-Z][a-z]{2}) (\d{4})$/))) return (MON[m[1]] || m[1]) + " " + m[2] + "年";
    return null;
  }

  function lookup(s) {
    if (Object.prototype.hasOwnProperty.call(DICT, s)) return DICT[s];
    var sp = special(s);
    if (sp !== null) return sp;
    for (var i = 0; i < RULES.length; i++) {
      var r = RULES[i];
      if (r[0].test(s)) return s.replace(r[0], r[1]);
    }
    return null;
  }

  function translate(text) {
    if (!text) return null;
    var s = text.trim();
    if (!s || s.length > 400) return null;
    if (CJK.test(s)) return null;
    var hit = lookup(s);
    // JSX 多行文本在 DOM 里带换行和缩进，归一化后再查一次。
    if (hit === null) {
      var norm = s.replace(/[\s\u00a0]+/g, " ");
      if (norm !== s) hit = lookup(norm);
    }
    return hit;
  }

  function skipElement(el) {
    if (!el || el.nodeType !== 1) return false;
    if (SKIP_TAGS[el.nodeName]) return true;
    if (el.isContentEditable) return true;
    return !!(el.closest && el.closest(SKIP_SELECTOR));
  }

  function handleText(node) {
    var parent = node.parentElement;
    if (!parent || skipElement(parent)) return;
    var raw = node.nodeValue;
    if (!raw || raw.length > 400) return;
    var out = translate(raw);
    if (out == null) return;
    var lead = raw.match(/^\s*/)[0];
    var trail = raw.match(/\s*$/)[0];
    node.nodeValue = lead + out + trail;
  }

  function handleAttributes(el) {
    if (skipElement(el)) return;
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i];
      if (!el.hasAttribute || !el.hasAttribute(a)) continue;
      var v = el.getAttribute(a);
      var out = translate(v);
      if (out != null) el.setAttribute(a, out);
    }
  }

  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      handleText(root);
      return;
    }
    if (root.nodeType !== 1) return;
    handleAttributes(root);
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var n;
    while ((n = tw.nextNode())) handleText(n);
    var els = root.querySelectorAll("[placeholder],[aria-label],[title],[alt]");
    for (var i = 0; i < els.length; i++) handleAttributes(els[i]);
  }

  var pending = false;
  var queue = [];
  function flush() {
    pending = false;
    var batch = queue;
    queue = [];
    for (var i = 0; i < batch.length; i++) {
      try {
        walk(batch[i]);
      } catch (e) {}
    }
  }
  function enqueue(node) {
    if (!node) return;
    queue.push(node);
    if (!pending) {
      pending = true;
      setTimeout(flush, 30);
    }
  }

  function start() {
    try {
      // 标题形如「<页面名> | Capy」，只翻前半段
      var rawTitle = document.title, tail = " | Capy";
      if (rawTitle.slice(-tail.length) === tail) {
        document.title = translate(rawTitle.slice(0, -tail.length)) + tail;
      } else {
        document.title = translate(rawTitle) || rawTitle;
      }
    } catch (e) {}
    walk(document.body || document.documentElement);
    var mo = new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type === "characterData") enqueue(r.target);
        else for (var j = 0; j < r.addedNodes.length; j++) enqueue(r.addedNodes[j]);
      }
    });
    mo.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    // 首屏 SVG 图标里的 title、tooltip 常见延迟挂载，补两轮扫描
    setTimeout(function () { walk(document.body); }, 800);
    setTimeout(function () { walk(document.body); }, 2500);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
