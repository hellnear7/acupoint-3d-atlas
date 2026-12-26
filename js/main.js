// 起動と、入口の切り替え。入口をまたぐ状態（絞り込み・お気に入り・メモ）はここで持って渡す。
import { h, icon, replace } from './ui/dom.js';
import { DisplayControls, Status } from './ui/display.js';
import { Stage } from './viewer/stage.js';
import { Layers } from './viewer/layers.js';
import { PointMarkers } from './viewer/points.js';
import { MeridianLines } from './viewer/meridians.js';
import { Labels } from './viewer/labels.js';
import { Anatomy, PointLinks } from './core/anatomy.js';
import { Kana } from './core/kana.js';
import { emptyFilter, TIERS } from './core/points.js';
import { loadSaved, save, loadView, saveView } from './core/storage.js';
import { organColor } from './features/organs.js';
import { createPoints } from './features/points.js';
import { createAnatomy } from './features/anatomy.js';
import { createExam } from './features/exam.js';
import { createCare } from './features/care.js';
import { createStudy } from './features/study.js';
import { createQuiz } from './features/quiz.js';
import { Body } from './viewer/body.js';

const $ = id => document.getElementById(id);
const SECTIONS = [['points', 'ツボ', 'point', createPoints], ['anatomy', '骨・筋肉', 'bone', createAnatomy], ['exam', '検査', 'exam', createExam], ['care', '施術', 'care', createCare], ['study', '科目', 'study', createStudy], ['quiz', 'クイズ', 'quiz', createQuiz]];

async function getJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url} (${res.status})`);
  return res.json();
}

async function boot() {
  $('boot').hidden = false;
  $('boot-retry').hidden = true;
  $('boot-title').textContent = 'データを読み込んでいます';
  $('boot-detail').textContent = '';
  let files;
  try {
    files = await Promise.all(['./data/acupoints.json', './data/meridians.json', './data/anatomy.json', './models/manifest.json', './data/terms.json'].map(getJson));
  } catch (err) {
    console.warn('データを読み込めませんでした', err);
    $('boot-title').textContent = 'データを読み込めませんでした';
    $('boot-detail').textContent = '通信の状態を確かめて、もう一度読み込んでください。';
    $('boot-retry').hidden = false;
    return;
  }
  try {
    start(...files);
    $('boot').hidden = true;
  } catch (err) {
    console.error(err);
    $('boot-title').textContent = '3D を表示できませんでした';
    $('boot-detail').textContent = 'お使いのブラウザで WebGL（3D 表示の機能）が使えるかを確かめてください。';
  }
}

function start(acupoints, meridianData, anatomyData, manifest, { terms }) {
  const meridians = meridianData.meridians.map(m => ({ ...m, ...meridianData.meridianDetails[m.id] }));
  const anatomy = new Anatomy(anatomyData);
  const data = {
    points: acupoints.acupoints, groups: acupoints.allGroups, regions: acupoints.allRegions, evidence: acupoints.allEvidence,
    effects: [...new Set(acupoints.acupoints.flatMap(p => p.effects))],
    pointSources: new Map((acupoints.sources ?? []).map(s => [s.id, s])),
    pointByCode: new Map(acupoints.acupoints.map(p => [p.code, p])),
    meridians, meridianById: new Map(meridians.map(m => [m.id, m])), tourOrder: meridianData.tourOrder, groupKana: meridianData.groupKana,
    nerveLabels: meridianData.nerveLabels, organLabels: meridianData.organLabels,
    kana: new Kana([...Object.entries(terms), ...anatomyData.parts.concat(anatomyData.families).filter(i => i.ja.length > 1).map(i => [i.ja.replace(/ /g, ''), i.kana.replace(/ /g, '')])]),
    anatomy, links: new PointLinks(acupoints.acupoints, anatomy), manifest, sources: anatomyData.sources,
  };
  const saved = loadSaved(localStorage);
  const view = loadView(localStorage);
  const shared = {
    favorites: new Set(saved.favorites), notes: saved.notes, filter: emptyFilter(), tiers: new Set((view.tiers ?? ['practical']).filter(t => TIERS.some(x => x.id === t))),
    /** 線を出す経絡。ツボの絞り込みとは別に持つ。最初は、ツボが見やすいように 1 本も出さない。 */
    lines: new Set((view.lines ?? []).filter(id => meridians.some(m => m.id === id))),
  };

  const app = $('app');
  const stage = new Stage($('view'));
  const layers = new Layers(stage, manifest, {
    colorOf: (key, name, extra) => (key === 'organ' ? organColor(name, extra.group_en) : null),
    // 図鑑のデータに無い部品（滑液包・腱鞘など）と、五臓六腑でない臓器の部品は出さない
    coverIn: (key, base) => key === 'muscle' && Boolean(anatomy.fromPart(key, base)?.cover),
    hiddenIn: (key, name, extra) => (key === 'muscle' || key === 'bone' ? !anatomy.has(key, name.replace(/\.[lr]$/, '')) : key === 'organ' ? organColor(name, extra.group_en) === null : false),
  });
  const labels = new Labels(stage, $('labels'));
  const markers = new PointMarkers(stage, data.points, p => data.meridianById.get(p.meridian).color);
  const lines = new MeridianLines(stage, meridians, meridianData.meridianPaths);
  const status = new Status($('stage-status'));

  let current = null, openDetail = false, sheetBefore = null, sheetAuto = false;
  const ui = {
    app, panel: $('panel'), detail: $('detail'), status, flow: $('flow'), flowMap: $('flow-map'), likelihood: $('flow-likelihood'), player: $('stage-player'),
    showDetail(key, ...content) {
      const same = openDetail && ui.detail.dataset.key === key;
      const top = same ? ui.detail.scrollTop : 0;
      replace(ui.detail, content);
      ui.detail.dataset.key = key;
      ui.detail.scrollTop = top;
      openDetail = true;
      app.dataset.detail = 'open';
      if (app.dataset.sheet === 'high') { sheetBefore = 'high'; app.dataset.sheet = 'mid'; }
      if (!same && getComputedStyle(ui.panel).display === 'none') ui.detail.focus({ preventScroll: true });
    },
    /** スマホで、一覧を一番高くする。collapse で、利用者が自分で変えていなければ元に戻す。 */
    expand() { if (app.dataset.sheet !== 'high') { app.dataset.sheet = 'high'; sheetAuto = true; } },
    collapse() { if (sheetAuto && app.dataset.sheet === 'high') app.dataset.sheet = 'mid'; if (sheetAuto) sheetBefore = null; sheetAuto = false; },
    /** 一覧で選んだ行に印を付け、見えていなければそこまで動かす。 */
    markCurrent(list, is) {
      for (const e of list.querySelectorAll('.item')) {
        const on = is(e);
        e.setAttribute('aria-current', String(on));
        if (on) e.scrollIntoView({ block: 'nearest' });
      }
    },
    hideDetail() {
      openDetail = false;
      app.dataset.detail = 'closed';
      if (sheetBefore) { app.dataset.sheet = sheetBefore; sheetBefore = null; }
      replace(ui.detail);
    },
    tooltip(content, at) {
      const t = $('tooltip');
      t.hidden = !content;
      if (!content) return;
      replace(t, content);
      const { innerWidth: W, innerHeight: H } = window;
      t.style.transform = `translate(${Math.min(at.x + 14, W - t.offsetWidth - 8)}px, ${Math.min(at.y + 14, H - t.offsetHeight - 8)}px)`;
    },
  };
  let examFiles = null;
  const ctx = {
    data, shared, stage, layers, labels, markers, lines, ui,
    /** 検査だけで使うファイル。初めて検査を開いたときに読み、読めなければ null（ほかの入口は使える）。次に開くと読み直す。 */
    loadExam: () => (examFiles ??= Promise.all(['./data/rig.json', './data/animations.json', './data/symptoms/index.json'].map(getJson))
      .then(([rig, { animations }, { symptoms }]) => ({ rig, animations, symptoms, body: new Body(stage, layers, rig) }))
      .catch(err => { console.warn('検査のデータを読み込めませんでした', err); examFiles = null; return null; })),
    /** 評価の基本と、運動の練習。読めなければ null。 */
    loadLessons: () => getJson('./data/lessons.json').catch(err => { console.warn('評価の基本と運動の練習を読み込めませんでした', err); return null; }),
    /** 原因の候補ごとの施術。候補の名前は症状のデータにあるので、一緒に読む。[症状, 施術] の並び。 */
    loadCare: () => getJson('./data/care/index.json')
      .then(({ care }) => Promise.all(care.map(c => Promise.all([getJson(`./data/symptoms/${c.symptom}.json`), getJson(`./data/care/${c.file}`)]))))
      .catch(err => { console.warn('施術のデータを読み込めませんでした', err); return null; }),
    /** 筋肉の起始・停止・支配神経・作用の表。読めなければ null。 */
    loadMuscles: () => getJson('./data/muscles.json').catch(err => { console.warn('筋肉の表を読み込めませんでした', err); return null; }),
    /** 科目のファイル。開いた科目だけを読む。読めなければ null。 */
    loadStudyFile: file => getJson(`./data/study/${file}`).catch(err => { console.warn('科目のデータを読み込めませんでした', err); return null; }),
    /** 部位ごとの検査の一覧。症状の流れにある検査も一緒に並べるので、症状のデータも読む。 */
    loadTests: symptoms => getJson('./data/tests/index.json')
      .then(async index => [index, await Promise.all(index.files.map(f => getJson(`./data/tests/${f}`))), await Promise.all(symptoms.map(s => getJson(`./data/symptoms/${s.file}`)))])
      .catch(err => { console.warn('検査の一覧を読み込めませんでした', err); return null; }),
    /** 症状ごとの、背景の要因。読めなければ null。 */
    loadBackground: ({ background }) => getJson(`./data/background/${background}`).catch(err => { console.warn('背景の要因を読み込めませんでした', err); return null; }),
    /** 症状のデータは大きいので、開いたときに読む。読めなければ null。 */
    loadSymptom: ({ file }) => getJson(`./data/symptoms/${file}`).catch(err => { console.warn('症状のデータを読み込めませんでした', err); return null; }),
    go(path, { replace: swap = false } = {}) {
      if (location.hash === `#/${path}`) return route();
      if (swap) { history.replaceState(null, '', `#/${path}`); route(); } else location.hash = `#/${path}`;
    },
    /** ツボの分け方のオンオフ。ツボの画面・図鑑・クイズで同じ設定を使う。 */
    toggleTier(id) { if (!shared.tiers.delete(id)) shared.tiers.add(id); this.persistView(); },
    persistView() { this.keep(saveView(localStorage, shared)); },
    persist() { this.keep(save(localStorage, shared)); },
    /** 保存できなかったときに知らせる。 */
    keep(ok) { status.show('save', !ok && h('span', {}, 'この端末に保存できませんでした。ブラウザの保存容量か設定を確かめてください'), 6000); },
  };
  ctx.display = new DisplayControls({ top: $('stage-top'), bottom: $('stage-bottom'), status, stage, layers, onChange: () => { current?.refresh3d(); updateFixedLabels(); } });

  // 神経と臓器の名前は、どの入口でも同じように出す
  for (const [kind, list] of [['nerve', data.nerveLabels], ['organ', data.organLabels]]) {
    for (const l of list) labels.add(`${kind}:${l.name}`, h('div', { class: kind }, h('ruby', {}, l.name, h('rt', {}, l.kana))), [l.pos]);
  }
  function updateFixedLabels() {
    const s = ctx.display.state;
    for (const l of data.nerveLabels) labels.set(`nerve:${l.name}`, { show: s.nerveLabels && s.layers.nerve.visible, priority: 1 });
    for (const l of data.organLabels) labels.set(`organ:${l.name}`, { show: s.organLabels && s.layers.organ.visible, priority: 1 });
  }

  const sections = Object.fromEntries(SECTIONS.map(([id, , , create]) => [id, create(ctx)]));
  const links = SECTIONS.map(([id, label, ic]) => h('a', { href: `#/${id}`, dataset: { section: id }, onclick: () => { if (app.dataset.sheet === 'low') app.dataset.sheet = 'mid'; } }, icon(ic), label));
  replace($('nav'), h('img', { class: 'brand', src: './favicon.svg', alt: '経穴・経絡 3D逆引きスタディ' }), links);

  function route() {
    const [id = '', ...rest] = readHash();
    const known = Object.hasOwn(sections, id), section = known ? sections[id] : sections.points;
    if (section !== current) {
      current?.leave();
      ui.tooltip(null);
      ui.hideDetail();
      ui.collapse();
      for (const key of ['part', 'hint', 'tour']) status.show(key, null);
      current = section;
      const name = SECTIONS.find(([k]) => sections[k] === section)[0];
      app.dataset.section = name;
      links.forEach(a => (a.dataset.section === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
      ui.panel.scrollTop = 0;
      section.enter();
    }
    section.route(known ? rest : []);
  }
  addEventListener('hashchange', route);
  // 選んであるものをもう一度押したら、もう一度そこへ寄る
  addEventListener('click', e => { if (e.target.closest?.('a[href^="#/"]')?.hash === location.hash) current.refocus?.(); });
  stage.canvas.addEventListener('pointerdown', () => current.touched?.());
  stage.onTap(ndc => current.tap?.(ndc));
  stage.onHover((ndc, at) => { if (matchMedia('(hover: hover)').matches) ui.tooltip(ndc ? current.hover?.(ndc) : null, at); });

  addEventListener('keydown', e => {
    // 図を大きく見ている間は、下の画面のショートカットを動かさない（Esc は、図を閉じるだけにする）
    if (e.target.closest?.('input, textarea, select') || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 'escape') { if (!$('display-menu').hidden) ctx.display.toggleMenu(false); else current.escape?.(); }
    else if (key === 'r') { if (current.home) current.home(); else stage.home(); }
    else if (key === 'l') ctx.display.cycleLabels();
    else { const layer = { m: 'muscle', b: 'bone', o: 'organ', s: 'skin', n: 'nerve' }[key]; if (layer) ctx.display.setLayer(layer, { visible: !ctx.display.state.layers[layer].visible }); }
  });
  sheet(app, $('sheet-handle'));
  route();
}

/** URL の # より後ろ。壊れた書き方なら、最初の画面として扱う。 */
function readHash() {
  try { return decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/'); } catch { return []; }
}

/** スマホで、一覧と 3D の割合を変えるつまみ。引くか、押すたびに 1 段ずつ変わる。 */
function sheet(app, handle) {
  const steps = ['low', 'mid', 'high'];
  const move = d => { app.dataset.sheet = steps[Math.max(0, Math.min(2, steps.indexOf(app.dataset.sheet) + d))]; };
  let from = null, dragged = false;
  handle.addEventListener('pointerdown', e => { from = e.clientY; dragged = false; handle.setPointerCapture(e.pointerId); });
  handle.addEventListener('pointermove', e => {
    if (from === null || Math.abs(e.clientY - from) < 45) return;
    move(e.clientY < from ? 1 : -1);
    from = e.clientY;
    dragged = true;
  });
  handle.addEventListener('pointerup', () => { from = null; });
  handle.addEventListener('click', () => { if (!dragged) app.dataset.sheet = steps[(steps.indexOf(app.dataset.sheet) + 1) % 3]; dragged = false; });
}

$('boot-retry').addEventListener('click', boot);
boot();
