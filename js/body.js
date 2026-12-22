// 穿搭與體態：每天一篇穿搭照＋體重、體脂，獨立於日記（存在 outfits.json）
import { DB } from './db.js';
import { hooks } from './state.js';
import { $, esc, fmtShort, fmtLong, addDays, todayStr, openModal, toast, resizeImage } from './util.js';
import { hydrate } from './media.js';
import { icon } from './icons.js';

let range = 30; // 30 / 90 / 0（全部）
let month = null; // 穿搭牆看哪個月：'2026-12'；'' = 全部；null = 預設最新的月份

const list = () => Object.entries(DB.outfits || {}).map(([d, o]) => ({ d, ...o })).sort((a, b) => a.d.localeCompare(b.d));

// 跟大約 N 天前那一筆比較
function change(all, key, days) {
  const withKey = all.filter((x) => x[key]);
  const last = withKey[withKey.length - 1];
  if (!last) return null;
  const first = withKey.find((x) => x.d >= addDays(last.d, -days));
  return { last, diff: first && first !== last ? Math.round((last[key] - first[key]) * 10) / 10 : null };
}
const diffText = (c, unit) => (c && c.diff != null ? `${c.diff > 0 ? '+' : ''}${c.diff}${unit}` : '—');

export function renderBody() {
  const all = list();
  const cw = change(all, 'weight', 30), cf = change(all, 'fat', 30);
  const withPhoto = [...all].reverse().filter((x) => x.photo);
  const months = [...new Set(withPhoto.map((x) => x.d.slice(0, 7)))];
  if (month === null || (month && !months.includes(month))) month = months[0] || '';
  const wall = withPhoto.filter((x) => !month || x.d.startsWith(month));
  const mChips = months.length > 1 ? `<div class="chips pt-chips">${months.map((m) => `<button class="chip${month === m ? ' on' : ''}" data-m="${m}">${m.replace('-', '/')}</button>`).join('')}<button class="chip${month === '' ? ' on' : ''}" data-m="">全部</button></div>` : '';
  let wallHtml = '', cur = '';
  for (const x of wall) {
    const k = x.d.slice(0, 7);
    if (k !== cur) { if (cur) wallHtml += '</div>'; wallHtml += `${month ? '' : `<h3 class="al-month">${k.replace('-', ' 年 ')} 月</h3>`}<div class="bd-wall">`; cur = k; }
    // 直式全身照：整張顯示（不裁切），日期和體重放在照片下方，不蓋住鞋子
    wallHtml += `<button class="bd-item" data-date="${x.d}"><span class="bd-pic" data-bg="${esc(x.photo)}"></span><span class="bd-cap">${fmtShort(x.d)}${x.weight ? ` · ${esc(x.weight)} kg` : ''}</span></button>`;
  }
  if (cur) wallHtml += '</div>';
  const chips = [[30, '30 天'], [90, '90 天'], [0, '全部']].map(([v, l]) => `<button class="chip${range === v ? ' on' : ''}" data-r="${v}">${l}</button>`).join('');
  return `<div class="page-head"><div><div class="hero-kicker dim">OUTFIT &amp; BODY</div><h1 class="cal-title">穿搭與體態</h1><div class="cal-sub">${all.length ? `共 ${all.length} 篇穿搭` : '還沒有穿搭紀錄'}</div></div>
    <button class="btn primary" data-act="new-outfit">${icon('plus', 16)} 記今天的穿搭</button></div>
  ${all.length ? `<div class="bd-now">
      <div><small>最新體重</small><b>${cw ? esc(cw.last.weight) : '—'}<em>kg</em></b><span>30 天 ${diffText(cw, ' kg')}</span></div>
      <div><small>最新體脂</small><b>${cf ? esc(cf.last.fat) : '—'}<em>%</em></b><span>30 天 ${diffText(cf, '%')}</span></div>
    </div>
    <h2 class="sec">穿搭照片牆${month ? `<small class="bd-count">${month.replace('-', '/')} · ${wall.length} 套</small>` : ''}</h2>
    ${mChips}
    ${wallHtml || '<p class="muted">還沒有照片。</p>'}
    <h2 class="sec">體重與體脂變化</h2>
    <div class="chips pt-chips bd-range">${chips}</div>
    <h3 class="bd-h">體重（kg）</h3><div class="bd-chart" id="ch-w"></div>
    <h3 class="bd-h">體脂（%）</h3><div class="bd-chart" id="ch-f"></div>`
    : `<div class="empty big"><div class="empty-ic">👗</div><p>每天一篇：一張穿搭照，加上體重和體脂。<br>跟日記分開，不會動到你寫的日記。</p><button class="btn primary" data-act="new-outfit">記今天的穿搭</button></div>`}`;
}

// 折線圖：依容器寬度畫 SVG
function draw(el, pts, key, color) {
  pts = pts.filter((x) => x[key]);
  if (pts.length < 2) { el.innerHTML = '<p class="muted">這段期間至少要兩筆才畫得出變化。</p>'; return; }
  const W = Math.max(280, el.clientWidth - 8), H = 190, L = 40, R = 14, T = 16, B = 26;
  const vs = pts.map((p) => p[key]);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  const pad = Math.max(0.3, (hi - lo) * 0.15); lo -= pad; hi += pad;
  const t0 = Date.parse(pts[0].d), t1 = Date.parse(pts[pts.length - 1].d);
  const x = (d) => L + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = [hi - pad, (hi + lo) / 2, lo + pad].map((v) => Math.round(v * 10) / 10);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)},${y(p[key]).toFixed(1)}`).join('');
  el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="變化圖">
    ${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="bd-grid"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="bd-lbl">${v}</text>`).join('')}
    <path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${pts.map((p) => `<circle cx="${x(p.d)}" cy="${y(p[key])}" r="3" fill="${color}"><title>${fmtShort(p.d)}：${p[key]}</title></circle>`).join('')}
    <text x="${L}" y="${H - 6}" class="bd-lbl">${fmtShort(pts[0].d)}</text>
    <text x="${W - R}" y="${H - 6}" text-anchor="end" class="bd-lbl">${fmtShort(pts[pts.length - 1].d)}</text>
  </svg>`;
}

let ro;
export function bindBody() {
  const since = range ? addDays(todayStr(), -range + 1) : '';
  const pts = list().filter((x) => !since || x.d >= since);
  const paint = () => {
    const w = $('#ch-w'), f = $('#ch-f');
    if (w) draw(w, pts, 'weight', '#557A35');
    if (f) draw(f, pts, 'fat', '#B5702F');
  };
  if (ro) ro.disconnect();
  const box = $('#ch-w');
  if (box) { ro = new ResizeObserver(paint); ro.observe(box); }
  paint();
  $('#main').onclick = (e) => {
    const r = e.target.closest('[data-r]');
    if (r) { range = Number(r.dataset.r); hooks.renderMain(); return; }
    const mm = e.target.closest('[data-m]');
    if (mm) { month = mm.dataset.m; hooks.renderMain(); return; }
    if (e.target.closest('[data-act="new-outfit"]')) { editOutfit(todayStr()); return; }
    const it = e.target.closest('.bd-item');
    if (it) editOutfit(it.dataset.date);
  };
}

// 「60,4」「60.4kg」都當成 60.4；不是數字就留空
const num = (v) => { const n = parseFloat(String(v || '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : ''; };

// 新增或編輯一篇穿搭（一天一篇）
export function editOutfit(date) {
  const d = date;
  const cur = { ...(DB.outfits[d] || {}) };
  const isNew = !DB.outfits[d];
  const m = openModal(`<div class="modal-head"><h3>${isNew ? '記一篇穿搭' : '這天的穿搭'}</h3><button class="icon-btn" data-close aria-label="關閉">${icon('x')}</button></div>
    <div class="form">
      <label>日期<input id="o-date" type="date" class="inp" value="${d}"></label>
      <button type="button" class="o-photo" id="o-photo" ${cur.photo ? `data-bg="${esc(cur.photo)}"` : ''}><span>${cur.photo ? '' : '點這裡選穿搭照'}</span></button>
      <input type="file" id="o-file" accept="image/*" hidden>
      <div class="row2"><label>體重 kg<input id="o-w" class="inp" inputmode="decimal" placeholder="例如 60.4" value="${esc(cur.weight || '')}"></label><label>體脂 %<input id="o-f" class="inp" inputmode="decimal" placeholder="例如 35.1" value="${esc(cur.fat || '')}"></label></div>
      <label>一句話（選填）<input id="o-note" class="inp" placeholder="例如：上班穿，舒服" value="${esc(cur.note || '')}" maxlength="80"></label>
      <div class="actions"><button class="btn primary grow" id="o-save">儲存</button>${isNew ? '' : `<button class="btn danger" id="o-del" aria-label="刪除">${icon('trash', 16)}</button>`}</div>
    </div>`);
  const el = m.el;
  hydrate(el);
  let blob = null, thumb = null;
  $('#o-photo', el).onclick = () => $('#o-file', el).click();
  $('#o-file', el).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      blob = await resizeImage(f); thumb = await resizeImage(f, 360, 0.7);
      const box = $('#o-photo', el); box.style.backgroundImage = `url('${URL.createObjectURL(blob)}')`; box.querySelector('span').textContent = '';
    } catch (err) { toast(err.message, 'error'); }
  };
  $('#o-save', el).onclick = async () => {
    const newDate = $('#o-date', el).value || d;
    const rec = { weight: num($('#o-w', el).value), fat: num($('#o-f', el).value), photo: cur.photo || '', note: $('#o-note', el).value.trim() };
    if (!blob && !rec.photo && !rec.weight && !rec.fat) return toast('請放一張照片，或填體重、體脂');
    const btn = $('#o-save', el); btn.disabled = true; btn.textContent = '儲存中…';
    try {
      if (blob) rec.photo = await DB.uploadOutfitPhoto(newDate, blob, thumb);
      if (newDate !== d && !isNew) await DB.saveOutfit(d, null);
      await DB.saveOutfit(newDate, rec);
      m.close(); toast('穿搭已儲存 ✓'); hooks.renderAll();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = '儲存'; }
  };
  const del = $('#o-del', el);
  if (del) del.onclick = async () => {
    if (!confirm(`刪除 ${fmtLong(d)} 的穿搭？`)) return;
    try { await DB.saveOutfit(d, null); m.close(); toast('已刪除'); hooks.renderAll(); } catch (err) { toast(err.message, 'error'); }
  };
}
