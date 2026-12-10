// メイン画面：パレット＋タイムライン＋ひよこ
import {
  dateKey, addDays, parseKey, fmtTime, parseTime, snap, WEEK_NAMES, uid, COLORS,
  getDay, fixedForDay, canPlace, canMoveFixed, isLocked, firstFreeSlot, setDone, minutesOfDay,
} from './logic.js';
import { renderPanel, flyFood } from './panel.js';

export const PPM = 3; // 1分あたりのピクセル
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const label = (k) => { const d = parseKey(k); return `${d.getMonth() + 1}/${d.getDate()}(${WEEK_NAMES[d.getDay()]})`; };
const hourLabel = (h) => (h === 12 ? 'ひる12じ' : h < 12 ? `${h}じ` : `${h - 12}じ`);
const range = (a, b) => `${fmtTime(a)}〜${fmtTime(b)}`;

export function currentKey(ctx) {
  const today = dateKey(new Date());
  return ctx.ui.dayOffset ? addDays(today, 1) : today;
}

export function renderPlan(root, ctx) {
  const st = ctx.state;
  const s = st.settings;
  const today = dateKey(new Date());
  const key = currentKey(ctx);
  const day = getDay(st, key);
  const locked = isLocked(st, key);
  const canCheck = key <= today;
  const oldWrap = root.querySelector('.timeline-wrap');
  const keepScroll = oldWrap && oldWrap.dataset.key === key ? oldWrap.scrollTop : null;

  const fixedAll = fixedForDay(st, key, { includeRemoved: true });
  const removed = fixedAll.filter((f) => f.removed);
  const fixed = fixedAll.filter((f) => !f.removed);
  const placedNames = new Set(day.tasks.map((t) => t.name));
  const height = (s.viewEnd - s.viewStart) * PPM;
  const y = (min) => (min - s.viewStart) * PPM;

  const chips = [
    ...st.templates.map((t) => ({ ...t, src: `tp:${t.id}` })),
    ...day.extras.map((t) => ({ ...t, src: `ex:${t.id}`, extra: true })),
  ].map((t) => `<button class="chip ${placedNames.has(t.name) ? 'placed' : ''} ${t.extra ? 'extra' : ''}" data-src="${t.src}" style="--c:${t.color}">
      <span class="chip-name">${esc(t.name)}</span><span class="chip-min">${t.duration}ふん</span></button>`).join('');

  let ticks = '';
  for (let m = Math.ceil(s.viewStart / 15) * 15; m <= s.viewEnd; m += 15) {
    const hour = m % 60 === 0;
    ticks += `<div class="tick ${hour ? 'hour' : m % 30 === 0 ? 'half' : ''}" style="top:${y(m)}px">${hour ? `<span>${hourLabel(m / 60)}</span>` : ''}</div>`;
  }

  const fixedHtml = fixed.map((f) => {
    const a = Math.max(f.start, s.viewStart), b = Math.min(f.end, s.viewEnd);
    if (b <= a) return '';
    return `<div class="block fixed kind-${f.kind} ${f.overridden ? 'overridden' : ''}" data-fixed="${f.id}" style="top:${y(a)}px;height:${(b - a) * PPM}px">
      <span class="time">${f.kind === 'school' ? `${fmtTime(f.end)} げこう` : range(f.start, f.end)}</span><span class="name">${esc(f.name)}</span>${f.overridden ? '<span class="tag">この日だけ</span>' : ''}</div>`;
  }).join('');

  const taskHtml = day.tasks.map((t) => `<div class="block task ${t.done ? 'done' : ''} ${t.duration <= 10 ? 'short' : ''}" data-id="${t.id}"
      style="top:${y(t.start)}px;height:${t.duration * PPM}px;--c:${t.color}">
      <div class="block-main"><span class="time">${range(t.start, t.start + t.duration)}</span><span class="name">${esc(t.name)}</span></div>
      ${canCheck ? `<button class="check" aria-label="おわった">${t.done ? '✓' : ''}</button>` : ''}
      ${locked ? '' : '<div class="grip" aria-label="ながさを かえる"><i></i></div>'}
    </div>`).join('');

  const nowMin = minutesOfDay(new Date());
  const nowLine = key === today && nowMin >= s.viewStart && nowMin <= s.viewEnd
    ? `<div class="now-line" style="top:${y(nowMin)}px"><span>いま</span></div>` : '';

  const doneCount = day.tasks.filter((t) => t.done).length;
  const status = locked
    ? `<div class="day-status locked">この日は おしまい ${day.result === 'complete' ? '🎉 ぜんぶ できた！' : ''}</div>`
    : day.tasks.length ? `<div class="day-status">おわった <b>${doneCount}</b> / ${day.tasks.length}</div>` : '<div class="day-status">やることを おいてね</div>';

  root.innerHTML = `<section class="plan">
    <div class="daybar">
      <div class="seg">
        <button class="seg-btn ${ctx.ui.dayOffset ? '' : 'on'}" data-day="0">きょう <small>${label(today)}</small></button>
        <button class="seg-btn ${ctx.ui.dayOffset ? 'on' : ''}" data-day="1">あした <small>${label(addDays(today, 1))}</small></button>
      </div>
      ${status}
      ${removed.length && !locked ? `<div class="removed">けした よてい：${removed.map((f) => `<button class="mini" data-restore="${f.id}">${esc(f.name)} ↩︎</button>`).join('')}</div>` : ''}
    </div>
    <div class="plan-grid">
      <aside class="palette">
        <h2>やること</h2>
        <p class="hint">${locked ? 'この日は もう かえられないよ' : 'ゆびで ひっぱって、じかんの ところに おいてね'}</p>
        <div class="chips">${chips}</div>
        ${locked ? '' : '<button class="btn add-btn">＋ あたらしく つくる</button>'}
        <div class="trash">ここに もどすと はずせるよ</div>
      </aside>
      <div class="timeline-wrap" data-key="${key}">
        <div class="timeline ${locked ? 'locked' : ''}" style="height:${height}px">${ticks}${fixedHtml}${taskHtml}${nowLine}</div>
      </div>
      <aside class="chick-panel"></aside>
    </div>
  </section>`;

  renderPanel(root.querySelector('.chick-panel'), ctx, key);

  const wrap = root.querySelector('.timeline-wrap');
  if (keepScroll != null) wrap.scrollTop = keepScroll;
  else {
    const school = fixed.find((f) => f.kind === 'school');
    let target = school ? school.end - 30 : s.viewStart;
    if (key === today) target = Math.max(target, nowMin - 45);
    wrap.scrollTop = Math.max(0, y(target));
  }

  root.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => {
    ctx.ui.dayOffset = Number(b.dataset.day);
    ctx.render();
  }));
  root.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', () => {
    const d = getDay(st, key, true);
    const saved = d.overrides[b.dataset.restore];
    delete d.overrides[b.dataset.restore];
    if (!canMoveFixedBack(st, key, b.dataset.restore)) {
      d.overrides[b.dataset.restore] = saved;
      ctx.toast('やることと かさなるので もどせないよ');
      return;
    }
    ctx.save(); ctx.render();
  }));
  root.querySelector('.add-btn')?.addEventListener('click', () => addNewDialog(ctx, key));
  root.querySelectorAll('.check').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const id = b.closest('.task').dataset.id;
    const t = day.tasks.find((x) => x.id === id);
    const r = setDone(st, key, id, !t.done);
    ctx.save();
    if (r?.food > 0) flyFood(b, '+1 ごはん');
    ctx.render();
  }));

  setupDrag(root, ctx, key, locked);
}

function canMoveFixedBack(st, key, id) {
  const f = fixedForDay(st, key).find((x) => x.id === id);
  return !f || canMoveFixed(st, key, id, f.start, f.end);
}

// ---------- ドラッグ（指・マウス共通の Pointer Events） ----------
function setupDrag(root, ctx, key, locked) {
  const st = ctx.state;
  const s = st.settings;
  const day = getDay(st, key);
  const wrap = root.querySelector('.timeline-wrap');
  const tl = root.querySelector('.timeline');
  const palette = root.querySelector('.palette');
  let drag = null;

  palette.addEventListener('pointerdown', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip || locked || drag) return;
    const item = findSource(st, day, chip.dataset.src);
    if (!item) return;
    begin(e, { mode: 'new', item, duration: item.duration, el: chip, grabX: 30, grabY: Math.min(22, (item.duration * PPM) / 2), onTap: () => quickPlace(ctx, key, item) });
  });

  tl.addEventListener('pointerdown', (e) => {
    if (drag || e.target.closest('.check')) return;
    const fixedEl = e.target.closest('.fixed');
    if (fixedEl) {
      // 決まった予定はタップで編集（ドラッグはスクロールのまま）
      begin(e, { mode: 'tap', el: fixedEl, onTap: () => fixedDialog(ctx, key, fixedEl.dataset.fixed) }, true);
      return;
    }
    const blk = e.target.closest('.task');
    if (!blk) return;
    const task = day.tasks.find((t) => t.id === blk.dataset.id);
    const onTap = () => taskDialog(ctx, key, task);
    if (locked) { begin(e, { mode: 'tap', el: blk, onTap }, true); return; }
    const r = blk.getBoundingClientRect();
    if (e.target.closest('.grip')) begin(e, { mode: 'resize', task, el: blk, duration: task.duration, onTap });
    else begin(e, { mode: 'move', task, item: task, el: blk, duration: task.duration, grabX: e.clientX - r.left, grabY: e.clientY - r.top, onTap });
  });

  function begin(e, spec, tapOnly = false) {
    drag = { ...spec, pid: e.pointerId, x0: e.clientX, y0: e.clientY, cx: e.clientX, cy: e.clientY, active: false, tapOnly };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  function activate() {
    drag.active = true;
    document.body.classList.add('dragging-active');
    if (drag.mode !== 'resize') {
      const g = document.createElement('div');
      g.className = 'ghost';
      g.style.cssText = `--c:${drag.item.color};height:${drag.duration * PPM}px`;
      g.innerHTML = `<span class="name">${esc(drag.item.name)}</span>`;
      document.body.appendChild(g);
      drag.ghost = g;
    }
    if (drag.mode !== 'new') drag.el.classList.add('lifting');
    if (drag.mode === 'move') palette.classList.add('show-trash');
    const p = document.createElement('div');
    p.className = 'preview';
    p.innerHTML = '<span class="pv-time"></span><span class="pv-ng">ここは おけないよ</span>';
    tl.appendChild(p);
    drag.preview = p;
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    drag.cx = e.clientX; drag.cy = e.clientY;
    if (!drag.active) {
      if (Math.hypot(drag.cx - drag.x0, drag.cy - drag.y0) < 8) return;
      if (drag.tapOnly) { cleanup(); return; }
      activate();
    }
    e.preventDefault();
    update();
    autoScroll();
  }

  function update() {
    const wr = wrap.getBoundingClientRect();
    const tr = tl.getBoundingClientRect();
    const p = drag.preview;
    drag.over = drag.cx >= wr.left && drag.cx <= wr.right && drag.cy >= wr.top && drag.cy <= wr.bottom;
    if (drag.mode === 'resize') {
      const t = drag.task;
      const endMin = s.viewStart + (drag.cy - tr.top) / PPM;
      const dur = Math.max(5, Math.min(snap(endMin - t.start), s.viewEnd - t.start));
      drag.newDuration = dur;
      drag.valid = canPlace(st, key, t.start, dur, t.id);
      place(p, t.start, dur, drag.valid);
      return;
    }
    drag.ghost.style.transform = `translate(${drag.cx - drag.grabX}px, ${drag.cy - drag.grabY}px)`;
    const overPalette = palette.contains(document.elementFromPoint(drag.cx, drag.cy));
    palette.classList.toggle('trash-hot', drag.mode === 'move' && overPalette);
    if (!drag.over) { p.style.display = 'none'; drag.ghost.classList.remove('over'); drag.overPalette = overPalette; return; }
    drag.overPalette = false;
    let start = snap(s.viewStart + (drag.cy - tr.top - drag.grabY) / PPM);
    start = Math.max(s.viewStart, Math.min(start, s.viewEnd - drag.duration));
    drag.start = start;
    drag.valid = canPlace(st, key, start, drag.duration, drag.task?.id);
    drag.ghost.classList.add('over');
    place(p, start, drag.duration, drag.valid);
  }

  function place(p, start, dur, ok) {
    p.style.display = '';
    p.style.top = `${(start - s.viewStart) * PPM}px`;
    p.style.height = `${dur * PPM}px`;
    p.classList.toggle('ng', !ok);
    p.classList.toggle('ok', ok);
    p.querySelector('.pv-time').textContent = range(start, start + dur);
  }

  function autoScroll() {
    if (drag.scrolling) return;
    const step = () => {
      if (!drag || !drag.active) return;
      const wr = wrap.getBoundingClientRect();
      const inX = drag.cx >= wr.left - 40 && drag.cx <= wr.right + 40;
      let v = 0;
      if (inX && drag.cy < wr.top + 60) v = -Math.min(18, (wr.top + 60 - drag.cy) / 3);
      else if (inX && drag.cy > wr.bottom - 60) v = Math.min(18, (drag.cy - (wr.bottom - 60)) / 3);
      if (!v) { drag.scrolling = false; return; }
      drag.scrolling = true;
      wrap.scrollTop += v;
      update();
      requestAnimationFrame(step);
    };
    step();
  }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    cleanup();
    if (!d.active) { d.onTap?.(); return; }
    if (d.mode === 'resize') {
      if (d.valid && d.newDuration !== d.task.duration) { d.task.duration = d.newDuration; ctx.save(); }
      else if (!d.valid) ctx.toast('ほかの よていと かさなるよ');
    } else if (d.mode === 'new') {
      if (d.over && d.valid) {
        getDay(st, key, true).tasks.push({ id: uid('t'), name: d.item.name, color: d.item.color, start: d.start, duration: d.duration, done: false, rewarded: false });
        ctx.save();
        ctx.toast(`${fmtTime(d.start)}に「${d.item.name}」を おいたよ`);
      } else if (d.over) ctx.toast('そこは ほかの よていと かさなるよ');
    } else if (d.mode === 'move') {
      if (d.over && d.valid) { d.task.start = d.start; ctx.save(); }
      else if (d.over) ctx.toast('そこは ほかの よていと かさなるよ');
      else if (d.overPalette) {
        const dd = getDay(st, key, true);
        dd.tasks = dd.tasks.filter((t) => t.id !== d.task.id);
        if (d.task.rewarded && !d.task.done) { /* なにもしない */ }
        ctx.save();
        ctx.toast(`「${d.task.name}」を はずしたよ`);
      }
    }
    ctx.render();
  }

  function onCancel(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const wasActive = drag.active;
    cleanup();
    if (wasActive) ctx.render();
  }

  function cleanup() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    document.body.classList.remove('dragging-active');
    if (drag) {
      drag.ghost?.remove();
      drag.preview?.remove();
      drag.el?.classList.remove('lifting');
      palette.classList.remove('show-trash', 'trash-hot');
    }
    drag = null;
  }
}

function findSource(st, day, src) {
  const [kind, id] = src.split(':');
  return (kind === 'tp' ? st.templates : day.extras).find((t) => t.id === id);
}

/** パレットをタップしたとき：あいている いちばん早い時間に置く */
function quickPlace(ctx, key, item) {
  const st = ctx.state;
  const today = dateKey(new Date());
  const school = fixedForDay(st, key).find((f) => f.kind === 'school');
  let from = school ? school.end : st.settings.viewStart;
  if (key === today) from = Math.max(from, snap(minutesOfDay(new Date()) + 2));
  const start = firstFreeSlot(st, key, item.duration, from);
  if (start == null) { ctx.toast('あいている じかんが ないよ'); return; }
  getDay(st, key, true).tasks.push({ id: uid('t'), name: item.name, color: item.color, start, duration: item.duration, done: false, rewarded: false });
  ctx.save();
  ctx.render();
  ctx.toast(`${fmtTime(start)}に「${item.name}」を おいたよ`);
}

// ---------- ダイアログ ----------
function taskDialog(ctx, key, task) {
  const st = ctx.state;
  const locked = isLocked(st, key);
  const canCheck = key <= dateKey(new Date());
  const buttons = [];
  if (!locked) buttons.push({ label: 'はずす', cls: 'btn-danger', onClick: () => {
    const d = getDay(st, key, true);
    d.tasks = d.tasks.filter((t) => t.id !== task.id);
    ctx.save(); ctx.render();
  } });
  if (canCheck) buttons.push({ label: task.done ? 'まだ おわってない' : 'おわった！', cls: task.done ? '' : 'btn-good', onClick: () => {
    const r = setDone(st, key, task.id, !task.done);
    ctx.save(); ctx.render();
    if (r?.food > 0) ctx.toast('ごはんを 1こ もらったよ！ ひよこに あげよう');
  } });
  buttons.push({ label: 'とじる', cls: 'btn-primary' });
  ctx.modal({
    html: `<h3 class="dlg-title" style="--c:${task.color}">${esc(task.name)}</h3>
      <p class="dlg-time">${range(task.start, task.start + task.duration)}（${task.duration}ふん）</p>
      ${locked ? '' : '<p class="dlg-hint">うごかすときは ひっぱってね。したの ぼうを ひっぱると ながさが かわるよ。</p>'}`,
    buttons,
  });
}

function fixedDialog(ctx, key, fixedId) {
  const st = ctx.state;
  const f = fixedForDay(st, key).find((x) => x.id === fixedId);
  if (!f) return;
  if (isLocked(st, key)) { ctx.modal({ html: `<h3 class="dlg-title">${esc(f.name)}</h3><p class="dlg-time">${range(f.start, f.end)}</p>` }); return; }
  const isSchool = f.kind === 'school';
  const html = `<h3 class="dlg-title">${esc(f.name)}</h3>
    <p class="dlg-hint">この日だけ かえられるよ（いつもの よていは そのまま）</p>
    <div class="form-row">${isSchool ? '<input type="hidden" name="start" value="' + fmtTime(f.start).padStart(5, '0') + '">' : `<label>はじまり <input type="time" name="start" value="${fmtTime(f.start).padStart(5, '0')}"></label>`}
    <label>${isSchool ? 'げこう' : 'おわり'} <input type="time" name="end" value="${fmtTime(f.end).padStart(5, '0')}"></label></div>
    <p class="dlg-error" hidden></p>`;
  const buttons = [
    { label: 'この日だけ けす', cls: 'btn-danger', onClick: () => {
      getDay(st, key, true).overrides[f.id] = { removed: true };
      ctx.save(); ctx.render();
    } },
  ];
  if (f.overridden) buttons.push({ label: 'もとに もどす', onClick: (w) => {
    const d = getDay(st, key, true);
    const saved = d.overrides[f.id];
    delete d.overrides[f.id];
    const back = fixedForDay(st, key).find((x) => x.id === f.id);
    if (back && !canMoveFixed(st, key, f.id, back.start, back.end)) {
      d.overrides[f.id] = saved;
      return showErr(w, 'やることと かさなるので もどせないよ');
    }
    ctx.save(); ctx.render();
  } });
  buttons.push({ label: 'この日だけ かえる', cls: 'btn-primary', onClick: (w) => {
    const start = parseTime(w.querySelector('[name=start]').value);
    const end = parseTime(w.querySelector('[name=end]').value);
    if (start == null || end == null || end <= start) return showErr(w, 'じかんを たしかめてね');
    if (!canMoveFixed(st, key, f.id, start, end)) return showErr(w, 'ほかの よていと かさなるよ');
    getDay(st, key, true).overrides[f.id] = { start, end };
    ctx.save(); ctx.render();
  } });
  ctx.modal({ html, buttons });
}

function showErr(w, msg) {
  const el = w.querySelector('.dlg-error');
  el.textContent = msg;
  el.hidden = false;
  return false;
}

function addNewDialog(ctx, key) {
  const st = ctx.state;
  const durs = [5, 10, 15, 20, 30, 45, 60];
  const html = `<h3 class="dlg-title">あたらしい やること</h3>
    <label class="field">なまえ <input type="text" name="name" maxlength="16" placeholder="れい：としょかんの ほん" autocomplete="off"></label>
    <div class="field">じかん <div class="dur-pick">${durs.map((d) => `<button type="button" class="dur ${d === 15 ? 'on' : ''}" data-d="${d}">${d}ふん</button>`).join('')}</div></div>
    <label class="check-field"><input type="checkbox" name="keep"> いつもの やることにも いれる</label>
    <p class="dlg-error" hidden></p>`;
  const p = ctx.modal({
    html,
    buttons: [{ label: 'やめる' }, { label: 'つくる', cls: 'btn-primary', onClick: (w) => {
      const name = w.querySelector('[name=name]').value.trim();
      if (!name) return showErr(w, 'なまえを いれてね');
      const duration = Number(w.querySelector('.dur.on').dataset.d);
      const used = new Set([...st.templates, ...getDay(st, key).extras].map((t) => t.color));
      const color = COLORS.find((c) => !used.has(c)) || COLORS[Math.floor(Math.random() * COLORS.length)];
      const item = { id: uid('n'), name, duration, color };
      if (w.querySelector('[name=keep]').checked) st.templates.push(item);
      else getDay(st, key, true).extras.push(item);
      ctx.save(); ctx.render();
      ctx.toast('やることに ついかしたよ。ひっぱって おいてね');
    } }],
  });
  const w = document.querySelector('.modal-backdrop:last-child');
  w.querySelectorAll('.dur').forEach((b) => b.addEventListener('click', () => {
    w.querySelectorAll('.dur').forEach((x) => x.classList.toggle('on', x === b));
  }));
  return p;
}
