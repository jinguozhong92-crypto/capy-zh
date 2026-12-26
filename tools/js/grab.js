(function () {
  const out = new Set();
  document.querySelectorAll("body *").forEach((e) => {
    if (e.children.length === 0) {
      const t = (e.textContent || "").trim();
      if (t.length > 1 && t.length < 160 && /[A-Za-z]{3}/.test(t) && !/[\u4e00-\u9fff]/.test(t)) out.add(t);
    }
  });
  return Array.from(out);
})()
