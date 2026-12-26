#!/usr/bin/env node
// Generate display-preview variants for listing / embedded-skill descriptions.
// Capy renders plugin-words preview (first non-trigger sentence, trailing trigger tail removed,
// final period trimmed). We map that exact visible string to the matching Chinese sentence.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { previewDetail } from "./preview-variants.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const zhSentences = s => s.replace(/\s+/g, " ").trim().split(/(?<=[。！？!?])/).map(x => x.trim()).filter(Boolean);

const sources = [
  ["dict/10-embedded-skills.json", "embedded"],
  ["dict/09-listings.json", "listings"],
];
const out = {};
const stats = {};
for (const [file, label] of sources) {
  const d = read(file);
  const st = stats[label] = { entries: 0, variant: 0, skippedSingle: 0, collisions: [], missingZh: [] };
  for (const [en, zh] of Object.entries(d)) {
    st.entries += 1;
    const p = previewDetail(en);
    if (p.text === "") continue;
    const sameAsFull = p.text === en || p.text === en.trim().replace(/\.$/, "");
    if (sameAsFull) { st.skippedSingle += 1; continue; }
    const zs = zhSentences(zh);
    let zprev;
    if (p.total > 1 || p.chosen > 0) zprev = zs[p.chosen];
    else zprev = zs[0]; // single sentence with stripped trigger tail
    if (!zprev) { st.missingZh.push(en.slice(0, 100)); continue; }
    if (Object.prototype.hasOwnProperty.call(out, p.text) && out[p.text] !== zprev) st.collisions.push(p.text.slice(0, 100));
    else if (Object.prototype.hasOwnProperty.call(d, p.text) && d[p.text] !== zprev) st.collisions.push(p.text.slice(0, 100));
    else { out[p.text] = zprev; st.variant += 1; }
  }
}
// Write generated map (sorted keys for deterministic builds).
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(path.join(ROOT, "dict/11-preview-variants.json"), JSON.stringify(sorted, null, 1) + "\n");
console.log(JSON.stringify({ variants: Object.keys(sorted).length, stats }, null, 2));
