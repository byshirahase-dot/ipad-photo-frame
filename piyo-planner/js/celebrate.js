// 1日の終わりの判定結果の演出
import { roadHTML } from './road.js';
import { chickMarkup } from './panel.js';
import { itemPreviewSVG } from './items.js';

const confetti = () => `<div class="confetti">${Array.from({ length: 24 }, (_, i) =>
  `<i style="--x:${(i * 37) % 100}%;--d:${(i % 6) * 0.15}s;--h:${(i * 47) % 360}"></i>`).join('')}</div>`;

export async function showEvents(ctx, events) {
  const st = ctx.state;
  for (const ev of events.filter((e) => e.type === 'milestone')) {
    const item = ev.itemId && ctx.itemsById[ev.itemId];
    await ctx.modal({
      cls: 'celebrate gift-modal',
      html: `${confetti()}<p class="lead">れんぞく <b>${ev.count}</b> にち たっせい！</p>
        <div class="gift-reveal">${item ? itemPreviewSVG(item) : '<div class="star-big">★</div>'}</div>
        <h3>${item ? `スペシャルアイテム「${item.name}」を もらったよ！` : 'きらきらスターを もらったよ！'}</h3>
        ${item ? '<p>コレクションで ひよこに つけてみよう</p>' : ''}`,
      buttons: [{ label: 'やったー！' }],
    });
  }
  const last = events[events.length - 1];
  if (last.type === 'reset') {
    await ctx.modal({
      cls: 'sad',
      html: `<div class="big-chick">${chickMarkup(ctx, 'cry')}</div>
        <h3>おわっていない やることが あったよ</h3>
        <p>ひよこは スタートに もどっちゃった。<br>おわらなかった ぶんは、つぎの日の「やること」に はいったよ。<br>ごはんを あげると げんきに なるよ。また がんばろう！</p>`,
      buttons: [{ label: 'うん、がんばる' }],
    });
  } else if (last.type === 'advance' || last.type === 'milestone') {
    await ctx.modal({
      cls: 'celebrate',
      html: `<h3>ぜんぶ おわったね！ 1マス すすんだよ</h3>
        <p class="lead">れんぞく <b>${st.streak.count}</b> にち</p>
        <div class="mini-road">${roadHTML(ctx, st.streak.count, { hop: true })}</div>`,
      buttons: [{ label: 'やったね！' }],
    });
  }
}
