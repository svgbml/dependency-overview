'use strict';
// Invented results for the example button.
globalThis.Example = {
  format: 1, at: new Date().toISOString(),
  parts: [
    { eco: 'file', name: 'Heron Sans', version: '2.1', licence: 'OFL-1.1', kind: 'free' },
    { eco: 'npm', name: 'tide-tables', version: '4.0.2', licence: 'MIT', kind: 'free' },
    { eco: 'npm', name: 'tide-tables', version: '3.8.0', licence: 'MIT', kind: 'free' },
    { eco: 'npm', name: 'moonphase', version: '1.3.0', licence: 'MPL-2.0', kind: 'share' },
    { eco: 'npm', name: 'leftover-math', version: '0.2.1', licence: null, kind: 'unknown' },
    { eco: 'action', name: 'example/setup-boat', version: 'v2', licence: 'MIT', kind: 'free' },
    { eco: 'cargo', name: 'barnacle', version: '0.9.1', licence: 'MIT OR Apache-2.0', kind: 'free' },
    { eco: 'maven', name: 'org.example:shoreline', version: '5.1', licence: 'CC-BY-NC-4.0', kind: 'limited' },
  ],
  repos: [
    { repo: 'tide-clock', owner: 'example', branch: 'main', own: 'MIT', uses: [[0, 'ships', 1, 'heron.woff2'], [1, 'ships', 1, 'package-lock.json'], [4, 'ships', 0, 'package-lock.json'], [5, 'build', 1, '.github/workflows/test.yml']], named: [],
      findings: [{ level: 'fix', why: 'download', parts: ['Heron Sans'] }, { level: 'check', why: 'unknown', parts: ['leftover-math'] }] },
    { repo: 'moss-atlas', owner: 'example', branch: 'main', own: null, uses: [[2, 'ships', 1, 'package-lock.json'], [3, 'page', 1, 'index.html'], [5, 'build', 1, '.github/workflows/test.yml']], named: [{ licence: 'CC-BY-SA', count: 14, file: 'pictures.md', line: 3, files: 2 }],
      findings: [{ level: 'check', why: 'page', parts: ['moonphase'], file: 'index.html' }] },
    { repo: 'harbour-app', owner: 'example', branch: 'main', own: null, uses: [[6, 'ships', 1, 'Cargo.lock'], [7, 'ships', 1, 'build.gradle']], named: [],
      findings: [{ level: 'check', why: 'limited', parts: ['org.example:shoreline'], accepted: { nl: 'Deze app is gratis en niet-commercieel.', en: 'This app is free and non-commercial.' } }] },
    { repo: 'empty-notebook', owner: 'example', branch: 'main', own: null, uses: [], named: [], findings: [] },
  ],
};
