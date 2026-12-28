#!/usr/bin/env node
'use strict';
// Lists what every repository uses from others, under which licence, and what still needs attention.
//   node scan.js --owner svgbml           all public repositories of that GitHub account
//   node scan.js ../rain-window ../x      folders on this computer, also of private repositories
// Options: --out results.json (for the page), --previous old.json (reuses the licences it already looked up), --offline (asks no registry)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, execFile } = require('node:child_process');
const { readRepo } = require('./read.js');
const { registry } = require('./registry.js');
const { kind, needsNotice, wholeProgram } = require('./licences.js');

async function pool(items, size, work) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await work(items[i], i); } }));
  return out;
}

// ---------- repositories ----------

function fromFolder(dir, known = {}) {
  const git = (...a) => { try { return execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }); } catch { return ''; } };
  if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`${dir} is not a folder`);
  const [, owner, name] = /github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?\s*$/.exec(git('remote', 'get-url', 'origin')) || [];
  const isFile = (f) => fs.lstatSync(path.join(dir, f), { throwIfNoEntry: false })?.isFile(); // no links to places outside the folder
  const listed = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter((f) => f && isFile(f));
  const files = listed.length ? listed : fs.readdirSync(dir, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => !/(^|\/)(node_modules|\.git)\//.test(`${f}/`) && isFile(f));
  const texts = new Map(), bytes = async (f) => fs.readFileSync(path.join(dir, f));
  return { owner: owner || 'local', name: name || path.basename(path.resolve(dir)), branch: git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').trim().replace(/^origin\//, '') || 'main', ...known, files, bytes,
    read: async (f) => { if (!texts.has(f)) texts.set(f, (await bytes(f)).toString('utf8').replace(/^\uFEFF/, '')); return texts.get(f); } };
}

async function fromGitHub(owner, temp) {
  const list = [];
  for (let page = 1; ; page++) {
    const r = await fetch(`https://api.github.com/users/${owner}/repos?per_page=100&page=${page}`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'dependency-overview', ...(process.env.GH_TOKEN && { authorization: `Bearer ${process.env.GH_TOKEN}` }) }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`api.github.com: ${r.status}`);
    const part = await r.json();
    list.push(...part);
    if (part.length < 100) break;
  }
  return pool(publicOnly(list), 6, async (r) => {
    const dir = path.join(temp, r.name);
    await new Promise((ok, no) => execFile('git', ['clone', '-q', '--depth', '1', `https://github.com/${owner}/${r.name}.git`, dir], { timeout: 600000 }, (e) => (e ? no(new Error(`${r.name}: clone failed`)) : ok())));
    return fromFolder(dir, { owner, name: r.name, branch: r.default_branch });
  });
}
const publicOnly = (list) => list.filter((r) => r.private === false && !r.fork); // never a private name in a public file

// ---------- the program people download ----------
// Tools from the starter kit put their one-file program on the branch "program". It has to carry the licence texts of what is inside.
async function download(repo, get) {
  if (repo.owner === 'local') return null;
  const at = `https://raw.githubusercontent.com/${repo.owner}/${repo.name}/program/`, latest = await get(`${at}latest.json`).catch(() => null);
  let version; try { ({ version } = JSON.parse(latest)); } catch { return null; }
  return /^\d+\.\d+\.\d+$/.test(version) ? get(`${at}v${version}.html`) : null;
}
const FULL = { 'OFL-1.1': /PERMISSION (&|&amp;|\\u0026) CONDITIONS/i, 'Apache-2.0': /TERMS AND CONDITIONS FOR USE, REPRODUCTION/i, MIT: /Permission is hereby granted, free of charge/i, 'MPL-2.0': /Mozilla Public License Version 2\.0[^]*1\. Definitions/i };

// ---------- what needs attention ----------

function judge(repo, read, uses, program) {
  const out = [], add = (level, why, parts, more = {}) => { if (parts.length) out.push({ level, why, parts: parts.map((p) => p.name), ...more }); };
  const ships = uses.filter((u) => u.use === 'ships'), copies = ships.filter((u) => u.eco === 'file'), packages = ships.filter((u) => u.eco !== 'file');
  add('fix', 'whole', ships.filter((u) => wholeProgram(u.licence) && !wholeProgram(read.own)));
  const bare = copies.filter((u) => needsNotice(u.licence) && !u.text && !u.inside);
  add('fix', 'noText', bare, { file: bare[0]?.file });
  if (program) add('fix', 'download', copies.filter((u) => needsNotice(u.licence) && !bare.includes(u) && !u.inside && !(FULL[u.licence] || /(?!)/).test(program)));
  add('check', 'limited', uses.filter((u) => u.use !== 'build' && kind(u.licence) === 'limited'));
  add('check', 'unknown', uses.filter((u) => u.use !== 'build' && kind(u.licence) === 'unknown'));
  // A program made with packages has to bring their notices along. A text in the repository that names the package counts.
  const all = read.texts.map((t) => `${t.file} ${/notices|third.?party|licen[cs]es\./i.test(t.file) ? t.text : t.text.slice(0, 400)}`.toLowerCase()).join('\n');
  const named = (u) => new RegExp(`(^|[^a-z\\d])${u.name.toLowerCase().split(/[:/]/).at(-1).replace(/[^a-z\d]+/g, '[^a-z\\d]+')}($|[^a-z\\d])`).test(all);
  for (const eco of new Set(packages.map((u) => u.eco))) {
    const list = packages.filter((u) => u.eco === eco && needsNotice(u.licence) && !/^@types\//.test(u.name) && !named(u));
    if (list.some((u) => u.direct)) add('check', 'notices', [...list.filter((u) => u.direct), ...list.filter((u) => !u.direct)], { eco });
  }
  const terms = read.named.filter((x) => /NC|ND|non-commercial/.test(x.licence));
  if (terms.length) out.push({ level: 'check', why: 'data', parts: terms.map((n) => n.licence), file: terms[0].file, line: terms[0].line });
  add('check', 'page', uses.filter((u) => u.use === 'page'), { file: uses.find((u) => u.use === 'page')?.file });
  for (const p of read.problems) out.push({ level: 'check', why: 'unread', parts: [p] });
  return out;
}

// ---------- together ----------

async function scan(repos, { previous = null, ask = registry(), accepted = [], now = new Date() } = {}) {
  const parts = new Map(), out = [], id = (u) => `${u.eco} ${u.name} ${u.version || ''}${u.eco === 'file' ? ` ${u.licence}` : ''}`;
  const old = new Map((previous?.parts || []).filter((p) => p.licence && p.version && p.eco !== 'file').map((p) => [id(p), p.licence]));
  const reads = await pool(repos, 4, readRepo);
  for (const [i, read] of reads.entries()) {
    read.found = read.found.filter((u) => u.eco !== 'action' || !repos.some((r) => `${r.owner}/${r.name}`.toLowerCase() === u.name.toLowerCase())); // own actions are not from others
    const once = new Map();
    for (const u of read.found) { const k = id(u), o = once.get(k); if (!o) once.set(k, u); else { o.direct ||= u.direct; if (['ships', 'page', 'build'].indexOf(u.use) < ['ships', 'page', 'build'].indexOf(o.use)) Object.assign(o, { use: u.use, file: u.file }); } }
    read.uses = [...once.values()];
    for (const u of read.uses) if (!parts.has(id(u)) || (!parts.get(id(u)).licence && u.licence)) parts.set(id(u), { eco: u.eco, name: u.name, version: u.version || null, licence: u.licence || old.get(id(u)) || null, ...(u.from && { from: u.from }) });
    out[i] = { repo: repos[i].name, owner: repos[i].owner, branch: repos[i].branch, own: read.own };
  }
  const missing = [];
  if (ask) await pool([...parts.values()].filter((p) => !p.licence && ask[p.eco]), 10, async (p) => { try { p.licence = await ask[p.eco](p.name, p.version); } catch (e) { missing.push(p.name); p.failed = true; } });
  const keys = [...parts.keys()].sort(), at = new Map(keys.map((k, i) => [k, i]));
  await pool(reads, 6, async (read, i) => {
    for (const u of read.uses) u.licence ||= parts.get(id(u)).licence;
    const findings = judge(repos[i], read, read.uses, ask && await download(repos[i], ask.get));
    for (const f of findings) { const yes = accepted.find((a) => a.repo === out[i].repo && a.why === f.why && (!a.parts || f.parts.every((p) => a.parts.includes(p)))); if (yes) f.accepted = { nl: yes.nl, en: yes.en }; }
    Object.assign(out[i], { uses: read.uses.map((u) => [at.get(id(u)), u.use, u.direct ? 1 : 0, u.file]), named: read.named, findings });
  });
  return { result: { format: 1, at: now.toISOString(), parts: keys.map((k) => ({ ...parts.get(k), kind: kind(parts.get(k).licence) })), repos: out.sort((a, b) => a.repo.localeCompare(b.repo)) }, missing };
}

module.exports = { scan, fromFolder, publicOnly, judge };

if (require.main === module) (async () => {
  const { parseArgs } = require('node:util');
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { owner: { type: 'string' }, out: { type: 'string' }, previous: { type: 'string' }, offline: { type: 'boolean' } } });
  if (!o.owner === !positionals.length) throw new Error('Usage: node scan.js --owner <GitHub account>   or   node scan.js <folder> [folder...]\nOptions: --out results.json  --previous old.json  --offline');
  let previous = null;
  if (o.previous) try { previous = JSON.parse(fs.readFileSync(o.previous, 'utf8')); } catch { console.error('No earlier results; every licence is looked up.'); }
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dependency-overview-'));
  try {
    const repos = o.owner ? await fromGitHub(o.owner, temp) : positionals.map((d) => fromFolder(d));
    const { result, missing } = await scan(repos, { previous, accepted: JSON.parse(fs.readFileSync(path.join(__dirname, 'accepted.json'), 'utf8')), ...(o.offline && { ask: null }) });
    if (o.out) fs.writeFileSync(o.out, JSON.stringify(result));
    for (const r of result.repos) for (const f of r.findings) console.log(`${(f.accepted ? 'ok' : f.level).padEnd(6)} ${r.repo}: ${f.why} ${f.eco || ''} ${f.parts.slice(0, 6).join(', ')}${f.parts.length > 6 ? ` and ${f.parts.length - 6} more` : ''}${f.file ? `  (${f.file}${f.line ? `:${f.line}` : ''})` : ''}`);
    if (missing.length) console.error(`No answer for ${missing.length} packages: ${missing.slice(0, 10).join(', ')}`);
    console.log(`${result.repos.length} repositories, ${result.parts.length} parts from others`);
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
})().catch((e) => { console.error(e.message); process.exitCode = 2; });
