// 科目の入口: 地図 → 単元 → 問題。中身の言葉ではなく、データと画面が合っているかを見る。
import { readFileSync } from 'node:fs';
import { test, expect, App, plainTexts } from './app.mjs';

const load = p => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url)));
const index = load('data/study/index.json'), fileOf = id => load(`data/study/${index.subjects.find(s => s.id === id).file}`);
const anatomy = fileOf('anatomy'), shown = anatomy.units.find(u => u.show?.muscles?.length);
const answer = async (page, right) => {
  const id = await page.locator('#study-drill').getAttribute('data-question'), unit = id.replace(/-q\d+$/, ''), subject = index.subjects.find(s => s.units.some(u => u.id === unit));
  const q = fileOf(subject.id).units.find(u => u.id === unit).questions.find(x => x.id === id), options = page.locator('#drill-options button');
  await expect(options).toHaveCount(4);
  const at = (await plainTexts(options)).indexOf(q.choices[0]);
  expect(at, `${id} の正解が選択肢にある`).toBeGreaterThanOrEqual(0);
  await options.nth(right ? at : (at + 1) % 4).click();
  await expect(page.locator('#drill-feedback')).toContainText(right ? '正解' : '残念');
  return id;
};

test('科目の地図から単元を開くと、要点・用語・確かめられなかったこと・出典が出る', async ({ page }) => {
  const app = new App(page);
  await app.open();
  await app.section('study');
  await expect(app.$('[data-subject]')).toHaveCount(index.subjects.length);
  await app.$('[data-subject="anatomy"]').click();
  await expect(app.$('a[data-unit]')).toHaveCount(anatomy.units.length);
  await app.$(`a[data-unit="${shown.id}"]`).click();
  await expect(app.$('[data-field="points"] > li')).toHaveCount(shown.points.length);
  await expect(app.$('[data-field="terms"] dt')).toHaveCount(shown.terms.length);
  await app.$('#unit-sources summary').click();
  for (const kind of ['split', 'omit', 'how']) await expect(app.$(`[data-field="${kind}"] li`)).toHaveCount(shown.unverified.filter(x => x.kind === kind).length);
  expect(await app.$('#unit-sources a').count()).toBe(new Set([...shown.points, ...(shown.tables ?? []), ...shown.questions].flatMap(x => x.sources)).size);
  // 単元に出てくる筋肉が 3D で光る
  await expect.poll(() => app.$('#view').getAttribute('data-highlight')).not.toBe('');
  await app.$('#btn-study-look').click();
  await app.cameraStill();
  expect(await app.litShare()).toBeGreaterThan(0.005);
  await app.$('#btn-study-back').click();
  await expect(app.$(`a[data-unit="${shown.id}"]`)).toBeVisible();
});

test('単元の問題を解くと、解説と点数が出て、進み具合が残る', async ({ page }) => {
  const app = new App(page), n = shown.questions.length;
  await app.open(`#/study/anatomy/${shown.id}/drill`);
  const missed = await answer(page, false);
  await expect(app.$('#drill-score')).toHaveText('正解 0 / 1');
  for (let i = 1; i < n; i++) { await app.$('#btn-drill-next').click(); await answer(page, true); }
  await app.$('#btn-drill-next').click();
  await expect(app.$('#drill-finish')).toContainText(`${n} 問のうち ${n - 1} 問正解`);
  await expect(app.$('#drill-finish a.chip')).toHaveCount(1);
  await expect(app.$('#btn-drill-again')).toHaveText('もう一度、全問を解く');
  await expect(app.$('#btn-drill-after')).toHaveAttribute('href', `#/study/anatomy/${anatomy.units[anatomy.units.indexOf(shown) + 1].id}`);
  await app.$('#btn-drill-retry').click();
  expect(await answer(page, true)).toBe(missed);
  await page.reload();
  await app.open('#/study/anatomy');
  await expect(app.$(`a[data-unit="${shown.id}"] .progress`)).toContainText(`正解 ${n}・まちがい 0（全 ${n} 問）`);
});

// よみがなが多く、画面からはみ出しやすい問題。筋肉の問題は、ほかを全部正解にしておくと、必ず 10 問に入る
const LONG = 'muscle-external-abdominal-oblique-muscle-nerve';
test('よみがなの多い選択肢でも、横に切れず、答えたあとに「次の問題」と解説が見える', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 375, height: 667 });
  const ids = load('data/muscles.json').muscles.flatMap(m => ['nerve', 'origin', 'insertion'].map(k => `muscle-${m.id}-${k}`)).filter(id => id !== LONG);
  await page.addInitScript(ids => { localStorage.acupoint_3d_atlas_study ??= JSON.stringify({ answers: Object.fromEntries(ids.map(id => [id, 1])) }); }, ids);
  const app = new App(page), wider = () => app.$('#panel').evaluate(p => p.scrollWidth - p.clientWidth);
  for (const [path, wanted, n] of [['#/study/anatomy/muscles/drill', LONG, 10], ['#/study/anatomy/anatomy-15/drill', 'anatomy-15-q2', 6]]) {
    await app.open(path);
    let seen = false;
    for (let i = 0; i < n && !seen; i++) {
      seen = (await app.$('#study-drill').getAttribute('data-question')) === wanted;
      expect(await wider()).toBe(0);
      await app.$('#drill-options button').first().click();
      expect(await wider()).toBe(0);
      await expect(app.$('#btn-drill-next')).toBeInViewport({ ratio: 1 });
      await expect(app.$('#drill-feedback')).toBeInViewport({ ratio: 1 });
      if (!seen) await app.$('#btn-drill-next').click();
    }
    expect(seen, `${wanted} が出る`).toBe(true);
  }
});

test('問題の途中で要点を読みに行っても、続きから解ける。新しく始めることもできる', async ({ page }) => {
  const app = new App(page);
  await app.open('#/study/anatomy');
  await app.$('#btn-drill-subject').click();
  await answer(page, true);
  await app.$('#btn-drill-next').click();
  const second = await answer(page, false);
  await app.$('#btn-drill-read').click();
  await expect(app.$('[data-field="points"]')).toBeVisible();
  await expect(app.$('#btn-drill-back')).toHaveText('元の問題を続ける（3 / 10 問目）');
  await page.goBack();
  await expect(app.$('#study-drill')).toHaveAttribute('data-question', second);
  await expect(app.$('#drill-score')).toHaveText('正解 1 / 2');
  // 別の入口へ移って、科目の画面から入り直しても、続きがある
  await app.section('quiz');
  await app.section('study');
  await app.$('[data-subject="anatomy"]').click();
  await expect(app.$('#btn-drill-subject')).toHaveText('この科目の問題を続ける（3 / 10 問目）');
  await app.$('#btn-drill-subject').click();
  await expect(app.$('#drill-place')).toContainText('3 / 10 問目');
  await expect(app.$('#drill-score')).toHaveText('正解 1 / 2');
  await app.$('#btn-study-back').click();
  await app.$('#btn-drill-subject-new').click();
  await expect(app.$('#drill-score')).toHaveText('正解 0 / 0');
});

test('一覧と要点は、離れた位置に戻る', async ({ page }) => {
  const app = new App(page);
  await app.open('#/study/anatomy');
  const last = app.$('a[data-unit]').last(), top = () => app.$('#panel').evaluate(p => p.scrollTop);
  await last.scrollIntoViewIfNeeded();
  const list = await top();
  expect(list).toBeGreaterThan(100);
  await last.click();
  await expect(app.$('[data-field="points"]')).toBeVisible();
  expect(await top()).toBe(0);
  await app.$('#panel').evaluate(p => { p.scrollTop = 300; });
  await app.section('quiz');
  await page.goBack();
  await expect(app.$('[data-field="points"]')).toBeVisible();
  expect(await top()).toBe(300);
  await app.$('#btn-study-back').click();
  await expect(last).toBeVisible();
  expect(Math.abs(await top() - list)).toBeLessThan(2);
});

test('答えを見た問題は、まちがいと同じに数える。記録を保存できないときは、問題の画面で知らせる', async ({ page }) => {
  await page.addInitScript(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'acupoint_3d_atlas_study') throw new Error('いっぱい'); return set.call(this, k, v); }; });
  const app = new App(page);
  await app.open(`#/study/anatomy/${shown.id}/drill`);
  await app.$('#btn-drill-giveup').click();
  await expect(app.$('#drill-feedback')).toContainText('答えは「');
  await expect(app.$('#drill-score')).toHaveText('正解 0 / 1');
  await expect(app.$('#study-unsaved')).toBeInViewport({ ratio: 1 });
  // 全部に答えて、結果を見ずに離れたとき
  for (let i = 1; i < shown.questions.length; i++) { await app.$('#btn-drill-next').click(); await app.$('#btn-drill-giveup').click(); }
  await app.$('#btn-study-back').click();
  await expect(app.$('#btn-drill-unit')).toHaveText('この単元の問題の結果を見る');
  await app.$('#btn-drill-unit').click();
  await expect(app.$('#drill-finish')).toContainText(`${shown.questions.length} 問のうち 0 問正解`);
});

test('ほかの入口から同じ単元に戻っても、単元の層が出る。ツボの画面の層は変わらない', async ({ page }) => {
  const app = new App(page);
  await app.open(`#/study/anatomy/${shown.id}`);
  await expect(app.$('[data-field="points"]')).toBeVisible();
  const mine = await app.layersOn();
  expect(mine).toContain('muscle');
  await app.section('points');
  const points = await app.layersOn();
  expect(points).not.toContain('muscle');
  await page.goBack();
  await expect(app.$('[data-field="points"]')).toBeVisible();
  expect(await app.layersOn()).toEqual(mine);
  await app.section('points');
  expect(await app.layersOn()).toEqual(points);
});

test('Escape は、戻るボタンと同じ所へ戻る', async ({ page }) => {
  const app = new App(page), unit = `#/study/anatomy/${shown.id}`;
  for (const path of ['#/study/drill', '#/study/anatomy/drill', '#/study/anatomy/muscles/drill', `${unit}/drill`, unit]) {
    await app.open(path);
    await expect(app.$('#btn-study-back')).toBeVisible();
    const back = await app.$('#btn-study-back').getAttribute('href');
    await page.keyboard.press('Escape');
    await expect.poll(() => page.evaluate(() => location.hash), path).toBe(back);
  }
});

test('2 つのタブで解いても、どちらの結果も残る', async ({ page }) => {
  const app = new App(page), saved = () => page.evaluate(() => JSON.parse(localStorage.acupoint_3d_atlas_study).answers);
  await app.open(`#/study/anatomy/${shown.id}/drill`);
  await page.evaluate(() => { localStorage.acupoint_3d_atlas_study = JSON.stringify({ answers: { 'law-01-q1': 1 } }); });
  const id = await answer(page, false);
  expect(await saved()).toEqual({ 'law-01-q1': 1, [id]: 0 });
});

test('筋肉の表が読めなくても、知らせが出て、もう一度読み込める', async ({ page }) => {
  page.allowProblems(/筋肉の表|503|Failed to load/);
  let broken = true;
  await page.route('**/data/muscles.json', r => (broken ? r.fulfill({ status: 503, body: '' }) : r.continue()));
  const app = new App(page);
  await app.open('#/study/anatomy/muscles/drill');
  await expect(app.$('#study-failed')).toBeVisible();
  broken = false;
  await app.$('#btn-study-reload').click();
  await expect(app.$('#study-drill')).toBeVisible();
});

test('全科目から 20 問を、科目をまたいで出す', async ({ page }) => {
  const app = new App(page);
  await app.open('#/study');
  await app.$('#btn-drill-all').click();
  const units = new Set();
  for (let i = 0; i < 20; i++) { units.add((await answer(page, i % 2 === 0)).replace(/-\d+-q\d+$/, '')); await app.$('#btn-drill-next').click(); }
  await expect(app.$('#drill-finish')).toContainText('20 問のうち 10 問正解');
  expect(units.size).toBeGreaterThan(Math.min(8, index.subjects.length - 1));
});

test('科目のファイルが読めなくても、知らせが出て、もう一度読み込める', async ({ page }) => {
  page.allowProblems(/科目のデータ|503|Failed to load/);
  let broken = true;
  await page.route('**/data/study/anatomy.json', r => (broken ? r.fulfill({ status: 503, body: '' }) : r.continue()));
  const app = new App(page);
  await app.open('#/study/anatomy');
  await expect(app.$('#study-failed')).toBeVisible();
  broken = false;
  await app.$('#btn-study-reload').click();
  await expect(app.$('a[data-unit]')).toHaveCount(anatomy.units.length);
});

// 科目ごとに分けて、同時に走らせる
for (const s of index.subjects) test(`${s.name}: どの単元も、どの問題も、横にはみ出さず、文字が 12px 以上ある`, async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 375, height: 667 });
  const app = new App(page);
  await app.open(`#/study/${s.id}`);
  const r = await page.evaluate(async ({ id, units }) => {
    const out = [], $ = q => document.querySelector(`#panel ${q}`), until = async ok => { for (let i = 0; i < 100 && !ok(); i++) await new Promise(f => setTimeout(f, 20)); return ok(); };
    const look = at => {
      const panel = document.querySelector('#panel'), edge = panel.getBoundingClientRect().right + 1;
      if (panel.scrollWidth > panel.clientWidth) out.push(`${at} 横に広がる: ${panel.scrollWidth}`);
      for (const e of panel.querySelectorAll('*')) {
        const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()), box = e.getBoundingClientRect();
        if (!own || !box.width) continue;
        if (box.right > edge) out.push(`${at} はみ出し: ${e.textContent.slice(0, 20)}`);
        if (parseFloat(getComputedStyle(e).fontSize) < 12 && e.tagName !== 'RT') out.push(`${at} 小さい: ${e.textContent.slice(0, 20)}`);
      }
    };
    let asked = 0;
    for (const u of units) {
      location.hash = `#/study/${id}/${u}`;
      if (!await until(() => $(`[data-unit="${u}"] .keypoints`))) { out.push(`${u} 開かない`); continue; }
      look(u);
      location.hash = `#/study/${id}/${u}/drill`;
      if (!await until(() => $('#study-drill')?.dataset.question.startsWith(`${u}-q`))) { out.push(`${u} 問題が開かない`); continue; }
      while ($('#study-drill')) { const q = $('#study-drill').dataset.question; look(q); $('#btn-drill-giveup').click(); look(`${q} 答えたあと`); $('#btn-drill-next').click(); asked++; }
    }
    return { out, asked };
  }, { id: s.id, units: s.units.map(u => u.id) });
  expect(r).toEqual({ out: [], asked: s.units.reduce((n, u) => n + u.count, 0) });
});

test('筋肉の起始・停止・神経の練習では、問われた筋肉が 3D で光る', async ({ page }) => {
  const app = new App(page), table = load('data/muscles.json').muscles;
  await app.open('#/study/anatomy');
  await app.$('#btn-drill-muscles').click();
  for (let i = 0; i < 10; i++) {
    const [, id, kind] = /^muscle-(.+)-(nerve|origin|insertion)$/.exec(await app.$('#study-drill').getAttribute('data-question')), m = table.find(x => x.id === id);
    const options = app.$('#drill-options button'), texts = await plainTexts(options);
    await expect.poll(() => app.$('#view').getAttribute('data-highlight')).not.toBe('');
    await options.nth(texts.indexOf(m[kind])).click();
    await expect(app.$('#drill-feedback')).toContainText('正解');
    await app.$('#btn-drill-next').click();
  }
  await expect(app.$('#drill-finish')).toContainText('10 問のうち 10 問正解');
});
