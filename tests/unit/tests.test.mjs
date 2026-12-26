import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TestLibrary } from '../../js/core/tests.js';
import { checkTests, loadTests } from '../../scripts/check-tests.mjs';
import { loadContext, loadSymptoms } from '../../scripts/check-symptoms.mjs';

const context = loadContext(), data = loadTests(), symptoms = loadSymptoms();

test('検査の一覧のデータに、項目・動き・出典の欠けが無い', () => {
  assert.deepEqual(checkTests(data, symptoms, context).problems, []);
});

test('点検のスクリプトは、データの間違いを見つける', () => {
  const broken = change => { const d = structuredClone(data); change(d.files[0]); return checkTests(d, symptoms, context).problems.join('\n'); };
  assert.match(broken(f => { f.tests[0].animation = 'x'; }), /動きが無い/);
  assert.match(broken(f => { f.tests[0].steps.push('増やした手順'); }), /の動きが無い/);
  assert.match(broken(f => { f.tests[0].limits = ''; }), /limits が無い/);
  assert.match(broken(f => { f.tests[0].sources.push('x'); }), /出典 x が無い/);
  assert.match(broken(f => { f.tests[0].explain.sources = ['x']; }), /出典 x が無い/);
  assert.match(broken(f => { f.sources[0].url = ''; }), /題名・URL・確かめ方のどれかが無い/);
  assert.match(broken(f => { f.sources[0].title = ''; }), /題名・URL・確かめ方のどれかが無い/);
  assert.match(broken(f => { f.redflags = []; }), /受診をすすめるサインが無い/);
  assert.match(broken(f => { f.tests[0].region = 'x'; }), /部位 x が無い/);
  assert.match(broken(f => { f.tests[0].explain.positive.limits = []; }), /なぜ分かるか/);
  assert.match(broken(f => { f.tests[1].id = f.tests[0].id; }), /ID が重なっている/);
  assert.match(broken(f => { f.tests[0].positive = '陽性なら神経根症と確定する。'; }), /決めつける言い方/);
});

test('検査は部位の順に並び、症状の流れにある検査も一緒に選べる', () => {
  const lib = new TestLibrary(data.index, data.files, symptoms);
  const order = lib.tests.map(t => data.index.regions.findIndex(r => r.id === t.region));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.equal(lib.byId.get('slr').symptom.name, '腰が痛い');
  assert.ok(lib.in('neck').every(t => t.region === 'neck'));
  assert.equal(lib.beside(lib.tests[0].id).before, null);
  assert.equal(lib.beside(lib.tests[0].id).after, lib.tests[1]);
  assert.ok(lib.flagsFor('neck').some(f => f.id === 'cord'));
});
