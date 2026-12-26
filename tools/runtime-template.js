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
  // 市场详情里的技能描述最长约 1,020 字符；上限必须高于它，否则会被当成正文跳过。
  var MAX_TEXT = 1100;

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
    // 市场卡片里的日期：单日 "Oct 7"、版本+日期 "1.0.1, Oct 7"、星标检查日期。
    if ((m = t.match(/^([A-Z][a-z]{2}) (\d{1,2})$/))) return (MON[m[1]] || m[1]) + "月" + Number(m[2]) + "日";
    if ((m = t.match(/^([0-9][\w.+-]*), ([A-Z][a-z]{2}) (\d{1,2})$/))) return m[1] + "，" + (MON[m[2]] || m[2]) + "月" + Number(m[3]) + "日";
    if ((m = t.match(/^GitHub stars, checked ([A-Z][a-z]{2}) (\d{1,2})$/))) return "GitHub 星标，检查于 " + (MON[m[1]] || m[1]) + "月" + Number(m[2]) + "日";
    // 主题市场分页计数器 "1 of 2"。
    if ((m = t.match(/^(\d+) of (\d+)$/))) return "第 " + m[1] + " 页，共 " + m[2] + " 页";
    return null;
  }

  function lookup(s) {
    if (Object.prototype.hasOwnProperty.call(DICT, s)) return DICT[s];
    // 市场卡片会把描述末尾的句号去掉再渲染；词表按 API 原文保存，两个方向都探一次。
    if (s.charAt(s.length - 1) === ".") {
      if (Object.prototype.hasOwnProperty.call(DICT, s.slice(0, -1))) return DICT[s.slice(0, -1)];
    } else if (Object.prototype.hasOwnProperty.call(DICT, s + ".")) return DICT[s + "."];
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
    if (!s || s.length > MAX_TEXT) return null;
    if (CJK.test(s)) {
      // 少数市场描述同时含英文正文与日文版权署名，不能因为夹带 CJK 就放弃查表。
      var cjkKey = Object.prototype.hasOwnProperty.call(DICT, s) ? s : null;
      if (cjkKey === null) {
        var cjkNorm = s.replace(/[\s\u00a0]+/g, " ");
        if (cjkNorm !== s && Object.prototype.hasOwnProperty.call(DICT, cjkNorm)) cjkKey = cjkNorm;
      }
      if (cjkKey !== null) return DICT[cjkKey];
      // React 有时把品种名单独渲染后再由运行时译成中文，于是整句变成「No 队长 listed yet」。
      // 这类中英混排的模板句在 CJK 拦截之前单独收口，不会重复翻译。
      var mm;
      if ((mm = s.match(/^No ([^A-Za-z]+?) (listed yet|match that search)$/))) {
        return mm[2] === "listed yet" ? "还没有" + mm[1] : "没有匹配该搜索的" + mm[1];
      }
      if ((mm = s.match(/^No ([^A-Za-z]+?) plugins yet$/))) return "还没有" + mm[1] + "插件";
      if ((mm = s.match(/^By ([^A-Za-z]+)$/))) return "作者：" + mm[1];
      // 渲染器对 2 个以上自动化会把 Both/All 分支显示成「全部」再接英文后缀。
      if (/^全部 automations are created when you install, on or off as set here$/.test(s)) return "所有自动化都会在安装时创建，并按此处的开关设置启用或关闭";
      return null;
    }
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
    if (!raw || raw.length > MAX_TEXT) return;
    // SPA 路由切换会重写 <title>；同样只翻「 | Capy」之前的部分。
    if (parent.nodeName === "TITLE") {
      var titleTail = " | Capy";
      if (raw.slice(-titleTail.length) === titleTail) {
        var titleZh = translate(raw.slice(0, -titleTail.length));
        if (titleZh != null) node.nodeValue = titleZh + titleTail;
        return;
      }
    }
    // React 会把插值拆成多个相邻文本节点，例如分页 "1" / " of " / "2"。只在同一父元素
    // 全部由文本节点组成且拼合后恰为页码计数器时合并改写。
    if (/^\d+$/.test(raw.trim()) && parent.childNodes.length > 1) {
      var joined = "", onlyText = true, firstText = null, blank = [];
      for (var c = 0; c < parent.childNodes.length; c++) {
        var cn = parent.childNodes[c];
        if (cn.nodeType !== 3) { onlyText = false; break; }
        joined += cn.nodeValue;
        if (cn.nodeValue !== "") { if (firstText === null) firstText = cn; else blank.push(cn); }
      }
      var pm = onlyText ? joined.trim().match(/^(\d+) of (\d+)$/) : null;
      if (pm) {
        firstText.nodeValue = "第 " + pm[1] + " 页，共 " + pm[2] + " 页";
        for (var b = 0; b < blank.length; b++) blank[b].nodeValue = "";
        return;
      }
    }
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
        var head = rawTitle.slice(0, -tail.length);
        var headZh = translate(head);
        document.title = (headZh == null ? head : headZh) + tail;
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
