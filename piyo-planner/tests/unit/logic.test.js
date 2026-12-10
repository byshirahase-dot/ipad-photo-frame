import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultState, evaluateDays, isMilestone, nextMilestone, canPlace, fixedForDay,
  setDone, feed, getDay, addDays,
} from '../../js/logic.js';

const CAT = ['ribbon', 'glasses', 'scarf'];
// 2026-12-07 は月曜
const at = (key, h = 12, m = 0) => { const [y, mo, d] = key.split('-').map(Number); return new Date(y, mo - 1, d, h, m); };
const task = (id, start, done) => ({ id, name: id, color: '#fff', start, duration: 30, done, rewarded: !!done });
function withTasks(st, key, ...tasks) { getDay(st, key, true).tasks.push(...tasks); }

describe('evaluateDays', () => {
  test('all done -> streak +1', () => {
    const st = defaultState();
    st.streak.lastEvaluated = '2026-12-06';
    withTasks(st, '2026-12-07', task('a', 960, true), task('b', 1000, true));
    const ev = evaluateDays(st, at('2026-12-07', 20, 31), CAT);
    assert.equal(st.streak.count, 1);
    assert.equal(st.days['2026-12-07'].result, 'complete');
    assert.equal(ev[0].type, 'advance');
    assert.equal(st.chick.crying, false);
  });
  test('some undone -> reset and crying', () => {
    const st = defaultState();
    st.streak = { count: 3, best: 3, lastEvaluated: '2026-12-06' };
    withTasks(st, '2026-12-07', task('a', 960, true), task('b', 1000, false));
    const ev = evaluateDays(st, at('2026-12-07', 21, 0), CAT);
    assert.equal(st.streak.count, 0);
    assert.equal(st.streak.best, 3);
    assert.equal(st.chick.crying, true);
    assert.deepEqual([ev[0].type, ev[0].from, ev[0].left], ['reset', 3, 1]);
  });
  test('no tasks -> unchanged', () => {
    const st = defaultState();
    st.streak = { count: 4, best: 4, lastEvaluated: '2026-12-06' };
    const ev = evaluateDays(st, at('2026-12-07', 22), CAT);
    assert.equal(st.streak.count, 4);
    assert.equal(st.chick.crying, false);
    assert.equal(ev.length, 0);
    assert.equal(st.streak.lastEvaluated, '2026-12-07');
  });
  test('before closeTime today is not evaluated; after it is', () => {
    const st = defaultState();
    st.streak.lastEvaluated = '2026-12-06';
    withTasks(st, '2026-12-07', task('a', 960, true));
    assert.equal(evaluateDays(st, at('2026-12-07', 20, 29), CAT).length, 0);
    assert.equal(st.streak.count, 0);
    assert.equal(st.streak.lastEvaluated, '2026-12-06');
    assert.equal(evaluateDays(st, at('2026-12-07', 20, 30), CAT).length, 1);
    assert.equal(st.streak.count, 1);
  });
  test('first run initialises lastEvaluated to yesterday', () => {
    const st = defaultState();
    evaluateDays(st, at('2026-12-07', 10), CAT);
    assert.equal(st.streak.lastEvaluated, '2026-12-06');
  });
  test('retroactive evaluation in order, planned-but-never-done day resets', () => {
    const st = defaultState();
    st.streak.lastEvaluated = '2026-12-06';
    withTasks(st, '2026-12-07', task('a', 960, true));          // complete
    withTasks(st, '2026-12-08', task('b', 960, false));         // never done -> reset
    // 12-09 empty
    withTasks(st, '2026-12-10', task('c', 960, true));          // complete -> 1
    const ev = evaluateDays(st, at('2026-12-11', 9), CAT);
    assert.deepEqual(ev.map((e) => `${e.type}:${e.date}`), ['advance:2026-12-07', 'reset:2026-12-08', 'advance:2026-12-10']);
    assert.equal(st.streak.count, 1);
    assert.equal(st.streak.best, 1);
    assert.equal(st.chick.crying, true);
    assert.equal(st.streak.lastEvaluated, '2026-12-10');
    assert.equal(st.days['2026-12-08'].result, 'failed');
  });
  test('milestone 7 awards first catalog item, next milestone the next', () => {
    const st = defaultState();
    st.settings.milestones = [7, 14];
    st.streak.lastEvaluated = '2026-12-31';
    let k = '2027-01-01';
    for (let i = 0; i < 14; i++) { withTasks(st, k, task('t' + i, 600, true)); k = addDays(k, 1); }
    const ev = evaluateDays(st, at('2027-01-15', 9), CAT);
    assert.equal(st.streak.count, 14);
    assert.deepEqual(st.items.map((i) => [i.itemId, i.milestone]), [['ribbon', 7], ['glasses', 14]]);
    assert.equal(ev.filter((e) => e.type === 'milestone').length, 2);
  });
  test('reset keeps items and fedCount', () => {
    const st = defaultState();
    st.items = [{ itemId: 'ribbon', date: '2026-12-01', milestone: 7 }];
    st.chick.fedCount = 12;
    st.streak = { count: 8, best: 8, lastEvaluated: '2026-12-06' };
    withTasks(st, '2026-12-07', task('a', 960, false));
    evaluateDays(st, at('2026-12-08', 9), CAT);
    assert.equal(st.streak.count, 0);
    assert.equal(st.items.length, 1);
    assert.equal(st.chick.fedCount, 12);
  });
  test('catalog exhausted -> stars++', () => {
    const st = defaultState();
    st.items = [{ itemId: 'ribbon' }];
    st.streak = { count: 6, best: 6, lastEvaluated: '2026-12-06' };
    withTasks(st, '2026-12-07', task('a', 960, true));
    const ev = evaluateDays(st, at('2026-12-08', 9), ['ribbon']);
    assert.equal(st.streak.count, 7);
    assert.equal(st.stars, 1);
    assert.equal(st.items.length, 1);
    assert.equal(ev.find((e) => e.type === 'milestone').itemId, null);
  });
});

describe('milestones', () => {
  test('defaults of the planned 7,14,30,60,100,200,300', () => {
    const s = defaultState().settings;
    s.milestones = [7, 14, 30, 60, 100, 200, 300]; // spec list
    for (const n of s.milestones) assert.ok(isMilestone(s, n));
    assert.ok(!isMilestone(s, 0) && !isMilestone(s, 8));
    assert.equal(nextMilestone(s, 0), 7);
    assert.equal(nextMilestone(s, 7), 14);
    assert.equal(nextMilestone(s, 100), 200);
  });
  test('actual default settings: 7..100 then every 100', () => {
    const s = defaultState().settings;
    assert.deepEqual(s.milestones, [7, 14, 30, 60, 100]);
    assert.ok(isMilestone(s, 200) && isMilestone(s, 300) && !isMilestone(s, 150));
    assert.equal(nextMilestone(s, 100), 200);
  });
  test('custom settings', () => {
    const s = { milestones: [3, 5], milestoneEvery: 10 };
    assert.ok(isMilestone(s, 3) && isMilestone(s, 5) && isMilestone(s, 15) && isMilestone(s, 25));
    assert.ok(!isMilestone(s, 10) && !isMilestone(s, 4));
    assert.equal(nextMilestone(s, 5), 15);
    assert.equal(nextMilestone({ milestones: [3], milestoneEvery: 0 }, 3), null);
  });
});

describe('canPlace', () => {
  const MON = '2026-12-07', SUN = '2026-12-06';
  test('school block until weekday schoolEnd', () => {
    const st = defaultState();
    assert.equal(canPlace(st, MON, 14 * 60 + 30, 30), false);
    assert.equal(canPlace(st, MON, 15 * 60, 30), true);
    assert.equal(canPlace(st, MON, 14 * 60 + 45, 15), false);
    assert.equal(canPlace(st, SUN, 14 * 60, 30), true);
  });
  test('weekday events', () => {
    const st = defaultState();
    assert.equal(canPlace(st, MON, 17 * 60, 30), false);
    assert.equal(canPlace(st, MON, 16 * 60, 30), true);   // ends exactly at 16:30
    assert.equal(canPlace(st, MON, 16 * 60 + 5, 30), false);
    assert.equal(canPlace(st, MON, 17 * 60 + 30, 30), true);
    assert.equal(canPlace(st, '2026-12-08', 17 * 60, 30), true); // Tuesday has no ninja
  });
  test('tasks overlap and ignoreTaskId', () => {
    const st = defaultState();
    withTasks(st, MON, task('a', 15 * 60, false));
    assert.equal(canPlace(st, MON, 15 * 60 + 10, 15), false);
    assert.equal(canPlace(st, MON, 15 * 60 + 30, 15), true);
    assert.equal(canPlace(st, MON, 15 * 60 + 10, 15, 'a'), true);
  });
  test('invalid ranges', () => {
    const st = defaultState();
    assert.equal(canPlace(st, SUN, 600, 0), false);
    assert.equal(canPlace(st, SUN, -5, 10), false);
    assert.equal(canPlace(st, SUN, 1430, 20), false);
  });
  test('fixedForDay overrides (moved/removed) do not mutate state.weekly', () => {
    const st = defaultState();
    const snapshot = JSON.stringify(st.weekly);
    getDay(st, MON, true).overrides['ev-ninja'] = { removed: true };
    assert.equal(canPlace(st, MON, 17 * 60, 30), true);
    assert.equal(fixedForDay(st, MON).some((f) => f.id === 'ev-ninja'), false);
    assert.equal(fixedForDay(st, MON, { includeRemoved: true }).some((f) => f.id === 'ev-ninja' && f.removed), true);
    getDay(st, MON, true).overrides['ev-ninja'] = { start: 18 * 60, end: 19 * 60 };
    assert.equal(canPlace(st, MON, 17 * 60, 30), true);
    assert.equal(canPlace(st, MON, 18 * 60 + 10, 30), false);
    assert.equal(JSON.stringify(st.weekly), snapshot);
    // other Monday unaffected
    assert.equal(canPlace(st, '2026-12-14', 17 * 60, 30), false);
  });
});

describe('food', () => {
  test('setDone gives food once per task; undo/redo does not duplicate', () => {
    const st = defaultState();
    withTasks(st, '2026-12-07', task('a', 960, false));
    assert.equal(setDone(st, '2026-12-07', 'a', true).food, 1);
    assert.equal(st.chick.food, 1);
    assert.equal(setDone(st, '2026-12-07', 'a', true).food, 0);
    assert.equal(st.chick.food, 1);
    // undo while uneaten takes it back, redo gives it again: net 1
    assert.equal(setDone(st, '2026-12-07', 'a', false).food, -1);
    assert.equal(setDone(st, '2026-12-07', 'a', true).food, 1);
    assert.equal(st.chick.food, 1);
  });
  test('done -> eat -> undo -> done does not give a second food', () => {
    const st = defaultState();
    withTasks(st, '2026-12-07', task('a', 960, false));
    setDone(st, '2026-12-07', 'a', true);
    feed(st);
    assert.equal(st.chick.food, 0);
    setDone(st, '2026-12-07', 'a', false);
    setDone(st, '2026-12-07', 'a', true);
    assert.equal(st.chick.food, 0);
    assert.equal(st.chick.fedCount, 1);
  });
  test('setDone unknown task returns null', () => {
    assert.equal(setDone(defaultState(), '2026-12-07', 'zz', true), null);
  });
  test('feed decrements food, increments fedCount, clears crying, reports growth at 10', () => {
    const st = defaultState();
    assert.equal(feed(st), null);
    st.chick = { food: 2, fedCount: 8, crying: true };
    let r = feed(st);
    assert.deepEqual(st.chick, { food: 1, fedCount: 9, crying: false });
    assert.equal(r.grew, false);
    assert.equal(r.wasCrying, true);
    r = feed(st);
    assert.equal(st.chick.fedCount, 10);
    assert.equal(r.grew, true);
    assert.equal(r.stage, 1);
  });
});
