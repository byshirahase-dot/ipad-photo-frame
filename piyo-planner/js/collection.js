// コレクション：もらったアイテムを見る・ひよこにつける・へやにかざる
import { ITEMS, roomSVG, itemPreviewSVG } from './items.js';
import { chickSVG, growthStage, STAGE_NAMES, GROWTH_STEPS } from './chick.js';

export function renderCollection(root, ctx) {
  const st = ctx.state;
  const owned = new Set(st.items.map((i) => i.itemId));
  const eq = st.equipped;
  const isOn = (it) => (it.slot === 'room' ? eq.room[it.spot] === it.id : eq[it.slot] === it.id);
  const stage = growthStage(st.chick.fedCount);
  const nextGrow = GROWTH_STEPS[stage + 1];
  const chick = chickSVG({ stage, mood: st.chick.crying ? 'cry' : 'normal', equipped: eq, items: ctx.itemsById })
    .replace('<svg ', '<svg width="200" height="200" ');

  root.innerHTML = `<section class="collection">
    <div class="room-wrap">${roomSVG(eq.room, chick)}</div>
    <div class="grow-info">
      <b>${STAGE_NAMES[stage]}</b>　ごはんを あげた かず：${st.chick.fedCount}かい
      ${nextGrow ? `（あと ${nextGrow - st.chick.fedCount}かいで おおきく なるよ）` : ''}
      ${st.stars ? `<span class="stars">★ × ${st.stars}</span>` : ''}
    </div>
    <h2>コレクション <small>${owned.size} / ${ITEMS.length}</small></h2>
    <div class="item-grid">
      ${ITEMS.map((it) => owned.has(it.id)
        ? `<button class="item-card ${isOn(it) ? 'on' : ''}" data-item="${it.id}">
            <div class="item-pic">${itemPreviewSVG(it)}</div>
            <div class="item-name">${it.name}</div>
            <div class="item-act">${isOn(it) ? 'つけてる ✓' : it.slot === 'room' ? 'かざる' : 'つける'}</div></button>`
        : `<div class="item-card locked"><div class="item-pic">？</div><div class="item-name">？？？</div><div class="item-act">れんぞくで もらえる</div></div>`).join('')}
    </div>
  </section>`;

  root.querySelectorAll('button.item-card').forEach((b) => b.addEventListener('click', () => {
    const it = ctx.itemsById[b.dataset.item];
    if (it.slot === 'room') {
      if (eq.room[it.spot] === it.id) delete eq.room[it.spot];
      else eq.room[it.spot] = it.id;
    } else {
      eq[it.slot] = eq[it.slot] === it.id ? null : it.id;
    }
    ctx.save();
    ctx.render();
  }));
}
