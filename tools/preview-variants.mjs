// Port of Capy renderer plugin-words previewDescription (Et/E) used for listing + embedded skill descriptions.
const ABBR = new Set(['al','approx','cf','dept','dr','est','ex','fig','incl','jr','max','min','mr','mrs','ms','no','nos','prof','ref','rev','sr','st','vol','vs']);
const TRIGGER = /^(?:also\s+)?(?:use(?:\s+(?:this\s+skill|this|it|proactively))?\s+(?:when|whenever)\b|triggers?\s+(?:when|whenever|on)\b|read(?:\s+(?:this\s+skill|this|first))?\s+before\b|load(?:\s+(?:this\s+skill|this))?\s+(?:when|whenever|before)\b|invoke(?:\s+(?:this\s+skill|this))?\s+(?:when|whenever|on|before)\b)/i;
const TAIL = /(?:\s*[;\u2014\u2013-]\s*|\s+-\s+|,\s+)(?:also\s+)?(?:use(?:\s+(?:this\s+skill|this|it|proactively))?\s+(?:when|whenever)\b|triggers?\s+(?:when|whenever|on)\b|read(?:\s+(?:this\s+skill|this|first))?\s+before\b|load(?:\s+(?:this\s+skill|this))?\s+(?:when|whenever|before)\b|invoke(?:\s+(?:this\s+skill|this))?\s+(?:when|whenever|on|before)\b)[\s\S]*$/i;
function isAbbrPeriod(part, nextChar, rest) {
  if (/(?:^|[\s(["'])(?:[A-Za-z]\.){2,}$/.test(part) || /^\d+\.$/.test(part.trim())) return true;
  const m = /[:;\u2014\u2013-]\s+(\d+)\.$/.exec(part.trim());
  if (m) return rest.includes(` ${Number(m[1]) + 1}. `) || m[1] === '1' && rest.includes(' 1. ');
  const ab = /(?:^|[\s(["'])([A-Za-z]+)\.$/.exec(part)?.[1]?.toLowerCase();
  if (ab === undefined) return false;
  return ABBR.has(ab) || (ab === 'etc' && /[a-z]/.test(nextChar));
}
function sentences(input) {
  const out = []; let start = 0, parens = 0, inQuote = false;
  for (let a = 0; a < input.length; a += 1) {
    const ch = input[a];
    if (ch === '(') { parens += 1; continue; }
    if (ch === ')') { if (parens > 0) --parens; continue; }
    if (ch === '"') { if (inQuote) inQuote = false; else if (input.indexOf('"', a + 1) !== -1) inQuote = true; continue; }
    if (parens > 0 || (ch !== '.' && ch !== '!' && ch !== '?') || (ch === '.' && (input[a - 1] === '.' || input[a + 1] === '.'))) continue;
    const closingQuote = inQuote && input[a + 1] === '"';
    if (inQuote && !closingQuote) continue;
    const next = closingQuote ? a + 2 : a + 1;
    if (next >= input.length || !/\s/.test(input[next])) continue;
    const ws = input.slice(next).search(/\S/);
    if (ws === -1) continue;
    const after = input[next + ws];
    if ((!closingQuote || /[A-Z]/.test(after)) && (ch !== '.' || !isAbbrPeriod(input.slice(start, a + 1), after, input.slice(next)))) {
      if (closingQuote) inQuote = false;
      out.push(input.slice(start, next).trim());
      start = next + ws; a = start - 1;
    }
  }
  const tail = input.slice(start).trim();
  if (tail !== '') out.push(tail);
  return out;
}
function trimFinalPeriod(s) {
  if (s.endsWith('.') && !s.endsWith('..') && !/(?:^|[\s(["'])(?:[A-Za-z]\.){2,}$/.test(s) && !/(?:^|[\s(["'])etc\.$/i.test(s)) return s.slice(0, -1).trimEnd();
  return s;
}
export function previewDetail(raw) {
  const norm = raw.replace(/\s+/g, ' ').trim();
  if (norm === '') return { text: '', chosen: 0, total: 0, tailRemoved: false };
  const ss = sentences(norm);
  let idx = ss.findIndex(s => !TRIGGER.test(s)); if (idx < 0) idx = 0;
  const picked = ss[idx] ?? norm;
  const stripped = picked.replace(TAIL, '').trim();
  const chosen = stripped === '' ? picked : stripped;
  return { text: trimFinalPeriod(chosen), chosen: idx, total: ss.length, tailRemoved: stripped !== '' && stripped !== picked, picked, norm, ss };
}
export function preview(raw) { return previewDetail(raw).text; }
