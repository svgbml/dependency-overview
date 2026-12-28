'use strict';
// The screen. scan.js makes the results; this page only shows them.
const KINDS = ['free', 'share', 'limited', 'unknown'], USES = ['ships', 'page', 'build'], WHYS = ['whole', 'noText', 'download', 'limited', 'unknown', 'notices', 'data', 'page', 'unread'];
let result = null, message = ['loading'], view = 'todo', kindOf = '';

const valid = (r) => r?.format === 1 && Array.isArray(r.parts) && Array.isArray(r.repos) && !Number.isNaN(Date.parse(r.at)) && r.repos.every((x) => Array.isArray(x.findings) && Array.isArray(x.named) && Array.isArray(x.uses) && x.uses.every((u) => r.parts[u[0]] && USES.includes(u[1]))) && r.parts.every((p) => typeof p.name === 'string' && KINDS.includes(p.kind));
const many = (key, n) => t(`${key}_${n === 1 ? 1 : 'n'}`, { n: num(n) });
const date = (d) => new Date(d).toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const outside = (href, text) => el('a', { href, target: '_blank', rel: 'noreferrer' }, text);
const github = (r, rest = '') => `https://github.com/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.repo)}${rest}`;
const blob = (r, file, line) => github(r, `/blob/${encodeURIComponent(r.branch)}/${file.split('/').map(encodeURIComponent).join('/')}${line ? `?plain=1#L${line}` : ''}`);
const has = (q, ...texts) => texts.some((s) => String(s || '').toLowerCase().includes(q));
const query = () => $('query').value.trim().toLowerCase();
const licence = (p) => el('span', { className: `lic ${p.kind}` }, p.licence || t('noLicence'));

// The same part in several versions is one row.
function grouped() {
  const rows = new Map(), wide = $('indirect').checked;
  for (const r of result.repos) for (const [i, use, direct, file] of r.uses) {
    if (!direct && !wide) continue;
    const p = result.parts[i], key = `${p.eco} ${p.name} ${p.licence}`;
    const row = rows.get(key) || rows.set(key, { ...p, versions: new Set(), repos: new Map() }).get(key);
    if (p.version) row.versions.add(p.version);
    row.repos.set(r, [...(row.repos.get(r) || []), { use, file, version: p.version, direct }]);
  }
  return [...rows.values()].sort((a, b) => b.repos.size - a.repos.size || a.name.localeCompare(b.name));
}
const visibleParts = () => { const q = query(); return grouped().filter((p) => (!kindOf || p.kind === kindOf) && has(q, p.name, p.licence)); };
const visibleRepos = () => { const q = query(); return result.repos.map((r) => ({ r, uses: r.uses.filter(([i]) => (!kindOf || result.parts[i].kind === kindOf) && (has(q, r.repo) || has(q, result.parts[i].name, result.parts[i].licence))) })).filter(({ r, uses }) => uses.length || (!kindOf && has(q, r.repo))); };

function names(list, limit = 8) {
  if (list.length <= limit + 1) return [list.join(', ')];
  const rest = el('button', { type: 'button', className: 'text' }, t('more', { n: num(list.length - limit) })), box = el('span', {}, `${list.slice(0, limit).join(', ')} `, rest);
  rest.onclick = () => { box.textContent = list.join(', '); box.tabIndex = -1; box.focus(); };
  return [box];
}

function todo() {
  const q = query(), all = result.repos.flatMap((r) => r.findings.map((f) => ({ r, f }))).filter(({ r, f }) => has(q, r.repo, ...f.parts));
  const row = ({ r, f }) => el('li', {}, el('b', {}, outside(github(r), r.repo)), el('div', {}, el('div', {}, ...names(f.parts)), ...(f.file ? [outside(blob(r, f.file, f.line), f.line ? t('line', { file: f.file, n: f.line }) : f.file)] : []), ...(f.accepted ? [el('p', { className: 'dim' }, f.accepted[lang] || '')] : [])));
  const blocks = WHYS.map((why) => [why, all.filter(({ f }) => f.why === why && !f.accepted)]).filter(([, l]) => l.length).sort((a, b) => (b[1][0].f.level === 'fix') - (a[1][0].f.level === 'fix'))
    .map(([why, l]) => el('section', { className: `why level-${l[0].f.level}` }, el('p', { className: 'level' }, t(l[0].f.level)), el('h3', {}, t(`w_${why}`)), el('p', {}, t(`a_${why}`)), el('ul', {}, ...l.map(row))));
  const done = all.filter(({ f }) => f.accepted);
  if (done.length) blocks.push(el('details', {}, el('summary', {}, `${t('accepted')} (${num(done.length)})`), el('ul', {}, ...done.map(({ r, f }) => { const li = row({ r, f }); li.firstChild.after(el('span', {}, t(`w_${f.why}`))); li.className = 'done'; return li; }))));
  if (!blocks.length && !q) blocks.push(el('p', { className: 'big' }, t('nothing')));
  const none = result.repos.filter((r) => !r.own).length;
  if (none && !q) blocks.push(el('section', { className: 'why note' }, el('h3', {}, t('ownTitle')), el('p', {}, t('ownText', { n: num(none), all: num(result.repos.length) }))));
  return blocks;
}

const parts = () => visibleParts().map((p) => {
  const v = [...p.versions].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return el('details', { className: 'part' }, el('summary', {}, el('span', { className: 'name' }, p.name), licence(p), el('span', { className: 'dim' }, [t(`e_${p.eco}`), ...(v.length ? [t(v.length > 1 ? 'versions' : 'version', { v: v.length > 4 ? `${v[0]} … ${v.at(-1)}` : v.join(', ') })] : []), t('usedIn', { repos: many('repo', p.repos.size) })].join(' · '))),
    el('ul', {}, ...[...p.repos].map(([r, list]) => el('li', {}, el('b', {}, outside(github(r), r.repo)), el('div', {}, ...list.map((u) => el('div', {}, `${t(`u_${u.use}`)}${u.version ? `, ${u.version}` : ''} · `, outside(blob(r, u.file), u.file))))))));
});

// One label per repository, written like the ingredients on a package.
const repos = () => visibleRepos().map(({ r, uses }) => {
  const box = el('article', {}, el('h3', {}, outside(github(r), r.repo)), el('p', { className: 'dim' }, r.own ? t('own', { l: r.own }) : t('ownNone')));
  for (const use of USES) {
    const list = uses.filter((u) => u[1] === use), shown = list.filter((u) => u[2] || $('indirect').checked), hidden = list.length - shown.length;
    if (!list.length) continue;
    const line = el('p', {}, el('b', {}, `${t(`u_${use}`)}: `));
    shown.map(([i]) => result.parts[i]).sort((a, b) => a.name.localeCompare(b.name)).forEach((p, i) => line.append(i ? ', ' : '', el('span', { className: p.kind === 'free' ? '' : 'loud' }, p.name), ' (', licence(p), ')'));
    if (hidden) line.append(shown.length ? ' ' : '', t('indirectN', { n: num(hidden) }));
    line.append('.');
    box.append(line);
  }
  if (r.named.length) { const line = el('p', {}, el('b', {}, `${t('named')}: `)); r.named.forEach((n, i) => line.append(i ? ', ' : '', outside(blob(r, n.file, n.line), t('times', { licence: n.licence, n: num(n.count) })))); line.append('.'); box.append(line); }
  if (!r.uses.length && !r.named.length) box.append(el('p', {}, t('nobody')));
  return box;
});

function renderList() {
  $('tools').dataset.view = view;
  const list = { todo, parts, repos }[view]();
  $('view').className = view;
  $('view').replaceChildren(...list);
  $('none').hidden = list.length > 0;
}
function render() { // called at the start and after a change of language
  $('start').hidden = !!result;
  $('work').hidden = !result;
  $('status').textContent = message ? t(...message) : '';
  $('workflow').href = `https://github.com/svgbml/${TOOL.id}/actions/workflows/scan.yml`;
  if (!result) return;
  const fix = result.repos.filter((r) => r.findings.some((f) => f.level === 'fix' && !f.accepted)).length;
  $('verdict').textContent = t(`v_${Math.min(fix, 2) === 2 ? 'n' : fix}`, { n: num(fix) });
  $('when').textContent = [t('when', { date: date(result.at), repos: many('repo', result.repos.length), parts: many('part', result.parts.length) }), ...(Date.now() - Date.parse(result.at) > 14 * 864e5 ? [t('old')] : [])].join(' ');
  const direct = new Set(result.repos.flatMap((r) => r.uses.filter((u) => u[2]).map((u) => u[0]))), count = (k) => [...direct].filter((i) => result.parts[i].kind === k).length;
  $('facts').replaceChildren(...KINDS.map((k) => {
    const b = el('button', { type: 'button', className: k }, el('span', {}, el('b', {}, t(`k_${k}`)), el('small', {}, t(`kd_${k}`))), el('strong', {}, num(count(k))));
    b.onclick = () => { kindOf = k; view = 'parts'; $('indirect').checked = false; $('query').value = ''; render(); $('list').scrollIntoView({ block: 'start' }); $('tabs').children[1].focus({ preventScroll: true }); };
    return b;
  }));
  $('factsNote').textContent = t('factsNote', { n: num(direct.size) });
  $('tabs').ariaLabel = t('views');
  $('tabs').replaceChildren(...['todo', 'parts', 'repos'].map((v, i) => {
    const b = el('button', { type: 'button' }, t(`tab_${v}`));
    b.setAttribute('aria-pressed', v === view);
    b.onclick = () => { view = v; render(); $('tabs').children[i].focus(); };
    return b;
  }));
  $('kind').replaceChildren(el('option', { value: '' }, t('all')), ...KINDS.map((k) => el('option', { value: k }, t(`k_${k}`))));
  $('kind').value = kindOf;
  renderList();
}

function show(data, note) {
  if (valid(data)) { result = data; message = note; } else message = ['bad', { name: note?.[1]?.name || 'results.json' }];
  render();
}
async function load() {
  message = ['loading'];
  render();
  try {
    const r = await fetch(`${TOOL.connect[0]}results.json`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    if (!result) show(data, null); // a file opened in the meantime stays
  } catch { if (!result) { message = ['failed']; render(); } }
}
$('retry').onclick = load;
$('example').onclick = () => show(Example, ['isExample']);
$('query').oninput = renderList;
$('kind').onchange = () => { kindOf = $('kind').value; renderList(); };
$('indirect').onchange = renderList;
$('save').onclick = () => download(t('outFile'), Kit.toCsv([['c_repo', 'c_name', 'c_version', 'c_licence', 'c_kind', 'c_use', 'c_direct', 'c_eco', 'c_file'].map((k) => t(k)),
  ...visibleRepos().flatMap(({ r, uses }) => uses.filter((u) => u[2] || $('indirect').checked).map(([i, use, direct, file]) => { const p = result.parts[i]; return [r.repo, p.name, p.version || '', p.licence || '', t(`k_${p.kind}`), t(`u_${use}`), t(direct ? 'yes' : 'no'), t(`e_${p.eco}`), file]; }))], lang));
onFiles(async ([file]) => { let data = null; try { data = JSON.parse(await readText(file)); } catch { /* show() says so */ } show(data, ['opened', { name: file.name }]); });
start();
load();
