// ミニゲームの もんだいづくり（DOMなし）
import { WORDS } from './eiken.js';
import { getDay, isTodoComplete } from './logic.js';

export const ROUND = 10; // 1回の もんだいの かず

const shuffle = (arr, rng) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/** わりざん（九九の ぎゃく）：a×b ÷ a = b。a は 2〜9、こたえは 1〜9。おなじ もんだいは でない */
export function makeDivision(rng = Math.random, n = ROUND) {
  const all = [];
  for (let a = 2; a <= 9; a++) for (let b = 1; b <= 9; b++) all.push({ a, b });
  return shuffle(all, rng).slice(0, n).map(({ a, b }) => ({ text: `${a * b} ÷ ${a}`, answer: b }));
}

/** えいご たんご：mode 'en'＝えいご→いみ／'ja'＝いみ→えいご。4つの こたえの うち 1つが せいかい */
export function makeEigo(rng = Math.random, mode = 'en', n = ROUND, words = WORDS) {
  const picks = shuffle(words, rng).slice(0, n);
  return picks.map((w) => {
    const label = (x) => (mode === 'en' ? x.meaning : x.word);
    const parts = (x) => x.meaning.split(/[／・、]/).map((p) => p.trim());
    const clash = (x) => x.word === w.word || parts(x).some((p) => parts(w).includes(p)); // いみが かさなる ものは まちがいに しない
    const others = shuffle(words.filter((x) => x !== w && !clash(x)), rng);
    const wrong = [];
    for (const x of others) { if (!wrong.some((y) => label(y) === label(x))) wrong.push(x); if (wrong.length === 3) break; }
    const choices = shuffle([w, ...wrong], rng).map(label);
    return { word: w, text: mode === 'en' ? w.word : w.meaning, choices, answer: choices.indexOf(label(w)) };
  });
}

/** ゲームで あそべるか：「いつでも」か、きょうの やることが ない／ぜんぶ おわった とき */
export function gameUnlocked(state, todayKey) {
  if (state.settings.gameRule === 'always') return { ok: true, left: 0 };
  const day = getDay(state, todayKey);
  const left = day.todos.filter((t) => !isTodoComplete(day, t)).length;
  return { ok: left === 0, left };
}

/** けっかを きろく（いちばん よい てん・はやさ） */
export function recordGame(state, game, { score, ms }) {
  state.games ||= {};
  const g = (state.games[game] ||= { plays: 0, best: 0, bestMs: null });
  g.plays += 1;
  const better = score > g.best || (score === g.best && score === ROUND && ms != null && (g.bestMs == null || ms < g.bestMs));
  if (score > g.best) g.best = score;
  if (score === ROUND && ms != null && (g.bestMs == null || ms < g.bestMs)) g.bestMs = ms;
  return better;
}
