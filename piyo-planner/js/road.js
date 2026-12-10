// みち（すごろく）
import { isMilestone, nextMilestone, prevMilestone } from './logic.js';
import { chickMarkup } from './panel.js';

const GIFT = `<svg viewBox="0 0 40 40" class="gift"><rect x="6" y="16" width="28" height="20" rx="3" fill="#FF8FA3" stroke="#C94F6A" stroke-width="2"/><rect x="4" y="11" width="32" height="8" rx="2" fill="#FFB3C1" stroke="#C94F6A" stroke-width="2"/><rect x="18" y="11" width="5" height="25" fill="#FFE27A"/><path d="M20 11 Q12 2 9 8 Q10 12 20 11 Q28 2 31 8 Q30 12 20 11" fill="#FFE27A" stroke="#D9A520" stroke-width="1.5"/></svg>`;
const MAX_CELLS = 64;

/** 表示する範囲：つぎ（入るなら その次も）のマイルストーンまで見えるようにする */
export function roadWindow(settings, count) {
  const next = nextMilestone(settings, count) ?? count + 10;
  let lo = next > MAX_CELLS - 1 ? prevMilestone(settings, count) : 0;
  let hi = next;
  const next2 = nextMilestone(settings, next);
  if (next2 && next2 - lo < MAX_CELLS) hi = next2;
  return { lo, hi };
}

export function roadHTML(ctx, count, { hop = false } = {}) {
  const s = ctx.state.settings;
  const { lo, hi } = roadWindow(s, count);
  const COLS = hi - lo + 1 > 30 ? 10 : 7;
  const cells = [];
  for (let n = lo; n <= hi; n++) {
    const i = n - lo;
    const row = Math.floor(i / COLS);
    const col = row % 2 === 0 ? i % COLS : COLS - 1 - (i % COLS);
    const ms = isMilestone(s, n);
    const here = n === count;
    cells.push(`<div class="cell ${ms ? 'ms' : ''} ${n < count ? 'past' : ''} ${here ? 'here' : ''} ${n === 0 ? 'start' : ''}"
      style="grid-row:${row + 1};grid-column:${col + 1}" data-n="${n}">
      <span class="num">${n === 0 ? 'スタート' : n}</span>${ms ? GIFT : ''}
      ${here ? `<div class="road-chick ${hop ? 'hop' : ''}">${chickMarkup(ctx, ctx.state.chick.crying ? 'cry' : 'happy')}</div>` : ''}
    </div>`);
  }
  return `<div class="road-board" style="--cols:${COLS}" data-cols="${COLS}">${cells.join('')}</div>`;
}

export function renderRoad(root, ctx) {
  const st = ctx.state;
  const c = st.streak.count;
  const next = nextMilestone(st.settings, c);
  root.innerHTML = `<section class="road">
    <div class="road-head">
      <div class="streak-big"><span>れんぞく</span><b data-testid="streak">${c}</b><span>にち</span></div>
      <div class="road-info">
        ${next ? `<p>つぎの プレゼントまで あと <b>${next - c}</b> にち 🎁</p>` : ''}
        <p class="small">いちばん ながい きろく：${st.streak.best} にち</p>
        <p class="small">やることを ぜんぶ おわらせると 1マス すすむよ。のこっていると スタートに もどるよ。</p>
      </div>
    </div>
    ${roadHTML(ctx, c)}
  </section>`;
  root.querySelector('.cell.here')?.scrollIntoView({ block: 'center' });
}
