// ひよこのパネル：ひよこ・ふきだし・ごはん
import { chickSVG, growthStage, STAGE_NAMES } from './chick.js';
import { getDay, feed, dateKey, isTodoComplete, findOverlaps, fmtTime } from './logic.js';
import { triviaFor } from './trivia.js';
import { wordFor } from './eiken.js';

const SEED = `<svg viewBox="0 0 40 40" class="seed-svg"><ellipse cx="20" cy="22" rx="11" ry="14" fill="#F6C66B" stroke="#C98A2E" stroke-width="2.5"/><path d="M15 16 Q20 12 25 16" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".7"/></svg>`;

export function chickMarkup(ctx, mood) {
  const st = ctx.state;
  return chickSVG({
    stage: growthStage(st.chick.fedCount),
    mood: mood || (st.chick.crying ? 'cry' : 'normal'),
    equipped: st.equipped,
    items: ctx.itemsById,
  });
}

/** 重なっている ところを ぴよちゃんが おしえる */
export function overlapMessage(ctx, key) {
  const ov = findOverlaps(ctx.state, key);
  if (!ov.length) return null;
  const o = ov[0];
  const more = ov.length > 1 ? `（ほかにも ${ov.length - 1}こ）` : '';
  return `${fmtTime(o.start)}から ${fmtTime(o.end)}が かさなっちゃってるよ！<small>「${o.names[0]}」と「${o.names[1]}」${more}</small>`;
}

function message(ctx, key) {
  const st = ctx.state;
  const day = getDay(st, key);
  const isToday = key === dateKey(new Date());
  if (st.chick.crying) return st.chick.food > 0 ? 'えーん… ごはん ちょうだい' : 'えーん… えーん…';
  if (st.chick.food > 0) return 'ごはん ちょうだい！ ぴよ！';
  if (!isToday) return day.todos.length ? 'あしたも いっしょに がんばろうね' : 'あしたの よていを つくろう！';
  if (day.todos.length && day.todos.every((t) => isTodoComplete(day, t))) return 'ぜんぶ おわったね！ すごい！';
  if (day.todos.length) return 'おわったら ○を おしてね';
  return 'きょうは なにを する？';
}

export function renderPanel(el, ctx, key) {
  const st = ctx.state;
  const food = st.chick.food;
  const shown = Math.min(food, 8);
  const stage = growthStage(st.chick.fedCount);
  const ov = overlapMessage(ctx, key);
  el.innerHTML = `<div class="bubble ${ov ? 'alert' : ''}">${ov || message(ctx, key)}</div>
    <div class="chick-stage" aria-label="ひよこ">${chickMarkup(ctx)}<div class="fx"></div></div>
    <div class="stage-name">${STAGE_NAMES[stage]}</div>
    <div class="food-tray ${food ? '' : 'empty'}">
      <div class="food-label">ごはん <b>${food}</b>こ</div>
      <div class="foods">${Array.from({ length: shown }, (_, i) => `<button class="food" data-i="${i}" aria-label="ごはん">${SEED}</button>`).join('')}</div>
      ${food ? '<div class="food-hint">ひよこに ひっぱるか タップしてね</div>' : '<div class="food-hint">やることが おわると もらえるよ</div>'}
    </div>
    ${triviaCard(key)}
    ${wordCard(ctx)}`;

  el.querySelectorAll('.food').forEach((f) => f.addEventListener('pointerdown', (e) => startFoodDrag(e, f, el, ctx, key)));
  bindWord(el, ctx);
}

/** えいごカード：🔊で よみあげ／カードを タップで つぎの たんご */
function bindWord(el, ctx) {
  const card = el.querySelector('.eigo');
  if (!card) return;
  card.querySelector('.say')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const w = wordFor(dateKey(new Date()), ctx.ui.wordShift || 0);
    speak(`${w.word}. ${w.example}`);
  });
  card.addEventListener('click', () => {
    ctx.ui.wordShift = (ctx.ui.wordShift || 0) + 1;
    const t = document.createElement('div');
    t.innerHTML = wordCard(ctx);
    card.replaceWith(t.firstElementChild);
    bindWord(el, ctx);
  });
}

const POS = { 'めいし': 'めいし（もの・ことの なまえ）', 'どうし': 'どうし（うごき）', 'けいようし': 'けいようし（ようす）', 'ふくし': 'ふくし' };
function wordCard(ctx) {
  const w = wordFor(dateKey(new Date()), ctx.ui.wordShift || 0);
  if (!w) return '';
  const say = 'speechSynthesis' in window ? '<button class="say" aria-label="よみあげる">🔊</button>' : '';
  return `<div class="eigo"><div class="eigo-kind">ぴよちゃんの えいご（英けん3きゅう）${say}</div>
    <div class="eigo-word" lang="en">${w.word}</div>
    <div class="eigo-mean">${w.meaning}<small>${POS[w.pos] || w.pos}</small></div>
    <div class="eigo-ex" lang="en">${w.example}</div>
    <div class="eigo-tr">${w.translation}</div>
    <div class="eigo-next">タップで つぎの たんご ▶</div></div>`;
}

function speak(text) {
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.8;
    const v = speechSynthesis.getVoices().find((x) => x.lang?.startsWith('en-US')) || speechSynthesis.getVoices().find((x) => x.lang?.startsWith('en'));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch { /* よみあげが つかえない とき */ }
}

function triviaCard(key) {
  const t = triviaFor(dateKey(new Date()));
  if (!t) return '';
  return `<div class="trivia"><div class="trivia-kind">ぴよちゃんの ${t.kind}</div>
    <div class="trivia-title">${t.title}</div><div class="trivia-text">${t.text}</div></div>`;
}

function startFoodDrag(e, foodEl, panel, ctx, key) {
  const stageEl = panel.querySelector('.chick-stage');
  const x0 = e.clientX, y0 = e.clientY;
  let ghost = null;
  const pid = e.pointerId;
  const move = (ev) => {
    if (ev.pointerId !== pid) return;
    if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) {
      ghost = document.createElement('div');
      ghost.className = 'food-ghost';
      ghost.innerHTML = SEED;
      document.body.appendChild(ghost);
      document.body.classList.add('dragging-active');
      foodEl.classList.add('lifting');
    }
    if (ghost) {
      ev.preventDefault();
      ghost.style.transform = `translate(${ev.clientX - 22}px, ${ev.clientY - 22}px)`;
      stageEl.classList.toggle('hot', hit(stageEl, ev));
    }
  };
  const end = (ev) => {
    if (ev.pointerId !== pid) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', cancel);
    document.body.classList.remove('dragging-active');
    stageEl.classList.remove('hot');
    if (!ghost) { flyTo(foodEl, stageEl, () => doFeed(panel, ctx, key)); return; }
    ghost.remove();
    if (hit(stageEl, ev)) doFeed(panel, ctx, key);
    else foodEl.classList.remove('lifting');
  };
  const cancel = (ev) => { if (ev.pointerId !== pid) return; ghost?.remove(); foodEl.classList.remove('lifting'); document.body.classList.remove('dragging-active'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', cancel); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', cancel);
}

function hit(el, ev) {
  const r = el.getBoundingClientRect();
  return ev.clientX >= r.left - 20 && ev.clientX <= r.right + 20 && ev.clientY >= r.top - 20 && ev.clientY <= r.bottom + 20;
}

function flyTo(from, to, done) {
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const g = document.createElement('div');
  g.className = 'food-ghost flying';
  g.innerHTML = SEED;
  g.style.transform = `translate(${a.left}px, ${a.top}px)`;
  document.body.appendChild(g);
  from.classList.add('lifting');
  requestAnimationFrame(() => requestAnimationFrame(() => {
    g.style.transform = `translate(${b.left + b.width / 2 - 22}px, ${b.top + b.height * 0.55 - 22}px) scale(.6)`;
  }));
  setTimeout(() => { g.remove(); done(); }, 420);
}

function doFeed(panel, ctx, key) {
  const r = feed(ctx.state);
  if (!r) return;
  ctx.save();
  const stageEl = panel.querySelector('.chick-stage');
  stageEl.innerHTML = `${chickMarkup(ctx, 'happy')}<div class="fx">${'<span class="heart">♥</span>'.repeat(5)}</div>`;
  stageEl.classList.add('yay');
  panel.querySelector('.bubble').textContent = r.wasCrying ? 'げんき でたよ！ ありがとう！' : 'おいしい！ ありがとう！';
  const food = ctx.state.chick.food;
  panel.querySelector('.food-label b').textContent = food;
  panel.querySelector('.food .lifting, .food.lifting')?.remove();
  if (!food) panel.querySelector('.food-tray').classList.add('empty');
  clearTimeout(panel._t);
  panel._t = setTimeout(() => {
    if (!panel.isConnected) return;
    renderPanel(panel, ctx, key);
    if (r.grew) {
      ctx.modal({
        cls: 'celebrate',
        html: `<div class="big-chick">${chickMarkup(ctx, 'happy')}</div><h3>ひよこが おおきく なったよ！</h3><p class="lead">「${STAGE_NAMES[r.stage]}」に なった！</p>`,
        buttons: [{ label: 'やったー！' }],
      });
    }
  }, 1700);
}

/** チェックを押したところから「+1 ごはん」がふわっと出る */
export function flyFood(fromEl, text) {
  const r = fromEl.getBoundingClientRect();
  const t = document.createElement('div');
  t.className = 'plus-food';
  t.textContent = text;
  t.style.left = `${r.left + r.width / 2}px`;
  t.style.top = `${r.top}px`;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1200);
}
