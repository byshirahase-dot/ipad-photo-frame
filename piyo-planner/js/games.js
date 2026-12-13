// ごほうびの ミニゲーム：えいご たんご（英検3級）／わりざん（九九の ぎゃく）
import { dateKey, ensureDay } from './logic.js';
import { makeDivision, makeEigo, gameUnlocked, recordGame, ROUND } from './quiz.js';
import { chickMarkup } from './panel.js';

const GAMES = {
  'eigo-en': { icon: '🔤', title: 'えいご → いみ', sub: '英けん3きゅうの たんご' },
  'eigo-ja': { icon: '🗾', title: 'いみ → えいご', sub: '英けん3きゅうの たんご' },
  waru: { icon: '➗', title: 'わりざん', sub: '九九の ぎゃく' },
};
let play = null; // { kind, qs, i, score, started, ms, busy }

const sec = (ms) => `${Math.round(ms / 100) / 10}びょう`;

export function renderGames(root, ctx) {
  if (play) return play.done ? renderResult(root, ctx) : renderQuestion(root, ctx);
  const st = ctx.state;
  const today = dateKey(new Date());
  ensureDay(st, today);
  const lock = gameUnlocked(st, today);
  const rec = (k) => st.games?.[k];
  root.innerHTML = `<section class="games">
    <h2 class="games-title">ゲーム</h2>
    ${lock.ok ? `<p class="games-lead">やることが ぜんぶ おわったね！ すきな ゲームで あそんでね</p>
      <div class="game-menu">${Object.entries(GAMES).map(([k, g]) => `<button class="game-card" data-game="${k}">
        <span class="gc-ico">${g.icon}</span><b>${g.title}</b><small>${g.sub}</small>
        <small class="gc-best">${rec(k)?.plays ? `さいこう ${rec(k).best}/${ROUND}${rec(k).bestMs ? `・${sec(rec(k).bestMs)}` : ''}` : 'まだ あそんで いないよ'}</small></button>`).join('')}</div>`
    : `<div class="game-lock"><div class="gl-chick">${chickMarkup(ctx, 'normal')}</div>
        <p class="gl-msg">きょうの やることが ぜんぶ おわったら あそべるよ！</p>
        <p class="gl-left">あと <b>${lock.left}</b>こ</p>
        <a class="btn btn-primary" href="#plan">よていを みる</a></div>`}
  </section>`;
  root.querySelectorAll('[data-game]').forEach((b) => b.addEventListener('click', () => {
    const kind = b.dataset.game;
    const qs = kind === 'waru' ? makeDivision() : makeEigo(Math.random, kind === 'eigo-en' ? 'en' : 'ja');
    play = { kind, qs, i: 0, score: 0, started: Date.now(), busy: false };
    renderGames(root, ctx);
  }));
}

function renderQuestion(root, ctx) {
  const q = play.qs[play.i];
  const dots = play.qs.map((_, i) => `<i class="${i < play.i ? (play.qs[i].ok ? 'ok' : 'ng') : i === play.i ? 'now' : ''}"></i>`).join('');
  const prompt = play.kind === 'waru'
    ? `<div class="g-math">${q.text} = <span class="g-blank">?</span></div>`
    : play.kind === 'eigo-en'
      ? `<div class="g-word" lang="en">${q.text}</div><button class="say g-say" aria-label="よみあげ">🔊</button>`
      : `<div class="g-mean">${q.text}</div>`;
  const choices = play.kind === 'waru'
    ? `<div class="g-pad">${Array.from({ length: 9 }, (_, i) => `<button class="g-choice num" data-v="${i + 1}" ${i + 1 === q.answer ? 'data-ok="1"' : ''}>${i + 1}</button>`).join('')}</div>`
    : `<div class="g-choices">${q.choices.map((c, i) => `<button class="g-choice" data-v="${i}" ${i === q.answer ? 'data-ok="1"' : ''} ${play.kind === 'eigo-ja' ? 'lang="en"' : ''}>${c}</button>`).join('')}</div>`;
  root.innerHTML = `<section class="games playing">
    <div class="g-top"><button class="btn mini g-quit">やめる</button><div class="g-dots">${dots}</div><div class="g-score">⭐ ${play.score}</div></div>
    <div class="g-q">${prompt}</div>
    ${choices}
    <div class="g-feedback" aria-live="polite"></div>
  </section>`;
  root.querySelector('.g-quit').addEventListener('click', () => { play = null; renderGames(root, ctx); });
  root.querySelector('.g-say')?.addEventListener('click', () => speak(q.word.word));
  root.querySelectorAll('.g-choice').forEach((b) => b.addEventListener('click', () => answer(root, ctx, b)));
}

function answer(root, ctx, btn) {
  if (play.busy) return;
  play.busy = true;
  const q = play.qs[play.i];
  const ok = btn.dataset.ok === '1';
  q.ok = ok;
  if (ok) play.score += 1;
  btn.classList.add(ok ? 'ok' : 'ng');
  root.querySelector('.g-choice[data-ok="1"]').classList.add('ok');
  const fb = root.querySelector('.g-feedback');
  const right = play.kind === 'waru' ? q.answer : q.choices[q.answer];
  fb.className = `g-feedback ${ok ? 'ok' : 'ng'}`;
  fb.innerHTML = ok ? 'せいかい！ ぴよ！' : `ざんねん… こたえは <b>${right}</b>`;
  if (play.kind === 'waru') root.querySelector('.g-blank').textContent = q.answer;
  root.querySelector('.g-score').textContent = `⭐ ${play.score}`;
  if (play.kind !== 'waru' && ok) speak(q.word.word);
  const cur = play;
  setTimeout(() => {
    if (play !== cur || ctx.route() !== 'games') return;
    play.busy = false;
    play.i += 1;
    if (play.i >= play.qs.length) {
      play.done = true;
      play.ms = Date.now() - play.started;
      play.record = recordGame(ctx.state, play.kind, { score: play.score, ms: play.kind === 'waru' ? play.ms : null });
      ctx.save();
    }
    renderGames(root, ctx);
  }, ok ? 700 : 1500);
}

function renderResult(root, ctx) {
  const g = GAMES[play.kind];
  const perfect = play.score === ROUND;
  root.innerHTML = `<section class="games result">
    <div class="gr-chick">${chickMarkup(ctx, play.score >= ROUND * 0.6 ? 'happy' : 'normal')}</div>
    <h3 class="gr-title">${perfect ? 'ぜんもん せいかい！ すごい！' : `${ROUND}もん中 ${play.score}もん せいかい！`}</h3>
    <p class="gr-sub">${g.icon} ${g.title}${play.kind === 'waru' ? `・${sec(play.ms)}` : ''}</p>
    ${play.record ? '<p class="gr-new">🎉 しんきろく！</p>' : ''}
    <div class="gr-btns"><button class="btn btn-primary gr-again">もういちど</button><button class="btn gr-menu">ほかの ゲーム</button></div>
  </section>`;
  const kind = play.kind;
  root.querySelector('.gr-again').addEventListener('click', () => {
    play = null;
    renderGames(root, ctx);
    root.querySelector(`[data-game="${kind}"]`)?.click();
  });
  root.querySelector('.gr-menu').addEventListener('click', () => { play = null; renderGames(root, ctx); });
}

export function speak(text) {
  try {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.8;
    speechSynthesis.speak(u);
  } catch { /* よみあげ できない ときは なにもしない */ }
}

/** テスト用：あそんでいる とちゅうを けす */
export function resetGames() { play = null; }
