import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Anatomy, PointLinks } from '../../js/core/anatomy.js';
import { Kana } from '../../js/core/kana.js';
import { checkAnatomy } from '../../scripts/check-anatomy.mjs';

const load = f => JSON.parse(readFileSync(new URL(`../../data/${f}`, import.meta.url)));
const anatomy = new Anatomy(load('anatomy.json'));
const { acupoints } = load('acupoints.json');
const names = list => list.map(i => i.ja);

test('画面に出る骨・筋肉の全部位に、日本語名・よみがな・英語名がある', () => {
  assert.deepEqual(checkAnatomy().problems, []);
});

test('検査のスクリプトは、欠けがあれば見つける', () => {
  const part = { id: 'a', kind: 'bone', part: 'A', ja: '骨', kana: 'ほね', en: 'A', region: 'head', category: 'bone', how: 'none' };
  const run = (change, models = { bone: new Set(['A']), muscle: new Set() }) => checkAnatomy({ data: { regions: [{ id: 'head' }], parts: [{ ...part, ...change }], families: [] }, acupoints: [], muscles: { muscles: [], sources: [] }, models }).problems;
  assert.deepEqual(run({}), []);
  for (const bad of [{ ja: '' }, { kana: ' ' }, { kana: '骨' }, { en: '' }, { how: 'x' }, { how: 'direct' }, { region: 'x' }]) assert.equal(run(bad).length, 1, JSON.stringify(bad));
  assert.equal(run({}, { bone: new Set(['A', 'B']), muscle: new Set() }).length, 1, 'モデルにあってデータに無い');
  assert.equal(run({}, { bone: new Set(), muscle: new Set() }).length, 1, 'データにあってモデルに無い');
});

test('検査のスクリプトは、筋肉の表の欠けも見つける', () => {
  const run = change => { const muscles = structuredClone(load('muscles.json')); change(muscles.muscles[0], muscles); return checkAnatomy({ muscles }).problems.join('\n'); };
  assert.match(run(m => { m.nerve = ''; }), /どれかが無い/);
  assert.match(run(m => { m.sources = ['x']; }), /出典が無い/);
  assert.match(run(m => { m.id = 'x'; }), /x が図鑑に無い/);
});

test('漢字・よみがな・カタカナ・英語・別の字体で探せる', () => {
  const find = (kind, q) => names(anatomy.search(kind, q));
  for (const q of ['梨状筋', 'りじょうきん', 'リジョウキン', 'PIRIFORMIS']) assert.ok(find('muscle', q).includes('梨状筋'), q);
  assert.ok(find('muscle', '大臀筋').includes('大殿筋'));
  assert.ok(find('muscle', '三角筋肩峰部').includes('三角筋 肩峰部'));
  assert.ok(find('bone', '頸椎').includes('頚椎'));
  for (const q of ['L5', '第5腰椎', '第５腰椎', 'だいごようつい']) assert.ok(find('bone', q).includes('第五腰椎'), q);
  assert.deepEqual(find('muscle', 'そんなものはない'), []);
});

test('一覧は、部品を 1 回ずつ出し、まとまりの下に並べる', () => {
  for (const kind of ['muscle', 'bone']) {
    const rows = anatomy.tree(kind, '').flatMap(g => g.rows);
    const keys = rows.flatMap(r => [r.item, ...r.children]).map(i => i.key);
    assert.equal(new Set(keys).size, keys.length);
    assert.equal(keys.length, anatomy.items.filter(i => i.kind === kind).length);
  }
  const deltoid = anatomy.tree('muscle', '三角筋 肩峰部').flatMap(g => g.rows);
  assert.deepEqual(deltoid.map(r => [r.item.ja, names(r.children)]), [['三角筋', ['三角筋 肩峰部']]]);
});

test('筋肉の部品を含むまとまりは、腱の分類にしない', () => {
  assert.equal(anatomy.get('muscle', 'digastric').category, 'muscle');
  assert.equal(anatomy.get('muscle', 'thoracolumbar-fascia').category, 'connective');
});

test('クイズの範囲は、骨でも筋肉でも、選んだ部位のものだけになる', () => {
  for (const kind of ['muscle', 'bone']) for (const r of anatomy.regions) assert.ok(anatomy.quizItems(kind, r.id).every(i => i.region === r.id));
  assert.deepEqual(names(anatomy.quizItems('muscle', 'upper-arm')).sort(), ['上腕三頭筋', '上腕二頭筋', '上腕筋', '烏口腕筋'].sort());
});

test('クイズには、未確認の名前・歯・空洞・腱や筋膜を出さない', () => {
  for (const kind of ['muscle', 'bone']) {
    const items = anatomy.quizItems(kind);
    assert.ok(items.length > 40);
    assert.ok(items.every(i => i.how !== 'none' && ['muscle', 'bone'].includes(i.category)));
    assert.equal(new Set(names(items)).size, items.length, '同じ名前の問題がある');
    // 1 つの部品は 1 つの問題にだけ含まれる（押した所がどの答えかが 1 つに決まる）
    const parts = items.flatMap(i => i.parts);
    const repeated = parts.filter((p, n) => parts.indexOf(p) !== n);
    assert.deepEqual(repeated.filter(p => !['Atlas (C1)', 'Axis (C2)'].includes(p)), []);
  }
});

test('神経と筋肉の名前のよみがなは、ひらがなで、ツボの説明に出てくる', () => {
  const { terms } = load('terms.json');
  const all = acupoints.map(p => p.nerve + p.muscle).join(' ');
  for (const [name, kana] of Object.entries(terms)) {
    assert.match(kana, /^[ぁ-んー]+$/, name);
    assert.ok(all.includes(name), `${name} は使われていない`);
  }
  // 「○○神経」と書かれた言葉には、全部よみがながある
  const kana = new Kana(Object.entries(terms));
  const missing = acupoints.flatMap(p => kana.split(p.nerve).filter(s => !s.kana && !(s.text in terms) && /神経(?!と|の|後|前|外|節)/.test(s.text)).map(s => `${p.code}: ${s.text}`));
  assert.deepEqual(missing, []);
  assert.deepEqual(new Kana([['広頚筋', 'こうけいきん']]).split('広頸筋'), [{ text: '広頸筋', kana: 'こうけいきん' }]);
});

test('ツボと骨・筋肉は、どちらから見ても同じつながりになる', () => {
  const links = new PointLinks(acupoints, anatomy);
  for (const p of acupoints) {
    const { muscles, bone } = links.forPoint(p.code);
    for (const i of [...muscles, bone].filter(Boolean)) assert.ok(links.forItem(i).includes(p), `${p.code} と ${i.ja}`);
  }
  const erector = anatomy.get('muscle', 'erector-spinae');
  assert.ok(links.forItem(erector).some(p => p.code === 'BL23'));
  assert.deepEqual(links.forItem(anatomy.get('muscle', 'lateral-rectus-muscle')), []);
});

test('筋肉につながらないツボは、すぐ下に厚い筋肉が無いツボだけ', () => {
  const none = acupoints.filter(p => p.muscleIds.length === 0);
  // 後耳介筋だけは、図鑑の 3D モデルに無い
  for (const p of none) assert.match(p.muscle, /無い|なし|^浅後仙尾靱帯$|膝蓋靱帯|臍輪|後耳介筋/, `${p.code}: ${p.muscle}`);
  assert.equal(none.length, 24);
});

test('HTML 文字列を画面に差し込む書き方と、外部への通信を使わない', () => {
  const dir = new URL('../../js/', import.meta.url);
  const files = readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.js'));
  assert.ok(files.length > 10);
  for (const f of files) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    assert.doesNotMatch(src, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|sendBeacon|XMLHttpRequest|WebSocket/, f);
    assert.doesNotMatch(src.replace(/^\s*(\/\/|\*).*$/gm, ''), /https?:\/\/(?!www\.w3\.org\/2000\/svg)/, `${f} に外部の URL がある`);
  }
});
