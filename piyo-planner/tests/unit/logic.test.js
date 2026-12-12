import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultState, normalizeState, evaluateDays, isMilestone, nextMilestone, canPlace, fixedForDay,
  setDone, feed, getDay, addDays, ensureDay, addTodo, removeTodo, placeBlock, removeBlock, halveBlock,
  unplacedMin, placedMin, doneMin, isTodoComplete, blocksOf, VERSION,
  resizeBlock, finishNow, addDayEvent, removeDayEvent,
} from '../../js/logic.js';
import { triviaFor } from '../../js/trivia.js';

const CAT = ['ribbon', 'glasses', 'scarf'];
// 2026-12-07 は月曜
const MON = '2026-12-07', TUE = '2026-12-08', SUN = '2026-12-06';
const at = (key, h = 12, m = 0) => { const [y, mo, d] = key.split('-').map(Number); return new Date(y, mo - 1, d, h, m); };
const tpl = (name, duration) => ({ name, duration, color: '#fff' });
/** やることを作り、minutes 分を 1 つのブロックで置いて done にする（省略で未配置） */
function todo(st, key, name, total, { place = 0, done = false, start = 900 } = {}) {
  const t = addTodo(st, key, tpl(name, total));
  let b = null;
  if (place) b = placeBlock(st, key, { todoId: t.id, name, color: '#fff', start, duration: place });
  if (b && done) setDone(st, key, b.id, true);
  return t;
}
const doneTodo = (st, key, name = 'a') => todo(st, key, name, 30, { place: 30, done: true });
const food = (st) => st.chick.food;

describe('presets / ensureDay', () => {
  test('default Mon-Fri presets are 公文, 音読, ピアノ; weekend none', () => {
    const st = defaultState();
    for (let w = 1; w <= 5; w++) assert.deepEqual(st.weekly[w].presets, ['tp1', 'tp5', 'tp13']);
    assert.deepEqual(st.weekly[0].presets, []);
    assert.deepEqual(st.weekly[6].presets, []);
  });
  test('ensureDay adds presets once (day.init)', () => {
    const st = defaultState();
    const day = ensureDay(st, MON);
    assert.equal(day.init, true);
    assert.deepEqual(day.todos.map((t) => t.name), ['公文', '音読', 'ピアノ']);
    assert.deepEqual(day.todos.map((t) => t.total), [30, 10, 20]);
    ensureDay(st, MON);
    assert.equal(st.days[MON].todos.length, 3);
    // removing one and calling again must not re-add
    removeTodo(st, MON, day.todos[0].id);
    ensureDay(st, MON);
    assert.equal(st.days[MON].todos.length, 2);
  });
  test('weekend has no presets', () => {
    const st = defaultState();
    assert.equal(ensureDay(st, SUN).todos.length, 0);
  });
  test('a locked (already evaluated) day gets no presets', () => {
    const st = defaultState();
    st.streak.lastEvaluated = MON;
    assert.equal(ensureDay(st, MON).todos.length, 0);
  });
  test('life templates in presets are ignored', () => {
    const st = defaultState();
    st.weekly[2].presets = ['lf1', 'tp2'];
    assert.deepEqual(ensureDay(st, TUE).todos.map((t) => t.name), ['フォトン（しゅくだい）']);
  });
  test('a day never viewed stays empty and evaluation does nothing', () => {
    const st = defaultState();
    st.streak = { count: 4, best: 4, lastEvaluated: SUN };
    const ev = evaluateDays(st, at(MON, 22), CAT);
    assert.equal(ev.length, 0);
    assert.equal(st.days[MON], undefined);
    assert.equal(st.streak.count, 4);
    assert.equal(st.chick.crying, false);
    assert.equal(st.streak.lastEvaluated, MON);
  });
});

describe('todos, blocks, splitting', () => {
  test('placed / unplaced / done minutes', () => {
    const st = defaultState();
    const t = todo(st, MON, 'x', 30);
    const day = getDay(st, MON);
    assert.equal(unplacedMin(day, t), 30);
    const b = placeBlock(st, MON, { todoId: t.id, name: 'x', color: '#fff', start: 900, duration: 20 });
    assert.deepEqual([placedMin(day, t), unplacedMin(day, t), doneMin(day, t)], [20, 10, 0]);
    assert.equal(b.kind, 'todo');
    setDone(st, MON, b.id, true);
    assert.equal(doneMin(day, t), 20);
    assert.equal(isTodoComplete(day, t), false);
  });
  test('resizing shorter returns the rest to the tray; longer raises total', () => {
    const st = defaultState();
    const t = todo(st, MON, 'x', 30, { place: 30 });
    const day = getDay(st, MON);
    const b = day.tasks[0];
    b.duration = 10; // plan.js resize does: duration = n; syncTodo
    assert.equal(unplacedMin(day, t), 20);
    assert.equal(t.total, 30);
    b.duration = 45;
    // total is raised by syncTodo (setDone triggers it)
    setDone(st, MON, b.id, false);
    assert.equal(t.total, 45);
    assert.equal(unplacedMin(day, t), 0);
  });
  test('placeBlock longer than total raises total', () => {
    const st = defaultState();
    const t = todo(st, MON, 'x', 20);
    placeBlock(st, MON, { todoId: t.id, name: 'x', color: '#fff', start: 900, duration: 35 });
    assert.equal(t.total, 35);
  });
  test('halveBlock halves (5-min snap) and returns the rest to the tray', () => {
    const st = defaultState();
    const t = todo(st, MON, 'x', 30, { place: 30 });
    const day = getDay(st, MON);
    assert.equal(halveBlock(st, MON, day.tasks[0].id), true);
    assert.equal(day.tasks[0].duration, 15);
    assert.equal(unplacedMin(day, t), 15);
    halveBlock(st, MON, day.tasks[0].id); // 15 -> snap(7.5)=10 (round)
    assert.equal(day.tasks[0].duration, 10);
    assert.equal(unplacedMin(day, t), 20);
  });
  test('halveBlock refuses blocks under 10 minutes and unknown ids', () => {
    const st = defaultState();
    todo(st, MON, 'x', 5, { place: 5 });
    assert.equal(halveBlock(st, MON, getDay(st, MON).tasks[0].id), false);
    assert.equal(halveBlock(st, MON, 'nope'), false);
  });
  test('split pieces: blocksOf and chunk-sized remainders', () => {
    const st = defaultState();
    const t = todo(st, MON, 'ピアノ', 20);
    t.chunk = 10;
    const day = getDay(st, MON);
    const piece = () => Math.min(t.chunk || Infinity, unplacedMin(day, t)); // same rule as plan.js pieceOf
    placeBlock(st, MON, { todoId: t.id, name: t.name, color: '#fff', start: 900, duration: piece() });
    assert.equal(piece(), 10);
    placeBlock(st, MON, { todoId: t.id, name: t.name, color: '#fff', start: 1000, duration: piece() });
    assert.equal(blocksOf(day, t.id).length, 2);
    assert.equal(unplacedMin(day, t), 0);
    assert.equal(piece(), 0);
  });
  test('removeBlock puts the minutes back in the tray', () => {
    const st = defaultState();
    const t = todo(st, MON, 'x', 30, { place: 30 });
    const day = getDay(st, MON);
    removeBlock(st, MON, day.tasks[0].id);
    assert.equal(day.tasks.length, 0);
    assert.equal(unplacedMin(day, t), 30);
    assert.equal(day.todos.length, 1);
  });
  test('removeTodo also removes its blocks', () => {
    const st = defaultState();
    const t = todo(st, MON, 'x', 30, { place: 30 });
    removeTodo(st, MON, t.id);
    assert.deepEqual([getDay(st, MON).todos.length, getDay(st, MON).tasks.length], [0, 0]);
  });
});

describe('life blocks', () => {
  test('life block has kind life, no todoId, and does not count or feed', () => {
    const st = defaultState();
    const b = placeBlock(st, MON, { name: 'おやつ', color: '#fff', icon: '🍪', start: 930, duration: 15 });
    assert.equal(b.kind, 'life');
    assert.equal(b.todoId, null);
    assert.equal(b.icon, '🍪');
    assert.equal(setDone(st, MON, b.id, true), null);
    assert.equal(food(st), 0);
  });
  test('life templates exist (kind life) and todo templates are kind todo', () => {
    const st = defaultState();
    const life = st.templates.filter((t) => t.kind === 'life').map((t) => t.name);
    assert.deepEqual(life, ['あさごはん', 'おひるごはん', 'ばんごはん', 'おふろ', 'いどう', 'おやつ']);
    assert.ok(st.templates.filter((t) => t.kind === 'todo').length >= 13);
  });
  test('a day with only life blocks has no todos -> evaluation does nothing', () => {
    const st = defaultState();
    st.streak = { count: 2, best: 2, lastEvaluated: SUN };
    placeBlock(st, MON, { name: 'おやつ', color: '#fff', start: 930, duration: 15 });
    const ev = evaluateDays(st, at(MON, 21), CAT);
    assert.equal(ev.length, 0);
    assert.equal(st.streak.count, 2);
  });
  test('life blocks still occupy time (canPlace)', () => {
    const st = defaultState();
    placeBlock(st, MON, { name: 'おやつ', color: '#fff', start: 15 * 60, duration: 15 });
    assert.equal(canPlace(st, MON, 15 * 60 + 5, 10), false);
    assert.equal(canPlace(st, MON, 15 * 60 + 15, 10), true);
  });
});

describe('food', () => {
  test('food only when the whole todo is done; split pieces give 1 total', () => {
    const st = defaultState();
    const t = todo(st, MON, 'ピアノ', 20);
    const a = placeBlock(st, MON, { todoId: t.id, name: 'ピアノ', color: '#fff', start: 900, duration: 10 });
    const b = placeBlock(st, MON, { todoId: t.id, name: 'ピアノ', color: '#fff', start: 1000, duration: 10 });
    assert.equal(setDone(st, MON, a.id, true).food, 0);
    assert.equal(food(st), 0);
    assert.equal(setDone(st, MON, b.id, true).food, 1);
    assert.equal(food(st), 1);
    assert.equal(t.rewarded, true);
  });
  test('partly placed todo with all placed pieces done is not complete', () => {
    const st = defaultState();
    const t = todo(st, MON, 'x', 30, { place: 10, done: true });
    assert.equal(food(st), 0);
    assert.equal(isTodoComplete(getDay(st, MON), t), false);
  });
  test('undo before eating reverts the food; redo gives it once', () => {
    const st = defaultState();
    todo(st, MON, 'a', 30, { place: 30 });
    const id = getDay(st, MON).tasks[0].id;
    assert.equal(setDone(st, MON, id, true).food, 1);
    assert.equal(setDone(st, MON, id, true).food, 0);
    assert.equal(food(st), 1);
    assert.equal(setDone(st, MON, id, false).food, -1);
    assert.equal(food(st), 0);
    assert.equal(setDone(st, MON, id, true).food, 1);
    assert.equal(food(st), 1);
  });
  test('done -> eat -> undo -> done does not give a second food', () => {
    const st = defaultState();
    todo(st, MON, 'a', 30, { place: 30 });
    const id = getDay(st, MON).tasks[0].id;
    setDone(st, MON, id, true);
    feed(st);
    assert.equal(food(st), 0);
    setDone(st, MON, id, false);
    setDone(st, MON, id, true);
    assert.equal(food(st), 0);
    assert.equal(st.chick.fedCount, 1);
  });
  test('removing a rewarded todo takes back uneaten food; eaten food stays', () => {
    const st = defaultState();
    const t = doneTodo(st, MON);
    assert.equal(food(st), 1);
    removeTodo(st, MON, t.id);
    assert.equal(food(st), 0);
    const u = doneTodo(st, MON, 'b');
    feed(st);
    removeTodo(st, MON, u.id);
    assert.equal(food(st), 0);
    assert.equal(st.chick.fedCount, 1);
  });
  test('removing an unrewarded todo changes nothing', () => {
    const st = defaultState();
    st.chick.food = 2;
    const t = todo(st, MON, 'a', 30);
    removeTodo(st, MON, t.id);
    assert.equal(food(st), 2);
  });
  test('shrinking a done block below total after reward revokes food; removing a piece too', () => {
    const st = defaultState();
    const t = doneTodo(st, MON);
    assert.equal(food(st), 1);
    const b = getDay(st, MON).tasks[0];
    b.duration = 15;
    setDone(st, MON, b.id, true); // re-sync: total stays 30 so now incomplete
    assert.equal(food(st), 0);
    assert.equal(t.rewarded, false);
  });
  test('setDone unknown task returns null', () => {
    assert.equal(setDone(defaultState(), MON, 'zz', true), null);
  });
  test('feed decrements food, increments fedCount, clears crying, reports growth at 10', () => {
    const st = defaultState();
    assert.equal(feed(st), null);
    st.chick = { food: 2, fedCount: 9, crying: true };
    let r = feed(st);
    assert.deepEqual(st.chick, { food: 1, fedCount: 10, crying: false });
    assert.deepEqual([r.grew, r.stage, r.wasCrying], [true, 1, true]);
    r = feed(st);
    assert.equal(r.grew, false);
    assert.equal(r.wasCrying, false);
  });
});

describe('evaluateDays', () => {
  test('all todos complete -> streak +1', () => {
    const st = defaultState();
    st.streak.lastEvaluated = SUN;
    doneTodo(st, MON, 'a'); doneTodo(st, MON, 'b');
    const ev = evaluateDays(st, at(MON, 20, 31), CAT);
    assert.equal(st.streak.count, 1);
    assert.equal(st.days[MON].result, 'complete');
    assert.equal(ev[0].type, 'advance');
    assert.equal(st.chick.crying, false);
    assert.equal(st.streak.lastEvaluated, MON);
  });
  test('not evaluated before closeTime (20:30)', () => {
    const st = defaultState();
    st.streak.lastEvaluated = SUN;
    doneTodo(st, MON);
    assert.equal(evaluateDays(st, at(MON, 20, 29), CAT).length, 0);
    assert.equal(st.streak.lastEvaluated, SUN);
    assert.equal(evaluateDays(st, at(MON, 20, 30), CAT).length, 1);
  });
  test('todos 0 -> nothing (streak/crying unchanged, result empty if the day exists)', () => {
    const st = defaultState();
    st.streak = { count: 4, best: 4, lastEvaluated: SUN };
    getDay(st, MON, true);
    const ev = evaluateDays(st, at(MON, 22), CAT);
    assert.equal(st.streak.count, 4);
    assert.equal(st.chick.crying, false);
    assert.equal(ev.length, 0);
    assert.equal(st.days[MON].result, 'empty');
  });
  test('some incomplete -> reset, crying, and the remaining minutes carry to the next day', () => {
    const st = defaultState();
    st.streak = { count: 3, best: 3, lastEvaluated: SUN };
    doneTodo(st, MON, 'a');
    const b = todo(st, MON, 'b', 30, { place: 30, start: 1000 });
    const ev = evaluateDays(st, at(MON, 21, 0), CAT);
    assert.equal(st.streak.count, 0);
    assert.equal(st.streak.best, 3);
    assert.equal(st.chick.crying, true);
    assert.deepEqual([ev[0].type, ev[0].from, ev[0].left], ['reset', 3, 1]);
    assert.equal(st.days[MON].result, 'failed');
    const next = st.days[TUE].todos;
    assert.equal(next.length, 1);
    assert.deepEqual([next[0].name, next[0].total, next[0].carriedFrom, next[0].rewarded], ['b', 30, MON, false]);
    assert.equal(next[0].color, b.color);
  });
  test('carry-over is only the undone minutes (partly done split todo)', () => {
    const st = defaultState();
    st.streak.lastEvaluated = SUN;
    const t = todo(st, MON, 'ピアノ', 20);
    const a = placeBlock(st, MON, { todoId: t.id, name: 'ピアノ', color: '#fff', start: 900, duration: 10 });
    placeBlock(st, MON, { todoId: t.id, name: 'ピアノ', color: '#fff', start: 1000, duration: 10 });
    setDone(st, MON, a.id, true);
    evaluateDays(st, at(MON, 21), CAT);
    assert.equal(st.days[TUE].todos[0].total, 10);
  });
  test('carry-over of a never-placed todo is its full total', () => {
    const st = defaultState();
    st.streak.lastEvaluated = SUN;
    todo(st, MON, 'x', 25);
    evaluateDays(st, at(MON, 21), CAT);
    assert.equal(st.days[TUE].todos[0].total, 25);
  });
  test('carried todo can be completed next day: complete -> streak', () => {
    const st = defaultState();
    st.streak.lastEvaluated = SUN;
    todo(st, MON, 'x', 25);
    evaluateDays(st, at(MON, 21), CAT);
    const c = st.days[TUE].todos[0];
    const b = placeBlock(st, TUE, { todoId: c.id, name: c.name, color: c.color, start: 900, duration: 25 });
    setDone(st, TUE, b.id, true);
    evaluateDays(st, at(TUE, 21), CAT);
    assert.equal(st.streak.count, 1);
  });
  test('carry-over cascades through unopened days', () => {
    const st = defaultState();
    st.streak.lastEvaluated = SUN;
    todo(st, MON, 'x', 30);
    const ev = evaluateDays(st, at('2026-12-10', 9), CAT);
    assert.deepEqual(ev.map((e) => `${e.type}:${e.date}`), ['reset:2026-12-07', 'reset:2026-12-08', 'reset:2026-12-09']);
    const wed = st.days['2026-12-09'].todos;
    assert.equal(wed.length, 1);
    assert.equal(wed[0].total, 30);
    assert.equal(wed[0].carriedFrom, MON, 'carriedFrom keeps the original day');
    const thu = st.days['2026-12-10'].todos;
    assert.equal(thu.length, 1);
    assert.equal(st.streak.lastEvaluated, '2026-12-09');
  });
  test('retroactive catch-up over unopened days', () => {
    const st = defaultState();
    st.streak.lastEvaluated = SUN;
    doneTodo(st, MON);                                // complete
    todo(st, TUE, 'b', 30, { place: 30 });            // failed
    // 12-09 never opened, but tuesday's leftovers land there and fail again; 12-10 too (leftover + own todo)
    doneTodo(st, '2026-12-10', 'c');
    const ev = evaluateDays(st, at('2026-12-11', 9), CAT);
    assert.deepEqual(ev.map((e) => `${e.type}:${e.date}`), ['advance:2026-12-07', 'reset:2026-12-08', 'reset:2026-12-09', 'reset:2026-12-10']);
    assert.equal(st.streak.count, 0);
    assert.equal(st.streak.best, 1);
    assert.equal(st.chick.crying, true);
    assert.equal(st.streak.lastEvaluated, '2026-12-10');
    assert.equal(st.days['2026-12-08'].result, 'failed');
    assert.equal(st.days['2026-12-09'].todos.length, 1, 'tuesday leftovers carried into wednesday');
  });
  test('unopened empty days in between are skipped without effect', () => {
    const st = defaultState();
    st.streak.lastEvaluated = SUN;
    doneTodo(st, MON);
    doneTodo(st, '2026-12-10', 'c');
    const ev = evaluateDays(st, at('2026-12-11', 9), CAT);
    assert.deepEqual(ev.map((e) => `${e.type}:${e.date}`), ['advance:2026-12-07', 'advance:2026-12-10']);
    assert.equal(st.streak.count, 2);
  });
  test('milestone 7 awards first catalog item, next milestone the next', () => {
    const st = defaultState();
    st.settings.milestones = [7, 14];
    st.streak.lastEvaluated = '2026-12-31';
    let k = '2027-01-01';
    for (let i = 0; i < 14; i++) { doneTodo(st, k, 't' + i); k = addDays(k, 1); }
    const ev = evaluateDays(st, at('2027-01-15', 9), CAT);
    assert.equal(st.streak.count, 14);
    assert.deepEqual(st.items.map((i) => [i.itemId, i.milestone]), [['ribbon', 7], ['glasses', 14]]);
    assert.equal(ev.filter((e) => e.type === 'milestone').length, 2);
  });
  test('reset keeps items and fedCount', () => {
    const st = defaultState();
    st.items = [{ itemId: 'ribbon', date: '2026-12-01', milestone: 7 }];
    st.chick.fedCount = 12;
    st.streak = { count: 8, best: 8, lastEvaluated: SUN };
    todo(st, MON, 'a', 30);
    evaluateDays(st, at(TUE, 9), CAT);
    assert.equal(st.streak.count, 0);
    assert.equal(st.items.length, 1);
    assert.equal(st.chick.fedCount, 12);
  });
  test('catalog exhausted -> stars++', () => {
    const st = defaultState();
    st.items = [{ itemId: 'ribbon' }];
    st.streak = { count: 6, best: 6, lastEvaluated: SUN };
    doneTodo(st, MON);
    const ev = evaluateDays(st, at(TUE, 9), ['ribbon']);
    assert.equal(st.streak.count, 7);
    assert.equal(st.stars, 1);
    assert.equal(st.items.length, 1);
    assert.equal(ev.find((e) => e.type === 'milestone').itemId, null);
  });
});

describe('normalizeState / migration', () => {
  test('null/garbage -> default state', () => {
    assert.equal(normalizeState(null).version, VERSION);
    assert.equal(VERSION, 4);
    assert.equal(normalizeState('x').weekly[1].presets.length, 3);
  });
  test('v1 tasks become todos; version becomes 2', () => {
    const v1 = {
      version: 1,
      templates: [{ id: 'tp1', name: '公文', duration: 30, color: '#f00' }],
      weekly: { 1: { schoolEnd: 900, events: [] } },
      days: {
        [MON]: { overrides: {}, extras: [], tasks: [
          { id: 'a', name: '公文', color: '#f00', start: 960, duration: 30, done: true, rewarded: true },
          { id: 'b', name: '音読', color: '#0f0', start: 1000, duration: 10, done: false, rewarded: false },
        ] },
      },
      chick: { food: 1, fedCount: 3, crying: false },
      streak: { count: 2, best: 5, lastEvaluated: SUN },
    };
    const s = normalizeState(JSON.parse(JSON.stringify(v1)));
    assert.equal(s.version, VERSION);
    const day = s.days[MON];
    assert.equal(day.todos.length, 2);
    assert.equal(day.init, true);
    assert.deepEqual(day.todos.map((t) => [t.name, t.total, t.rewarded]), [['公文', 30, true], ['音読', 10, false]]);
    for (const t of day.tasks) { assert.ok(day.todos.some((x) => x.id === t.todoId)); assert.equal(t.kind, 'todo'); assert.equal('rewarded' in t, false); }
    assert.equal(isTodoComplete(day, day.todos[0]), true);
    assert.equal(isTodoComplete(day, day.todos[1]), false);
    // old templates get kind todo; life templates are added; presets empty for migrated data
    assert.equal(s.templates.find((t) => t.id === 'tp1').kind, 'todo');
    assert.ok(s.templates.some((t) => t.kind === 'life'));
    assert.deepEqual(s.weekly[1].presets, []);
    assert.deepEqual([s.chick.food, s.chick.fedCount, s.streak.count, s.streak.best], [1, 3, 2, 5]);
    // migrated day is not re-materialised with presets
    ensureDay(s, MON);
    assert.equal(s.days[MON].todos.length, 2);
  });
  test('v2 data is left alone and migration is idempotent', () => {
    const st = defaultState();
    doneTodo(st, MON);
    const once = normalizeState(JSON.parse(JSON.stringify(st)));
    const twice = normalizeState(JSON.parse(JSON.stringify(once)));
    assert.deepEqual(twice.days, once.days);
    assert.equal(once.days[MON].todos.length, 1);
    assert.equal(once.weekly[1].presets.length, 3);
  });
});

describe('trivia', () => {
  test('deterministic per date, differs on consecutive days', () => {
    const a = triviaFor(MON);
    assert.deepEqual(triviaFor(MON), a);
    assert.ok(a.title && a.text && a.kind);
    let diffs = 0;
    for (let i = 0; i < 40; i++) {
      const k = addDays(MON, i);
      if (triviaFor(k).title !== triviaFor(addDays(k, 1)).title) diffs++;
    }
    assert.equal(diffs, 40, 'every consecutive pair differs');
  });
});

describe('milestones', () => {
  test('defaults of the planned 7,14,30,60,100,200,300', () => {
    const s = defaultState().settings;
    s.milestones = [7, 14, 30, 60, 100, 200, 300];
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
    assert.equal(canPlace(st, MON, 16 * 60, 30), true);
    assert.equal(canPlace(st, MON, 16 * 60 + 5, 30), false);
    assert.equal(canPlace(st, MON, 17 * 60 + 30, 30), true);
    assert.equal(canPlace(st, TUE, 17 * 60, 30), true);
  });
  test('blocks overlap and ignoreTaskId', () => {
    const st = defaultState();
    const t = todo(st, MON, 'a', 30, { place: 30, start: 15 * 60 });
    const id = getDay(st, MON).tasks[0].id;
    assert.ok(t);
    assert.equal(canPlace(st, MON, 15 * 60 + 10, 15), false);
    assert.equal(canPlace(st, MON, 15 * 60 + 30, 15), true);
    assert.equal(canPlace(st, MON, 15 * 60 + 10, 15, id), true);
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
    assert.equal(canPlace(st, '2026-12-14', 17 * 60, 30), false);
  });
});

describe('v3: resize, finish early, day events, breakfast', () => {
  const setup = () => {
    const st = defaultState();
    const todo = addTodo(st, MON, { name: 'ピアノ', color: '#fff', duration: 20 });
    const b = placeBlock(st, MON, { todoId: todo.id, name: 'ピアノ', color: '#fff', start: 18 * 60, duration: 20 });
    return { st, todo, b, day: getDay(st, MON) };
  };
  test('shrinking a not-done block returns the rest to the tray', () => {
    const { st, todo, b, day } = setup();
    resizeBlock(st, MON, b.id, b.start, 10);
    assert.equal(todo.total, 20);
    assert.equal(unplacedMin(day, todo), 10);
  });
  test('stretching a block raises the total (it took longer)', () => {
    const { st, todo, b } = setup();
    resizeBlock(st, MON, b.id, b.start - 10, 35);
    assert.equal(todo.total, 35);
    assert.equal(b.start, 17 * 60 + 50);
  });
  test('shrinking a done block = finished early: total shrinks, todo stays complete, food kept', () => {
    const { st, todo, b, day } = setup();
    setDone(st, MON, b.id, true);
    assert.equal(st.chick.food, 1);
    resizeBlock(st, MON, b.id, b.start, 15);
    assert.equal(todo.total, 15);
    assert.equal(isTodoComplete(day, todo), true);
    assert.equal(st.chick.food, 1);
  });
  test('finishNow ends the block at the current time and marks it done', () => {
    const { st, todo, b, day } = setup();
    const r = finishNow(st, MON, b.id, 18 * 60 + 12);
    assert.equal(b.done, true);
    assert.equal(b.duration, 10);
    assert.equal(todo.total, 10);
    assert.equal(isTodoComplete(day, todo), true);
    assert.equal(r.food, 1);
  });
  test('day-only events show as fixed for that day only and block placement', () => {
    const st = defaultState();
    const ev = addDayEvent(st, MON, { name: 'はいしゃ', start: 18 * 60, end: 18 * 60 + 45 });
    assert.ok(fixedForDay(st, MON).some((f) => f.id === ev.id && f.dayOnly));
    assert.equal(fixedForDay(st, '2026-12-14').some((f) => f.name === 'はいしゃ'), false);
    assert.equal(canPlace(st, MON, 18 * 60 + 30, 30), false);
    removeDayEvent(st, MON, ev.id);
    assert.equal(canPlace(st, MON, 18 * 60 + 30, 30), true);
  });
  test('v2 data migrates to v3: breakfast added before other life items, old 9:00 view start moves to 6:00', () => {
    const v2 = defaultState();
    v2.version = 2;
    v2.templates = v2.templates.filter((t) => t.id !== 'lf6');
    v2.settings.viewStart = 9 * 60;
    const s = normalizeState(JSON.parse(JSON.stringify(v2)));
    assert.equal(s.version, VERSION);
    assert.deepEqual(s.templates.filter((t) => t.kind === 'life').map((t) => t.name)[0], 'あさごはん');
    assert.equal(s.templates.filter((t) => t.id === 'lf6').length, 1);
    assert.equal(s.settings.viewStart, 6 * 60);
    const custom = defaultState(); custom.version = 2; custom.settings.viewStart = 7 * 60;
    assert.equal(normalizeState(JSON.parse(JSON.stringify(custom))).settings.viewStart, 7 * 60);
  });
});

describe('v4: overlaps', async () => {
  const { findOverlaps, layoutColumns } = await import('../../js/logic.js');
  test('findOverlaps lists overlapping time ranges with names (tasks and fixed)', () => {
    const st = defaultState();
    placeBlock(st, MON, { name: '公文', color: '#f00', start: 16 * 60, duration: 30 });
    placeBlock(st, MON, { name: 'ピアノ', color: '#0f0', start: 16 * 60 + 15, duration: 20 });
    const ov = findOverlaps(st, MON);
    assert.deepEqual(ov.map((o) => [o.start, o.end, o.names.join('+')]), [[975, 990, '公文+ピアノ'], [990, 995, '忍者ナイン+ピアノ']]);
  });
  test('no overlaps -> empty', () => {
    const st = defaultState();
    placeBlock(st, MON, { name: '公文', color: '#f00', start: 18 * 60, duration: 30 });
    assert.deepEqual(findOverlaps(st, MON), []);
  });
  test('layoutColumns puts overlapping blocks side by side, others full width', () => {
    const c = layoutColumns([{ id: 'a', start: 0, end: 30 }, { id: 'b', start: 15, end: 40 }, { id: 'c', start: 60, end: 90 }]);
    assert.deepEqual(c, { a: { col: 0, cols: 2 }, b: { col: 1, cols: 2 }, c: { col: 0, cols: 1 } });
  });
});
