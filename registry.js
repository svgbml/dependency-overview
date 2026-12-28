'use strict';
// Asks the package registries which licence a version has. An answer for a version never changes, so earlier results are reused.
const { identify, normal } = require('./licences.js');
const AGENT = 'dependency-overview (https://github.com/svgbml/dependency-overview)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;

function registry(fetcher = fetch, pause = sleep) {
  const seen = new Map();
  const get = (url) => { if (!seen.has(url)) seen.set(url, ask(url)); return seen.get(url); };
  async function ask(url) {
    for (let n = 0; ; n++) {
      let r;
      try { r = await fetcher(url, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(30000) }); } catch (e) { if (n === 2) throw e; await pause(2000); continue; }
      if (r.ok) return r.text();
      if (r.status === 404 || r.status === 403 || r.status === 410) return null;
      if (n === 2) throw new Error(`${new URL(url).host}: ${r.status}`);
      await pause((Number(r.headers.get('retry-after')) || 3 * (n + 1)) * 1000);
    }
  }
  const json = async (url) => { const t = await get(url); return t && JSON.parse(t); };

  let turn = Promise.resolve(); // crates.io allows one question a second: https://crates.io/data-access
  const slowly = (url) => { const mine = turn.then(() => json(url)); turn = mine.catch(() => {}).then(() => pause(1000)); return mine; };

  const MAVEN = ['https://dl.google.com/android/maven2/', 'https://repo1.maven.org/maven2/', 'https://maven-central.storage-download.googleapis.com/maven2/', 'https://plugins.gradle.org/m2/', 'https://maven.fabricmc.net/', 'https://maven.terraformersmc.com/releases/'];
  const google = /^(androidx|com\.android|com\.google\.(android|mlkit|firebase|gms))([.:]|$)/;
  async function pom(g, a, v, places = google.test(g) ? MAVEN : [...MAVEN.slice(1), MAVEN[0]]) {
    for (const base of places) {
      const dir = `${base}${g.replaceAll('.', '/')}/${a}/`;
      let version = v;
      if (!version) { const m = await get(`${dir}maven-metadata.xml`).catch(() => null); version = m && (/<release>([^<]+)/.exec(m) || /<latest>([^<]+)/.exec(m))?.[1]; if (!version) continue; }
      const text = await get(`${dir}${enc(version)}/${a}-${enc(version)}.pom`).catch((e) => { if (base === places.at(-1)) throw e; return null; });
      if (text) return { text: text.replace(/<!--[^]*?-->/g, ''), version };
    }
    return null;
  }
  const tag = (s, t) => new RegExp(`<${t}>\\s*([^<]+?)\\s*</${t}>`).exec(s)?.[1];
  async function maven(name, version, depth = 0) {
    const [g, a] = name.split(':'), p = await pom(g, a, version);
    if (!p) return null;
    const names = [...(/<licenses>([^]*?)<\/licenses>/.exec(p.text)?.[1] || '').matchAll(/<name>\s*([^<]+?)\s*<\/name>/g)].map((m) => normal(m[1].replaceAll('&amp;', '&')));
    if (names.length) return names.map((n) => (/ (OR|AND) /.test(n) && names.length > 1 ? `(${n})` : n)).join(' OR '); // Maven: more than one means that you may choose
    const parent = /<parent>([^]*?)<\/parent>/.exec(p.text)?.[1];
    return parent && depth < 6 ? maven(`${tag(parent, 'groupId')}:${tag(parent, 'artifactId')}`, tag(parent, 'version'), depth + 1) : null;
  }

  async function action(name, ref) {
    for (const f of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENSE-MIT', 'COPYING']) { const t = await get(`https://raw.githubusercontent.com/${name}/${ref}/${f}`); if (t) return identify(t); }
    return null;
  }

  return {
    get,
    async npm(name, version) {
      const at = `https://registry.npmjs.org/${name.replace('/', '%2F')}/`, full = /^\d+\.\d+\.\d+/.test(version || '');
      const p = (full && await json(at + version)) || await json(`${at}latest`), l = p?.license ?? p?.licenses;
      const home = /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[#/]|$)/.exec(p?.repository?.url || p?.repository || p?.bugs?.url || '')?.[1];
      return normal(Array.isArray(l) ? l.map((x) => x.type || x).join(' OR ') : l?.type || l) || (home ? action(home, 'HEAD') : null);
    },
    async cargo(name, version) { return normal((await slowly(`https://crates.io/api/v1/crates/${enc(name)}/${enc(version)}`))?.version?.license); },
    async pypi(name, version) {
      const i = (await json(`https://pypi.org/pypi/${enc(name)}/${version ? `${enc(version)}/` : ''}json`))?.info;
      if (!i) return null;
      const c = (i.classifiers || []).filter((x) => /^License ::/.test(x) && !/OSI Approved$/.test(x)).map((x) => normal(x.split(' :: ').at(-1)));
      const short = i.license && (i.license.length < 100 ? normal(i.license) : identify(i.license));
      return i.license_expression || short || c.join(' AND ') || null;
    },
    maven,
    async gradle(id, version) { // a plugin is a pointer to the real package
      const p = await pom(id, `${id}.gradle.plugin`, version, google.test(id) ? MAVEN.slice(0, 1) : [MAVEN[3], MAVEN[1], MAVEN[4]]), d = p && /<dependency>([^]*?)<\/dependency>/.exec(p.text)?.[1];
      return d ? maven(`${tag(d, 'groupId')}:${tag(d, 'artifactId')}`, tag(d, 'version')) : null;
    },
    action,
  };
}
module.exports = { registry, sleep };
