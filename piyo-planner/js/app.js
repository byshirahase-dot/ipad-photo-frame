// アプリの入口：状態の読み書き・画面の切り替え・1日の終わりの判定
import { load, save } from './store.js';
import { evaluateDays, dateKey } from './logic.js';
import { ITEMS } from './items.js';
import { renderPlan } from './plan.js';
import { renderRoad } from './road.js';
import { renderCollection } from './collection.js';
import { renderGames } from './games.js';
import { renderSettings } from './settings.js';
import { showEvents } from './celebrate.js';

const viewEl = document.getElementById('view');
const routes = { plan: renderPlan, road: renderRoad, collection: renderCollection, games: renderGames, settings: renderSettings };

let lastUp = { x: -999, y: -999, t: 0 };
window.addEventListener('pointerup', (e) => { lastUp = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);

export const ctx = {
  state: load(),
  ui: { dayOffset: 0 },
  itemsById: Object.fromEntries(ITEMS.map((i) => [i.id, i])),
  save() { save(ctx.state); updateBadge(); },
  route() { return (location.hash.slice(1) || 'plan').split('?')[0]; },
  render() {
    const r = routes[ctx.route()] ? ctx.route() : 'plan';
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.route === r));
    document.body.dataset.route = r;
    routes[r](viewEl, ctx);
    updateBadge();
  },
  toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('show'), 2200);
  },
  /** モーダルを出す。buttons: [{label, cls, onClick}]。閉じたら resolve */
  modal({ html, buttons = [{ label: 'とじる' }], cls = '' }) {
    return new Promise((resolve) => {
      const root = document.getElementById('modal-root');
      const wrap = document.createElement('div');
      wrap.className = `modal-backdrop ${cls}`;
      wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="modal-body">${html}</div><div class="modal-buttons"></div></div>`;
      const btns = wrap.querySelector('.modal-buttons');
      const close = (v) => { wrap.remove(); resolve(v); };
      // 指を離した瞬間に開いたモーダルへ、続けて届く click（ゴーストクリック）で ボタンが押されたり 閉じたりしないようにする
      const openedAt = Date.now();
      const opener = { ...lastUp };
      const settled = () => Date.now() - openedAt > 400;
      // 開いた直後に、開いたときと同じ場所へ来る click は ゴーストクリックなので すてる
      const ghost = (e) => Date.now() - openedAt < 600 && opener.t > openedAt - 800
        && Math.hypot(e.clientX - opener.x, e.clientY - opener.y) < 24;
      wrap.addEventListener('click', (e) => { if (ghost(e)) { e.stopPropagation(); e.preventDefault(); } }, true);
      buttons.forEach((b, i) => {
        const el = document.createElement('button');
        el.className = `btn ${b.cls || (i === buttons.length - 1 ? 'btn-primary' : '')}`;
        el.textContent = b.label;
        el.addEventListener('click', () => {
          const keep = b.onClick?.(wrap);
          if (keep !== false) close(b.value ?? b.label);
        });
        btns.appendChild(el);
      });
      wrap.addEventListener('click', (e) => { if (e.target === wrap && settled()) close(null); });
      root.appendChild(wrap);
    });
  },
  /** 締め時刻を過ぎた日をまとめて判定して、結果の演出を出す */
  async checkDays() {
    const events = evaluateDays(ctx.state, new Date(), ITEMS.map((i) => i.id));
    if (!events.length) return;
    ctx.save();
    ctx.render();
    await showEvents(ctx, events);
    ctx.render();
  },
};

function updateBadge() {
  document.getElementById('streak-badge').innerHTML = `れんぞく <b>${ctx.state.streak.count}</b> にち`;
}

let lastDayKey = dateKey(new Date());
window.addEventListener('hashchange', () => ctx.render());
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
function tick() {
  const k = dateKey(new Date());
  if (k !== lastDayKey) { lastDayKey = k; if (!document.querySelector('.dragging-active')) ctx.render(); }
  if (!document.querySelector('.modal-backdrop') && !document.body.classList.contains('dragging-active')) ctx.checkDays();
  document.dispatchEvent(new CustomEvent('piyo:tick'));
}
setInterval(tick, 30 * 1000);

// iPadで指を動かしたときに画面ごとスクロールしないように（ドラッグ中だけ）
document.addEventListener('touchmove', (e) => {
  if (document.body.classList.contains('dragging-active')) e.preventDefault();
}, { passive: false });

ctx.render();
ctx.checkDays();
window.__piyo = ctx; // テスト用

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
