// node --test    (only invented data)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
for (const f of ['kit-text', 'kit', 'example', 'text']) require(`./${f}.js`);
const read = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');

const { kind, identify, normal, needsNotice, wholeProgram } = require('./licences.js');
const { parseToml } = require('./toml.js');
const { fontNames } = require('./fontname.js');
const { readRepo } = require('./read.js');
const { registry } = require('./registry.js');
const { scan, publicOnly } = require('./scan.js');

const repo = (name, files) => ({ owner: 'me', name, branch: 'main', files: Object.keys(files), read: async (f) => String(files[f]), bytes: async (f) => Buffer.from(files[f]) });
const list = async (files) => (await readRepo(repo('a', files))).found.map((u) => `${u.eco} ${u.name} ${u.version} ${u.use}${u.direct ? '' : ' indirect'}`).sort();
const MIT = 'MIT License\n\nCopyright (c) 2026 Wren\n\nPermission is hereby granted, free of charge, to any person ... The above copyright notice and this permission notice shall be included';
const OFL = 'Copyright 2026 The Heron Sans Project Authors\n\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.\n-----\nSIL OPEN FONT LICENSE Version 1.1 - 26 February 2007\nPERMISSION & CONDITIONS';

test('kinds: with OR the easiest counts, with AND the strictest', () => {
  for (const [l, want] of [['MIT', 'free'], ['MIT/Apache-2.0', 'free'], ['GPL-3.0-only OR MIT', 'free'], ['(MIT OR Apache-2.0) AND Unicode-3.0', 'free'], ['MIT AND MPL-2.0', 'share'], ['LGPL-2.1+', 'share'], ['Apache-2.0 WITH LLVM-exception', 'free'],
    ['CC-BY-4.0', 'free'], ['CC-BY-SA-4.0', 'share'], ['CC-BY-NC-4.0', 'limited'], ['CC-BY-NC-SA-4.0', 'limited'], ['CC-BY-ND-4.0', 'limited'], ['UNLICENSED', 'limited'], ['SEE LICENSE IN x.txt', 'unknown'], ['Something else', 'unknown'], [null, 'unknown'], ['', 'unknown'], ['(MIT', 'free'], ['MIT)', 'unknown']]) assert.equal(kind(l), want, l);
  assert.ok(wholeProgram('GPL-3.0') && wholeProgram('MIT AND AGPL-3.0-only') && !wholeProgram('GPL-2.0 OR MIT') && !wholeProgram('LGPL-3.0') && !wholeProgram('GPL-2.0 WITH Classpath-exception-2.0'));
  assert.ok(needsNotice('MIT') && needsNotice('MIT AND CC0-1.0') && !needsNotice('MIT OR Unlicense') && !needsNotice('CC0-1.0') && !needsNotice(null));
});

test('licence texts and other ways to write a name', () => {
  for (const [text, want] of [[MIT, 'MIT'], [OFL, 'OFL-1.1'], ['Apache License\n  Version 2.0, January 2004', 'Apache-2.0'], ['GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007 ... GNU Affero General Public License', 'GPL-3.0'], ['GNU LESSER GENERAL PUBLIC LICENSE\n Version 2.1, February 1999', 'LGPL-2.1'],
    ['Redistribution and use in source and binary forms ... Neither the name of the copyright holder', 'BSD-3-Clause'], ['Redistribution and use in source and binary forms', 'BSD-2-Clause'], ['Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice', 'ISC'],
    ['Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International', 'CC-BY-NC-ND-4.0'], ['Attribution-ShareAlike 3.0 Unported', 'CC-BY-SA-3.0'], ['/* SPDX-License-Identifier: MIT OR Apache-2.0 */', 'MIT OR Apache-2.0'], ['Ask Wren first.', null]]) assert.equal(identify(text), want);
  for (const [name, want] of [['The Apache Software License, Version 2.0', 'Apache-2.0'], ['Apache 2.0', 'Apache-2.0'], ['MIT License', 'MIT'], ['Eclipse Public License v2.0', 'EPL-2.0'], ['Eclipse Public License 1.0', 'EPL-1.0'], ['BSD License', 'BSD-3-Clause'], ['Wren Licence', 'Wren Licence'], ['', null]]) assert.equal(normal(name), want, name);
});

test('TOML', () => {
  assert.deepEqual(parseToml('# c\na = "x\\n\\u0041" # d\n[p."q r".s]\nn = [1, 2.5,\n  true, # z\n]\nt = { v = "1", w.x = \'\\\' }\n[[l]]\nk = 1\n[l.sub]\nm = """\ntwo\nlines"""\n[[l]]\nk = 2\n'),
    { a: 'x\nA', p: { 'q r': { s: { n: [1, 2.5, true], t: { v: '1', w: { x: '\\' } } } } }, l: [{ k: 1, sub: { m: 'two\nlines' } }, { k: 2 }] });
  assert.throws(() => parseToml('a = 1\nb ='), /line 2/);
  assert.equal(parseToml('[__proto__]\nx = 1').x, undefined);
  assert.equal({}.x, undefined);
});

test('npm: lock file, workspaces, nested versions and a package.json without a lock', async () => {
  const lock = { packages: { '': { dependencies: { a: '^1' }, devDependencies: { t: '2' } }, 'node_modules/a': { version: '1.2.0', license: 'MIT' }, 'node_modules/b': { version: '3.0.0' }, 'node_modules/a/node_modules/b': { version: '2.0.0' }, 'node_modules/t': { version: '2.0.0', dev: true }, web: { name: 'web', dependencies: { w: '1' } }, 'node_modules/web': { link: true, resolved: 'web' }, 'node_modules/@s/w': { version: '9.0.0', name: '@s/w' }, 'node_modules/w': { version: '1.0.0' } } };
  assert.deepEqual(await list({ 'package.json': '{"dependencies":{"a":"^1"}}', 'package-lock.json': JSON.stringify(lock), 'web/package.json': '{"dependencies":{"w":"1"}}', 'other/package.json': '{"dependencies":{"o":"^4.0.0","own":"file:../x"},"devDependencies":{"p":"*"}}', 'node_modules/z/package.json': '{"dependencies":{"no":"1"}}' }),
    ['npm @s/w 9.0.0 ships indirect', 'npm a 1.2.0 ships', 'npm b 2.0.0 ships indirect', 'npm b 3.0.0 ships indirect', 'npm o 4.0.0 ships', 'npm p null build', 'npm t 2.0.0 build', 'npm w 1.0.0 ships']);
});

test('Rust: what only the build uses is kept apart', async () => {
  const src = 'source = "registry+x"\n', p = (n, v, s, d = []) => `[[package]]\nname = "${n}"\nversion = "${v}"\n${s}dependencies = ${JSON.stringify(d)}\n`;
  assert.deepEqual(await list({ 'src/Cargo.toml': '[package]\nname = "app"\n[dependencies]\nreal = "1"\n[build-dependencies]\ntool = "1"\n[target.\'cfg(windows)\'.dependencies]\nwin = "1"', 'src/Cargo.lock': p('app', '0.1.0', '', ['real', 'tool', 'win']) + p('real', '1.0.0', src, ['deep 2.0.0']) + p('tool', '1.0.0', src, ['deep 1.0.0']) + p('win', '1.0.0', src) + p('deep', '1.0.0', src) + p('deep', '2.0.0', src) }),
    ['cargo deep 1.0.0 build indirect', 'cargo deep 2.0.0 ships indirect', 'cargo real 1.0.0 ships', 'cargo tool 1.0.0 build', 'cargo win 1.0.0 ships']);
});

test('Gradle: catalogue, variables, platforms and plugins', async () => {
  assert.deepEqual(await list({ 'gradle/libs.versions.toml': '[versions]\nk = "2.0"\n[libraries]\nmoss-core = { module = "org.x:moss", version.ref = "k" }\n[plugins]\nfern = { id = "org.fern", version.ref = "k" }', 'gradle.properties': 'reed_version=3.1', 'app/build.gradle.kts': 'plugins { alias(libs.plugins.fern)\n id("org.y") version "7" }\ndependencies {\n implementation(libs.moss.core)\n implementation(platform("org.x:bom:1"))\n // implementation("org.x:no:1")\n testImplementation("org.x:test:4")\n implementation "org.x:reed:${project.reed_version}"\n implementation("org.x:bare")\n implementation(project(":core"))\n}' }),
    ['gradle org.fern 2.0 build', 'gradle org.y 7 build', 'maven org.x:bare null ships', 'maven org.x:bom 1 build', 'maven org.x:moss 2.0 ships', 'maven org.x:reed 3.1 ships', 'maven org.x:test 4 build']);
});

test('Python, Actions and other websites', async () => {
  assert.deepEqual(await list({ 'pyproject.toml': '[project]\ndependencies = ["Num_Py>=2"]\n[dependency-groups]\ndev = ["pytest==8.1"]', 'requirements-dev.txt': '# x\n-r y.txt\nflask[async]==3.0', '.github/workflows/t.yml': 'steps:\n - uses: x/y/sub@v4 # z\n - uses: ./local\n # - uses: no/no@v1\n - run: pip install scipy==1.2 numba && npx -y tool@1.2.3 run',
    'index.html': '<script src="https://cdn.jsdelivr.net/npm/@s/map@2.1.0/x.js"></script><link href="https://fonts.googleapis.com/css2?family=Heron+Sans:wght@400" rel="stylesheet"><a href="https://example.org/">x</a>', 'README.md': '<script src="https://unpkg.com/no@1"></script>' }),
    ['action x/y v4 build', 'npm @s/map 2.1.0 page', 'npm tool 1.2.3 build', 'pypi flask 3.0 build', 'pypi num-py null build', 'pypi numba null build', 'pypi pytest 8.1 build', 'pypi scipy 1.2 build', 'web Heron Sans null page']);
});

// A font with nothing but names in it, as .ttf and as .woff2.
function font(names, two) {
  const raw = names.map(([, s]) => Buffer.from(s, 'utf16le').swap16()), head = Buffer.alloc(6 + names.length * 12);
  head.writeUInt16BE(names.length, 2); head.writeUInt16BE(head.length, 4);
  names.forEach(([id], i) => [3, 1, 1033, id, raw[i].length, raw.slice(0, i).reduce((n, b) => n + b.length, 0)].forEach((v, k) => head.writeUInt16BE(v, 6 + i * 12 + k * 2)));
  const table = Buffer.concat([head, ...raw]);
  if (!two) { const h = Buffer.alloc(28); h.writeUInt32BE(0x10000, 0); h.writeUInt16BE(1, 4); h.write('name', 12); h.writeUInt32BE(28, 20); h.writeUInt32BE(table.length, 24); return Buffer.concat([h, table]); }
  const size = (n) => (n < 128 ? [n] : [128 | n >> 7, n & 127]), packed = zlib.brotliCompressSync(Buffer.concat([Buffer.alloc(9), table])), h = Buffer.alloc(48);
  h.write('wOF2'); h.writeUInt32BE(0x10000, 4); h.writeUInt16BE(2, 12); h.writeUInt32BE(packed.length, 20);
  return Buffer.concat([h, Buffer.from([10, ...size(300), ...size(9), 5, ...size(table.length)]), packed]); // glyf, stored in another form, comes first
}

test('fonts tell their own name, and copies are linked to their licence text', async () => {
  const names = [[0, 'Copyright 2026 Heron'], [1, 'Heron Sans SemiBold'], [5, 'Version 2.100']];
  for (const two of [false, true]) assert.deepEqual(fontNames(font(names, two)), { copyright: 'Copyright 2026 Heron', family: 'Heron Sans SemiBold', version: 'Version 2.100' });
  assert.deepEqual(fontNames(Buffer.from('nothing')), {});
  const { found, own } = await readRepo(repo('a', { LICENSE: MIT, 'f/heron.woff2': font(names, true), 'f/OFL.txt': OFL, 'vendor/reed/reed.min.js': '/*! reed v1.4.2 */', 'vendor/reed/LICENSE': MIT, 'vendor/moss.js': '/* Moss 3.0.1, MIT License */', 'data/LICENSE-tides.txt': 'Creative Commons Attribution 4.0 International' }));
  assert.equal(own, 'MIT');
  assert.deepEqual(found.map((u) => [u.eco, u.name, u.version, u.licence, u.text]), [['file', 'Heron Sans', '2.100', 'OFL-1.1', 'f/OFL.txt'], ['file', 'reed', '1.4.2', 'MIT', 'vendor/reed/LICENSE'], ['file', 'moss', '3.0.1', 'MIT', null], ['text', 'tides', null, 'CC-BY-4.0', 'data/LICENSE-tides.txt']]);
});

const answers = { npm: async (n) => ({ a: 'MIT', gnu: 'GPL-3.0-only' })[n] || null, get: async (url) => (/latest\.json$/.test(url) ? '{"version":"1.0.0"}' : '<html>no licences</html>') };
const whys = (r) => r.findings.map((f) => `${f.level} ${f.why} ${f.parts.join(',')}`);

test('findings: what is missing, and what was accepted', async () => {
  const f = { 'heron.woff2': font([[0, 'Copyright 2026 Heron'], [1, 'Heron Sans']], true), 'heron-LICENSE.txt': OFL, 'vendor/moss.js': '/* Moss 3.0.1, MIT License */', 'package.json': '{"dependencies":{"a":"1.0.0","gnu":"1.0.0","odd":"1.0.0"}}', 'data.md': 'Tides: CC BY-NC 4.0. Moon: CC BY 4.0.' };
  const { result } = await scan([repo('x', f)], { ask: answers, accepted: [{ repo: 'x', why: 'data', nl: 'mag', en: 'fine' }] }), [x] = result.repos;
  assert.deepEqual(whys(x), ['fix whole gnu', 'fix noText moss', 'fix download Heron Sans', 'check unknown odd', 'check notices a,gnu', 'check data CC-BY-NC']);
  assert.deepEqual(x.findings.at(-1).accepted, { nl: 'mag', en: 'fine' });
  assert.deepEqual(x.named.map((n) => [n.licence, n.count, n.line]), [['CC-BY-NC', 1, 1], ['CC-BY', 1, 1]]);
  const good = await scan([repo('x', { ...f, 'package.json': '{}', 'data.md': '', 'vendor/moss-LICENSE': MIT })], { ask: { ...answers, get: async (url) => (/latest/.test(url) ? '{"version":"1.0.0"}' : `${OFL} ${MIT}`) } });
  assert.deepEqual(whys(good.result.repos[0]), []);
});

test('an answer is asked once and reused the next time; a failure is asked again', async () => {
  let n = 0;
  const ask = { ...answers, npm: async (name) => { n++; if (name === 'bad') throw new Error('busy'); return 'MIT'; } }, r = [repo('x', { 'package.json': '{"dependencies":{"a":"1.0.0","bad":"1.0.0"}}' }), repo('y', { 'package.json': '{"dependencies":{"a":"1.0.0"}}' })];
  const first = await scan(r, { ask });
  assert.deepEqual([n, first.missing], [2, ['bad']]);
  await scan(r, { ask, previous: first.result });
  assert.equal(n, 3);
});

test('a broken file is reported and does not stop the scan', async () => {
  const { result } = await scan([repo('x', { 'package.json': '{oops', 'requirements.txt': 'numba' })], { ask: null });
  assert.equal(result.repos[0].findings[0].why, 'unread');
  assert.equal(result.parts.length, 1);
});

test('private repositories and forks stay out of the public list', () => {
  assert.deepEqual(publicOnly([{ name: 'a', private: false }, { name: 'b', private: true }, { name: 'c' }, { name: 'd', private: false, fork: true }]).map((r) => r.name), ['a']);
});

test('registries: parents in Maven, plugins, old npm forms and Python', async () => {
  const site = { 'https://repo1.maven.org/maven2/org/x/a/1/a-1.pom': '<project><!-- <licenses/> --><parent><groupId>org.x</groupId><artifactId>p</artifactId><version>2</version></parent></project>', 'https://repo1.maven.org/maven2/org/x/p/2/p-2.pom': '<licenses><license><name>The Apache License, Version 2.0</name></license></licenses>',
    'https://plugins.gradle.org/m2/org/y/org.y.gradle.plugin/7/org.y.gradle.plugin-7.pom': '<dependencies><dependency><groupId>org.x</groupId><artifactId>a</artifactId><version>1</version></dependency></dependencies>', 'https://registry.npmjs.org/@s%2Fold/1.0.0': '{"licenses":[{"type":"MIT"},{"type":"Apache-2.0"}]}', 'https://registry.npmjs.org/bare/latest': '{"repository":{"url":"git+https://github.com/x/y.git"}}', 'https://raw.githubusercontent.com/x/y/HEAD/LICENSE': MIT, 'https://pypi.org/pypi/flask/json': '{"info":{"license":"","classifiers":["License :: OSI Approved :: BSD License"]}}', 'https://raw.githubusercontent.com/x/y/v4/LICENSE': MIT };
  const ask = registry(async (u) => new Response(site[u] ?? null, { status: site[u] ? 200 : 404 }), async () => {});
  assert.deepEqual([await ask.maven('org.x:a', '1'), await ask.gradle('org.y', '7'), await ask.npm('@s/old', '1.0.0'), await ask.npm('bare', '4'), await ask.pypi('flask', null), await ask.action('x/y', 'v4'), await ask.cargo('none', '1.0.0')], ['Apache-2.0', 'Apache-2.0', 'MIT OR Apache-2.0', 'MIT', 'BSD-3-Clause', 'MIT', null]);
});

test('the page has a text for every finding, and the example is complete', () => {
  for (const w of [...read('scan.js').matchAll(/(?:'(?:fix|check)', |why: )'(\w+)'/g)].map((m) => m[1])) assert.ok(TEXT.en[`w_${w}`] && TEXT.en[`a_${w}`], w);
  for (const p of Example.parts) assert.ok(kind(p.licence) === p.kind && TEXT.en[`e_${p.eco}`], p.name);
  for (const r of Example.repos) for (const [i, use] of r.uses) assert.ok(Example.parts[i] && TEXT.en[`u_${use}`], r.repo);
});

// ---------- the same in every tool: keep these ----------

test('tables: separators, quotes and numbers', () => {
  assert.deepEqual(Kit.parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"']]);
  assert.deepEqual(Kit.parseCsv('a,b\n1,\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(['12,4', '1.234,5', '1,234.5', '1.234.567', '-0.5', '1e-3', 'A1', '', '1,2,3'].map(Kit.number), [12.4, 1234.5, 1234.5, 1234567, -0.5, 0.001, null, null, null]);
  assert.equal(Kit.toCsv([['a;b', 1.5, '=1+1', '-3', null]], 'nl'), `\uFEFF"a;b";1,5;'=1+1;-3;\r\n`);
  assert.ok(Kit.isNewer('1.10.0', '1.9.3') && !Kit.isNewer('1.0.0', '1.0.0') && !Kit.isNewer('0.9.9', '1.0.0'));
});

test('Dutch and English have the same texts, and every text that is used exists', () => {
  const gaps = (s) => [...JSON.stringify(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const T of [TEXT, KIT_TEXT]) {
    assert.deepEqual(Object.keys(T.nl).sort(), Object.keys(T.en).sort());
    for (const k of Object.keys(T.nl)) {
      assert.deepEqual(gaps(T.nl[k]), gaps(T.en[k]), k);
      assert.equal(Array.isArray(T.nl[k]) && T.nl[k].length, Array.isArray(T.en[k]) && T.en[k].length, k);
    }
  }
  const source = read('index.html') + read('app.js') + read('kit.js');
  for (const [, k] of source.matchAll(/(?:data-t="|\bt\(')(\w+)["']/g)) if (!k.endsWith('_')) assert.ok(k in TEXT.nl || k in KIT_TEXT.nl, k);
});

test('every element that the code asks for is on the page', () => {
  const html = read('index.html');
  for (const [, id] of (read('app.js') + read('kit.js')).matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});

test('the build is one file that loads nothing from elsewhere', () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const html = read(`dist/${TOOL.file}`);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href="(?!data:)|@import/);
});
