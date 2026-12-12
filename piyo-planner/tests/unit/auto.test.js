import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultState, normalizeState, ensureDay, getDay, addTodo, placeBlock, addDayEvent, removeTodo, setDone, evaluateDays,
  autoSchedule, autoStart, piecesOf, placeNext, nextCursor, swapPair, pairNext, setPair, unpair, partnerOf, fmtTime, unplacedMin,
  undoneBlocks, clearUndone, restoreUndone,
} from '../../js/logic.js';

const MON = '2026-12-07';
const SAT = '2026-12-12';
const tpl = (s, name) => s.templates.find((t) => t.name === name);
const lines = (s, k) => getDay(s, k).tasks.slice().sort((a, b) => a.start - b.start).map((b) => `${b.name} ${fmtTime(b.start)}-${fmtTime(b.start + b.duration)}`);




test('piecesOf: split todos → 2 pieces (3 if 45+), chunk wins, others stay whole', () => {
  const s = defaultState();
  const day = getDay(s, MON, true);
  const piano = addTodo(s, MON, tpl(s, 'ピアノ'));
  assert.deepEqual(piecesOf(day, piano), [10, 10]);
  piano.total = 45;
  assert.deepEqual(piecesOf(day, piano), [15, 15, 15]);
  piano.total = 30; piano.chunk = 5;
  assert.deepEqual(piecesOf(day, piano), [5, 5, 5, 5, 5, 5]);
  const kumon = addTodo(s, MON, tpl(s, '公文'));
  assert.deepEqual(piecesOf(day, kumon), [30]);
  const small = addTodo(s, MON, { ...tpl(s, 'ピアノ'), duration: 15 });
  assert.deepEqual(piecesOf(day, small), [15], 'short ones are not split');
});

test('autoStart: school day = after school; holiday = autoFrom; today = not before now', () => {
  const s = defaultState();
  assert.equal(autoStart(s, MON), 15 * 60);
  assert.equal(autoStart(s, SAT), 9 * 60);
  assert.equal(autoStart(s, SAT, 10 * 60 + 2), 10 * 60 + 5);
  getDay(s, MON, true).overrides.school = { removed: true };
  assert.equal(autoStart(s, MON), 9 * 60, 'no school that day');
});

test('autoSchedule on Monday: fills free time after school, ピアノ split apart, 忍者 and meals avoided, 5 min breaks', () => {
  const s = defaultState();
  ensureDay(s, MON); // 公文 30・音読 10・ピアノ 20
  placeBlock(s, MON, { name: 'おやつ', color: '#fff', start: 15 * 60 + 40, duration: 15 }); // せいかつ
  const r = autoSchedule(s, MON);
  assert.equal(r.left.length, 0);
  const day = getDay(s, MON);
  const blocks = day.tasks.filter((t) => t.todoId).sort((a, b) => a.start - b.start);
  // どれも 重ならない・下校後・締めより前
  for (const b of blocks) assert.ok(b.start >= 15 * 60 && b.start + b.duration <= s.settings.closeTime);
  for (let i = 1; i < blocks.length; i++) assert.ok(blocks[i].start >= blocks[i - 1].start + blocks[i - 1].duration);
  const piano = blocks.filter((b) => b.name === 'ピアノ');
  assert.equal(piano.length, 2);
  const idx = piano.map((p) => blocks.indexOf(p));
  assert.ok(idx[1] - idx[0] >= 2, 'something in between the ピアノ pieces');
  assert.ok(!blocks.some((b) => b.start < 17 * 60 + 30 && b.start + b.duration > 16 * 60 + 30), 'not during 忍者ナイン');
  assert.ok(!blocks.some((b) => b.start < 15 * 60 + 55 && b.start + b.duration > 15 * 60 + 40), 'not during おやつ');
  assert.ok(day.todos.every((t) => unplacedMin(day, t) === 0));
});

test('autoSchedule keeps already-placed blocks and only places the rest', () => {
  const s = defaultState();
  ensureDay(s, MON);
  const kumon = getDay(s, MON).todos[0];
  placeBlock(s, MON, { todoId: kumon.id, name: kumon.name, color: kumon.color, start: 19 * 60, duration: 30 });
  const r = autoSchedule(s, MON);
  assert.equal(r.placed.length, 3, '音読 + 2 ピアノ');
  assert.equal(getDay(s, MON).tasks.find((t) => t.todoId === kumon.id).start, 19 * 60);
});

test('autoSchedule: what does not fit before the close time stays in the tray', () => {
  const s = defaultState();
  const k = SAT;
  addDayEvent(s, k, { name: 'おでかけ', start: 9 * 60, end: 19 * 60 + 30 });
  addTodo(s, k, tpl(s, '公文'));
  addTodo(s, k, tpl(s, 'フォトン せつめい'));
  const r = autoSchedule(s, k);
  assert.deepEqual(lines(s, k), ['公文 19:30-20:00']);
  assert.equal(r.left.length, 1);
});

test('autoSchedule on today starts from now', () => {
  const s = defaultState();
  addTodo(s, SAT, tpl(s, '公文'));
  autoSchedule(s, SAT, 13 * 60 + 12);
  assert.deepEqual(lines(s, SAT), ['公文 13:15-13:45']);
});

test('order mode helpers: placeNext + nextCursor place one after another with a break', () => {
  const s = defaultState();
  const a = addTodo(s, SAT, tpl(s, '音読'));
  const b = addTodo(s, SAT, tpl(s, '公文'));
  let cur = autoStart(s, SAT);
  const x = placeNext(s, SAT, b, 30, cur);
  cur = nextCursor(s, x);
  const y = placeNext(s, SAT, a, 10, cur);
  assert.deepEqual([x.start, y.start], [540, 575]);
  s.settings.closeTime = 590;
  assert.equal(placeNext(s, SAT, a, 30, nextCursor(s, y)), null, 'no room before the close time');
});


test('ならべなおす: clearUndone keeps done blocks and life items, restoreUndone puts everything back', () => {
  const s = defaultState();
  ensureDay(s, MON);
  placeBlock(s, MON, { name: 'おやつ', color: '#fff', start: 15 * 60, duration: 15 });
  autoSchedule(s, MON);
  const day = getDay(s, MON);
  const kumon = day.tasks.find((t) => t.name === '公文');
  setDone(s, MON, kumon.id, true);
  const before = JSON.stringify(day.tasks.slice().sort((a, b) => a.start - b.start));
  const saved = clearUndone(s, MON);
  assert.equal(saved.length, 3, '音読 + ピアノ×2');
  assert.deepEqual(day.tasks.map((t) => t.name).sort(), ['おやつ', '公文']);
  assert.equal(undoneBlocks(day).length, 0);
  // ならべなおしてから もとに もどす
  autoSchedule(s, MON, 18 * 60);
  restoreUndone(s, MON, saved);
  assert.equal(JSON.stringify(day.tasks.slice().sort((a, b) => a.start - b.start)), before);
  assert.equal(s.chick.food, 1, 'food for 公文 is untouched');
});

test('defaults: フォトン しゅくだい 45 ⇄ フォトン せつめい 60 are a pair, ピアノ split, 計算プリント 1分', () => {
  const s = defaultState();
  const a = tpl(s, 'フォトン しゅくだい'), b = tpl(s, 'フォトン せつめい');
  assert.deepEqual([a.duration, b.duration, a.pair, b.pair], [45, 60, b.id, a.id]);
  assert.equal(tpl(s, 'ピアノ').split, true);
  assert.equal(tpl(s, '計算プリント').duration, 1);
  assert.equal(s.templates.some((t) => t.cycle), false);
});

test('preset with one of the pair: days alternate; both in presets still adds only one', () => {
  const s = defaultState();
  s.weekly[1].presets = ['tp1', 'tp2'];
  s.weekly[2].presets = ['tp2', 'tp14'];
  const names = (k) => ensureDay(s, k).todos.map((t) => t.name);
  assert.deepEqual(names(MON), ['公文', 'フォトン しゅくだい']);
  assert.deepEqual(names('2026-12-08'), ['フォトン せつめい']);
  assert.deepEqual(names('2026-12-14'), ['公文', 'フォトン しゅくだい']);
});

test('swapPair switches to the other one (only before placing); removed one does not count', () => {
  const s = defaultState();
  const a = addTodo(s, MON, tpl(s, 'フォトン しゅくだい'));
  assert.equal(swapPair(s, MON, a.id), true);
  assert.deepEqual([a.name, a.total], ['フォトン せつめい', 60]);
  assert.equal(pairNext(s, '2026-12-08', tpl(s, 'フォトン しゅくだい')).name, 'フォトン しゅくだい');
  removeTodo(s, MON, a.id);
  assert.equal(pairNext(s, '2026-12-08', tpl(s, 'フォトン しゅくだい')).name, 'フォトン しゅくだい', 'nothing before → itself');
  const b = addTodo(s, MON, tpl(s, '公文'));
  assert.equal(swapPair(s, MON, b.id), false, '公文 has no pair');
  const c = addTodo(s, MON, tpl(s, 'フォトン しゅくだい'));
  placeBlock(s, MON, { todoId: c.id, name: c.name, color: c.color, start: 16 * 60, duration: 45 });
  assert.equal(swapPair(s, MON, c.id), false, 'already placed');
});

test('setPair / unpair', () => {
  const s = defaultState();
  setPair(s, 'tp1', 'tp3');
  assert.equal(partnerOf(s, tpl(s, '公文')).name, '計算プリント');
  setPair(s, 'tp1', 'tp2'); // まえの あいては はずれる
  assert.equal(partnerOf(s, tpl(s, '計算プリント')), null);
  assert.equal(partnerOf(s, tpl(s, 'フォトン せつめい')), null);
  unpair(s, 'tp2');
  assert.equal(partnerOf(s, tpl(s, '公文')), null);
});

test('migration v4 → v5: cycle フォトン becomes a pair; old せつめい回 todos map to the new one; 計算プリント 1分', () => {
  const s = normalizeState({ version: 4, settings: {}, weekly: { 1: { presets: ['tp2'] } }, templates: [
    { id: 'tp2', name: 'フォトン', duration: 45, kind: 'todo', color: '#abc', cycle: [{ label: 'しゅくだい', duration: 45 }, { label: 'せつめい', duration: 60 }] },
    { id: 'tp3', name: '計算プリント', duration: 15, kind: 'todo' }],
  days: { [MON]: { init: true, tasks: [], todos: [{ id: 'd1', tplId: 'tp2', variant: 0, name: 'フォトン（しゅくだい）', total: 45 }] },
    '2026-12-08': { init: true, tasks: [], todos: [{ id: 'd2', tplId: 'tp2', variant: 1, name: 'フォトン（せつめい）', total: 60 }] } } });
  assert.deepEqual(s.templates.map((t) => [t.name, t.duration, !!t.pair, !!t.cycle]), [['フォトン しゅくだい', 45, true, false], ['フォトン せつめい', 60, true, false], ['計算プリント', 1, false, false]]);
  assert.equal(s.days['2026-12-08'].todos[0].tplId, s.templates[1].id);
  assert.equal(ensureDay(s, '2026-12-14').todos[0].name, 'フォトン しゅくだい', 'after せつめい comes しゅくだい');
});

test('migration v4 → v5: two separate フォトン items (any spacing) are paired, nothing else changes', () => {
  const s = normalizeState({ version: 4, settings: {}, weekly: {}, templates: [
    { id: 'x', name: 'フォトン しゅくだい', duration: 40, kind: 'todo' }, { id: 'y', name: 'フォトン　せつめい', duration: 55, kind: 'todo' }] });
  assert.deepEqual(s.templates.map((t) => [t.id, t.duration, t.pair]), [['x', 40, 'y'], ['y', 55, 'x']]);
});

test('1-minute todos can be placed and auto-scheduled', () => {
  const s = defaultState();
  addTodo(s, SAT, tpl(s, '計算プリント'));
  addTodo(s, SAT, tpl(s, '音読'));
  autoSchedule(s, SAT);
  assert.deepEqual(lines(s, SAT), ['計算プリント 9:00-9:01', '音読 9:10-9:20']);
});

test('carry-over keeps tplId, so the pair still alternates', () => {
  const s = defaultState();
  s.streak.lastEvaluated = '2026-12-06';
  const ph = addTodo(s, MON, tpl(s, 'フォトン しゅくだい'));
  evaluateDays(s, new Date('2026-12-07T21:00:00+09:00'), []);
  const carried = getDay(s, '2026-12-08').todos.find((t) => t.carriedFrom);
  assert.deepEqual([carried.name, carried.tplId], [ph.name, ph.tplId]);
});
