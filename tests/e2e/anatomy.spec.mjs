// 骨・筋肉の図鑑とクイズ、画面全体の動き。
import { readFileSync } from 'node:fs';
import { test, expect, App } from './app.mjs';
import { Anatomy } from '../../js/core/anatomy.js';

const anatomy = new Anatomy(JSON.parse(readFileSync(new URL('../../data/anatomy.json', import.meta.url))));
const POINTS = JSON.parse(readFileSync(new URL('../../data/acupoints.json', import.meta.url))).acupoints;

test('漢字・よみがな・英語で探し、選ぶと 3D で光ってカメラが寄る', async ({ page }) => {
  const app = new App(page);
  await app.open();
  await app.anatomy('muscle');
  await app.loaded();
  for (const q of ['梨状筋', 'りじょうきん', 'piriformis']) {
    await app.anatomy('muscle', q);
    expect(await app.anatomyRows(), q).toContain('muscle/piriformis-muscle');
  }
  await app.pickPart('muscle/piriformis-muscle');
  await expect(app.field('title')).toHaveText('梨状筋りじょうきん');
  await expect(app.field('en')).toHaveText('Piriformis muscle');
  expect(await app.highlight()).toBe('Piriformis muscle');
  await app.cameraStill();
  await expect(app.$('#labels .active')).toBeVisible();
  // 光った筋肉が、画面の中央に見えるところまで寄っている
  expect(await app.litShare()).toBeGreaterThan(0.04);
  // 手前に薄く見えている筋肉ではなく、光っている筋肉が押せる
  await app.tapCenter();
  await expect(app.field('en')).toHaveText('Piriformis muscle');
});

test('骨も探せる。番号の書き方が違っても見つかる', async ({ page }) => {
  const app = new App(page);
  await app.open('#/anatomy/bone');
  await app.loaded();
  for (const q of ['L5', '第5腰椎', 'だいごようつい', 'Vertebra L5']) {
    await app.anatomy('bone', q);
    expect(await app.anatomyRows(), q).toContain('bone/vertebra-l5');
  }
  await app.pickPart('bone/vertebra-l5');
  expect(await app.highlight()).toBe('Vertebra L5');
  // 左右の無い骨には、左右の切り替えを出さない
  await expect(app.$('#sides')).toBeHidden();
});

test('3D を押すと、押した部位の名前が出る', async ({ page }) => {
  const app = new App(page);
  await app.open('#/anatomy/muscle');
  await app.loaded();
  expect(await app.tapUntil(() => app.$('#detail').isVisible())).toBe(true);
  const key = (await app.$('#detail').getAttribute('data-key')).replace('anatomy:', '');
  const item = anatomy.get(...key.split('/'));
  await expect(app.field('en')).toHaveText(item.en);
  expect(await app.highlight()).toBe(item.parts.join('|'));
});

test('まとまりを選ぶと全部光り、左右を切り替えられ、隠して戻せる', async ({ page }) => {
  const app = new App(page);
  await app.open('#/anatomy/muscle/deltoid');
  await app.loaded();
  expect((await app.highlight()).split('|')).toHaveLength(3);
  await app.$('#sides [data-side="r"]').click();
  expect((await app.highlight()).split('|').every(n => n.endsWith('.r'))).toBe(true);
  await app.$('#btn-hide').click();
  await expect(app.$('[data-toast="hidden"]')).toContainText('3 部位を隠しています');
  await app.$('#btn-unhide').click();
  await expect(app.$('[data-toast="hidden"]')).toHaveCount(0);
});

test('ツボと筋肉を行き来でき、戻るボタンで元に戻る', async ({ page }) => {
  const app = new App(page);
  await app.open('#/points/GB30');
  await app.$('#btn-muscles').click();
  await app.loaded();
  expect(await app.highlight()).toContain('Piriformis muscle');
  await app.$('#detail a[href="#/anatomy/muscle/piriformis-muscle"]').click();
  await expect(app.field('en')).toHaveText('Piriformis muscle');
  await app.$('#detail a[href="#/points/GB30"]').click();
  await expect(app.field('code')).toHaveText('GB30');
  await page.goBack();
  await expect(app.field('en')).toHaveText('Piriformis muscle');
});

test('名前を照合できていない部位に「未確認」と出る', async ({ page }) => {
  const item = anatomy.items.find(i => i.how === 'none');
  test.skip(!item, '未確認の部位が無い');
  const app = new App(page);
  await app.open(`#/anatomy/${item.key}`);
  await expect(app.field('unverified')).toContainText('名前の出典: 未確認');
});

for (const kind of ['muscle', 'bone']) {
  test(`${kind} の 4 択クイズ: 正誤・点数・まちがい直しが動く`, async ({ page }) => {
    const app = new App(page);
    await app.open();
    await app.startQuiz({ subject: kind, region: 'leg' });
    await app.loaded();
    const ids = () => app.$('#quiz-options button').evaluateAll(b => b.map(x => x.dataset.id));
    const lit = await app.highlight();
    const answer = anatomy.quizItems(kind, 'leg').find(i => i.parts.join('|') === lit);
    const opts = await ids();
    expect(opts).toHaveLength(4);
    expect(opts).toContain(answer.key);
    await app.answer(opts.findIndex(o => o !== answer.key));
    expect(await app.quizScore()).toEqual({ score: 0, total: 1 });
    expect(await app.quizFeedback()).toContain(answer.ja);
    await app.$('#btn-quiz-retry').click();
    expect(await app.highlight()).toBe(lit);
    await app.answer((await ids()).indexOf(answer.key));
    expect(await app.quizFeedback()).toContain('正解');
    expect(await app.quizScore()).toEqual({ score: 1, total: 1 });
    await expect(app.$('#btn-quiz-retry')).toHaveCount(0);
  });
}

test('3D を押すクイズ: 押すと仮に選ばれ、決めると正誤が出る', async ({ page }) => {
  const app = new App(page);
  await app.open();
  await app.startQuiz({ subject: 'muscle', way: 'place', region: 'back' });
  await app.loaded();
  // 表面にあって押せる筋肉が出るまでとばす
  const easy = ['trapezius', 'latissimus-dorsi-muscle'].map(id => anatomy.get('muscle', id));
  let answer;
  for (let n = 0; n < 400 && !answer; n++) {
    const q = await app.$('#quiz-question').textContent();
    answer = easy.find(i => q.startsWith(i.ja));
    if (!answer) await app.nextQuiz();
  }
  await expect(app.$('#btn-quiz-decide')).toBeDisabled();
  await app.$('[data-view="back"]').click();
  const target = answer.parts.join('|');
  expect(await app.tapUntil(async () => (await app.highlight()) === target)).toBe(true);
  expect(await app.quizScore()).toEqual({ score: 0, total: 0 });
  await app.$('#btn-quiz-decide').click();
  expect(await app.quizFeedback()).toContain('正解');
  expect(await app.quizScore()).toEqual({ score: 1, total: 1 });
});

test('ツボのクイズは、絞り込んだ範囲から出る。少なすぎるときは知らせる', async ({ page }) => {
  const app = new App(page);
  await app.open();
  await app.toggle('effect', '腰痛');
  await app.section('quiz');
  await expect(app.$('#quiz-range')).toContainText('絞り込んだ 15 穴');
  await app.startQuiz();
  const inFilter = new Set(POINTS.filter(p => p.effects.includes('腰痛')).map(p => p.code));
  for (const o of await app.$('#quiz-options button').evaluateAll(b => b.map(x => x.dataset.id))) expect(inFilter.has(o)).toBe(true);
  await app.section('points');
  await app.search('合谷');
  await app.section('quiz');
  await app.$('#btn-quiz-end').click();
  await expect(app.$('#quiz-range')).toContainText('少ないため');
});

test('入口ごとに、最初に見える層が違う。切り替えは入口ごとに覚える', async ({ page }) => {
  const app = new App(page);
  await app.open();
  const on = () => app.$('[data-layer][aria-pressed="true"]').evaluateAll(b => b.map(x => x.dataset.layer));
  expect(await on()).toEqual(['skin', 'nerve']);
  await app.section('anatomy');
  expect(await on()).toEqual(['muscle', 'bone']);
  await app.$('[data-layer="nerve"]').click();
  await app.section('points');
  expect(await on()).toEqual(['skin', 'nerve']);
  await app.section('anatomy');
  expect(await on()).toEqual(['muscle', 'bone', 'nerve']);
  await app.loaded();
});

test('保存できないときと、3D が届かないときに、画面で知らせる', async ({ page }) => {
  page.allowProblems(/muscle|503|Failed to load/);
  let fail = true;
  await page.route('**/models/muscle.glb', r => (fail ? r.fulfill({ status: 503, body: '' }) : r.continue()));
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('quota'); }; });
  const app = new App(page);
  await app.open('#/anatomy/muscle/piriformis-muscle');
  await expect(app.$('[data-toast="fail"]')).toContainText('筋肉の 3D を読み込めませんでした');
  await expect(app.field('title')).toContainText('梨状筋');
  fail = false;
  await app.$('[data-toast="fail"] button').click();
  await expect(app.$('[data-toast="fail"]')).toHaveCount(0);
  await app.loaded();
  expect(await app.highlight()).toBe('Piriformis muscle');
  await app.section('points');
  await app.pick('LI4');
  await app.favorite();
  await expect(app.$('[data-toast="save"]')).toContainText('保存できませんでした');
});

test('外部のサイトへ通信しない', async ({ page, baseURL }) => {
  const outside = [];
  page.on('request', r => { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol) && u.origin !== new URL(baseURL).origin) outside.push(r.url()); });
  const app = new App(page);
  await app.open('#/anatomy/muscle');
  await app.$('[data-layer="organ"]').click();
  await app.loaded();
  await app.section('quiz');
  await app.section('points');
  await app.loaded();
  expect(outside).toEqual([]);
});

test('2 本指で移動と拡大ができる', async ({ page }) => {
  test.skip(!test.info().project.use.hasTouch, 'タッチ操作のある端末だけ');
  const app = new App(page);
  await app.open('#/anatomy/bone');
  await app.loaded();
  await app.cameraStill();
  const shot = () => app.$('#view canvas').screenshot();
  const before = await shot();
  const b = await app.$('#view canvas').boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x: b.x + b.width * x, y: b.y + b.height * y, id })) });
  await touch('touchStart', [[0.4, 0.5], [0.6, 0.5]]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[0.4 - i * 0.03, 0.5], [0.6 + i * 0.03, 0.5]]);
  await touch('touchEnd', []);
  await app.cameraStill();
  expect(Buffer.compare(before, await shot())).not.toBe(0);
  // 指を離しただけでは、部位を選んだことにならない
  await expect(app.$('#detail')).toBeHidden();
});

test('横にはみ出さず、文字が 12px 以上ある', async ({ page }) => {
  const app = new App(page);
  await app.open();
  for (const hash of ['points/LI4', 'points/meridian/LU', 'anatomy/muscle/erector-spinae', 'anatomy/bone', 'quiz']) {
    await page.goto(`/#/${hash}`);
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const small = [], wide = [];
      for (const e of document.querySelectorAll('#app *')) {
        const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
        const s = getComputedStyle(e), box = e.getBoundingClientRect();
        if (!own || !box.width || s.visibility === 'hidden') continue;
        if (parseFloat(s.fontSize) < (e.closest('.label3d') ? 11.5 : 12)) small.push(`${e.tagName}.${e.className} ${s.fontSize}`);
        if (e.closest('#panel, #detail, #nav') && box.right > innerWidth + 1) wide.push(e.textContent.slice(0, 20));
      }
      return { small: [...new Set(small)], wide };
    });
    expect(r, hash).toEqual({ small: [], wide: [] });
  }
});
