'use strict';
// What a licence is called and what kind it is. Names follow the SPDX list: https://spdx.org/licenses/
//   free     do what you like; at most keep the notice
//   share    the source of (changed) parts stays under the same licence
//   limited  not for every use, such as non-commercial only or no changes
//   unknown  no licence found, or one this file does not know
const FREE = /^(MIT|MIT-0|ISC|0BSD|BSD-[1234]-Clause.*|BSD|Apache-(1\.1|2\.0)|Zlib|zlib-acknowledgement|libpng.*|Unlicense|WTFPL|CC0-1\.0|CC-BY-\d\.\d.*|OFL-1\.[01].*|BSL-1\.0|Unicode-(3\.0|DFS-\d+)|Python-2\.0(\.1)?|PSF-2\.0|BlueOak-1\.0\.0|Artistic-2\.0|HPND.*|MIT-CMU|NCSA|X11|curl|CDLA-Permissive-[\d.]+|Public-Domain|FTL|AFL-[\d.]+|PostgreSQL|bzip2-1\.0\.6|IJG|OpenSSL|MulanPSL-2\.0|MS-PL)$/i;
const SHARE = /^((A|L)?GPL-[\d.]+.*|MPL-[\d.]+.*|EPL-[\d.]+|CDDL-[\d.]+|EUPL-[\d.]+|CC-BY-SA-[\d.]+.*|ODbL-1\.0|OSL-[\d.]+|MS-RL)$/i;
const LIMITED = /^(CC-BY-(NC|ND).*|BUSL-.*|SSPL-.*|Elastic-.*|PolyForm-.*|UNLICENSED|Commons-Clause|Android-SDK|ML-Kit-Terms|Minecraft-EULA|JSON|Proprietary)$/i;
const NO_NOTICE = /^(0BSD|MIT-0|Unlicense|WTFPL|CC0-1\.0|Public-Domain|BSL-1\.0)$/i; // may be passed on without a notice
const ORDER = ['free', 'share', 'limited', 'unknown'];
const one = (id) => (FREE.test(id) ? 'free' : SHARE.test(id) ? 'share' : LIMITED.test(id) ? 'limited' : 'unknown');

// Reads "(MIT OR Apache-2.0) AND Unicode-3.0". With OR you may pick, so the easiest one counts; with AND all of them count.
function reduce(expression, value, best, worst) {
  const words = String(expression).replace(/\s*\/\s*/g, ' OR ').match(/[()]|[^\s()]+/g) || [];
  let at = 0;
  const term = () => {
    if (words[at] === '(') { at++; const v = any(); at++; return v; }
    let id = words[at++] || '';
    if (/^with$/i.test(words[at] || '')) { at++; id += ` WITH ${words[at++]}`; }
    return value(id);
  };
  const every = () => { let v = term(); while (/^and$/i.test(words[at] || '')) { at++; v = worst(v, term()); } return v; };
  const any = () => { let v = every(); while (/^or$/i.test(words[at] || '')) { at++; v = best(v, every()); } return v; };
  const v = any();
  return at < words.length ? null : v;
}
function kind(expression) {
  if (!expression) return 'unknown';
  const pick = (f) => (a, b) => ORDER[Math[f](ORDER.indexOf(a), ORDER.indexOf(b))];
  return reduce(expression, (id) => one(id.replace(/ WITH .*/, '').replace(/\+$/, '')), pick('min'), pick('max')) || 'unknown';
}
const needsNotice = (expression) => !!expression && reduce(expression, (id) => !NO_NOTICE.test(id), (a, b) => a && b, (a, b) => a || b) !== false;
// Licences that ask you to publish your whole program under the same licence when you pass it on.
const wholeProgram = (expression) => !!expression && reduce(expression, (id) => /^A?GPL-/i.test(id) && !/ WITH /.test(id), (a, b) => a && b, (a, b) => a || b) === true;

// The name of a licence from its full text. Texts name each other, so the title comes first.
function identify(text) {
  const s = String(text).replace(/[\s*#/>]+/g, ' ').replace(/[“”]/g, '"').trim(), top = s.slice(0, 1500);
  const spdx = /SPDX-License-Identifier: ?([\w.+-]+(?: (?:OR|AND|WITH) [\w.+-]+)*)/.exec(s);
  if (spdx) return spdx[1];
  if (/GNU General Public License v\.2 with the .*exceptions.*embed this font/i.test(top.concat(s.slice(1500, 3000)))) return 'GPL-2.0 WITH Font-exception-2.0'; // Liberation fonts, version 1
  const gnu = /GNU (AFFERO |LESSER |LIBRARY )?GENERAL PUBLIC LICENSE,? (?:as published|Version|v)\s?(\d(?:\.\d)?)?/i.exec(top);
  if (gnu?.[2]) return `${{ a: 'A', l: 'L' }[gnu[1]?.[0].toLowerCase()] || ''}GPL-${gnu[2].includes('.') ? gnu[2] : `${gnu[2]}.0`}`;
  const cc = /(?:Creative Commons )?Attribution((?:[- ]?(?:NonCommercial|NoDerivatives|NoDerivs|ShareAlike))*) (\d\.\d) (?:International|Unported|Generic)/i.exec(top);
  if (cc) return `CC-BY${cc[1].replace(/[- ]?NonCommercial/i, '-NC').replace(/[- ]?NoDeriv\w+/i, '-ND').replace(/[- ]?ShareAlike/i, '-SA')}-${cc[2]}`;
  for (const [id, re, all] of [
    ['OFL-1.1', /SIL OPEN FONT LICENSE Version 1\.1/i, 1], ['OFL-1.1', /licensed under the SIL Open Font License, Version 1\.1/i], ['MPL-2.0', /Mozilla Public License,? (Version |v\. )2\.0/i],
    ['Apache-2.0', /Apache License,? \(?Version 2\.0/i], ['EPL-2.0', /Eclipse Public License -? ?v ?2\.0/i], ['CC0-1.0', /CC0 1\.0 Universal/i], ['Unlicense', /This is free and unencumbered software released into the public domain/i],
    ['BSL-1.0', /Boost Software License - Version 1\.0/i], ['Zlib', /This software is provided '?"?as-is'?"?, without any express or implied warranty\. In no event/i, 1],
    ['BSD-3-Clause', /Redistribution and use in source and binary forms.*(Neither the name|names? of .{0,80}may not be used to endorse)/i, 1], ['BSD-2-Clause', /Redistribution and use in source and binary forms/i, 1],
    ['MIT', /Permission is hereby granted, free of charge.*(above copyright notice and this permission notice|MIT)/i, 1], ['MIT-0', /Permission is hereby granted, free of charge/i, 1],
    ['ISC', /Permission to use, copy, modify, and(?: or)? distribute this software.*provided that the above copyright notice/i, 1], ['0BSD', /Permission to use, copy, modify, and(?: or)? distribute this software/i, 1],
    ['MIT', /@license:? MIT\b|\bMIT[ -]licen[cs]e|licen[cs]e[:d]? (?:under )?(?:the )?MIT\b|Licentie: MIT/i]]) if (re.test(all ? s : top)) return id;
  return null;
}

// Names people write instead of the SPDX name, as in Maven and PyPI.
const ALIAS = [
  [/^(the )?(apache( software)?( license)?|asl)[\s,-]*(version |v)?\.?2(\.0)?( license)?$|^apache license 2\.0$|^apache(-| )2(\.0)?$|^the apache (software )?license, version 2\.0$/i, 'Apache-2.0'],
  [/^(the )?mit( license)?( \(mit\))?$|^expat/i, 'MIT'], [/^(new|modified|the new|revised|3-clause|the 3-clause)? ?bsd( license| 3-clause.*|-3.*)?$|^the bsd 3-clause license$/i, 'BSD-3-Clause'], [/^(simplified bsd|bsd 2-clause|the bsd 2).*/i, 'BSD-2-Clause'],
  [/^(the )?eclipse public license[\s,-]*(v|version)?\.? ?1\.0$|^epl[ -]1\.0$/i, 'EPL-1.0'], [/^(the )?eclipse public license[\s,-]*(v|version)?\.? ?2\.0$|^epl[ -]2\.0$/i, 'EPL-2.0'], [/^eclipse distribution license/i, 'BSD-3-Clause'],
  [/^(mozilla public license|mpl)[\s,-]*(v|version)?\.? ?2\.0.*$/i, 'MPL-2.0'], [/^gnu (lesser|library) general public license.*2\.1.*|^lgpl[ ,-]*v?(ersion )?2\.1.*/i, 'LGPL-2.1'], [/^gnu (lesser|library).*3.*|^lgpl[ -]?v?3.*/i, 'LGPL-3.0'],
  [/^android software development kit license.*/i, 'Android-SDK'], [/^ml kit terms.*/i, 'ML-Kit-Terms'], [/^(python software foundation license|psf.*)$/i, 'PSF-2.0'], [/^isc( license)?( \(iscl\))?$/i, 'ISC'], [/^(the )?unlicense.*/i, 'Unlicense'], [/^public domain.*/i, 'Public-Domain'], [/^cc0.*/i, 'CC0-1.0'], [/^bouncy castle licence$/i, 'MIT'],
];
function normal(name) {
  const s = String(name || '').replace(/\s+/g, ' ').trim();
  return ALIAS.find(([re]) => re.test(s))?.[1] || (s && s.length < 120 ? s : null);
}
module.exports = { kind, identify, normal, needsNotice, wholeProgram, ORDER };
