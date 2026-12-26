// Minimal ASAR reader/writer (no external deps).
// usage: node asar.js list <file.asar>
//        node asar.js extract <file.asar> <outDir>
//        node asar.js pack <srcDir> <out.asar>
const fs = require('fs');
const path = require('path');

function readHeader(asarPath) {
  const fd = fs.openSync(asarPath, 'r');
  const sizeBuf = Buffer.alloc(8);
  fs.readSync(fd, sizeBuf, 0, 8, 0);
  const pickleSize = sizeBuf.readUInt32LE(4);
  const headerBuf = Buffer.alloc(pickleSize);
  fs.readSync(fd, headerBuf, 0, pickleSize, 8);
  const jsonLen = headerBuf.readUInt32LE(4);
  const json = headerBuf.subarray(8, 8 + jsonLen).toString('utf8');
  fs.closeSync(fd);
  return { header: JSON.parse(json), baseOffset: 8 + pickleSize };
}

function walk(node, prefix, cb) {
  for (const [name, entry] of Object.entries(node.files || {})) {
    const rel = prefix ? prefix + '/' + name : name;
    if (entry.files) walk(entry, rel, cb);
    else cb(rel, entry);
  }
}

function list(asarPath) {
  const { header, baseOffset } = readHeader(asarPath);
  const rows = [];
  walk(header, '', (rel, e) => rows.push({ rel, size: e.size, unpacked: !!e.unpacked, link: e.link || null }));
  rows.sort((a, b) => a.rel.localeCompare(b.rel));
  let total = 0;
  for (const r of rows) {
    total += r.size || 0;
    console.log((r.unpacked ? 'U ' : '  ') + String(r.size).padStart(9) + '  ' + r.rel + (r.link ? '  -> ' + r.link : ''));
  }
  console.log('--- files: ' + rows.length + '  bytes: ' + total + '  baseOffset: ' + baseOffset);
}

function extract(asarPath, outDir) {
  const { header, baseOffset } = readHeader(asarPath);
  const fd = fs.openSync(asarPath, 'r');
  let n = 0;
  walk(header, '', (rel, e) => {
    const dest = path.join(outDir, rel);
    if (e.link) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      try { fs.symlinkSync(e.link, dest); } catch { fs.writeFileSync(dest, ''); }
      return;
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const size = e.size || 0;
    const buf = Buffer.alloc(size);
    if (size) fs.readSync(fd, buf, 0, size, baseOffset + Number(e.offset));
    fs.writeFileSync(dest, buf);
    n++;
  });
  fs.closeSync(fd);
  console.log('extracted ' + n + ' files to ' + outDir);
}

// Pack: build header from directory tree, concatenate file bytes.
function pack(srcDir, outAsar) {
  const chunks = [];
  let offset = 0;
  function build(dir, relBase) {
    const files = {};
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      const st = fs.statSync(full);
      if (st.isDirectory()) {
        files[name] = { files: build(full, relBase ? relBase + '/' + name : name) };
      } else {
        const buf = fs.readFileSync(full);
        files[name] = { size: buf.length, offset: String(offset) };
        chunks.push(buf);
        offset += buf.length;
        if (st.mode & 0o111) files[name].executable = true;
      }
    }
    return files;
  }
  const files = build(srcDir, '');
  const headerJson = JSON.stringify({ files });
  const jsonBuf = Buffer.from(headerJson, 'utf8');
  // Observed layout: [4][pickleSize][payloadSize][stringLen][json padded to 4]
  const pad = (4 - (jsonBuf.length % 4)) % 4;
  const padded = Buffer.concat([jsonBuf, Buffer.alloc(pad, 0x20)]);
  const payloadLen = 4 + padded.length;
  const headerPickle = Buffer.alloc(8 + padded.length);
  headerPickle.writeUInt32LE(payloadLen, 0);
  headerPickle.writeUInt32LE(padded.length, 4);
  padded.copy(headerPickle, 8);
  const prefix = Buffer.alloc(8);
  prefix.writeUInt32LE(4, 0);
  prefix.writeUInt32LE(headerPickle.length, 4);
  fs.writeFileSync(outAsar, Buffer.concat([prefix, headerPickle, ...chunks]));
  console.log('packed ' + chunks.length + ' files -> ' + outAsar + ' (' + fs.statSync(outAsar).size + ' bytes)');
}

const [cmd, a, b] = process.argv.slice(2);
if (cmd === 'list') list(a);
else if (cmd === 'extract') extract(a, b);
else if (cmd === 'pack') pack(a, b);
else { console.error('usage: list|extract|pack'); process.exit(2); }
