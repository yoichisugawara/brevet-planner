// 時刻と「何分」を、数字を打たずに押して選ぶ画面
import { parseHM4, hm } from './core.js';
const coarse = () => matchMedia('(pointer: coarse)').matches || matchMedia('(max-width: 820px)').matches;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/** 入力欄に付ける属性。kind: hm 時刻、min 分、h 時間。def: 空のときに最初に出す値、clr: 空に戻せる */
export const tpa = (kind, title, o = {}) => `data-tp="${kind}" data-tt="${esc(title)}" ${o.def != null ? `data-def="${esc(o.def)}"` : ''} ${o.clr ? 'data-clr' : ''} ${coarse() ? 'readonly' : ''}`;
export const tpw = (input, title) => `<span class="tpw">${input}<button type="button" class="tpb" data-tpo aria-label="${esc(title)}を選ぶ">▾</button></span>`;
const len = m => { const a = Math.floor(m / 60), b = Math.round(m % 60); return a ? `${a}時間${b ? b + '分' : ''}` : `${b}分`; };
const MIN = [0, 5, 10, 15, 20, 30, 40, 45, 60, 90, 120, 180, 240, 300, 360], HR = [0, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6];
const num = s => { const t = String(s).normalize('NFKC').trim(), n = t ? parseFloat(t) : 0; return n >= 0 ? n : null; };
function open(el) {
  const kind = el.dataset.tp, isT = kind === 'hm', raw = el.value.trim() || el.dataset.def || (isT ? '6:00' : '0'), parse = s => { if (!isT) return num(s); const t = parseHM4(s); return t == null || t >= 1440 ? null : t; };
  let v = parse(raw) ?? (isT ? 360 : 0); if (isT && raw.match(/^\d+:/)) v = (parseHM4(raw) ?? v) % 1440;
  const D = document.createElement('dialog'), sel = { k: el.dataset.k, id: el.dataset.id, i: el.dataset.i }, b = (t, x, c = '') => `<button type="button" ${x} class="${c}">${t}</button>`, step = L => `<div class="tps">${L.map(([t, n]) => b(t, `data-s="${n}"`)).join('')}</div>`;
  D.className = 'tp'; D.setAttribute('aria-label', el.dataset.tt);
  D.innerHTML = `<div class="tph">${b('やめる', 'data-x')}<strong>${esc(el.dataset.tt)}</strong>${b('決定', 'data-ok autofocus', 'ok')}</div><div class="tpd"><input inputmode="${kind === 'h' ? 'decimal' : 'numeric'}" autocomplete="off" aria-label="数字で入れる"><span>${isT ? '' : kind === 'h' ? '時間' : '分'}</span></div><p class="tpn" role="status"></p><div class="tpg">${isT
    ? `<div class="sm mu">時</div><div class="g6">${Array.from({ length: 24 }, (_, i) => b(i, `data-h="${i}"`)).join('')}</div><div class="sm mu">分</div><div class="g6 mn">${Array.from({ length: 12 }, (_, i) => b(String(i * 5).padStart(2, '0'), `data-m="${i * 5}"`)).join('')}</div>${step([['−1分', -1], ['＋1分', 1]])}`
    : `<div class="g5">${(kind === 'h' ? HR : MIN).map(n => b(n ? kind === 'h' ? n + '時間' : len(n) : 'なし', `data-n="${n}"`)).join('')}</div>${step(kind === 'h' ? [['−30分', -.5], ['＋30分', .5]] : [['−5分', -5], ['−1分', -1], ['＋1分', 1], ['＋5分', 5]])}`}${el.dataset.clr !== undefined ? b('空にする', 'data-c', 'clr') : ''}</div>`;
  const inp = D.querySelector('input'), note = D.querySelector('.tpn'), hint = coarse() ? '上の数字を押すと、直接打てます。' : '';
  const show = typed => { if (!typed) inp.value = isT ? hm(v) : String(v); note.className = 'tpn'; note.textContent = kind === 'min' && v >= 60 ? len(v) : hint; const on = (q, f) => D.querySelectorAll(q).forEach(x => x.setAttribute('aria-pressed', f(x.dataset))); on('[data-h]', d => +d.h === Math.floor(v / 60)); on('[data-m]', d => +d.m === v % 60); on('[data-n]', d => +d.n === v); };
  const done = val => { D.close(); const t = el.isConnected ? el : [...document.querySelectorAll('[data-tp]')].find(x => x.dataset.k === sel.k && x.dataset.id === sel.id && x.dataset.i === sel.i); if (!t) return; t.value = val; t.dispatchEvent(new Event('change', { bubbles: true })); };
  const ok = () => { const n = parse(inp.value); if (n == null || isT && !inp.value.trim()) { note.className = 'tpn mi'; note.textContent = isT ? '0:00〜23:59の時刻を入れてください。' : '数字を入れてください。'; return; } done(isT ? hm(n) : String(n)); };
  for (const t of ['pointerdown', 'pointerup', 'change', 'keydown', 'input']) D.addEventListener(t, e => e.stopPropagation());
  D.addEventListener('click', e => { e.stopPropagation(); if (e.target === D) return D.close(); const x = e.target.closest('button')?.dataset; if (!x) return; if ('x' in x) return D.close(); if ('ok' in x) return ok(); if ('c' in x) return done(''); if (x.h) v = +x.h * 60 + v % 60; else if (x.m) v = Math.floor(v / 60) * 60 + +x.m; else if (x.n) v = +x.n; else if (x.s) v = isT ? (v + +x.s + 1440) % 1440 : Math.max(0, v + +x.s); show(); });
  inp.addEventListener('focus', () => { if (coarse()) D.classList.add('kb'); inp.select(); }); inp.addEventListener('input', () => { const n = parse(inp.value); if (n != null) { v = n; show(true); } }); inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); } });
  D.addEventListener('close', () => D.remove()); document.body.append(D); show(); D.showModal(); D.querySelector('[data-ok]').focus({ preventScroll: true });
}
document.addEventListener('click', e => { if (document.querySelector('dialog.tp')) return; const o = e.target.closest?.('[data-tpo]'), el = o ? o.parentNode.querySelector('[data-tp]') : e.target.matches?.('[data-tp][readonly]') ? e.target : null; if (!el) return; e.preventDefault(); e.stopPropagation(); open(el); }, true);
