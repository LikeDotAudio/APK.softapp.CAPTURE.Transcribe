// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
// THE ONE TABLE (ROAD-3494): the tag index registers as APKTable
// 'transcribe-tags', drawn by tag-table.mjs from sampleResult()'s tags.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { loadApkTable, rowsOf } = require('./apk-table-shim.cjs');
const APP = new URL('..', import.meta.url).pathname;

test('the tag index is APKTable transcribe-tags; a chip seeks the player', async () => {
  const { window, document } = loadApkTable(APP + 'vendor/apk-table/apk-table.js');
  globalThis.APKTable = window.APKTable;
  globalThis.document = document;
  const { tagTable } = await import('../tag-table.mjs');
  const seeks = [];
  const tags = [{ tag: 'EPP01', occurrences: [{ timestamp: 3.5, timestampLabel: '00:03' }, { timestamp: 9, timestampLabel: '00:09' }] },
    { tag: '<ADC02>', occurrences: [{ timestamp: null, timestampLabel: '—' }] }];
  const t = tagTable(document.createElement('div'), tags, (s) => seeks.push(s));
  assert.equal(window.APKTable.get('transcribe-tags'), t);
  assert.deepEqual(rowsOf(t), [['EPP01', '2', '00:0300:09'], ['<ADC02>', '1', '—']]);
  t.el.querySelector('tbody').children[0].children[2].children[0].children[1].click();
  assert.deepEqual(seeks, [9]);
  delete globalThis.APKTable; delete globalThis.document;
});

test('index.html loads the vendored table and draws no <table> itself', () => {
  const html = fs.readFileSync(APP + 'index.html', 'utf8');
  // The page's own script lives in js/ (ROAD-3765); it draws no table either.
  const page = html + [...html.matchAll(/<script[^>]* src="(js\/[^"]+)"/g)].map((m) => fs.readFileSync(APP + m[1], 'utf8')).join('\n');
  assert.match(html, /vendor\/apk-table\/apk-table\.js/);
  assert.doesNotMatch(page, /<table|createElement\(['"]table/);
});
