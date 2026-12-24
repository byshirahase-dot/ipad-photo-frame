import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  const tries = [() => require('playwright')];
  tries.push(() => require(path.join(execSync('npm root -g').toString().trim(), 'playwright')));
  tries.push(() => require('/opt/node22/lib/node_modules/playwright'));
  for (const t of tries) { try { return t(); } catch { /* next */ } }
  throw new Error('playwright not found (install globally or set NODE_PATH)');
}
const { webkit, devices } = loadPlaywright();

const BASE_URL = process.env.BASE_URL || 'http://localhost:8080/';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PPM = 3;
const MON = '2026-12-07'; // Monday
const jst = (s) => new Date(`${s}+09:00`);
const MON_10 = jst('2026-12-07T10:00:00');

let browser;
before(async () => { browser = await webkit.launch(); });
after(async () => { await browser?.close(); });

async function newApp({ time = MON_10, device = 'iPad Pro 11 landscape' } = {}) {
  const context = await browser.newContext({ ...devices[device], timezoneId: 'Asia/Tokyo', locale: 'ja-JP' });
  context.setDefaultTimeout(6000);
  await context.clock.install({ time });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await open(page);
  return { context, page, errors };
}
async function open(page) {
  await page.goto(BASE_URL);
  await page.waitForFunction(() => window.__piyo && document.querySelector('.timeline'));
  await installTouch(page);
}
const st = (page, fn, arg) => page.evaluate(fn, arg);
const state = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__piyo.state)));

// ---------- touch / pointer driver (runs in the page) ----------
async function installTouch(page) {
  await page.evaluate(() => {
    if (window.__td) return;
    let start = null;
    const base = { pointerId: 1, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, composed: true, width: 1, height: 1 };
    const touchFire = (type, x, y) => {
      try {
        const t = (start && start.isConnected) ? start : document.body;
        // iOS では new Touch が使える。Linux の WebKit では使えないので、その場合は Touch なしの TouchEvent を送る
        let tc = null;
        try { tc = new Touch({ identifier: 1, target: t, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y }); } catch { /* not constructible */ }
        const list = type === 'touchend' ? [] : [tc];
        t.dispatchEvent(new TouchEvent(type, tc
          ? { bubbles: true, cancelable: true, touches: list, targetTouches: list, changedTouches: [tc] }
          : { bubbles: true, cancelable: true }));
        window.__touchEvents = (window.__touchEvents || 0) + 1;
      } catch { /* TouchEvent not constructible */ }
    };
    const ptr = (type, x, y, buttons) => {
      const el = document.elementFromPoint(x, y) || document.body;
      el.dispatchEvent(new PointerEvent(type, { ...base, clientX: x, clientY: y, buttons, pressure: buttons ? 0.5 : 0 }));
    };
    const raf = () => new Promise((r) => requestAnimationFrame(() => r()));
    window.__td = {
      async down(x, y) { start = document.elementFromPoint(x, y); ptr('pointerdown', x, y, 1); touchFire('touchstart', x, y); await raf(); },
      async move(x, y) { ptr('pointermove', x, y, 1); touchFire('touchmove', x, y); await raf(); },
      async up(x, y) { ptr('pointerup', x, y, 0); touchFire('touchend', x, y); start = null; await raf(); },
    };
  });
}
async function dragTo(page, from, to, { steps = 10, release = true } = {}) {
  await page.evaluate(([x, y]) => window.__td.down(x, y), [from.x, from.y]);
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps, y = from.y + ((to.y - from.y) * i) / steps;
    await page.evaluate(([a, b]) => window.__td.move(a, b), [x, y]);
  }
  if (release) await release_(page, to);
}
const release_ = (page, p) => page.evaluate(([x, y]) => window.__td.up(x, y), [p.x, p.y]);
async function mouseDrag(page, from, to, steps = 10) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}

// ---------- geometry ----------
/** timeline-wrap の中で min が見えるようにスクロールして、(分→y) 変換を返す */
async function geo(page, showMin) {
  return page.evaluate(([m, ppm]) => {
    const wrap = document.querySelector('.timeline-wrap');
    const vs = window.__piyo.state.settings.viewStart;
    if (m != null) wrap.scrollTop = Math.max(0, (m - vs) * ppm - wrap.clientHeight / 2);
    const tr = document.querySelector('.timeline').getBoundingClientRect();
    const wr = wrap.getBoundingClientRect();
    return { top: tr.top, left: tr.left, width: tr.width, vs, wrapTop: wr.top, wrapBottom: wr.bottom };
  }, [showMin, PPM]);
}
const yOf = (g, min) => g.top + (min - g.vs) * PPM;
async function center(page, sel) {
  await page.locator(sel).first().scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {}); // アニメ中の要素は そのまま
  const b = await page.locator(sel).first().boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b };
}
const chipSel = (name) => `.chip:has(.chip-name:text-is("${name}"))`;
const todoSel = (name) => `.todo:has(.todo-name:text-is("${name}"))`;
/** 要素の中心から、timeline の min の時刻へドラッグ（掴み位置 grabY を補正） */
async function dragSelTo(page, sel, min, { touch = true, release = true, dur = 30 } = {}) {
  const c = await center(page, sel);
  const g = await geo(page, min);
  const grabY = Math.min(22, (dur * PPM) / 2);
  const to = { x: g.left + g.width / 2, y: yOf(g, min) + grabY };
  if (touch) await dragTo(page, { x: c.x, y: c.y }, to, { release });
  else await mouseDrag(page, { x: c.x, y: c.y }, to);
  return to;
}
/** トレイのやること（name）を min の時刻へ（dur は 1回に置く長さ） */
const dragTodoTo = (page, name, min, opts = {}) => dragSelTo(page, todoSel(name), min, opts);
/** こうほ／せいかつのチップを min の時刻へ */
const dragChipTo = (page, name, min, opts = {}) => dragSelTo(page, chipSel(name), min, opts);
/** チップを きょうやること（トレイ）へ */
async function dragChipToTray(page, name) {
  const c = await center(page, chipSel(name));
  const t = await page.locator('.today-panel').boundingBox();
  await dragTo(page, { x: c.x, y: c.y }, { x: t.x + t.width / 2, y: t.y + t.height / 2 });
}
/** ブロックを 左の列にもどす */
async function dragBlockToLeft(page, sel) {
  const b = await page.locator(sel).first().boundingBox();
  const l = await page.locator('.left').boundingBox();
  await dragTo(page, { x: b.x + b.width / 3, y: b.y + Math.min(15, b.height / 2) }, { x: l.x + l.width / 2, y: l.y + 60 });
}
const days = async (page, key = MON) => (await state(page)).days[key] || { todos: [], tasks: [] };
const tasks = async (page, key = MON) => (await days(page, key)).tasks;
const todos = async (page, key = MON) => (await days(page, key)).todos;
/** アニメーション中の要素は actionability で止まるので、座標で直接タップ */
async function tapAt(page, sel) {
  const c = await center(page, sel);
  await page.touchscreen.tap(c.x, c.y);
}
async function dismissModals(page) {
  for (let i = 0; i < 6; i++) {
    const n = await page.locator('.modal-backdrop').count();
    if (!n) return;
    await page.locator('.modal-backdrop').last().locator('.modal-buttons .btn').last().tap();
    await page.waitForTimeout(50);
  }
}
/** トレイのやることを タップ → 「あいている じかんに おく」 */
async function quickPlaceTodo(page, name) {
  await tapAt(page, todoSel(name));
  await page.locator('.modal .btn', { hasText: 'あいている じかんに おく' }).tap();
  await page.waitForFunction(() => !document.querySelector('.modal-backdrop'));
}
/** その日の やることを ぜんぶ 置いて ぜんぶ おわった にする（なければ 音読 を足す） */
async function completeAll(page) {
  if (!(await page.locator('.todo').count())) await page.locator(chipSel('音読')).tap();
  for (let i = 0; i < 10; i++) {
    const n = await page.locator('.todo.has-rest').count();
    if (!n) break;
    await quickPlaceTodo(page, await page.locator('.todo.has-rest .todo-name').first().innerText());
  }
  while (await page.locator('.task:not(.life):not(.done) .check').count()) await page.locator('.task:not(.life):not(.done) .check').first().tap();
}
/** 時刻を進めて 30秒ごとの判定を走らせる */
async function jumpTo(ctx, when) {
  await ctx.clock.setSystemTime(when);
  await ctx.clock.fastForward(31000);
}

// ======================================================================
test('Monday: presets 公文/音読/ピアノ appear in the tray, nothing on the timeline yet', async () => {
  const { context, page, errors } = await newApp();
  try {
    assert.deepEqual(await page.locator('.todo .todo-name').allInnerTexts(), ['公文', '音読', 'ピアノ']);
    assert.match(await page.locator(todoSel('公文')).innerText(), /のこり 30ふん/);
    assert.equal(await page.locator('.task').count(), 0);
    const d = await days(page);
    assert.equal(d.init, true);
    assert.deepEqual(d.todos.map((t) => [t.name, t.total, t.rewarded]), [['公文', 30, false], ['音読', 10, false], ['ピアノ', 20, false]]);
    assert.match(await page.locator('.day-status').innerText(), /0.*\/.*3/);
    // こうほ: せいかつ chips come first
    const names = await page.locator('.palette .chip .chip-name').allInnerTexts();
    assert.match(names[0], /あさごはん/);
    assert.equal(await page.locator('.palette .chip.life').count(), 6);
    assert.equal(names.findIndex((n) => /公文/.test(n)) > 5, true);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('weekend: no presets (Sunday tray is empty)', async () => {
  const { context, page } = await newApp({ time: jst('2026-12-06T10:00:00') });
  try {
    assert.equal(await page.locator('.todo').count(), 0);
    assert.equal((await days(page, '2026-12-06')).todos.length, 0);
  } finally { await context.close(); }
});

test('drag a tray todo (公文) onto 16:00: block stored, tray shows all placed', async () => {
  const { context, page, errors } = await newApp();
  try {
    await dragTodoTo(page, '公文', 16 * 60);
    const t = await tasks(page);
    assert.equal(t.length, 1);
    assert.deepEqual([t[0].name, t[0].start, t[0].duration, t[0].done, t[0].kind], ['公文', 960, 30, false, 'todo']);
    assert.equal(t[0].todoId, (await todos(page))[0].id);
    await page.locator('.task').first().waitFor();
    const b = await page.locator('.task').first().boundingBox();
    const g = await geo(page);
    assert.ok(Math.abs(b.y - yOf(g, 960)) < 2 && Math.abs(b.height - 90) < 2, 'block geometry');
    assert.match(await page.locator(todoSel('公文')).innerText(), /ぜんぶ おいたよ/);
    assert.ok(await page.locator(todoSel('公文')).evaluate((e) => e.classList.contains('all-placed')));
    assert.ok((await page.evaluate(() => window.__touchEvents)) > 5, 'touch events were dispatched');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('the same tray drag also works with a real mouse', async () => {
  const { context, page } = await newApp();
  try {
    await dragTodoTo(page, '音読', 15 * 60 + 30, { touch: false, dur: 10 });
    const t = await tasks(page);
    assert.deepEqual([t[0]?.name, t[0]?.start, t[0]?.duration], ['音読', 930, 10]);
  } finally { await context.close(); }
});

test('overlap: preview warns (.warn) but the drop is allowed; blocks sit side by side; ぴよちゃん tells the times', async () => {
  const { context, page } = await newApp();
  try {
    const to = await dragTodoTo(page, '公文', 17 * 60, { release: false });
    const pv = page.locator('.preview');
    assert.ok(await pv.evaluate((e) => e.classList.contains('warn')));
    assert.equal(await pv.locator('.pv-ng').count(), 0, 'no extra message on the preview');
    await release_(page, to);
    const t = await tasks(page);
    assert.deepEqual(t.map((x) => [x.start, x.duration]), [[17 * 60, 30]]);
    // 重なりの しるしと よこならび
    const blk = page.locator('.task.clash');
    assert.equal(await blk.count(), 1);
    assert.equal(await page.locator('.fixed.clash').count(), 1);
    const w1 = (await blk.boundingBox()).width, w2 = (await page.locator('.timeline').boundingBox()).width;
    assert.ok(w1 < w2 * 0.6, 'overlapping block is narrowed');
    // ぴよちゃんの ふきだし
    const bubble = page.locator('.chick-panel .bubble');
    assert.ok(await bubble.evaluate((e) => e.classList.contains('alert')));
    assert.match(await bubble.innerText(), /17:00から 17:30が かさなっちゃってるよ/);
    assert.match(await bubble.innerText(), /公文/);
    // 空いている所へ うごかすと 消える
    const free = await dragTodoTo(page, '音読', 18 * 60, { release: false, dur: 10 });
    assert.ok(await page.locator('.preview').evaluate((e) => e.classList.contains('ok') && !e.classList.contains('warn')));
    await release_(page, free);
    await geo(page, 17 * 60 + 60);
    const b = await page.locator('.task.clash').boundingBox();
    const g = await geo(page);
    await dragTo(page, { x: b.x + 20, y: b.y + 40 }, { x: g.left + g.width / 3, y: yOf(g, 19 * 60) + 40 });
    assert.equal(await page.locator('.clash').count(), 0);
    assert.doesNotMatch(await bubble.innerText(), /かさなっちゃってる/);
  } finally { await context.close(); }
});

test('move an existing block to another time', async () => {
  const { context, page } = await newApp();
  try {
    await dragTodoTo(page, '公文', 16 * 60);
    const g = await geo(page, 17 * 60 + 30);
    const b = await page.locator('.task').first().boundingBox();
    const from = { x: b.x + b.width / 3, y: b.y + 15 };
    const to = { x: from.x, y: yOf(g, 18 * 60) + 15 };
    const b2 = await page.locator('.task').first().boundingBox();
    await dragTo(page, { x: from.x, y: b2.y + 15 }, to);
    const t = await tasks(page);
    assert.equal(t.length, 1);
    assert.equal(t[0].start, 18 * 60);
  } finally { await context.close(); }
});

test('v11: no resize grips; dragging the bottom edge of a block only moves it', async () => {
  const { context, page } = await newApp();
  try {
    await dragTodoTo(page, '公文', 15 * 60); // 15:00-15:30
    assert.equal(await page.locator('.task .grip').count(), 0);
    const b = await page.locator('.task').first().boundingBox();
    const x = b.x + 40, y = b.y + b.height - 4; // したの はし を つかむ
    await dragTo(page, { x, y }, { x, y: y + 30 * 3 });
    const t = (await tasks(page))[0];
    assert.equal(t.duration, 30);
    assert.equal(t.start, 15 * 60 + 30);
    assert.equal((await todos(page))[0].total, 30);
  } finally { await context.close(); }
});

test('v11: length changes only with －5ふん／＋5ふん in the block dialog (shorter → rest to tray, longer → total up)', async () => {
  const { context, page } = await newApp();
  try {
    await dragTodoTo(page, '公文', 15 * 60); // 15:00-15:30
    await tapAt(page, '.task');
    await page.locator('.modal').waitFor();
    await page.locator('.modal [data-adj="-5"]').tap();
    let t = (await tasks(page))[0];
    assert.equal(t.duration, 25);
    assert.equal((await todos(page))[0].total, 30);
    await dismissModals(page);
    assert.match(await page.locator(todoSel('公文')).innerText(), /のこり 5ふん/);
    await tapAt(page, '.task');
    await page.locator('.modal').waitFor();
    await page.locator('.modal [data-adj="5"]').tap();
    await page.locator('.modal [data-adj="5"]').tap();
    t = (await tasks(page))[0];
    assert.equal(t.duration, 35);
    assert.equal(t.start, 15 * 60);
    assert.equal((await todos(page))[0].total, 35);
    await dismissModals(page);
  } finally { await context.close(); }
});

test('ピアノ: set chunk 10 in the tray dialog, place two 10-min pieces at different times (1/2, 2/2)', async () => {
  const { context, page } = await newApp();
  try {
    await tapAt(page, todoSel('ピアノ'));
    await page.locator('.modal').waitFor();
    assert.match(await page.locator('.modal').innerText(), /いっかいに おく じかん/);
    await page.locator('.modal .dur[data-d="10"]').tap();
    assert.equal((await todos(page)).find((x) => x.name === 'ピアノ').chunk, 10);
    await page.locator('.modal .btn', { hasText: 'とじる' }).tap();
    await page.waitForFunction(() => !document.querySelector('.modal-backdrop'));
    assert.match(await page.locator(todoSel('ピアノ')).innerText(), /10ふんずつ/);
    await dragTodoTo(page, 'ピアノ', 15 * 60, { dur: 10 });
    let t = await tasks(page);
    assert.deepEqual(t.map((x) => [x.name, x.start, x.duration]), [['ピアノ', 900, 10]]);
    assert.match(await page.locator(todoSel('ピアノ')).innerText(), /のこり 10ふん/);
    await dragTodoTo(page, 'ピアノ', 16 * 60, { dur: 10 });
    t = (await tasks(page)).sort((a, b) => a.start - b.start);
    assert.deepEqual(t.map((x) => [x.start, x.duration]), [[900, 10], [960, 10]]);
    assert.match(await page.locator(todoSel('ピアノ')).innerText(), /ぜんぶ おいたよ/);
    assert.deepEqual(await page.locator('.task .part').allInnerTexts(), ['1/2', '2/2']);
  } finally { await context.close(); }
});

test('check both ピアノ pieces: food becomes 1 only after the second; undo reverts; feed', async () => {
  const { context, page } = await newApp();
  try {
    await tapAt(page, todoSel('ピアノ'));
    await page.locator('.modal .dur[data-d="10"]').tap();
    await page.locator('.modal .btn', { hasText: 'とじる' }).tap();
    await page.waitForFunction(() => !document.querySelector('.modal-backdrop'));
    await dragTodoTo(page, 'ピアノ', 15 * 60, { dur: 10 });
    await dragTodoTo(page, 'ピアノ', 16 * 60, { dur: 10 });
    await page.locator('.task:not(.done) .check').first().tap();
    assert.equal((await state(page)).chick.food, 0, 'one piece is not enough');
    assert.equal(await page.locator('.task.done').count(), 1);
    await page.locator('.task:not(.done) .check').first().tap();
    assert.equal((await state(page)).chick.food, 1);
    assert.ok((await todos(page)).find((x) => x.name === 'ピアノ').rewarded);
    assert.ok(await page.locator(todoSel('ピアノ')).evaluate((e) => e.classList.contains('complete')));
    // undo one piece -> ごはん もどる
    await page.locator('.task.done .check').first().tap();
    assert.equal((await state(page)).chick.food, 0);
    await page.locator('.task:not(.done) .check').first().tap();
    assert.equal((await state(page)).chick.food, 1);
    await tapAt(page, '.food');
    await page.waitForFunction(() => window.__piyo.state.chick.fedCount === 1);
    const s = await state(page);
    assert.deepEqual([s.chick.food, s.chick.fedCount], [0, 1]);
  } finally { await context.close(); }
});

test('drag a .food onto .chick-stage feeds the chick', async () => {
  const { context, page } = await newApp();
  try {
    await completeOne(page, '公文');
    const f = await center(page, '.food');
    const c = await center(page, '.chick-stage');
    await dragTo(page, f, c);
    await page.waitForFunction(() => window.__piyo.state.chick.fedCount === 1);
    assert.equal((await state(page)).chick.food, 0);
  } finally { await context.close(); }
});
async function completeOne(page, name) {
  await quickPlaceTodo(page, name);
  await page.locator('.task .check').first().tap();
  assert.equal((await state(page)).chick.food, 1);
}

test('block dialog "✂ はんぶんに わける": half stays, the rest returns to the tray and can be placed again', async () => {
  const { context, page } = await newApp();
  try {
    await dragTodoTo(page, '公文', 15 * 60);
    await tapAt(page, '.task .block-main');
    await page.locator('.modal .btn', { hasText: 'はんぶんに わける' }).tap();
    await page.waitForFunction(() => !document.querySelector('.modal-backdrop'));
    assert.equal((await tasks(page))[0].duration, 15);
    assert.equal((await todos(page))[0].total, 30);
    assert.match(await page.locator(todoSel('公文')).innerText(), /のこり 15ふん/);
    await dragTodoTo(page, '公文', 16 * 60, { dur: 15 });
    const t = (await tasks(page)).sort((a, b) => a.start - b.start);
    assert.deepEqual(t.map((x) => [x.start, x.duration]), [[900, 15], [960, 15]]);
    assert.deepEqual(await page.locator('.task .part').allInnerTexts(), ['1/2', '2/2']);
  } finally { await context.close(); }
});

test('drag a block back onto the left column removes the block; the todo stays in the tray', async () => {
  const { context, page } = await newApp();
  try {
    await dragTodoTo(page, '公文', 16 * 60);
    assert.equal((await tasks(page)).length, 1);
    await dragBlockToLeft(page, '.task');
    assert.equal((await tasks(page)).length, 0);
    assert.equal(await page.locator('.task').count(), 0);
    assert.equal((await todos(page)).length, 3);
    assert.match(await page.locator(todoSel('公文')).innerText(), /のこり 30ふん/);
  } finally { await context.close(); }
});

test('tap a tray todo -> 「やることから けす」 removes it (and its blocks)', async () => {
  const { context, page } = await newApp();
  try {
    await dragTodoTo(page, '音読', 16 * 60, { dur: 10 });
    await tapAt(page, todoSel('音読'));
    await page.locator('.modal .btn', { hasText: 'やることから けす' }).tap();
    await page.waitForFunction(() => !document.querySelector('.modal-backdrop'));
    assert.deepEqual((await todos(page)).map((x) => x.name), ['公文', 'ピアノ']);
    assert.equal((await tasks(page)).length, 0);
    assert.equal(await page.locator('.todo').count(), 2);
  } finally { await context.close(); }
});

test('tap 「あいている じかんに おく」 places the todo right after school', async () => {
  const { context, page } = await newApp();
  try {
    await quickPlaceTodo(page, '公文');
    await quickPlaceTodo(page, '音読');
    const t = await tasks(page);
    assert.deepEqual(t.map((x) => [x.name, x.start]), [['公文', 900], ['音読', 930]]);
  } finally { await context.close(); }
});

test('drag a candidate chip (計算プリント) into the tray adds a todo, no block', async () => {
  const { context, page } = await newApp();
  try {
    await dragChipToTray(page, '計算プリント');
    const d = await days(page);
    assert.equal(d.todos.length, 4);
    assert.deepEqual([d.todos[3].name, d.todos[3].total], ['計算プリント', 5]);
    assert.equal(d.tasks.length, 0);
    await page.locator(todoSel('計算プリント')).waitFor();
    // tap on a study chip also adds to the tray
    await page.locator(chipSel('漢字ノート')).tap();
    assert.equal((await todos(page)).length, 5);
  } finally { await context.close(); }
});

test('drag a candidate chip straight onto the timeline adds todo + block', async () => {
  const { context, page } = await newApp();
  try {
    await dragChipTo(page, '漢字ノート', 16 * 60, { dur: 15 });
    const d = await days(page);
    assert.equal(d.todos.length, 4);
    const td = d.todos.find((x) => x.name === '漢字ノート');
    assert.equal(td.total, 15);
    assert.deepEqual(d.tasks.map((x) => [x.name, x.start, x.duration, x.todoId === td.id]), [['漢字ノート', 960, 15, true]]);
    assert.match(await page.locator(todoSel('漢字ノート')).innerText(), /ぜんぶ おいたよ/);
    assert.equal(await page.locator('.task .check').count(), 1);
  } finally { await context.close(); }
});

test('life chip (おやつ): block without check, no todo, not counted', async () => {
  const { context, page } = await newApp();
  try {
    await dragChipTo(page, 'おやつ', 16 * 60, { dur: 15 });
    const d = await days(page);
    assert.equal(d.todos.length, 3, 'no todo added');
    assert.deepEqual(d.tasks.map((x) => [x.name, x.kind, x.todoId, x.start, x.duration]), [['おやつ', 'life', null, 960, 15]]);
    const blk = page.locator('.task.life');
    assert.equal(await blk.count(), 1);
    assert.equal(await blk.locator('.check').count(), 0);
    assert.match(await blk.innerText(), /おやつ/);
    assert.match(await page.locator('.day-status').innerText(), /0.*\/.*3/);
    // tap quick-places a life chip; removing by drag to the left works too
    await page.locator(chipSel('おふろ')).tap();
    assert.equal((await tasks(page)).length, 2);
    await dragBlockToLeft(page, '.task.life');
    assert.equal((await tasks(page)).length, 1);
    assert.equal((await state(page)).chick.food, 0);
  } finally { await context.close(); }
});

test('あした: Tuesday presets are materialised, can plan, no check for tomorrow', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator('.seg-btn[data-day="1"]').tap();
    await page.waitForFunction(() => window.__piyo.ui.dayOffset === 1);
    assert.equal(await page.locator('.todo').count(), 3);
    assert.equal((await days(page, '2026-12-08')).init, true);
    await dragTodoTo(page, '公文', 16 * 60);
    const s = await state(page);
    assert.equal(s.days['2026-12-08'].tasks.length, 1);
    assert.equal(s.days['2026-12-08'].tasks[0].start, 960);
    assert.equal(s.days[MON].tasks.length, 0);
    assert.equal(await page.locator('.check').count(), 0);
  } finally { await context.close(); }
});

test('fixed event 「この日だけ けす」 removes it for that day only', async () => {
  const { context, page } = await newApp();
  try {
    const before = JSON.stringify((await state(page)).weekly);
    await page.locator('.fixed[data-fixed="ev-ninja"]').scrollIntoViewIfNeeded();
    await page.locator('.fixed[data-fixed="ev-ninja"]').tap();
    await page.locator('.modal .btn', { hasText: 'この日だけ けす' }).tap();
    await page.waitForFunction(() => !document.querySelector('.fixed[data-fixed="ev-ninja"]'));
    const s = await state(page);
    assert.deepEqual(s.days[MON].overrides['ev-ninja'], { removed: true });
    assert.equal(JSON.stringify(s.weekly), before);
    const r = await page.evaluate(async () => {
      const L = await import('/js/logic.js');
      const S = window.__piyo.state;
      return { next: L.fixedForDay(S, '2026-12-14').some((f) => f.id === 'ev-ninja'), today: L.canPlace(S, '2026-12-07', 17 * 60, 30), nextPlace: L.canPlace(S, '2026-12-14', 17 * 60, 30) };
    });
    assert.deepEqual(r, { next: true, today: true, nextPlace: false });
    await dragTodoTo(page, '公文', 17 * 60);
    assert.equal((await tasks(page))[0]?.start, 1020);
    await page.locator('[data-restore="ev-ninja"]').tap();
  } finally { await context.close(); }
});

test('add via ＋ あたらしく つくる: やること goes to the tray, せいかつ becomes a chip', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator('.add-btn').scrollIntoViewIfNeeded();
    await page.locator('.add-btn').tap();
    await page.locator('.modal input[name=name]').fill('としょかんの ほん');
    await page.locator('.modal .dur[data-d="20"]').tap();
    await page.locator('.modal .btn', { hasText: 'つくる' }).tap();
    await page.locator(todoSel('としょかんの ほん')).waitFor();
    const d = await days(page);
    assert.deepEqual([d.todos[3].name, d.todos[3].total], ['としょかんの ほん', 20]);
    // せいかつ
    await page.locator('.add-btn').tap();
    await page.locator('.modal input[name=name]').fill('さんぽ');
    await page.locator('.modal .kind-pick .dur[data-k="life"]').tap();
    await page.locator('.modal .btn', { hasText: 'つくる' }).tap();
    const chip = page.locator(`${chipSel('さんぽ')}.life`);
    await chip.waitFor();
    assert.equal((await days(page)).extras[0].name, 'さんぽ');
    assert.equal((await todos(page)).length, 4);
    // 空の名前は エラー
    await page.locator('.add-btn').tap();
    await page.locator('.modal .btn', { hasText: 'つくる' }).tap();
    assert.ok(await page.locator('.dlg-error').isVisible());
  } finally { await context.close(); }
});

test('portrait iPad: tray todo drag onto 16:00 works', async () => {
  const { context, page } = await newApp({ device: 'iPad Pro 11' });
  try {
    const vp = page.viewportSize();
    assert.ok(vp.height > vp.width);
    await dragTodoTo(page, '公文', 16 * 60);
    const t = await tasks(page);
    assert.deepEqual([t[0]?.start, t[0]?.duration], [960, 30]);
  } finally { await context.close(); }
});

test('trivia card in the chick panel: shown, same all day, different next day', async () => {
  const { context, page } = await newApp();
  try {
    const card = page.locator('.chick-panel .trivia');
    await card.waitFor();
    const a = await card.innerText();
    assert.ok(a.trim().length > 10);
    const exp = await page.evaluate(async () => { const T = await import('/js/trivia.js'); return T.triviaFor('2026-12-07'); });
    assert.match(a, new RegExp(exp.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/<[^>]*>/g, '.*')));
    await jumpTo(context, jst('2026-12-08T10:00:00'));
    await page.waitForFunction((t) => document.querySelector('.chick-panel .trivia')?.innerText !== t, a);
    assert.notEqual(await card.innerText(), a);
  } finally { await context.close(); }
});

// ---------- streak ----------
test('(a) all todos complete: 20:31 -> streak 1, celebration modal, road shows 1', async () => {
  const { context, page } = await newApp();
  try {
    await completeAll(page);
    assert.equal((await state(page)).chick.food, 3);
    await jumpTo(context, jst('2026-12-07T20:31:00'));
    await page.locator('.modal-backdrop.celebrate').waitFor();
    assert.match(await page.locator('.modal').innerText(), /ぜんぶ おわったね/);
    const s = await state(page);
    assert.equal(s.streak.count, 1);
    assert.equal(s.days[MON].result, 'complete');
    await dismissModals(page);
    await page.locator('.tab[data-route="road"]').tap();
    assert.equal((await page.locator('[data-testid=streak]').innerText()).trim(), '1');
    assert.match(await page.locator('#streak-badge').innerText(), /1/);
  } finally { await context.close(); }
});

test('(b) one todo left undone at 20:31: streak resets, chick cries, leftover carried to tomorrow with badge', async () => {
  const { context, page } = await newApp();
  try {
    await page.evaluate(() => { window.__piyo.state.streak = { count: 2, best: 2, lastEvaluated: '2026-12-06' }; window.__piyo.save(); window.__piyo.render(); });
    await quickPlaceTodo(page, '公文');
    await quickPlaceTodo(page, '音読');
    await page.locator('.task .check').nth(0).tap();
    await page.locator('.task:not(.done) .check').first().tap();
    // ピアノ(20) は ひとつも やらない
    await jumpTo(context, jst('2026-12-07T20:31:00'));
    await page.locator('.modal-backdrop.sad').waitFor();
    let s = await state(page);
    assert.deepEqual([s.streak.count, s.streak.best, s.chick.crying], [0, 2, true]);
    assert.equal(s.days[MON].result, 'failed');
    const carried = s.days['2026-12-08'].todos;
    assert.deepEqual(carried.map((x) => [x.name, x.total, x.carriedFrom]), [['ピアノ', 20, MON]]);
    await dismissModals(page);
    await page.locator('.chick-stage .chick.mood-cry').waitFor();
    // あした を ひらく: 火曜の プリセット3つ ＋ のこりの ピアノ
    await page.locator('.seg-btn[data-day="1"]').tap();
    await page.waitForFunction(() => window.__piyo.ui.dayOffset === 1);
    assert.equal(await page.locator('.todo').count(), 4);
    const badged = page.locator('.todo:has(.badge)');
    assert.equal(await badged.count(), 1);
    assert.match(await badged.innerText(), /ピアノ/);
    assert.match(await badged.innerText(), /まえの日の のこり/);
    assert.match(await badged.innerText(), /のこり 20ふん/);
    // きょう に もどると 判定ずみの日は かえられない
    await page.locator('.seg-btn[data-day="0"]').tap();
    assert.match(await page.locator('.day-status').innerText(), /おしまい/);
    // ごはんで なきやむ
    await tapAt(page, '.food');
    await page.waitForFunction(() => window.__piyo.state.chick.crying === false);
    await page.locator('.chick-stage .chick.mood-normal').waitFor({ timeout: 6000 });
  } finally { await context.close(); }
});

test('(c) a day with no todos (never viewed Sunday): streak unchanged, no modal', async () => {
  const { context, page } = await newApp({ time: jst('2026-12-06T10:00:00') });
  try {
    await page.evaluate(() => { window.__piyo.state.streak = { count: 3, best: 3, lastEvaluated: '2026-12-05' }; window.__piyo.save(); });
    await jumpTo(context, jst('2026-12-06T20:31:00'));
    await page.waitForFunction(() => window.__piyo.state.streak.lastEvaluated === '2026-12-06');
    const s = await state(page);
    assert.deepEqual([s.streak.count, s.chick.crying], [3, false]);
    assert.equal(await page.locator('.modal-backdrop').count(), 0);
  } finally { await context.close(); }
});

test('(c2) all todos removed from a weekday: evaluation does nothing', async () => {
  const { context, page } = await newApp();
  try {
    await page.evaluate(() => { const S = window.__piyo.state; S.streak = { count: 3, best: 3, lastEvaluated: '2026-12-06' }; window.__piyo.save(); });
    for (const n of ['公文', '音読', 'ピアノ']) {
      await tapAt(page, todoSel(n));
      await page.locator('.modal .btn', { hasText: 'やることから けす' }).tap();
      await page.waitForFunction(() => !document.querySelector('.modal-backdrop'));
    }
    assert.equal((await todos(page)).length, 0);
    await jumpTo(context, jst('2026-12-07T20:31:00'));
    await page.waitForFunction(() => window.__piyo.state.streak.lastEvaluated === '2026-12-07');
    const s = await state(page);
    assert.deepEqual([s.streak.count, s.chick.crying], [3, false]);
    assert.equal(await page.locator('.modal-backdrop').count(), 0);
  } finally { await context.close(); }
});

test('not evaluated before the close time', async () => {
  const { context, page } = await newApp();
  try {
    await completeAll(page);
    await jumpTo(context, jst('2026-12-07T20:29:00'));
    const s = await state(page);
    assert.equal(s.streak.count, 0);
    assert.equal(s.streak.lastEvaluated, '2026-12-06');
    assert.equal(await page.locator('.modal-backdrop').count(), 0);
  } finally { await context.close(); }
});

test('(d) app closed for days: reopening on Thursday morning evaluates Mon-Wed, carry-over cascades', async () => {
  const { context, page } = await newApp();
  try {
    await page.evaluate(() => { window.__piyo.state.streak = { count: 2, best: 2, lastEvaluated: '2026-12-06' }; window.__piyo.save(); });
    await quickPlaceTodo(page, '公文');
    await page.locator('.task .check').first().tap();          // 公文 だけ おわった
    await page.close();
    await context.clock.setSystemTime(jst('2026-12-10T08:00:00'));
    const page2 = await context.newPage();
    await open(page2);
    await page2.waitForFunction(() => window.__piyo.state.streak.lastEvaluated === '2026-12-09');
    const s = await state(page2);
    assert.equal(s.days[MON].result, 'failed');
    assert.equal(s.days['2026-12-08'].result, 'failed');
    assert.equal(s.days['2026-12-09'].result, 'failed');
    assert.deepEqual([s.streak.count, s.streak.best, s.chick.crying], [0, 2, true]);
    // 月曜の 音読10＋ピアノ20 が 水曜まで ついてくる
    const wed = s.days['2026-12-09'].todos;
    assert.deepEqual(wed.map((x) => [x.name, x.total, x.carriedFrom]).sort(), [['ピアノ', 20, MON], ['音読', 10, MON]].sort());
    await page2.locator('.modal-backdrop').first().waitFor();
    await dismissModals(page2);
    // 木曜(きょう): プリセット3つ ＋ のこり 2つ
    assert.equal(await page2.locator('.todo').count(), 5);
    assert.equal(await page2.locator('.todo:has(.badge)').count(), 2);
  } finally { await context.close(); }
});

test('(d2) unopened days in between are skipped; streak counts only played days', async () => {
  const { context, page } = await newApp();
  try {
    await completeAll(page);                                    // 月曜 ぜんぶ おわった
    await page.close();
    await context.clock.setSystemTime(jst('2026-12-10T08:00:00'));
    const page2 = await context.newPage();
    await open(page2);
    await page2.waitForFunction(() => window.__piyo.state.streak.lastEvaluated === '2026-12-09');
    const s = await state(page2);
    assert.equal(s.days[MON].result, 'complete');
    assert.equal(s.days['2026-12-08'], undefined);
    assert.deepEqual([s.streak.count, s.chick.crying], [1, false]);
    await page2.locator('.modal-backdrop').first().waitFor();
    await dismissModals(page2);
  } finally { await context.close(); }
});

test('7-day run awards ribbon at the first milestone; collection shows and equips it', async () => {
  const { context, page } = await newApp();
  try {
    for (let d = 0; d < 7; d++) {
      const day = String(7 + d).padStart(2, '0');
      await context.clock.setSystemTime(jst(`2026-12-${day}T10:00:00`));
      await context.clock.fastForward(31000);
      await dismissModals(page);
      await page.locator('.seg-btn[data-day="0"]').tap();
      await completeAll(page);
      await context.clock.setSystemTime(jst(`2026-12-${day}T20:31:00`));
      await context.clock.fastForward(31000);
      await page.waitForFunction((n) => window.__piyo.state.streak.count === n, d + 1);
      await dismissModals(page);
    }
    const s = await state(page);
    assert.equal(s.streak.count, 7);
    assert.deepEqual(s.items.map((i) => [i.itemId, i.milestone]), [['ribbon', 7]]);
    await page.locator('.tab[data-route="collection"]').tap();
    const card = page.locator('.item-card[data-item="ribbon"]');
    await card.waitFor();
    await card.tap();
    await page.locator('.room-wrap .wear-head').first().waitFor();
    assert.equal((await state(page)).equipped.head, 'ribbon');
    await page.locator('.tab[data-route="plan"]').tap();
    await page.locator('.chick-stage .wear-head').waitFor();
  } finally { await context.close(); }
});

// ---------- PWA files ----------
test('manifest link and sw.js are served; sw.js caches every js file (incl. trivia.js, eiken.js) with VERSION piyo-v13', async () => {
  const html = await (await fetch(BASE_URL)).text();
  const href = /<link rel="manifest" href="([^"]+)"/.exec(html)?.[1];
  assert.ok(href, 'manifest link');
  const man = await fetch(new URL(href, BASE_URL));
  assert.equal(man.status, 200);
  assert.ok((await man.json()).name);
  const sw = await fetch(new URL('sw.js', BASE_URL));
  assert.equal(sw.status, 200);
  const swText = await sw.text();
  assert.match(swText, /VERSION = 'piyo-v13'/);
  assert.ok(swText.includes('./js/trivia.js'));
  for (const f of readdirSync(path.join(ROOT, 'js')).filter((n) => n.endsWith('.js'))) {
    assert.ok(swText.includes(`./js/${f}`), `sw.js is missing js/${f}`);
    assert.equal((await fetch(new URL(`js/${f}`, BASE_URL))).status, 200);
  }
});

// ---------- v3 ----------
test('v3: tray ✕ removes a todo; dragging a tray todo onto the palette also removes it', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator(`${todoSel('音読')} .todo-x`).tap();
    assert.deepEqual((await todos(page)).map((t) => t.name), ['公文', 'ピアノ']);
    const c = await center(page, todoSel('ピアノ'));
    const pal = await page.locator('.palette').boundingBox();
    await dragTo(page, { x: c.x, y: c.y }, { x: pal.x + pal.width / 2, y: pal.y + pal.height / 2 });
    assert.deepEqual((await todos(page)).map((t) => t.name), ['公文']);
    await page.locator(chipSel('音読')).tap();
    assert.deepEqual((await todos(page)).map((t) => t.name), ['公文', '音読']);
  } finally { await context.close(); }
});

test('v3: 「いま おわった！」 ends the block now (finished early) and gives food', async () => {
  const { context, page } = await newApp({ time: jst('2026-12-07T15:00:00') });
  try {
    await dragTodoTo(page, '公文', 15 * 60 + 30); // 15:30-16:00
    await context.clock.setSystemTime(jst('2026-12-07T15:47:00'));
    await tapAt(page, '.task .block-main');
    await page.locator('.modal .btn', { hasText: 'いま おわった' }).tap();
    const t = (await tasks(page))[0];
    assert.deepEqual([t.start, t.duration, t.done], [15 * 60 + 30, 15, true]);
    assert.equal((await todos(page))[0].total, 15);
    assert.equal((await state(page)).chick.food, 1);
  } finally { await context.close(); }
});

test('v3: ＋ この日の よてい adds a day-only appointment (not on next Monday), tap → けす', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator('.add-event-btn').tap();
    await page.fill('.modal [name=name]', 'はいしゃ');
    await page.fill('.modal [name=start]', '18:00');
    await page.fill('.modal [name=end]', '18:45');
    await page.locator('.modal .btn', { hasText: 'いれる' }).tap();
    await page.waitForSelector('.fixed:has-text("はいしゃ")');
    const s = await state(page);
    assert.equal(s.days[MON].events.length, 1);
    assert.equal(JSON.stringify(s.weekly).includes('はいしゃ'), false);
    await tapAt(page, '.fixed:has-text("はいしゃ")');
    await page.locator('.modal .btn', { hasText: 'けす' }).tap();
    assert.equal((await days(page)).events.length, 0);
  } finally { await context.close(); }
});

test('v3: breakfast chip is first in せいかつ and can be placed at 7:00', async () => {
  const { context, page } = await newApp({ time: jst('2026-12-06T06:30:00') }); // 日曜の朝
  try {
    assert.equal((await page.locator('.chip.life .chip-name').first().innerText()).includes('あさごはん'), true);
    await dragChipTo(page, 'あさごはん', 7 * 60, { dur: 20 });
    const t = (await tasks(page, '2026-12-06'))[0];
    assert.deepEqual([t.name, t.start, t.kind], ['あさごはん', 7 * 60, 'life']);
  } finally { await context.close(); }
});

test('v4: chick panel scrolls so the whole trivia card can be read (iPad mini landscape)', async () => {
  const { context, page } = await newApp({ device: 'iPad Mini landscape' });
  try {
    const r = await page.locator('.chick-panel').evaluate((e) => {
      e.scrollTop = e.scrollHeight;
      const card = e.querySelector('.trivia').getBoundingClientRect();
      const box = e.getBoundingClientRect();
      return { style: getComputedStyle(e).overflowY, cardBottom: card.bottom, boxBottom: box.bottom };
    });
    assert.equal(r.style, 'auto');
    assert.ok(r.cardBottom <= r.boxBottom + 1, 'trivia card fully visible after scrolling');
  } finally { await context.close(); }
});

test('v5: in the tray, todos not yet placed come first, then placed, then done', async () => {
  const { context, page } = await newApp();
  try {
    assert.deepEqual(await page.locator('.todo .todo-name').allInnerTexts(), ['公文', '音読', 'ピアノ']);
    await dragTodoTo(page, '公文', 16 * 60); // 公文 を おく → したへ
    assert.deepEqual(await page.locator('.todo .todo-name').allInnerTexts(), ['音読', 'ピアノ', '公文']);
    await dragTodoTo(page, '音読', 18 * 60, { dur: 10 });
    await page.locator('.task:has-text("音読") .check').tap(); // 音読 は できた → いちばん した
    assert.deepEqual(await page.locator('.todo .todo-name').allInnerTexts(), ['ピアノ', '公文', '音読']);
  } finally { await context.close(); }
});

test('v5: daily English card (英検3級) shows word, meaning, example and translation; same all day, changes next day', async () => {
  const { context, page } = await newApp();
  try {
    const card = page.locator('.chick-panel .eigo');
    assert.equal(await card.count(), 1);
    const word = await card.locator('.eigo-word').innerText();
    assert.match(word, /^[a-zA-Z' -]+$/);
    assert.ok((await card.locator('.eigo-mean').innerText()).length > 0);
    assert.match(await card.locator('.eigo-ex').innerText(), /[.!?]$/);
    assert.ok((await card.locator('.eigo-tr').innerText()).length > 0);
    await context.clock.setSystemTime(jst('2026-12-08T10:00:00'));
    await page.reload();
    await page.waitForFunction(() => window.__piyo && document.querySelector('.eigo-word'));
    assert.notEqual(await page.locator('.eigo-word').innerText(), word);
  } finally { await context.close(); }
});

test('v6: ＋ あたらしく つくる → よてい puts a day-only plan on the timeline, not in やること', async () => {
  const { context, page } = await newApp();
  try {
    const before = (await todos(page)).length;
    await page.locator('.add-btn').scrollIntoViewIfNeeded();
    await page.locator('.add-btn').tap();
    await page.locator('.modal .kind-pick .dur[data-k="event"]').tap();
    assert.equal(await page.locator('.modal .time-pick').isVisible(), false, 'no duration choices for a plan');
    await page.fill('.modal [name=name]', 'みんなで おでかけ');
    await page.fill('.modal [name=start]', '13:00');
    await page.fill('.modal [name=end]', '18:00');
    await page.locator('.modal .btn', { hasText: 'つくる' }).tap();
    await page.waitForSelector('.fixed.dayonly:has-text("みんなで おでかけ")');
    const d = await days(page);
    assert.deepEqual(d.events.map((e) => [e.name, e.start, e.end]), [['みんなで おでかけ', 780, 1080]]);
    assert.equal((await todos(page)).length, before, 'やること is unchanged');
    assert.equal(JSON.stringify((await state(page)).templates).includes('おでかけ'), false);
    // 目立つ ボタンも ある
    assert.match(await page.locator('.add-event-btn').innerText(), /よていを いれる/);
  } finally { await context.close(); }
});

test('v7: ✨ おまかせで ならべる fills the afternoon, shows the list, もとに もどす undoes', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator('.auto-btn').tap();
    await page.locator('.modal .order-list li').first().waitFor();
    assert.equal(await page.locator('.modal .order-list li').count(), 3, '公文・音読・ピアノ');
    let d = await days(page);
    assert.equal(d.tasks.length, 3);
    assert.ok(d.tasks.every((t) => t.start >= 15 * 60 && t.start + t.duration <= 20 * 60 + 30));
    await page.locator('.modal .btn', { hasText: 'もとに もどす' }).tap();
    d = await days(page);
    assert.equal(d.tasks.length, 0);
    await page.locator('.auto-btn').tap();
    await page.locator('.modal .btn', { hasText: 'これで いいよ' }).tap();
    assert.equal(await page.locator('.task').count(), 3);
    assert.equal(await page.locator('.auto-btn').count(), 0, 'button hides when everything is placed');
  } finally { await context.close(); }
});

test('v7: 👆 じゅんばんを きめる: tap in order, they line up; ひとつ もどす; おしまい', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator('.order-btn').tap();
    await page.locator('.modal .pick').first().waitFor();
    assert.match(await page.locator('.modal .dlg-title').innerText(), /さいしょは なにを やる/);
    await page.locator('.modal .pick', { hasText: '音読' }).tap();
    await page.locator('.modal .pick', { hasText: '公文' }).tap();
    await page.locator('.modal .pick', { hasText: 'ピアノ' }).tap();
    let d = await days(page);
    const lines = d.tasks.sort((a, b) => a.start - b.start).map((t) => [t.name, t.start, t.duration]);
    assert.deepEqual(lines, [['音読', 900, 10], ['公文', 915, 30], ['ピアノ', 950, 20]]);
    assert.match(await page.locator('.modal .dlg-title').innerText(), /ぜんぶ ならべたよ/);
    await page.locator('.modal .btn', { hasText: 'ひとつ もどす' }).tap();
    d = await days(page);
    assert.equal(d.tasks.length, 2);
    assert.match(await page.locator('.modal .pick', { hasText: 'ピアノ' }).innerText(), /^ピアノ\s+20ふん$/);
    await page.locator('.modal .pick', { hasText: 'ピアノ' }).tap();
    await page.locator('.modal .btn', { hasText: 'おしまい' }).tap();
    assert.equal(await page.locator('.task').count(), 3);
  } finally { await context.close(); }
});



test('v8: after everything is placed, 🔄 ならべなおす → おまかせ re-lays only undone ones; もとに もどす restores', async () => {
  const { context, page } = await newApp();
  try {
    await dragTodoTo(page, '公文', 19 * 60);
    await dragTodoTo(page, '音読', 18 * 60, { dur: 10 });
    await dragTodoTo(page, 'ピアノ', 17 * 60 + 40, { dur: 20 });
    assert.equal(await page.locator('.auto-btn').count(), 0);
    await page.locator('.redo-btn').waitFor();
    const before = (await days(page)).tasks.map((t) => [t.name, t.start]).sort();
    // もとに もどす
    await page.locator('.redo-btn').tap();
    await page.locator('.modal .auto-choice').tap();
    await page.locator('.modal .order-list li').first().waitFor();
    assert.equal(await page.locator('.modal .order-list li').count(), 3, 'all three again');
    await page.locator('.modal .btn', { hasText: 'もとに もどす' }).tap();
    assert.deepEqual((await days(page)).tasks.map((t) => [t.name, t.start]).sort(), before);
    // じゅんばんを きめる で ならべなおす
    await page.locator('.redo-btn').tap();
    await page.locator('.modal .order-choice').tap();
    await page.locator('.modal .pick').first().waitFor();
    await page.locator('.modal .pick', { hasText: 'ピアノ' }).tap();
    await page.locator('.modal .pick', { hasText: '公文' }).tap();
    const d = (await days(page)).tasks.sort((a, b) => a.start - b.start).map((t) => [t.name, t.start, t.duration]);
    assert.deepEqual(d, [['ピアノ', 900, 20], ['公文', 925, 30]]);
    await page.locator('.modal .btn', { hasText: 'もとに もどす' }).tap();
    assert.deepEqual((await days(page)).tasks.map((t) => [t.name, t.start]).sort(), before);
  } finally { await context.close(); }
});

test('v10: tapping the English card shows the next word; 🔊 does not change it', async () => {
  const { context, page } = await newApp();
  try {
    const w0 = await page.locator('.eigo-word').innerText();
    await page.locator('.eigo .say').tap().catch(() => {});
    assert.equal(await page.locator('.eigo-word').innerText(), w0);
    await page.locator('.eigo-mean').tap();
    const w1 = await page.locator('.eigo-word').innerText();
    assert.notEqual(w1, w0);
    await page.locator('.eigo-word').tap();
    assert.notEqual(await page.locator('.eigo-word').innerText(), w1);
  } finally { await context.close(); }
});

/** いま でている もんだいに こたえる（right=true なら せいかい） */
async function answerQ(page, right = true) {
  const btn = right ? page.locator('.g-choice[data-ok="1"]') : page.locator('.g-choice:not([data-ok])').first();
  await btn.tap();
  await page.waitForTimeout(right ? 800 : 1600);
}

test('v10: ゲーム is locked until today\'s todos are done; then わりざん plays 10 questions and records the best', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator('.tab', { hasText: 'ゲーム' }).tap();
    await page.locator('.game-lock').waitFor();
    assert.match(await page.locator('.gl-left').innerText(), /3/);
    // やることを ぜんぶ おわらせる
    await page.evaluate(() => {
      const P = window.__piyo;
      const k = Object.keys(P.state.days).sort().pop();
      for (const t of P.state.days[k].todos) {
        P.state.days[k].tasks.push({ id: 'b' + t.id, todoId: t.id, kind: 'todo', name: t.name, color: t.color, start: 900, duration: t.total, done: true });
      }
      P.save(); P.render();
    });
    await page.locator('.game-card[data-game="waru"]').waitFor();
    await page.locator('.game-card[data-game="waru"]').tap();
    await page.locator('.g-math').waitFor();
    assert.match(await page.locator('.g-math').innerText(), /^\d+ ÷ [2-9] = \?$/);
    assert.equal(await page.locator('.g-pad .g-choice').count(), 9);
    for (let i = 0; i < 9; i++) await answerQ(page, true);
    await answerQ(page, false);
    await page.locator('.gr-title').waitFor();
    assert.match(await page.locator('.gr-title').innerText(), /9もん せいかい/);
    const g = await page.evaluate(() => window.__piyo.state.games.waru);
    assert.deepEqual([g.plays, g.best], [1, 9]);
    await page.locator('.gr-menu').tap();
    assert.match(await page.locator('.game-card[data-game="waru"]').innerText(), /さいこう 9\/10/);
  } finally { await context.close(); }
});

test('v10: えいご game (both directions) with the "いつでも" rule; やめる goes back to the menu', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator('.tab-parent').tap();
    await page.locator('[data-rule="always"]').tap();
    assert.equal(await page.evaluate(() => window.__piyo.state.settings.gameRule), 'always');
    await page.locator('.tab', { hasText: 'ゲーム' }).tap();
    await page.locator('.game-card[data-game="eigo-en"]').tap();
    await page.locator('.g-word').waitFor();
    assert.equal(await page.locator('.g-choices .g-choice').count(), 4);
    for (let i = 0; i < 10; i++) await answerQ(page, true);
    await page.locator('.gr-title').waitFor();
    assert.match(await page.locator('.gr-title').innerText(), /ぜんもん せいかい/);
    await page.locator('.gr-menu').tap();
    await page.locator('.game-card[data-game="eigo-ja"]').tap();
    await page.locator('.g-mean').waitFor();
    assert.equal(await page.locator('.g-choices .g-choice[lang="en"]').count(), 4);
    await page.locator('.g-quit').tap();
    await page.locator('.game-menu').waitFor();
  } finally { await context.close(); }
});

// ---------- v12 ----------
test('v12: 🖨️ いんさつ calls window.print; the print sheet lists the day in time order and only it is printed', async () => {
  const { context, page } = await newApp();
  try {
    await dragTodoTo(page, '公文', 15 * 60 + 30); // 15:30-16:00
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    await page.locator('.print-btn').tap();
    assert.equal(await page.evaluate(() => window.__printed), 1);
    const sheet = page.locator('#print-sheet');
    assert.equal(await sheet.isVisible(), false); // がめんには でない
    await page.emulateMedia({ media: 'print' });
    assert.equal(await sheet.isVisible(), true);
    assert.equal(await page.locator('#view').isVisible(), false);
    const text = await sheet.innerText();
    assert.match(text, /12がつ7にち（げつ）の よてい/);
    assert.match(text, /15:30〜16:00\s*公文/);
    assert.match(text, /がっこう/);
    assert.ok(text.indexOf('がっこう') < text.indexOf('公文'), 'time order');
    assert.match(text, /じかんが まだ きまっていない やること/);
    assert.match(text, /音読/);
    await page.emulateMedia({ media: 'screen' });
  } finally { await context.close(); }
});

// ---------- v13 ----------
test('v13: 学校やすみ tab — adding a break removes がっこう today and swaps the untouched preset todos', async () => {
  const { context, page, errors } = await newApp();
  try {
    assert.equal(await page.locator('.block.fixed', { hasText: 'がっこう' }).count(), 1);
    assert.deepEqual((await todos(page)).map((t) => t.name), ['公文', '音読', 'ピアノ']);
    await page.locator('.tab-parent').tap();
    await page.locator('.day-tab.hol-tab').tap();
    await page.locator('#add-hol').tap();
    const st1 = await state(page);
    assert.equal(st1.holidays.length, 1);
    assert.equal(st1.holidays[0].from, '2026-12-07');
    assert.equal(st1.holidays[0].to, '2026-12-21');
    // やすみの日の やることを ひとつ はずす（音読）→ きょうの やることも かわる
    await page.locator('.preset', { hasText: '音読' }).tap();
    assert.deepEqual((await state(page)).holidayProfile.presets, ['tp1', 'tp13']);
    await page.locator('.tab', { hasText: 'よてい' }).tap();
    await page.locator('.timeline').waitFor();
    assert.equal(await page.locator('.block.fixed', { hasText: 'がっこう' }).count(), 0);
    assert.equal(await page.locator('.block.fixed', { hasText: '忍者ナイン' }).count(), 1);
    assert.deepEqual((await todos(page)).map((t) => t.name).sort(), ['ピアノ', '公文'].sort());
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
