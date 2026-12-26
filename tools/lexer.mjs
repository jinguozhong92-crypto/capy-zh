// Shared JavaScript string-literal lexer for the Capy zh-CN patch.
// Scans bundle source and yields every string/template literal with exact spans,
// so the patcher can rewrite by offset without regex guessing.
// Template `${...}` interiors are lexed as code, and their nested literals are
// reported with their own spans; a template with substitutions is marked
// `dynamic` because replacing its raw content would corrupt the expression.
const REGEX_PRECEDERS = new Set([
  '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '>', '+', '-', '*', '%', '~', '^', '<'
]);

export function scan(code) {
  const out = [];
  const n = code.length;
  let i = 0;
  // stack entries: {kind:'code'} | {kind:'template', start, contentStart} | {kind:'expr', depth}
  const stack = [{ kind: 'code' }];
  let lastSignificant = '';

  const pushLiteral = (start, contentStart, contentEnd, end, quote, dynamic) => {
    out.push({
      start,
      end,
      contentStart,
      contentEnd,
      quote,
      raw: code.slice(contentStart, contentEnd),
      dynamic
    });
  };

  while (i < n) {
    const top = stack[stack.length - 1];
    const c = code[i];

    if (top.kind === 'template') {
      if (c === '\\') { i += 2; continue; }
      if (c === '`') {
        stack.pop();
        pushLiteral(top.start, top.contentStart, i, i + 1, '`', top.dynamic);
        lastSignificant = '`';
        i++;
        continue;
      }
      if (c === '$' && code[i + 1] === '{') {
        top.dynamic = true;
        stack.push({ kind: 'expr', depth: 0 });
        i += 2;
        continue;
      }
      i++;
      continue;
    }

    // code / expr
    if (c === '/' && code[i + 1] === '/') {
      const nl = code.indexOf('\n', i);
      i = nl === -1 ? n : nl + 1;
      continue;
    }
    if (c === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    if (c === '"' || c === "'") {
      const quote = c;
      const start = i;
      let j = i + 1;
      while (j < n) {
        const d = code[j];
        if (d === '\\') { j += 2; continue; }
        if (d === quote) break;
        if (d === '\n') break; // unterminated; bail out of this literal
        j++;
      }
      if (j < n && code[j] === quote) {
        pushLiteral(start, i + 1, j, j + 1, quote, false);
        i = j + 1;
        lastSignificant = quote;
        continue;
      }
      i = j + 1;
      continue;
    }
    if (c === '`') {
      stack.push({ kind: 'template', start: i, contentStart: i + 1, dynamic: false });
      i++;
      continue;
    }
    if (c === '/' && (lastSignificant === '' || REGEX_PRECEDERS.has(lastSignificant))) {
      // probable regex literal; skip to closing slash
      let j = i + 1;
      let inClass = false;
      let ok = false;
      while (j < n) {
        const d = code[j];
        if (d === '\\') { j += 2; continue; }
        if (d === '\n') break;
        if (d === '[') inClass = true;
        else if (d === ']') inClass = false;
        else if (d === '/' && !inClass) { ok = true; break; }
        j++;
      }
      if (ok) { i = j + 1; lastSignificant = '/'; continue; }
      i++;
      continue;
    }
    if (top.kind === 'expr') {
      if (c === '{') { top.depth++; i++; lastSignificant = '{'; continue; }
      if (c === '}') {
        if (top.depth === 0) { stack.pop(); i++; lastSignificant = '}'; continue; }
        top.depth--; i++; lastSignificant = '}'; continue;
      }
    }
    if (!/\s/.test(c)) lastSignificant = c;
    i++;
  }
  return out;
}

// Decode a literal's raw text into its runtime value (only the escapes that
// matter for dictionary keys).
export function decode(raw) {
  return raw.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (m, esc) => {
    if (esc[0] === 'u' && esc[1] === '{') return String.fromCodePoint(parseInt(esc.slice(2, -1), 16));
    if (esc[0] === 'u') return String.fromCharCode(parseInt(esc.slice(1), 16));
    if (esc[0] === 'x') return String.fromCharCode(parseInt(esc.slice(1), 16));
    if (esc === 'n') return '\n';
    if (esc === 't') return '\t';
    if (esc === 'r') return '\r';
    return esc;
  });
}
