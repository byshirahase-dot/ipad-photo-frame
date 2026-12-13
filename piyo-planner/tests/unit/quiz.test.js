import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDivision, makeEigo, gameUnlocked, recordGame, ROUND } from '../../js/quiz.js';
import { WORDS, wordFor } from '../../js/eiken.js';
import { defaultState, ensureDay, getDay, placeBlock, setDone } from '../../js/logic.js';

let seed = 1;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('わりざん: 10 different questions from 九九, answers 1〜9, divisor 2〜9', () => {
  for (let r = 0; r < 50; r++) {
    const qs = makeDivision(rng);
    assert.equal(qs.length, ROUND);
    assert.equal(new Set(qs.map((q) => q.text)).size, ROUND);
    for (const q of qs) {
      const [x, a] = q.text.split(' ÷ ').map(Number);
      assert.ok(a >= 2 && a <= 9 && q.answer >= 1 && q.answer <= 9);
      assert.equal(x, a * q.answer);
    }
  }
});

test('えいご: 4 different choices, exactly one right, no other meaning that also fits', () => {
  for (const mode of ['en', 'ja']) {
    for (let r = 0; r < 30; r++) {
      for (const q of makeEigo(rng, mode)) {
        assert.equal(q.choices.length, 4);
        assert.equal(new Set(q.choices).size, 4);
        const right = mode === 'en' ? q.word.meaning : q.word.word;
        assert.equal(q.choices[q.answer], right);
        assert.equal(q.text, mode === 'en' ? q.word.word : q.word.meaning);
        const parts = (m) => m.split(/[／・、]/).map((p) => p.trim());
        for (const c of q.choices) {
          if (c === right) continue;
          const w = WORDS.find((x) => (mode === 'en' ? x.meaning : x.word) === c);
          assert.ok(!parts(w.meaning).some((p) => parts(q.word.meaning).includes(p)), `${c} overlaps ${right}`);
        }
      }
    }
  }
});

test('gameUnlocked: locked until all todos of today are done; open with no todos or the "always" rule', () => {
  const s = defaultState();
  const MON = '2026-12-07', SUN = '2026-12-06';
  assert.equal(gameUnlocked(s, SUN).ok, true, 'no todos');
  ensureDay(s, MON);
  assert.deepEqual(gameUnlocked(s, MON), { ok: false, left: 3 });
  for (const t of getDay(s, MON).todos) {
    const b = placeBlock(s, MON, { todoId: t.id, name: t.name, color: t.color, start: 900, duration: t.total });
    setDone(s, MON, b.id, true);
  }
  assert.deepEqual(gameUnlocked(s, MON), { ok: true, left: 0 });
  const s2 = defaultState();
  ensureDay(s2, MON);
  s2.settings.gameRule = 'always';
  assert.equal(gameUnlocked(s2, MON).ok, true);
});

test('recordGame keeps the best score and the best time for a perfect round', () => {
  const s = defaultState();
  assert.equal(recordGame(s, 'waru', { score: 7, ms: 50000 }), true);
  assert.equal(recordGame(s, 'waru', { score: 6, ms: 10000 }), false);
  assert.equal(recordGame(s, 'waru', { score: 10, ms: 40000 }), true);
  assert.equal(recordGame(s, 'waru', { score: 10, ms: 45000 }), false);
  assert.equal(recordGame(s, 'waru', { score: 10, ms: 30000 }), true);
  assert.deepEqual(s.games.waru, { plays: 5, best: 10, bestMs: 30000 });
});

test('wordFor(day, shift): shift 1 is the next word (= tomorrow\'s)', () => {
  assert.equal(wordFor('2026-12-07', 1), wordFor('2026-12-08'));
  assert.notEqual(wordFor('2026-12-07', 1), wordFor('2026-12-07'));
});
