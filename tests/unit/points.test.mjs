import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyFilter, filterPoints, tierReason } from '../../js/core/points.js';
import { pickNearest } from '../../js/core/pick.js';
import { checkPoints, loadPointData } from '../../scripts/check-points.mjs';

const data = loadPointData();

test('361 穴の数・必須の項目・要穴・出典・字のそろえ方に、問題が無い', () => {
  assert.deepEqual(checkPoints(data).problems, []);
});

test('点検のスクリプトは、ツボのデータの間違いを見つける', () => {
  const broken = change => { const d = structuredClone(data); change(d, c => d.acupoints.find(p => p.code === c)); return checkPoints(d).problems.join('\n'); };
  assert.match(broken(d => { d.acupoints.pop(); }), /無いツボ: CV24/);
  assert.match(broken((d, p) => { p('LU5').groups = []; }), /五兪穴: 59 穴[\s\S]*LU: 合穴が 1 つでない/);
  assert.match(broken((d, p) => { p('ST36').sources = ['x']; }), /ST36: 出典 x が無い/);
  assert.match(broken((d, p) => { p('ST36').kana = '足三里'; }), /ST36: よみがな/);
  assert.match(broken((d, p) => { p('CV4').pos[0] = 0.2; }), /CV4: 正中線/);
  assert.match(broken((d, p) => { p('LU7').desc += '列缺。'; }), /「列缺」は「列欠」/);
  assert.match(broken((d, p) => { p('BL23').desc += '腰痛の特効穴。'; }), /言い切る/);
});

test('番号・名前・よみがなが当たったツボを、説明に出てくるだけのツボより先に出す', () => {
  const meridianById = new Map(Object.keys(Object.groupBy(data.acupoints, p => p.meridian)).map(m => [m, { name: '', short: '' }]));
  const find = search => filterPoints(data.acupoints, { ...emptyFilter(), search }, { meridianById, favorites: new Set() }).map(p => p.code);
  assert.equal(find('腎兪')[0], 'BL23');
  assert.ok(find('腎兪').length > 1);
  assert.equal(find('li1')[0], 'LI1');
  assert.deepEqual(find('三里').slice(0, 2), ['LI10', 'ST36']);
  assert.equal(find('じんゆ')[0], 'BL23');
  assert.deepEqual(find(''), data.acupoints.map(p => p.code));
});

test('要穴で絞ると、オフの分け方のツボも出る。症状で絞ると出ない', () => {
  const meridianById = new Map(data.acupoints.map(p => [p.meridian, { name: '', short: '' }]));
  const find = change => filterPoints(data.acupoints, { ...emptyFilter(), ...change }, { meridianById, favorites: new Set(), tiers: new Set(['practical']) });
  assert.equal(find({ groups: new Set(['郄穴']) }).length, 16);
  assert.ok(find({ effects: new Set(['腰痛']) }).every(p => p.practical));
});

test('どのツボにも、その分け方に入る理由が言える', () => {
  const by = c => tierReason(data.acupoints.find(p => p.code === c));
  assert.match(by('ST36'), /よく使われている。要穴/);
  assert.match(by('GV26'), /教育で重視/);
  assert.match(tierReason(data.acupoints.find(p => !p.practical && !p.study)), /国家試験の範囲には入る/);
});

test('3D で押した印: 手前を優先し、同じくらいの奥行きなら近い方を選ぶ', () => {
  const ray = { origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 1 } };
  const pick = (...spots) => pickNearest(ray, spots.map(([code, z, x]) => ({ code, at: { x, y: 0, z } })), () => 0.03)?.code ?? null;
  assert.equal(pick(['裏', 3.3, 0], ['表', 3, 0.015]), '表');
  assert.equal(pick(['左', 3, 0.02], ['右', 3.05, 0.005]), '右');
  assert.equal(pick(['後ろ', -1, 0]), null);
  assert.equal(pick(['離れた', 3, 0.05]), null);
});
