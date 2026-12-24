import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultState, normalizeState, ensureDay, getDay, fixedForDay, autoStart, placeBlock,
  holidayOf, isSchoolHoliday, presetsFor, syncPresets, addTodo,
} from '../../js/logic.js';

const MON = '2026-12-07';
const TUE = '2026-12-08';
const SAT = '2026-12-12';
const names = (s, k) => getDay(s, k).todos.map((t) => t.name);
const withBreak = () => {
  const s = defaultState();
  s.holidays.push({ id: 'h1', name: '冬休み', from: MON, to: '2026-12-20' });
  s.holidayProfile.presets = ['tp2', 'tp5']; // フォトン・音読
  s.holidayProfile.events = [{ id: 'hev', name: 'がくどう', start: 9 * 60, end: 12 * 60 }];
  return s;
};

test('defaults / normalize: holidays empty, holiday presets copied from Monday for old data', () => {
  const d = defaultState();
  assert.deepEqual(d.holidays, []);
  assert.equal(d.holidayProfile.weekdayEvents, true);
  const old = normalizeState({ version: 5, settings: {}, templates: d.templates, weekly: { ...d.weekly, 1: { ...d.weekly[1], presets: ['tp3'] } } });
  assert.deepEqual(old.holidays, []);
  assert.deepEqual(old.holidayProfile.presets, ['tp3']);
});

test('isSchoolHoliday: only Mon–Fri inside a range; weekends keep their own settings', () => {
  const s = withBreak();
  assert.equal(holidayOf(s, MON).name, '冬休み');
  assert.equal(isSchoolHoliday(s, MON), true);
  assert.equal(isSchoolHoliday(s, SAT), false);
  assert.equal(isSchoolHoliday(s, '2026-12-21'), false);
  assert.equal(isSchoolHoliday(s, '2026-12-06'), false);
});

test('holiday weekday: no がっこう, weekday lessons kept + holiday events; can turn lessons off', () => {
  const s = withBreak();
  const f = fixedForDay(s, MON).map((x) => x.name);
  assert.deepEqual(f, ['がくどう', '忍者ナイン']);
  s.holidayProfile.weekdayEvents = false;
  assert.deepEqual(fixedForDay(s, MON).map((x) => x.name), ['がくどう']);
  assert.deepEqual(fixedForDay(s, '2026-12-21').map((x) => x.name), ['がっこう', '忍者ナイン']);
});

test('holiday presets are used when the day is first opened; autoStart uses the 土日 time', () => {
  const s = withBreak();
  assert.deepEqual(presetsFor(s, TUE), ['tp2', 'tp5']);
  ensureDay(s, TUE);
  assert.deepEqual(names(s, TUE), ['フォトン', '音読']);
  assert.equal(getDay(s, TUE).profile, 'holiday');
  assert.equal(autoStart(s, TUE), 9 * 60);
  assert.equal(autoStart(s, '2026-12-21'), 6 * 60 + 40);
});

test('syncPresets: adding a break swaps untouched presets of already-opened days, keeps placed / carried / own todos', () => {
  const s = defaultState();
  ensureDay(s, MON); ensureDay(s, TUE);
  assert.deepEqual(names(s, MON), ['公文', '音読', 'ピアノ']);
  const kumon = getDay(s, MON).todos[0];
  placeBlock(s, MON, { todoId: kumon.id, start: 15 * 60 + 30, duration: 30 });
  addTodo(s, MON, { name: '日記', color: '#fff', duration: 10 });
  addTodo(s, MON, { id: 'tp13', name: 'ピアノ', color: '#fff', duration: 5 }, { carriedFrom: '2026-12-06' });
  s.holidays.push({ id: 'h1', name: '冬休み', from: MON, to: '2026-12-20' });
  s.holidayProfile.presets = ['tp2', 'tp5'];
  const n = syncPresets(s, MON);
  assert.equal(n, 2);
  // 公文（おいた）・日記（じぶんで いれた）・のこりの ピアノ は のこる。音読は もう あるので ふえない
  assert.deepEqual(names(s, MON).sort(), ['公文', '日記', 'ピアノ', 'フォトン', '音読'].sort());
  assert.deepEqual(names(s, TUE), ['フォトン', '音読']);
  // もう一度よんでも かわらない
  assert.equal(syncPresets(s, MON), 0);
  // やすみの日の やることを かえたら force で 入れなおし
  s.holidayProfile.presets = ['tp4'];
  syncPresets(s, MON, { force: true });
  assert.deepEqual(names(s, TUE), ['新聞スクラップ']);
  // やすみを けしたら もとの 曜日の やることに もどる
  s.holidays = [];
  syncPresets(s, MON);
  assert.deepEqual(names(s, TUE), ['公文', '音読', 'ピアノ']);
});

test('syncPresets ignores past days', () => {
  const s = defaultState();
  ensureDay(s, MON);
  s.holidays.push({ id: 'h1', name: '冬休み', from: MON, to: '2026-12-20' });
  assert.equal(syncPresets(s, TUE), 0);
  assert.deepEqual(names(s, MON), ['公文', '音読', 'ピアノ']);
});
