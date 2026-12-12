// 設定画面（おうちのひと用）
import { fmtTime, parseTime, uid, COLORS, normalizeState, validateBackup, defaultState, dateKey } from './logic.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const t5 = (m) => fmtTime(m).padStart(5, '0');
const DAYS = [1, 2, 3, 4, 5, 6, 0];
const DAY_LABEL = { 0: '日', 1: '月', 2: '火', 3: '水', 4: '木', 5: '金', 6: '土' };
let selDay = 1;

export function renderSettings(root, ctx) {
  const st = ctx.state;
  const s = st.settings;
  const w = st.weekly[selDay];

  root.innerHTML = `<section class="settings">
    <h1>おうちの人の設定</h1>

    <div class="card">
      <h2>曜日ごとの決まった予定</h2>
      <div class="day-tabs">${DAYS.map((d) => `<button class="day-tab ${d === selDay ? 'on' : ''}" data-wd="${d}">${DAY_LABEL[d]}</button>`).join('')}</div>
      <div class="form-row">
        <label class="check-field"><input type="checkbox" id="has-school" ${w.schoolEnd != null ? 'checked' : ''}> 学校あり</label>
        <label>下校時刻 <input type="time" id="school-end" value="${w.schoolEnd != null ? t5(w.schoolEnd) : '15:00'}" ${w.schoolEnd == null ? 'disabled' : ''}></label>
      </div>
      <table class="ev-table"><thead><tr><th>名前</th><th>開始</th><th>終了</th><th></th></tr></thead><tbody>
        ${w.events.map((e, i) => `<tr data-ev="${i}">
          <td><input type="text" data-f="name" value="${esc(e.name)}"></td>
          <td><input type="time" data-f="start" value="${t5(e.start)}"></td>
          <td><input type="time" data-f="end" value="${t5(e.end)}"></td>
          <td><button class="btn btn-danger mini" data-del-ev="${i}">削除</button></td></tr>`).join('')}
      </tbody></table>
      <button class="btn" id="add-ev">＋ 予定を追加（${DAY_LABEL[selDay]}曜日）</button>
      <h3 class="sub-h">${DAY_LABEL[selDay]}曜日の「きょうやること」（最初から入るもの）</h3>
      <div class="preset-chips">${st.templates.filter((t) => t.kind !== 'life').map((t) => `<button class="preset ${(w.presets || []).includes(t.id) ? 'on' : ''}" data-preset="${t.id}" style="--c:${t.color}">${esc(t.name)}</button>`).join('')}</div>
      <p class="note">タップで入れる／外す。その日を初めて開いたときに入ります。前の日に終わらなかった分は、締めの時刻のあと次の日に自動で入ります。</p>
      <p class="note">ここを変えても、すでに「その日だけ」変えた日はそのままです。</p>
    </div>

    <div class="card">
      <h2>やることテンプレート</h2>
      <table class="tp-table"><thead><tr><th>色</th><th>名前</th><th>分</th><th>種類</th><th>分け方</th><th>並べ替え</th><th></th></tr></thead><tbody>
        ${st.templates.map((t, i) => `<tr data-tp="${i}">
          <td><button class="swatch" data-color="${i}" style="background:${t.color}" aria-label="色を変える"></button></td>
          <td><input type="text" data-f="name" value="${esc(t.name)}"></td>
          <td><input type="number" min="5" max="240" step="5" data-f="duration" value="${t.duration}" inputmode="numeric"></td>
          <td><button class="btn mini kind-btn" data-kind="${i}">${t.kind === 'life' ? '生活' : '勉強'}</button></td>
          <td class="nowrap">${t.kind === 'life' ? '' : `<button class="btn mini split-btn ${t.split ? 'on' : ''}" data-split="${i}">${t.split ? '分ける ✓' : '分けない'}</button>
            <button class="btn mini cycle-btn ${t.cycle ? 'on' : ''}" data-cycle="${i}">${t.cycle ? `交互：${t.cycle.map((c) => `${esc(c.label)}${c.duration}`).join('／')}` : '交互なし'}</button>`}</td>
          <td class="nowrap"><button class="btn mini" data-up="${i}" ${i === 0 ? 'disabled' : ''}>▲</button><button class="btn mini" data-down="${i}" ${i === st.templates.length - 1 ? 'disabled' : ''}>▼</button></td>
          <td><button class="btn btn-danger mini" data-del-tp="${i}">削除</button></td></tr>`).join('')}
      </tbody></table>
      <button class="btn" id="add-tp">＋ テンプレートを追加</button>
      <p class="note">「分ける」にすると「おまかせで ならべる」で2〜3回に分けて、あいだを空けて置きます（ピアノなど）。「交互」は2種類の回を交互に入れます（フォトンの しゅくだい回／せつめい回など）。</p>
      <p class="note">「勉強」は「やること」の候補になり、終わったらごはんがもらえます。「生活」（ごはん・お風呂・移動など）は時間に置くだけで、連続記録には数えません。</p>
    </div>

    <div class="card">
      <h2>時間の設定</h2>
      <div class="form-grid">
        <label>1日の締めの時刻 <input type="time" id="closeTime" value="${t5(s.closeTime)}"></label>
        <label>タイムラインの表示 開始 <input type="time" id="viewStart" value="${t5(s.viewStart)}"></label>
        <label>タイムラインの表示 終了 <input type="time" id="viewEnd" value="${t5(s.viewEnd)}"></label>
        <label>学校の始まり <input type="time" id="schoolStart" value="${t5(s.schoolStart)}"></label>
        <label>おやすみの日に「おまかせ」で並べ始める時刻 <input type="time" id="autoFrom" value="${t5(s.autoFrom ?? 540)}"></label>
        <label>「おまかせ」のあいだの休み（分） <input type="number" id="autoGap" min="0" max="30" step="5" value="${s.autoGap ?? 5}" inputmode="numeric"></label>
      </div>
      <p class="note">締めの時刻に、終わっていないやることが残っていると連続記録が0に戻ります（やることを置かなかった日は数えません）。</p>
    </div>

    <div class="card">
      <h2>マイルストーン</h2>
      <div class="form-grid">
        <label>日数（カンマ区切り） <input type="text" id="milestones" value="${s.milestones.join(', ')}"></label>
        <label>それ以降は何日ごと <input type="number" min="0" step="1" id="milestoneEvery" value="${s.milestoneEvery}"></label>
      </div>
      <p class="note">現在の連続：${st.streak.count}日（最高 ${st.streak.best}日）／判定済み：${st.streak.lastEvaluated || 'まだ'}</p>
    </div>

    <div class="card">
      <h2>バックアップ</h2>
      <p class="note">データはこのiPadの中だけに保存されています。ときどき書き出して、ファイルAppなどに保存してください。</p>
      <div class="form-row">
        <button class="btn btn-primary" id="export">JSONで書き出す</button>
        <label class="btn file-btn">JSONから復元<input type="file" id="import" accept="application/json,.json" hidden></label>
        <button class="btn btn-danger" id="reset-all">すべて初期化</button>
      </div>
    </div>
  </section>`;

  const rerender = () => { ctx.save(); renderSettings(root, ctx); };
  const $ = (sel) => root.querySelector(sel);

  root.querySelectorAll('[data-wd]').forEach((b) => b.addEventListener('click', () => { selDay = Number(b.dataset.wd); renderSettings(root, ctx); }));
  $('#has-school').addEventListener('change', (e) => { w.schoolEnd = e.target.checked ? parseTime($('#school-end').value) ?? 900 : null; rerender(); });
  $('#school-end').addEventListener('change', (e) => { const v = parseTime(e.target.value); if (v != null) { w.schoolEnd = v; ctx.save(); } });

  root.querySelectorAll('[data-ev]').forEach((tr) => {
    const ev = w.events[Number(tr.dataset.ev)];
    tr.querySelectorAll('input').forEach((inp) => inp.addEventListener('change', () => {
      const f = inp.dataset.f;
      if (f === 'name') ev.name = inp.value.trim() || ev.name;
      else {
        const v = parseTime(inp.value);
        if (v == null) return;
        const next = { ...ev, [f]: v };
        if (next.end <= next.start) { ctx.toast('終了は開始より後にしてください'); inp.value = t5(ev[f]); return; }
        ev[f] = v;
      }
      ctx.save();
    }));
  });
  root.querySelectorAll('[data-del-ev]').forEach((b) => b.addEventListener('click', () => { w.events.splice(Number(b.dataset.delEv), 1); rerender(); }));
  $('#add-ev').addEventListener('click', () => {
    const start = (w.schoolEnd ?? 15 * 60) + 60;
    w.events.push({ id: uid('ev'), name: 'ならいごと', start, end: start + 60 });
    rerender();
  });

  root.querySelectorAll('[data-tp]').forEach((tr) => {
    const tp = st.templates[Number(tr.dataset.tp)];
    tr.querySelectorAll('input').forEach((inp) => inp.addEventListener('change', () => {
      if (inp.dataset.f === 'name') tp.name = inp.value.trim() || tp.name;
      else {
        const v = Math.round(Number(inp.value) / 5) * 5;
        if (v >= 5) tp.duration = v;
        inp.value = tp.duration;
      }
      ctx.save();
    }));
  });
  root.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => {
    const tp = st.templates[Number(b.dataset.color)];
    tp.color = COLORS[(COLORS.indexOf(tp.color) + 1) % COLORS.length];
    rerender();
  }));
  root.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.preset;
    w.presets ||= [];
    w.presets = w.presets.includes(id) ? w.presets.filter((x) => x !== id) : [...w.presets, id];
    rerender();
  }));
  root.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => {
    const tp = st.templates[Number(b.dataset.kind)];
    tp.kind = tp.kind === 'life' ? 'todo' : 'life';
    if (tp.kind === 'life') for (let d = 0; d < 7; d++) st.weekly[d].presets = (st.weekly[d].presets || []).filter((x) => x !== tp.id);
    rerender();
  }));
  root.querySelectorAll('[data-split]').forEach((b) => b.addEventListener('click', () => {
    const tp = st.templates[Number(b.dataset.split)];
    tp.split = !tp.split;
    rerender();
  }));
  root.querySelectorAll('[data-cycle]').forEach((b) => b.addEventListener('click', () => {
    const tp = st.templates[Number(b.dataset.cycle)];
    const c = tp.cycle || [{ label: 'しゅくだい', duration: tp.duration }, { label: 'せつめい', duration: tp.duration }];
    const row = (x, n) => `<div class="form-row"><label>${n}回目の名前 <input type="text" name="l${n}" value="${esc(x.label)}" maxlength="10"></label>
      <label>分 <input type="number" name="d${n}" min="5" max="240" step="5" value="${x.duration}" inputmode="numeric"></label></div>`;
    ctx.modal({
      html: `<h3 class="dlg-title">「${esc(tp.name)}」を交互にする</h3>
        <p class="dlg-hint">やることに入れるたびに、前回と違うほうになります（例：しゅくだい回 → せつめい回 → しゅくだい回…）。</p>
        ${row(c[0], 1)}${row(c[1], 2)}`,
      buttons: [
        { label: '交互にしない', cls: 'btn-danger', onClick: () => { delete tp.cycle; rerender(); } },
        { label: 'やめる' },
        { label: 'これにする', cls: 'btn-primary', onClick: (w) => {
          const get = (n) => ({ label: w.querySelector(`[name=l${n}]`).value.trim() || `${n}回目`, duration: Math.max(5, Math.round(Number(w.querySelector(`[name=d${n}]`).value) / 5) * 5 || 30) });
          tp.cycle = [get(1), get(2)];
          tp.duration = tp.cycle[0].duration;
          rerender();
        } },
      ],
    });
  }));
  const swap = (i, j) => { const a = st.templates; [a[i], a[j]] = [a[j], a[i]]; rerender(); };
  root.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => { const i = Number(b.dataset.up); swap(i, i - 1); }));
  root.querySelectorAll('[data-down]').forEach((b) => b.addEventListener('click', () => { const i = Number(b.dataset.down); swap(i, i + 1); }));
  root.querySelectorAll('[data-del-tp]').forEach((b) => b.addEventListener('click', async () => {
    const tp = st.templates[Number(b.dataset.delTp)];
    const ok = await ctx.modal({ html: `<p>「${esc(tp.name)}」を削除しますか？</p>`, buttons: [{ label: 'やめる', value: false }, { label: '削除', cls: 'btn-danger', value: true }] });
    if (ok === true) {
      st.templates.splice(st.templates.indexOf(tp), 1);
      for (let d = 0; d < 7; d++) st.weekly[d].presets = (st.weekly[d].presets || []).filter((x) => x !== tp.id);
      rerender();
    }
  }));
  $('#add-tp').addEventListener('click', () => {
    st.templates.push({ id: uid('tp'), name: 'あたらしいやること', duration: 15, color: COLORS[st.templates.length % COLORS.length], kind: 'todo' });
    rerender();
  });

  for (const id of ['closeTime', 'viewStart', 'viewEnd', 'schoolStart', 'autoFrom']) {
    $(`#${id}`).addEventListener('change', (e) => {
      const v = parseTime(e.target.value);
      if (v == null) return;
      const next = { ...s, [id]: v };
      if (next.viewEnd - next.viewStart < 60) { ctx.toast('表示は1時間以上にしてください'); e.target.value = t5(s[id]); return; }
      s[id] = v;
      ctx.save();
    });
  }
  $('#autoGap').addEventListener('change', (e) => {
    const v = Math.min(30, Math.max(0, Math.round(Number(e.target.value) / 5) * 5 || 0));
    s.autoGap = v; e.target.value = v;
    ctx.save();
  });
  $('#milestones').addEventListener('change', (e) => {
    const list = [...new Set(e.target.value.split(/[,、\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
    if (list.length) s.milestones = list;
    e.target.value = s.milestones.join(', ');
    ctx.save();
  });
  $('#milestoneEvery').addEventListener('change', (e) => {
    const v = Math.max(0, Math.floor(Number(e.target.value) || 0));
    s.milestoneEvery = v;
    e.target.value = v;
    ctx.save();
  });

  $('#export').addEventListener('click', () => exportJSON(ctx));
  $('#import').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      if (!validateBackup(obj)) throw new Error('形式が違います');
      const ok = await ctx.modal({ html: '<p>今のデータを、このファイルの内容で置きかえます。よろしいですか？</p>', buttons: [{ label: 'やめる', value: false }, { label: '復元する', value: true }] });
      if (ok !== true) return;
      ctx.state = normalizeState(obj);
      ctx.save();
      ctx.toast('復元しました');
      ctx.render();
    } catch (err) {
      ctx.modal({ html: `<p>読み込めませんでした：${esc(err.message)}</p>` });
    } finally { e.target.value = ''; }
  });
  $('#reset-all').addEventListener('click', async () => {
    const ok = await ctx.modal({ html: '<p>すべてのデータ（予定・連続記録・アイテム・ひよこの成長）を消して最初からにします。よろしいですか？</p>', buttons: [{ label: 'やめる', value: false }, { label: '初期化する', cls: 'btn-danger', value: true }] });
    if (ok !== true) return;
    ctx.state = defaultState();
    ctx.save();
    ctx.render();
  });
}

async function exportJSON(ctx) {
  const json = JSON.stringify({ ...ctx.state, exportedAt: new Date().toISOString() }, null, 2);
  const name = `piyo-planner-${dateKey(new Date())}.json`;
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
