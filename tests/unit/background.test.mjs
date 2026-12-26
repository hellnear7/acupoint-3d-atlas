import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ASKS, Background } from '../../js/core/background.js';
import { checkBackground, loadBackgroundContext, loadBackgrounds } from '../../scripts/check-background.mjs';

const context = loadBackgroundContext(), [pair] = loadBackgrounds();

test('背景の要因のデータに、欠け・つながりの間違い・言い切る言い方が無い', () => {
  assert.equal(loadBackgrounds().length > 0, true);
  for (const p of loadBackgrounds()) assert.deepEqual(checkBackground(p, context).problems, []);
});

const small = () => new Background({
  sources: [], groups: [{ id: 'g', name: '分け方' }, { id: 'h', name: '別の分け方' }], factors: [{ id: 'b', group: 'h', checks: [] }, { id: 'a', group: 'g', checks: [{ test: 't', read: '読み方' }] }],
  clues: [{ name: '聞いたこと', items: [{ id: '1', factors: ['a'] }, { id: '2', factors: ['a', 'b'] }, { id: '4', factors: ['b'] }] }, { name: '先に確認', items: [{ id: '3', factors: [], refer: { title: '急がない受診', urgency: 'plan' } }, { id: '5', factors: [], refer: { title: '救急', urgency: 'now' } }] }],
}, { id: 's', name: '症状', items: [{ id: 'e', type: 'check', name: 'サイン', ask: '聞く', list: ['熱'], why: '', sources: [], unverified: [] }] }, { sources: new Map(), byId: new Map([['t', { id: 't', name: '検査' }]]) });

test('手がかりから、関わる要因を一覧と同じ順に出す（多い順にはしない）。何も選ばなければ出さない', () => {
  const b = small(), found = b.match(new Set(['1', '2', '4']));
  assert.deepEqual(found.map(f => [f.factor.id, f.clues.length]), [['a', 2], ['b', 2]]);
  assert.deepEqual(b.match(new Set(['2', '4'])).map(f => [f.factor.id, f.clues.length]), [['a', 1], ['b', 2]]);
  assert.deepEqual(b.match(new Set()), []);
  assert.deepEqual(b.match(new Set(['3'])), []);
});

test('先に受診をすすめる手がかりだけを、急ぐ順に取り出す。検査の最初のサインも持つ', () => {
  assert.deepEqual(small().refer(new Set(['1', '3', '5'])).map(c => c.id), ['5', '3']);
  assert.deepEqual(small().flags.map(f => f.signs), [['熱']]);
});

test('並びは分け方の順。検査は一覧にあるものを使い、読み方を添える', () => {
  const b = small();
  assert.deepEqual([b.beside('a').after.id, b.beside('b').before.id, b.beside('a').before, b.beside('b').after], ['b', 'a', null, null]);
  assert.deepEqual(b.checksOf(b.byId.get('a')).map(c => [c.test.name, c.read]), [['検査', '読み方']]);
});

test('点検のスクリプトは、背景の要因のデータの間違いを見つける', () => {
  const broken = change => { const d = structuredClone(pair); change(d[1], d[1].factors[0]); return checkBackground(d, context).problems.join('\n'); };
  assert.match(broken((d, f) => { f.answer.cannot = ''; }), /言えることと言えないこと/);
  assert.match(broken((d, f) => { delete f.strength[ASKS[0][0]]; }), /の答えが無い/);
  assert.match(broken((d, f) => { f.strength.together = { mark: 'yes', text: '多い', sources: [] }; }), /出典が無い/);
  assert.match(broken((d, f) => { f.checks = [{ test: '無い検査', read: 'x' }]; }), /検査 無い検査 が無い/);
  assert.match(broken((d, f) => { f.about = 'この硬さが原因だ。'; }), /言い切る言い方/);
  assert.match(broken((d, f) => { f.about = 'この施術で必ず治る。'; }), /言い切る言い方/);
  assert.match(broken(d => { d.clues[0].items[0].factors = ['x']; }), /要因 x が無い/);
  assert.match(broken(d => { d.clues.find(g => g.items.some(c => c.refer)).items.find(c => c.refer).refer.urgency = 'いつか'; }), /受診の急ぎ方/);
  assert.match(broken((d, f) => { f.care = { needle: [{ text: 'x', points: ['XX1'], sources: [d.sources[0].id] }] }; }), /ツボ XX1/);
  assert.match(broken(d => { d.retest.limits = ''; }), /試して変化を見る/);
  assert.match(broken(d => { d.sources.push({ id: '余り', title: 'x', url: 'https://example.com', kind: '論文', read: '抄録' }); }), /使われていない/);
});

test('受診をすすめる手がかりは、急ぐ順に並ぶ。救急のものは、検査の流れの「すぐ救急」にもある', () => {
  const rank = { now: 0, today: 1, soon: 2, plan: 3 }, order = pair[1].clues[0].items.map(c => rank[c.refer.urgency]);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  const signs = pair[0].items.find(i => i.id === 'emergency').list.join('');
  for (const word of ['赤い尿', '黒くねばる便', '脈打つしこり', '場所が', '感覚が無くなった']) assert.ok(signs.includes(word), word);
});
