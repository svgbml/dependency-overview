'use strict';
// Reads the part of TOML that Cargo, Gradle and Python projects use: tables, lists of tables, text, numbers, lists and inline tables.
function parseToml(text) {
  const root = {}, s = text.replace(/^\uFEFF/, '');
  let at = 0, here = root;
  const fail = () => { throw new Error(`TOML, line ${s.slice(0, at).split('\n').length}`); };
  const skip = (lines) => { for (;;) { const m = /^(?:[ \t]+|#[^\n]*|\r?\n)/.exec(s.slice(at, at + 400)); if (!m || (!lines && /\n/.test(m[0]))) return; at += m[0].length; if (m[0][0] === '#') while (at < s.length && s[at] !== '\n') at++; } };
  const string = () => {
    const q = s[at], long = s.startsWith(q.repeat(3), at), mark = long ? q.repeat(3) : q;
    let out = '';
    at += mark.length;
    if (long && s[at] === '\r') at++;
    if (long && s[at] === '\n') at++;
    while (!s.startsWith(mark, at)) {
      if (at >= s.length) fail();
      if (s[at] === '\\' && q === '"') {
        const u = /^\\(?:u([\da-f]{4})|U([\da-f]{8})|\r?\n\s*|(.))/i.exec(s.slice(at, at + 200));
        out += u[1] || u[2] ? String.fromCodePoint(parseInt(u[1] || u[2], 16)) : u[3] ? { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', e: '\x1b' }[u[3]] ?? u[3] : '';
        at += u[0].length;
      } else out += s[at++];
    }
    at += mark.length;
    return out;
  };
  const key = () => {
    const parts = [];
    for (;;) {
      skip();
      if (/["']/.test(s[at])) parts.push(string()); else { const m = /^[\w-]+/.exec(s.slice(at, at + 200)); if (!m) fail(); at += m[0].length; parts.push(m[0]); }
      skip();
      if (s[at] !== '.') return parts;
      at++;
    }
  };
  const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);
  const down = (o, k) => { const v = own(o, k); if (v === undefined) return put(o, k, {}); return Array.isArray(v) ? v.at(-1) : v; };
  const put = (o, k, v) => { Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); return v; };
  const pair = (o) => { const k = key(); if (s[at++] !== '=') fail(); skip(); const v = value(); put(k.slice(0, -1).reduce(down, o), k.at(-1), v); };
  const value = () => {
    if (/["']/.test(s[at])) return string();
    if (s[at] === '[' || s[at] === '{') {
      const list = s[at++] === '[', out = list ? [] : {}, end = list ? ']' : '}';
      for (;;) { skip(true); if (s[at] === end) { at++; return out; } if (list) out.push(value()); else pair(out); skip(true); if (s[at] === ',') at++; else if (s[at] !== end) fail(); }
    }
    const m = /^[^\s,\]}#]+/.exec(s.slice(at, at + 200));
    if (!m) fail();
    at += m[0].length;
    return m[0] === 'true' ? true : m[0] === 'false' ? false : /^[+-]?[\d_]+(\.[\d_]+)?$/.test(m[0]) ? Number(m[0].replaceAll('_', '')) : m[0];
  };
  for (skip(true); at < s.length; skip(true)) {
    if (s[at] !== '[') { pair(here); continue; }
    const many = s[at + 1] === '[';
    at += many ? 2 : 1;
    const k = key(), up = k.slice(0, -1).reduce(down, root);
    if (!s.startsWith(many ? ']]' : ']', at)) fail();
    at += many ? 2 : 1;
    if (many) { if (!Array.isArray(own(up, k.at(-1)))) put(up, k.at(-1), []); up[k.at(-1)].push({}); }
    here = down(up, k.at(-1));
  }
  return root;
}
module.exports = { parseToml };
