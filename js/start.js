// アプリの部品（js のファイル）を読み損ねたときの知らせ。main.js が動き出す前の失敗なので、これだけは単独で動く普通のスクリプトにする。
addEventListener('error', e => {
  if (e.target?.type !== 'module') return;
  const $ = id => document.getElementById(id);
  $('boot-title').textContent = 'アプリを読み込めませんでした';
  $('boot-detail').textContent = '通信の状態を確かめて、もう一度読み込んでください。';
  $('boot-retry').hidden = false;
  $('boot-retry').addEventListener('click', () => location.reload());
}, true);
