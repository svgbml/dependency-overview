'use strict';
// Finds everything a repository uses from others. Each find is
//   { eco, name, version, use, direct, file, licence?, text? }
// eco:  npm, cargo, maven, gradle, pypi, action, file (a copy in the repository) or web
// use:  ships (part of the program), page (loaded from another website when the page opens) or build (only for making and testing)
// text: for a copy in the repository, the file with the licence text, or null when there is none
const path = require('node:path').posix;
const { parseToml } = require('./toml.js');
const { fontNames } = require('./fontname.js');
const { identify } = require('./licences.js');

const SKIP = /(^|\/)(node_modules|\.git|\.claude|\.agents|dist|target|\.gradle)\//;
const FONT = /\.(woff2?|ttf|otf)$/i;
const LICENCE = /(^|[/_.-])(licen[cs]es?|copying|unlicense|ofl|notices?)([/_.-][^/]*)?$/i, NOT_TEXT = /\.(js|mjs|ts|tsx|css|py|kt|java|xml|json|html|sh|vue)$/i;
const VENDOR = /(^|\/)(vendor|vendored|third_party|third-party)\//;
const inDir = (dir, f) => dir === '.' || f.startsWith(`${dir}/`);
const plain = (s) => s.toLowerCase().replace(/[^a-z\d]/g, '');

// ---------- npm ----------
async function npm(repo) {
  const out = [], locks = new Map();
  for (const f of repo.files.filter((x) => /(^|\/)package-lock\.json$/.test(x))) locks.set(path.dirname(f), JSON.parse(await repo.read(f)));
  for (const [dir, lock] of locks) {
    const packages = lock.packages || {}, own = Object.entries(packages).filter(([p]) => !/(^|\/)node_modules\//.test(p));
    const wanted = new Set(own.flatMap(([, p]) => ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].flatMap((k) => Object.keys(p[k] || {}))));
    for (const [p, info] of Object.entries(packages)) {
      const nested = p.split('node_modules/');
      if (nested.length < 2 || info.link) continue;
      out.push({ eco: 'npm', name: info.name || nested.at(-1), version: info.version, use: info.dev || info.devOptional ? 'build' : 'ships', direct: wanted.has(nested.at(-1)) && (nested.length === 2 && nested[0] === '' || own.some(([o]) => o && nested[0] === `${o}/`)), file: path.join(dir, 'package-lock.json'),
        ...(info.license && { licence: typeof info.license === 'string' ? info.license : info.license.type }), ...(info.resolved && !/registry\.npmjs\.org/.test(info.resolved) && { from: info.resolved }) });
    }
  }
  for (const f of repo.files.filter((x) => /(^|\/)package\.json$/.test(x) && !VENDOR.test(x))) {
    const dir = path.dirname(f);
    if ([...locks.keys()].some((d) => d === dir || (inDir(d, dir) && Object.hasOwn(locks.get(d).packages || {}, path.relative(d, dir))))) continue; // the lock file knows more
    const p = JSON.parse(await repo.read(f));
    for (const [k, use] of [['dependencies', 'ships'], ['optionalDependencies', 'ships'], ['devDependencies', 'build']]) for (const [name, v] of Object.entries(p[k] || {})) if (!/^(file|link|workspace):/.test(v)) out.push({ eco: 'npm', name, version: /\d+(\.\d+)*(-[\w.]+)?/.exec(v)?.[0] || null, use, direct: true, file: f });
  }
  return out;
}

// ---------- Rust ----------
async function cargo(repo) {
  const out = [];
  for (const f of repo.files.filter((x) => /(^|\/)Cargo\.lock$/.test(x))) {
    const dir = path.dirname(f), list = parseToml(await repo.read(f)).package || [], build = new Set(), ships = new Set(), direct = new Set();
    const find = (d) => { const [name, version] = d.split(' '); return list.find((p) => p.name === name && (!version || p.version === version)); };
    const walk = (p, seen) => { const todo = [p]; while (todo.length) { const x = todo.pop(); if (!x || seen.has(x)) continue; seen.add(x); todo.push(...(x.dependencies || []).map(find)); } };
    for (const own of list.filter((p) => !p.source)) {
      const toml = repo.files.find((x) => inDir(dir, x) && /(^|\/)Cargo\.toml$/.test(x)) && await manifest(repo, dir, own.name);
      const names = (t, re) => Object.entries(t || {}).filter(([k]) => re.test(k)).flatMap(([, v]) => Object.entries(v).map(([n, d]) => d.package || n));
      const tables = [toml || {}, ...Object.values(toml?.target || {})], tools = new Set(tables.flatMap((t) => names(t, /^(build|dev)-dependencies$/))), real = new Set(tables.flatMap((t) => names(t, /^dependencies$/)));
      for (const d of own.dependencies || []) { const p = find(d); if (!p?.source) continue; direct.add(p); walk(p, tools.has(p.name) && !real.has(p.name) ? build : ships); }
    }
    for (const p of list) if (p.source) out.push({ eco: 'cargo', name: p.name, version: p.version, use: ships.has(p) ? 'ships' : 'build', direct: direct.has(p), file: f });
  }
  return out;
}
async function manifest(repo, dir, name) {
  for (const f of repo.files.filter((x) => inDir(dir, x) && /(^|\/)Cargo\.toml$/.test(x))) { const t = parseToml(await repo.read(f)); if (t.package?.name === name) return t; }
  return null;
}

// ---------- Gradle: Android, Java and Minecraft mods ----------
async function gradle(repo) {
  const out = [], values = {}, builds = repo.files.filter((x) => /(^|\/)[\w.-]+\.gradle(\.kts)?$/.test(x));
  if (!builds.length) return out;
  for (const f of repo.files.filter((x) => /(^|\/)gradle\.properties$/.test(x)).sort()) for (const [, k, v] of (await repo.read(f)).matchAll(/^\s*([\w.]+)\s*[=:]\s*(\S+)/gm)) values[k] = v; // the last, so the newest version folder, wins
  const fill = (s) => s?.replace(/\$\{(?:project\.|rootProject\.)?([\w.]+)\}|\$([\w]+)/g, (all, a, b) => values[a || b] ?? all);
  const clean = (v) => (v && !/[${}]/.test(v) ? v : null);
  const catalog = new Map(), toml = repo.files.find((x) => /(^|\/)libs\.versions\.toml$/.test(x));
  if (toml) {
    const t = parseToml(await repo.read(toml)), version = (v) => (typeof v === 'object' ? (v?.ref ? t.versions?.[v.ref] : v?.require || v?.strictly) : v) || null;
    for (const [k, d] of Object.entries(t.libraries || {})) { const [g, a, v] = (typeof d === 'string' ? d : d.module || `${d.group}:${d.name}`).split(':'); catalog.set(k.replace(/[-_]/g, '.'), { eco: 'maven', name: `${g}:${a}`, version: v || version(d.version), file: toml }); }
    for (const [k, d] of Object.entries(t.plugins || {})) { const [id, v] = typeof d === 'string' ? d.split(':') : [d.id, version(d.version)]; catalog.set(`plugins.${k.replace(/[-_]/g, '.')}`, { eco: 'gradle', name: id, version: v, file: toml }); }
  }
  for (const f of builds) {
    const text = (await repo.read(f)).replace(/(^|\s)\/\/.*$/gm, '').replace(/\/\*[^]*?\*\//g, '');
    for (const [, config, bom, a, alias, property] of text.matchAll(/\b([a-zA-Z]*(?:[iI]mplementation|[aA]pi|[oO]nly|ksp|kapt|[pP]rocessor|classpath|minecraft|include))\b\s*\(?\s*((?:enforcedP|p)latform\s*\(\s*)?(?:["']([\w.-]+:[\w.-]+(?::[^"'@]+)?)[^"']*["']|libs\.([\w.]+)|project\.([a-z]\w*)\b)/g)) {
      const known = alias && catalog.get(alias), spec = fill(a || values[property]), [g, n, v] = spec?.split(':') || [];
      if (!known && !n) continue;
      const use = /^(implementation|api|runtimeOnly|include|release(Implementation|Api))$/.test(config) && !bom ? 'ships' : 'build';
      out.push({ ...(known || { eco: 'maven', name: `${g}:${n}`, version: clean(v), file: f }), use, direct: true });
    }
    for (const [, id, v] of text.matchAll(/\bid\s*\(?\s*["']([\w.-]+)["']\s*\)?\s*version\s*\(?\s*["']([^"']+)["']/g)) out.push({ eco: 'gradle', name: id, version: clean(fill(v)), use: 'build', direct: true, file: f });
    for (const [, k] of text.matchAll(/\balias\s*\(\s*libs\.(plugins\.[\w.]+)/g)) if (catalog.has(k)) out.push({ ...catalog.get(k), use: 'build', direct: true });
  }
  return out;
}

// ---------- Python ----------
async function python(repo) {
  const out = [], add = (line, file) => { const m = /^\s*([A-Za-z\d][\w.-]*)(?:\[[^\]]*\])?\s*(?:(==|~=)\s*([\d][\w.]*))?/.exec(line); if (m) out.push({ eco: 'pypi', name: m[1].toLowerCase().replace(/[_.]/g, '-'), version: m[3] || null, use: 'build', direct: true, file }); };
  for (const f of repo.files.filter((x) => /(^|\/)requirements[^/]*\.txt$/.test(x))) for (const l of (await repo.read(f)).split(/\r?\n/)) if (!/^\s*(#|-|$|https?:)/.test(l)) add(l, f);
  for (const f of repo.files.filter((x) => /(^|\/)pyproject\.toml$/.test(x))) {
    const t = parseToml(await repo.read(f));
    for (const l of [t.project?.dependencies, ...Object.values(t.project?.['optional-dependencies'] || {}), ...Object.values(t['dependency-groups'] || {}), t['build-system']?.requires].flat()) if (typeof l === 'string') add(l, f);
  }
  return out;
}

// ---------- GitHub Actions, and what they install ----------
async function actions(repo) {
  const out = [];
  for (const f of repo.files.filter((x) => /^\.github\/workflows\/[^/]+\.ya?ml$|(^|\/)action\.ya?ml$/.test(x))) {
    const text = (await repo.read(f)).replace(/(^|\s)#.*$/gm, '$1');
    for (const [, name, ref] of text.matchAll(/\buses:\s*["']?([\w.-]+\/[\w.-]+)(?:\/[\w./-]+)?@([\w./-]+)/g)) out.push({ eco: 'action', name, version: ref, use: 'build', direct: true, file: f });
    for (const [, list] of text.matchAll(/\bpip3? install\s+([^\n&|;]+)/g)) for (const w of list.split(/\s+/)) { const m = /^["']?([A-Za-z][\w.-]*)(?:==([\d.]+))?["']?$/.exec(w); if (m) out.push({ eco: 'pypi', name: m[1].toLowerCase(), version: m[2] || null, use: 'build', direct: true, file: f }); }
    for (const [, list] of text.matchAll(/\b(?:npm (?:i|install|add)|npx)\s+([^\n&|;]+)/g)) for (const w of list.split(/\s+/)) { const m = /^["']?((?:@[\w.-]+\/)?[\w.-]+)@([\d][\w.-]*)["']?$/.exec(w); if (m) out.push({ eco: 'npm', name: m[1], version: m[2], use: 'build', direct: true, file: f }); }
  }
  return out;
}

// ---------- loaded from another website ----------
async function web(repo) {
  const out = [];
  for (const f of repo.files.filter((x) => /\.(html?|css|m?js|jsx|tsx?|vue|svelte)$/i.test(x) && !VENDOR.test(x) && !/(^|\/)(tests?|docs\/(design|adr))\/|[.-](test|spec)\.|(^|\/)test\.js$/.test(x))) {
    const text = await repo.read(f);
    if (text.length > 3e6) continue;
    for (const [, url] of text.matchAll(/(?:\b(?:src|href)\s*=\s*|\burl\(\s*|\bfrom\s*|\bimport\s*\(?\s*|\bimportScripts\(\s*|"[@\w/.-]+"\s*:\s*)["']?((?:https?:)?\/\/(?:cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh|cdn\.skypack\.dev|code\.jquery\.com|fonts\.googleapis\.com|ajax\.googleapis\.com)\/[^"'\s)<>]+)/g)) {
      const u = new URL(url, 'https://x.y'), n = /^\/(?:npm\/)?((?:@[\w.-]+\/)?[\w.-]+)(?:@([\w.-]+))?/.exec(u.pathname), c = /^\/ajax\/libs\/([\w.-]+)\/([\w.-]+)/.exec(u.pathname);
      const font = u.hostname === 'fonts.googleapis.com' && u.searchParams.get('family');
      out.push({ eco: font || !(c || n) || /googleapis|jquery/.test(u.hostname) ? 'web' : 'npm', name: font ? font.split(':')[0] : (c || n)?.[1] || u.hostname, version: font ? null : (c || n)?.[2] || null, use: 'page', direct: true, file: f, from: u.hostname });
    }
  }
  return out;
}

// ---------- copies in the repository ----------
async function copies(repo, texts) {
  const out = [], done = new Map();
  const near = (f, names) => { // the licence that belongs to this file: it names the part, or stands beside it, or one folder up
    const words = names.filter(Boolean).map((n) => plain(n)).filter((n) => n.length > 2), dir = path.dirname(f);
    const score = (t) => (words.some((w) => plain(path.basename(t.file)).includes(w)) ? 4 : 0) + (words.some((w) => plain(t.text.slice(0, 1500)).includes(w)) ? 4 : 0) + (path.dirname(t.file) === dir && /^(licen[cs]e|copying|ofl)(\.\w+)?$/i.test(path.basename(t.file)) ? 2 : 0) + (path.dirname(t.file) !== '.' && inDir(path.dirname(t.file), f) ? 1 : 0);
    return texts.map((t) => [score(t), t]).filter(([n]) => n > 1).sort((a, b) => b[0] - a[0])[0]?.[1] || null;
  };
  const add = (x) => { const key = `${x.name}|${x.version}`, old = done.get(key); if (old) { old.text ||= x.text; old.licence ||= x.licence; } else { done.set(key, x); out.push(x); } };
  for (const f of repo.files.filter((x) => FONT.test(x))) {
    const n = fontNames(await repo.bytes(f)), family = (n.family || path.basename(f).replace(/\.\w+$/, '')).replace(/ (Thin|(Extra|Ultra|Semi|Demi)?(Light|Bold)|Regular|Medium|Black|\d+pt).*$/, '');
    const t = near(f, [family, family.split(' ')[0]]);
    const said = n.licence && (identify(n.licence) || /Open Font License/i.test(n.licence) && 'OFL-1.1') || (/OFL|openfontlicense/i.test(n.licenceUrl || '') && 'OFL-1.1');
    add({ eco: 'file', name: family, version: /\d+(\.\d+)+/.exec(n.version || '')?.[0] || null, use: 'ships', direct: true, file: f, licence: (t && identify(t.text)) || said || null, text: t?.file || null, font: true, holder: n.copyright || null, inside: !!(n.copyright && (n.licence || n.licenceUrl)) });
  }
  const groups = new Map();
  for (const f of repo.files.filter((x) => /\.(m?js|css|wasm)$/i.test(x) && (VENDOR.test(x) || /[.-]min\.(m?js|css)$/i.test(x)))) {
    const inside = VENDOR.test(f) && f.slice(f.search(VENDOR)).replace(/^\//, '').split('/'), key = inside?.length > 2 ? f.slice(0, f.length - inside.slice(2).join('/').length - 1) : f;
    groups.set(key, [...(groups.get(key) || []), f]);
  }
  const notes = await Promise.all(repo.files.filter((x) => VENDOR.test(x) && /\.json$/.test(x)).map((f) => repo.read(f).then((t) => { try { return JSON.parse(t); } catch { return null; } })));
  for (const [key, list] of groups) {
    const name = path.basename(key).replace(/([.-]min)?\.(m?js|css|wasm)$/i, ''), first = list.find((f) => !/\.wasm$/.test(f)), head = first ? (await repo.read(first)).slice(0, 3000) : '';
    const note = notes.flatMap((n) => n?.vendored || []).find((v) => v.file === path.basename(key)); // versions.json, as in Investment-tracker
    const t = near(list[0], [name]);
    let version = /\bv?(\d+\.\d+\.\d+)\b/.exec(note?.from || head)?.[1] || null;
    if (!version && first) version = /\bversion\s*[=:]\s*["'](\d+\.\d+\.\d+)["']/i.exec(await repo.read(first))?.[1] || null;
    add({ eco: 'file', name, version, use: 'ships', direct: true, file: first || list[0], licence: (t && identify(t.text)) || note?.license || identify(head) || null, text: t?.file || null, holder: null });
  }
  for (const f of repo.files.filter((x) => /\.(jar|aar|dll|exe|so|dylib)$/i.test(x))) add(/gradle-wrapper\.jar$/.test(f) ? { eco: 'file', name: 'Gradle Wrapper', version: null, use: 'build', direct: true, file: f, licence: 'Apache-2.0' } : { eco: 'file', name: path.basename(f), version: null, use: 'ships', direct: true, file: f, licence: null, text: null });
  // A licence text that belongs to nothing above is about data or code that was taken over by hand.
  for (const t of texts) if (t.file.includes('/') && !out.some((x) => x.text === t.file || (x.text && path.dirname(x.text) === path.dirname(t.file) && x.font))) add({ eco: 'text', name: path.basename(t.file).replace(/\.(txt|md|rst)$/i, '').replace(/[ _.-]?(licen[cs]es?|ofl|copying|notice)[ _.-]?/i, '') || path.basename(path.dirname(t.file)), version: null, use: 'ships', direct: true, file: t.file, licence: identify(t.text), text: t.file });
  return out;
}

// ---------- licences named in texts: data, pictures and tables ----------
const NAMED = /\bCC[ -]BY(?:[ -](?:NC|ND|SA))*(?:[ -]\d\.\d)?\b|\bCC0\b|\bODbL\b|\bdl-de\/by-2-0\b|\b(?:non-?commercial use only|alleen (?:voor )?niet-commercieel(?: gebruik)?|gratis voor niet-commercieel gebruik)/gi;
async function named(repo) {
  const out = new Map();
  for (const f of repo.files.filter((x) => /\.(md|js|mjs|ts|vue|json|html|py|txt|tsv|csv|kt|java|toml|yml)$/i.test(x) && !VENDOR.test(x) && !LICENCE.test(x) && !/package-lock\.json$|(^|\/)(tests?|__tests__)\/|(^|\/|[.-])test\.\w+$|\.test\.|(^|\/)(CLAUDE|AGENTS)\.md$/.test(x))) {
    const text = await repo.read(f);
    if (text.length > 2e7) continue;
    for (const m of text.matchAll(NAMED)) {
      const id = /^cc|odbl|dl-de/i.test(m[0]) ? m[0].toUpperCase().replace(/[ -]+/g, '-').replace('ODBL', 'ODbL').replace('DL-DE/BY-2-0', 'dl-de/by-2-0').replace(/-\d\.\d$/, '') : 'non-commercial';
      const row = out.get(id) || out.set(id, { licence: id, count: 0, file: f, line: text.slice(0, m.index).split('\n').length, files: new Set() }).get(id);
      row.count++;
      row.files.add(f);
    }
  }
  return [...out.values()].map((r) => ({ ...r, files: r.files.size })).sort((a, b) => b.count - a.count);
}

async function readRepo(repo) {
  const files = repo.files.filter((f) => !SKIP.test(f)), r = { ...repo, files }, problems = [];
  const texts = await Promise.all(files.filter((f) => LICENCE.test(f) && !NOT_TEXT.test(f)).map(async (file) => ({ file, text: await repo.read(file) })));
  const own = texts.find((t) => !t.file.includes('/') && /^(licen[cs]e|copying|unlicense)(\.\w+)?$/i.test(t.file));
  const found = [];
  for (const [what, work] of Object.entries({ npm, cargo, gradle, python, actions, web, copies: (x) => copies(x, texts) })) { try { found.push(...await work(r)); } catch (e) { problems.push(`${what}: ${e.message}`); } }
  const names = new Set(found.filter((u) => u.eco !== 'text').map((u) => u.name.toLowerCase()));
  return { own: own ? identify(own.text) || 'other' : null, texts, found: found.filter((u) => u.eco !== 'text' || !names.has(u.name.toLowerCase())), named: await named(r), problems };
}
module.exports = { readRepo };
