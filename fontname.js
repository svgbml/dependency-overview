'use strict';
// Reads the names inside a font (.ttf, .otf, .woff, .woff2): family, version, copyright and licence.
const zlib = require('node:zlib');
const TAGS = 'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'.match(/.{4}(?: |$)/g).map((s) => s.slice(0, 4));

function nameTable(b) {
  const kind = b.toString('latin1', 0, 4);
  if (kind === 'wOF2') { // https://www.w3.org/TR/WOFF2/#table_dir_format
    let at = 48, offset = 0;
    const base128 = () => { let n = 0; for (let i = 0; i < 5; i++) { const c = b[at++]; n = n * 128 + (c & 127); if (c < 128) return n; } throw new Error('font'); };
    const count = b.readUInt16BE(12), tables = [];
    for (let i = 0; i < count; i++) {
      const flags = b[at++], known = flags & 63;
      const tag = known === 63 ? b.toString('latin1', at, at += 4) : TAGS[known];
      let length = base128();
      if (/glyf|loca/.test(tag) ? flags >> 6 !== 3 : flags >> 6) length = base128(); // stored in another form, with another length
      tables.push({ tag, offset, length });
      offset += length;
    }
    if (b.toString('latin1', 4, 8) === 'ttcf') return null; // several fonts in one file
    const t = tables.find((x) => x.tag === 'name');
    return t && zlib.brotliDecompressSync(b.subarray(at, at + b.readUInt32BE(20))).subarray(t.offset, t.offset + t.length);
  }
  const woff = kind === 'wOFF', count = b.readUInt16BE(woff ? 12 : 4);
  for (let i = 0, at = woff ? 44 : 12; i < count; i++, at += woff ? 20 : 16) {
    if (b.toString('latin1', at, at + 4) !== 'name') continue;
    if (!woff) return b.subarray(b.readUInt32BE(at + 8), b.readUInt32BE(at + 8) + b.readUInt32BE(at + 12));
    const start = b.readUInt32BE(at + 4), packed = b.readUInt32BE(at + 8), part = b.subarray(start, start + packed);
    return packed < b.readUInt32BE(at + 12) ? zlib.inflateSync(part) : part;
  }
  return null;
}

function fontNames(bytes) {
  try {
    const t = nameTable(bytes), out = {};
    if (!t) return {};
    for (let i = 0, store = t.readUInt16BE(4); i < t.readUInt16BE(2); i++) {
      const at = 6 + i * 12, platform = t.readUInt16BE(at), id = t.readUInt16BE(at + 6), start = store + t.readUInt16BE(at + 10), raw = Buffer.from(t.subarray(start, start + t.readUInt16BE(at + 8)));
      const key = { 0: 'copyright', 1: 'family', 5: 'version', 13: 'licence', 14: 'licenceUrl', 16: 'family' }[id];
      if (!key || (out[key] && id !== 16)) continue;
      out[key] = (platform === 1 ? raw.toString('latin1') : raw.length % 2 ? '' : raw.swap16().toString('utf16le')).trim();
    }
    return out;
  } catch { return {}; } // damaged, or a kind this does not know
}
module.exports = { fontNames };
