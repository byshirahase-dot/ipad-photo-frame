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
  const b = await page.locator(sel).first().boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b };
}
const chipSel = (name) => `.chip:has(.chip-name:text-is("${name}"))`;
/** パレットのチップを min の時刻にドロップ（掴み位置 grabY を補正） */
async function dragChipTo(page, name, min, { touch = true, release = true, dur = 30 } = {}) {
  const g = await geo(page, min);
  const c = await center(page, chipSel(name));
  const grabY = Math.min(22, (dur * PPM) / 2);
  const to = { x: g.left + g.width / 2, y: yOf(g, min) + grabY };
  if (touch) await dragTo(page, { x: c.x, y: c.y }, to, { release });
  else await mouseDrag(page, { x: c.x, y: c.y }, to);
  return to;
}
const tasks = async (page, key = MON) => (await state(page)).days[key]?.tasks || [];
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
async function placeAndComplete(page, name = '公文') {
  await page.locator(chipSel(name)).tap();
  await page.locator('.task .check').first().tap();
}
/** 時刻を進めて 30秒ごとの判定を走らせる */
async function jumpTo(ctx, when) {
  await ctx.clock.setSystemTime(when);
  await ctx.clock.fastForward(31000);
}

// ======================================================================
test('drag palette chip (公文) onto 16:00 stores start=960 duration=30 and shows the block', async () => {
  const { context, page, errors } = await newApp();
  try {
    await dragChipTo(page, '公文', 16 * 60);
    const t = await tasks(page);
    assert.equal(t.length, 1);
    assert.deepEqual([t[0].name, t[0].start, t[0].duration, t[0].done], ['公文', 960, 30, false]);
    await page.locator('.task').first().waitFor();
    const b = await page.locator('.task').first().boundingBox();
    const g = await geo(page);
    assert.ok(Math.abs(b.y - yOf(g, 960)) < 2 && Math.abs(b.height - 90) < 2, 'block geometry');
    assert.ok((await page.evaluate(() => window.__touchEvents)) > 5, 'touch events were dispatched');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('the same drag also works with a real mouse', async () => {
  const { context, page } = await newApp();
  try {
    await dragChipTo(page, '音読', 15 * 60 + 30, { touch: false, dur: 10 });
    const t = await tasks(page);
    assert.deepEqual([t[0]?.name, t[0]?.start], ['音読', 930]);
  } finally { await context.close(); }
});

test('dropping onto 忍者ナイン (17:00) is rejected; preview shows ng while hovering', async () => {
  const { context, page } = await newApp();
  try {
    const to = await dragChipTo(page, '公文', 17 * 60, { release: false });
    const pv = page.locator('.preview');
    assert.ok(await pv.evaluate((e) => e.classList.contains('ng')));
    assert.ok(await pv.locator('.pv-ng').isVisible());
    assert.match(await pv.locator('.pv-ng').innerText(), /ここは おけないよ/);
    await release_(page, to);
    assert.equal((await tasks(page)).length, 0);
    assert.equal(await page.locator('.task').count(), 0);
    // and a valid spot shows .ok
    const to2 = await dragChipTo(page, '公文', 16 * 60, { release: false });
    assert.ok(await page.locator('.preview').evaluate((e) => e.classList.contains('ok') && !e.classList.contains('ng')));
    await release_(page, to2);
    assert.equal((await tasks(page)).length, 1);
  } finally { await context.close(); }
});

test('drop on the school block is rejected too', async () => {
  const { context, page } = await newApp();
  try {
    await dragChipTo(page, '公文', 14 * 60);
    assert.equal((await tasks(page)).length, 0);
  } finally { await context.close(); }
});

test('move an existing block to another time', async () => {
  const { context, page } = await newApp();
  try {
    await dragChipTo(page, '公文', 16 * 60);
    const g = await geo(page, 17 * 60 + 30);
    const b = await page.locator('.task').first().boundingBox();
    const from = { x: b.x + b.width / 3, y: b.y + 15 };
    const to = { x: from.x, y: yOf(g, 18 * 60) + 15 };
    // ブロックが見える位置に再スクロールしたので座標を取り直す
    const b2 = await page.locator('.task').first().boundingBox();
    await dragTo(page, { x: from.x, y: b2.y + 15 }, to);
    const t = await tasks(page);
    assert.equal(t.length, 1);
    assert.equal(t[0].start, 18 * 60);
  } finally { await context.close(); }
});

test('resize via .grip snaps to 5 min (to 45 min)', async () => {
  const { context, page } = await newApp();
  try {
    await dragChipTo(page, '公文', 15 * 60); // 15:00-15:30
    const grip = await center(page, '.task .grip');
    const g = await geo(page);
    // 15:44 -> 45ふん (5分きざみ)
    await dragTo(page, { x: grip.x, y: grip.y }, { x: grip.x, y: yOf(g, 15 * 60 + 44) });
    const t = await tasks(page);
    assert.equal(t[0].duration, 45);
    assert.equal(t[0].start, 900);
    // 重なるところ(16:30 忍者)までは のばせない
    const grip2 = await center(page, '.task .grip');
    const g2 = await geo(page);
    await dragTo(page, { x: grip2.x, y: grip2.y }, { x: grip2.x, y: yOf(g2, 16 * 60 + 45) });
    assert.equal((await tasks(page))[0].duration, 45);
  } finally { await context.close(); }
});

test('drag a block back onto the palette removes it', async () => {
  const { context, page } = await newApp();
  try {
    await dragChipTo(page, '公文', 16 * 60);
    const b = await page.locator('.task').first().boundingBox();
    const p = await page.locator('.palette').boundingBox();
    await dragTo(page, { x: b.x + 40, y: b.y + 20 }, { x: p.x + p.width / 2, y: p.y + 100 });
    assert.equal((await tasks(page)).length, 0);
    assert.equal(await page.locator('.task').count(), 0);
  } finally { await context.close(); }
});

test('tap a chip quick-places it at the first free slot', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator(chipSel('公文')).tap();
    let t = await tasks(page);
    assert.equal(t.length, 1);
    assert.equal(t[0].start, 15 * 60); // after school
    await page.locator(chipSel('音読')).tap();
    t = await tasks(page);
    assert.equal(t[1].start, 15 * 60 + 30);
    assert.equal(await page.locator('.task').count(), 2);
  } finally { await context.close(); }
});

test('tap .check -> done + food 1; tap .food -> fedCount 1', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator(chipSel('公文')).tap();
    await page.locator('.task .check').tap();
    let s = await state(page);
    assert.equal(s.days[MON].tasks[0].done, true);
    assert.equal(s.chick.food, 1);
    await tapAt(page, '.food');
    await page.waitForFunction(() => window.__piyo.state.chick.fedCount === 1);
    s = await state(page);
    assert.deepEqual([s.chick.food, s.chick.fedCount], [0, 1]);
  } finally { await context.close(); }
});

test('drag a .food onto .chick-stage feeds the chick', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator(chipSel('公文')).tap();
    await page.locator('.task .check').tap();
    const f = await center(page, '.food');
    const c = await center(page, '.chick-stage');
    await dragTo(page, f, c);
    await page.waitForFunction(() => window.__piyo.state.chick.fedCount === 1);
    assert.equal((await state(page)).chick.food, 0);
  } finally { await context.close(); }
});

test('あした: place a task for tomorrow', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator('.seg-btn[data-day="1"]').tap();
    await page.waitForFunction(() => window.__piyo.ui.dayOffset === 1);
    await dragChipTo(page, '公文', 16 * 60);
    const s = await state(page);
    assert.equal(s.days['2026-12-08'].tasks.length, 1);
    assert.equal(s.days['2026-12-08'].tasks[0].start, 960);
    assert.equal(s.days[MON]?.tasks?.length ?? 0, 0);
    assert.equal(await page.locator('.check').count(), 0, 'no check for tomorrow');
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
    // 来週の月曜には ある／その日の 17:00 には おけるようになった
    const r = await page.evaluate(async () => {
      const L = await import('/js/logic.js');
      const S = window.__piyo.state;
      return { next: L.fixedForDay(S, '2026-12-14').some((f) => f.id === 'ev-ninja'), today: L.canPlace(S, '2026-12-07', 17 * 60, 30), nextPlace: L.canPlace(S, '2026-12-14', 17 * 60, 30) };
    });
    assert.deepEqual(r, { next: true, today: true, nextPlace: false });
    await dragChipTo(page, '公文', 17 * 60);
    assert.equal((await tasks(page))[0]?.start, 1020);
    // 「けした よてい」から もどせる
    await page.locator('[data-restore="ev-ninja"]').tap();
  } finally { await context.close(); }
});

test('add a new task via ＋ あたらしく つくる', async () => {
  const { context, page } = await newApp();
  try {
    await page.locator('.add-btn').tap();
    await page.locator('.modal input[name=name]').fill('としょかんの ほん');
    await page.locator('.modal .dur[data-d="20"]').tap();
    await page.locator('.modal .btn', { hasText: 'つくる' }).tap();
    const chip = page.locator(chipSel('としょかんの ほん'));
    await chip.waitFor();
    assert.match(await chip.innerText(), /20ふん/);
    const s = await state(page);
    assert.deepEqual([s.days[MON].extras[0].name, s.days[MON].extras[0].duration], ['としょかんの ほん', 20]);
    await dragChipTo(page, 'としょかんの ほん', 16 * 60 - 20, { dur: 20 }); // 15:40-16:00
    assert.equal((await tasks(page))[0].duration, 20);
    // 空の名前は エラー
    await page.locator('.add-btn').tap();
    await page.locator('.modal .btn', { hasText: 'つくる' }).tap();
    assert.ok(await page.locator('.dlg-error').isVisible());
  } finally { await context.close(); }
});

test('portrait iPad: chip drag onto 16:00 works', async () => {
  const { context, page } = await newApp({ device: 'iPad Pro 11' });
  try {
    const vp = page.viewportSize();
    assert.ok(vp.height > vp.width);
    await dragChipTo(page, '公文', 16 * 60);
    const t = await tasks(page);
    assert.deepEqual([t[0]?.start, t[0]?.duration], [960, 30]);
  } finally { await context.close(); }
});

// ---------- streak ----------
test('(a) complete day: 20:31 -> streak 1, celebration modal, road shows 1', async () => {
  const { context, page } = await newApp();
  try {
    await placeAndComplete(page);
    await jumpTo(context.clock ? context : page, jst('2026-12-07T20:31:00'));
    await page.locator('.modal-backdrop.celebrate').waitFor();
    assert.match(await page.locator('.modal').innerText(), /ぜんぶ おわったね/);
    assert.equal((await state(page)).streak.count, 1);
    await dismissModals(page);
    await page.locator('.tab[data-route="road"]').tap();
    assert.equal((await page.locator('[data-testid=streak]').innerText()).trim(), '1');
    assert.match(await page.locator('#streak-badge').innerText(), /1/);
  } finally { await context.close(); }
});

test('(b) undone task past 20:30 -> streak resets, chick cries; feeding fixes it', async () => {
  const { context, page } = await newApp();
  try {
    await page.evaluate(() => { window.__piyo.state.streak = { count: 2, best: 2, lastEvaluated: '2026-12-06' }; window.__piyo.save(); window.__piyo.render(); });
    await page.locator(chipSel('公文')).tap();
    await page.locator(chipSel('音読')).tap();
    await page.locator('.task .check').first().tap(); // food 1
    await jumpTo(context, jst('2026-12-07T20:31:00'));
    await page.locator('.modal-backdrop.sad').waitFor();
    let s = await state(page);
    assert.deepEqual([s.streak.count, s.streak.best, s.chick.crying], [0, 2, true]);
    await dismissModals(page);
    await page.locator('.chick-stage .chick.mood-cry').waitFor();
    await tapAt(page, '.food');
    await page.waitForFunction(() => window.__piyo.state.chick.crying === false);
    await page.locator('.chick-stage .chick.mood-normal').waitFor({ timeout: 6000 });
    assert.equal(await page.locator('.chick.mood-cry').count(), 0);
  } finally { await context.close(); }
});

test('(c) day with no tasks: streak unchanged, no modal', async () => {
  const { context, page } = await newApp();
  try {
    await page.evaluate(() => { window.__piyo.state.streak = { count: 3, best: 3, lastEvaluated: '2026-12-06' }; window.__piyo.save(); });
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
    await placeAndComplete(page);
    await jumpTo(context, jst('2026-12-07T20:29:00'));
    const s = await state(page);
    assert.equal(s.streak.count, 0);
    assert.equal(s.streak.lastEvaluated, '2026-12-06');
    assert.equal(await page.locator('.modal-backdrop').count(), 0);
  } finally { await context.close(); }
});

test('(d) app closed for days: reopened on day 4 morning evaluates retroactively', async () => {
  const { context, page } = await newApp();
  try {
    await placeAndComplete(page); // day 1 (12-07) complete, via UI
    // 2日目: やらなかった / 3日目: 計画してぜんぶ おわった（ふつうに あした で計画した体で保存）
    await page.locator('.seg-btn[data-day="1"]').tap();
    await page.locator(chipSel('公文')).tap();
    await page.evaluate(() => {
      const S = window.__piyo.state;
      S.days['2026-12-09'] = { overrides: {}, extras: [], tasks: [{ id: 'd3', name: '音読', color: '#fff', start: 900, duration: 10, done: true, rewarded: true }] };
      window.__piyo.save();
    });
    await page.close();
    await context.clock.setSystemTime(jst('2026-12-10T08:00:00'));
    const page2 = await context.newPage();
    await open(page2);
    await page2.waitForFunction(() => window.__piyo.state.streak.lastEvaluated === '2026-12-09');
    const s = await state(page2);
    assert.equal(s.days[MON].result, 'complete');
    assert.equal(s.days['2026-12-08'].result, 'failed');
    assert.equal(s.days['2026-12-09'].result, 'complete');
    assert.deepEqual([s.streak.count, s.streak.best, s.chick.crying], [1, 1, true]);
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
      await page.locator(chipSel('音読')).tap();
      await page.locator('.task .check').first().tap();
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
test('manifest link and sw.js are served; sw.js caches every js file', async () => {
  const html = await (await fetch(BASE_URL)).text();
  const href = /<link rel="manifest" href="([^"]+)"/.exec(html)?.[1];
  assert.ok(href, 'manifest link');
  const man = await fetch(new URL(href, BASE_URL));
  assert.equal(man.status, 200);
  assert.ok((await man.json()).name);
  const sw = await fetch(new URL('sw.js', BASE_URL));
  assert.equal(sw.status, 200);
  const swText = await sw.text();
  for (const f of readdirSync(path.join(ROOT, 'js')).filter((n) => n.endsWith('.js'))) {
    assert.ok(swText.includes(`./js/${f}`), `sw.js is missing js/${f}`);
    assert.equal((await fetch(new URL(`js/${f}`, BASE_URL))).status, 200);
  }
});
