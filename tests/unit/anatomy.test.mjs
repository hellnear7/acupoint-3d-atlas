import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Anatomy, PointLinks } from '../../js/core/anatomy.js';
import { checkAnatomy } from '../../scripts/check-anatomy.mjs';

const load = f => JSON.parse(readFileSync(new URL(`../../data/${f}`, import.meta.url)));
const anatomy = new Anatomy(load('anatomy.json'));
const { acupoints } = load('acupoints.json');
const names = list => list.map(i => i.ja);

test('画面に出る骨・筋肉の全部位に、日本語名・よみがな・英語名がある', () => {
  assert.deepEqual(checkAnatomy().problems, []);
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

test('ツボの説明にある筋肉名が、図鑑のどれかにつながっている', () => {
  const none = acupoints.filter(p => p.muscleIds.length === 0).map(p => p.code);
  // 筋肉ではなく、骨膜・靱帯・臍だけが書かれているツボ
  assert.deepEqual(none, ['LU11', 'ST35', 'CV8']);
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
