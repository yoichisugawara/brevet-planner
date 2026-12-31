// 名刺カードと縦長PDF。文字の抜けを防ぐため、画像にしてPDFへ入れる(寸法はmmどおり)
import { compute, hm, isControl, dur, sgn, wxAt, wxName, relWind, speedAt } from './core.js';
const FONT = "'BIZ UDPGothic','Hiragino Sans','Hiragino Kaku Gothic ProN','Yu Gothic UI','Meiryo','Noto Sans JP',sans-serif";
export const PAPER = { tall: { name: '縦長カード（A4横向き）', W: 297, H: 210, cols: 5, rows: 2, w: 55, h: 91, mx: 11, my: 14 }, wide: { name: '横長カード（A4縦向き）', W: 210, H: 297, cols: 2, rows: 5, w: 91, h: 55, mx: 14, my: 11 } };
export const defOpt = () => ({ paper: 'tall', type: true, lim: true, rest: true, memo: false, wx: false, sav: false, cues: false, spare: true, overlap: true, trains: false, cut: true, dx: 0, dy: 0, per: 0, shops: true });
/** 印刷する行を作る */
export function lines(p, trk, o) {
  const rows = compute(p).filter(r => o.shops || isControl(r.q.type) || r.rest || r.q.extra);
  const L = rows.map(r => { const ex = []; if (o.rest && r.rest) ex.push('休' + r.rest + '分'); if (r.q.extra) ex.push(`往復${r.q.extra.toFixed(1)}km`); if (o.sav && r.km > 0) ex.push((r.sav < 0 ? '借' : '貯') + sgn(r.sav).slice(1)); if (o.wx) { const w = wxAt(p, r.km, r.arr); if (w) ex.push(`${wxName(w.code)} ${Math.round(w.temp)}℃ ${relWind(trk.bearing(r.km), w.wd).replace('い風', '').replace('風', '')}${Math.round(w.ws)}m`); }
    return { km: r.km, ctl: isControl(r.q.type), title: (o.type && !r.q.name.startsWith(r.q.type) ? r.q.type + ' ' : '') + r.q.name + (o.lim && r.lim != null ? `(${hm(r.lim)})` : ''), sub: ex.join(' '), memo: o.memo ? r.q.memo || '' : '', time: hm(r.arr) }; });
  if (o.cues) { const done = new Set(rows.map(r => r.km.toFixed(1))); let t = p.start, km = 0, i = 0; const at = k => { let r = rows[0]; for (const x of rows) if (x.km <= k) r = x; let m = r.dep, a = r.km; for (const s of p.segs) { const hi = Math.min(k, s.to); if (hi > a) { m += (hi - a) / s.v * 60; a = hi; } } return m; };
    for (const c of p.cues) if (!done.has(c.km.toFixed(1))) L.push({ km: c.km, cue: true, title: `${c.dir ? c.dir + ' ' : ''}${c.name}`, sub: [c.road, c.info].filter(Boolean).join(' ').replace(/\s+/g, ' '), memo: '', time: hm(at(c.km)) }); L.sort((a, b) => a.km - b.km); }
  return L;
}
export const trainLines = p => [...p.trains].sort((a, b) => a.km - b.km).map(t => ({ km: t.km, title: t.st || '駅', sub: `${t.dep || '-'}→${t.arr || '-'} ${t.to || ''}`, memo: [t.fare, t.memo].filter(Boolean).join(' '), time: '' }));
// 単位はmm。c は mm 座標に変換済み
const F = (c, s, b) => { c.font = `${b ? 700 : 400} ${s}px ${FONT}`; };
function wrap(c, s, w, max = 9) { const o = []; let l = ''; for (const ch of s) { if (ch === '\n' || c.measureText(l + ch).width > w) { o.push(l); l = ch === '\n' ? '' : ch; if (o.length === max) { o[max - 1] = o[max - 1].slice(0, -1) + '…'; return o; } } else l += ch; } if (l) o.push(l); return o; }
function cell(c, L, x, y, w, s, draw) {
  const fs = L.cue ? 2.25 * s : 2.55 * s, lh = fs * 1.2, px = 0.9; F(c, fs, L.ctl); const T = wrap(c, L.title, w - 2 * px, 3); F(c, 2.1 * s); const M = L.memo ? wrap(c, L.memo, w - 2 * px, 4) : []; const tw = 11.5 * s; F(c, 2.35 * s); const kmT = L.time || L.km ? L.km.toFixed(1) + 'km' : ''; const kw = c.measureText(kmT + ' ').width; F(c, 2.1 * s); const S = L.sub ? wrap(c, L.sub, w - 2 * px - kw - (L.time ? tw : 0), L.cue ? 2 : 2) : [];
  const h1 = T.length * lh + M.length * 2.1 * s * 1.18 + 0.9, h2 = Math.max(3.9 * s, S.length * 2.1 * s * 1.15 + 1), h = h1 + h2; if (!draw) return h;
  c.fillStyle = '#000'; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; F(c, fs, L.ctl); T.forEach((t, i) => c.fillText(t, x + px, y + 0.35 + fs * 0.92 + i * lh)); F(c, 2.1 * s); M.forEach((t, i) => c.fillText(t, x + px, y + 0.35 + T.length * lh + 1.9 * s + i * 2.1 * s * 1.18));
  c.strokeStyle = '#000'; c.lineWidth = 0.12; c.beginPath(); c.moveTo(x, y + h1); c.lineTo(x + w, y + h1); c.stroke();
  F(c, 2.35 * s); const by = y + h1 + (h2 + 2.35 * s * 0.72) / 2; c.fillText(kmT, x + px, by); F(c, 2.1 * s); S.forEach((t, i) => c.fillText(t, x + px + kw, S.length === 1 ? by : y + h1 + 2.2 * s + i * 2.1 * s * 1.15)); if (L.time) { F(c, 3.5 * s, true); c.textAlign = 'right'; c.fillText(L.time, x + w - px, y + h1 + (h2 + 3.5 * s * 0.72) / 2); c.textAlign = 'left'; }
  c.lineWidth = L.ctl ? 0.5 : 0.15; c.strokeRect(x, y, w, h); return h;
}
const mk = (wmm, hmm, dpmm) => { const k = document.createElement('canvas'); k.width = Math.round(wmm * dpmm); k.height = Math.round(hmm * dpmm); const c = k.getContext('2d'); c.scale(dpmm, dpmm); c.fillStyle = '#fff'; c.fillRect(0, 0, wmm, hmm); return [k, c]; };
export function layoutCards(p, trk, o) {
  const P = PAPER[o.paper], [, c] = mk(1, 1, 4), iw = P.w - 5, top = 5.2, ih = P.h - top - 2.6;
  const pack = (L, ov) => { const out = []; let cur = [], y = 0; for (const l of L) { const h = cell(c, l, 0, 0, iw, 1) + 0.25; if (cur.length && (y + h > ih || (o.per && cur.length >= o.per))) { const last = cur.at(-1); out.push(cur); cur = []; y = 0; if (ov && last !== l) { cur.push(last); y = cell(c, last, 0, 0, iw, 1) + 0.25; if (y + h > ih) { cur = []; y = 0; } } } cur.push(l); y += h; } if (cur.length) out.push(cur); return out; };
  const main = pack(lines(p, trk, o), o.overlap && o.per !== 1).map((L, i) => ({ L, n: String(i + 1) })), tr = o.trains && p.trains.length ? pack(trainLines(p), false).map((L, i) => ({ L, n: '列車' + (i + 1) })) : [];
  let all = [...main, ...tr]; const per = P.cols * P.rows; if (o.spare && all.length && all.length <= per / 2) all = [...all, ...all.map(x => ({ ...x, n: x.n + '（予備）' }))]; const pages = []; for (let i = 0; i < all.length; i += per) pages.push(all.slice(i, i + per)); return { pages, main: main.length, train: tr.length };
}
export function drawSheet(p, cards, o, dpmm = 300 / 25.4) {
  const P = PAPER[o.paper], [k, c] = mk(P.W, P.H, dpmm); const dx = +o.dx || 0, dy = +o.dy || 0;
  cards.forEach((cd, i) => { const x = P.mx + (i % P.cols) * P.w + dx, y = P.my + Math.floor(i / P.cols) * P.h + dy; c.fillStyle = '#333'; F(c, 2.2); c.textBaseline = 'alphabetic'; c.textAlign = 'left'; const nw = 12; c.fillText(wrap(c, p.name, P.w - 5 - nw, 1)[0] || '', x + 2.5, y + 4.3); c.textAlign = 'right'; F(c, 2.4, true); c.fillStyle = '#000'; c.fillText(cd.n, x + P.w - 2.5, y + 4.3); let yy = y + 5.2; for (const L of cd.L) yy += cell(c, L, x + 2.5, yy, P.w - 5, 1, true) + 0.25; });
  if (o.cut) { c.strokeStyle = '#555'; c.lineWidth = 0.18; c.setLineDash([1.2, 1]); c.beginPath(); for (let i = 0; i <= P.cols; i++) { const x = P.mx + i * P.w + dx; c.moveTo(x, P.my + dy); c.lineTo(x, P.my + P.rows * P.h + dy); } for (let j = 0; j <= P.rows; j++) { const y = P.my + j * P.h + dy; c.moveTo(P.mx + dx, y); c.lineTo(P.mx + P.cols * P.w + dx, y); } c.stroke(); c.setLineDash([]); }
  return k;
}
export function drawStrip(p, trk, o, dpmm = 12) {
  const W = 80, [, m] = mk(1, 1, 4), s = 1.45, L = lines(p, trk, o), tr = o.trains ? trainLines(p) : []; let H = 12; for (const l of L) H += cell(m, l, 0, 0, W - 6, s) + 0.4; if (tr.length) { H += 8; for (const l of tr) H += cell(m, l, 0, 0, W - 6, s) + 0.4; } H += 3; const d = Math.min(dpmm, 15800 / H); const [k, c] = mk(W, H, d); c.fillStyle = '#000'; F(c, 4.2, true); c.fillText(wrap(c, p.name, W - 6, 1)[0] || '', 3, 7); F(c, 2.8); c.fillText(`${p.date ? p.date.replace(/-/g, '/') + ' ' : ''}${hm(p.start)}出発`, 3, 10.8); let y = 12; for (const l of L) y += cell(c, l, 3, y, W - 6, s, true) + 0.4; if (tr.length) { c.fillStyle = '#000'; F(c, 3.6, true); c.fillText('撤退用の列車', 3, y + 5.5); y += 8; for (const l of tr) y += cell(c, l, 3, y, W - 6, s, true) + 0.4; } return { k, W, H };
}
const jpeg = k => new Promise((ok, ng) => k.toBlob(async b => b ? ok(new Uint8Array(await b.arrayBuffer())) : ng(new Error('画像を作れませんでした。')), 'image/jpeg', 0.92));
/** pages: [{k: canvas, W, H}] (mm) → PDF の Blob */
export async function pdf(pages, title = '') {
  const E = new TextEncoder(), parts = [], off = []; let n = 0; const put = x => { const u = typeof x === 'string' ? E.encode(x) : x; parts.push(u); n += u.length; }, obj = (i, ...x) => { off[i] = n; put(`${i} 0 obj\n`); x.forEach(put); put('\nendobj\n'); }, pt = v => (v * 72 / 25.4).toFixed(3); put('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
  const hex = 'FEFF' + [...title].flatMap(ch => [...Array(ch.length)].map((_, i) => ch.charCodeAt(i).toString(16).padStart(4, '0'))).join('').toUpperCase();
  obj(1, '<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None>>>>'); obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}]>>`); obj(3, `<</Title<${hex}>/Producer(Brevet Planner)>>`);
  for (let i = 0; i < pages.length; i++) { const { k, W, H } = pages[i], a = 4 + i * 3, j = await jpeg(k), s = `q ${pt(W)} 0 0 ${pt(H)} 0 0 cm /I Do Q`; obj(a, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pt(W)} ${pt(H)}]/Resources<</XObject<</I ${a + 2} 0 R>>>>/Contents ${a + 1} 0 R>>`); obj(a + 1, `<</Length ${s.length}>>\nstream\n${s}\nendstream`); obj(a + 2, `<</Type/XObject/Subtype/Image/Width ${k.width}/Height ${k.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${j.length}>>\nstream\n`, j, '\nendstream'); }
  const N = 4 + pages.length * 3, x = n; put(`xref\n0 ${N}\n0000000000 65535 f \n`); for (let i = 1; i < N; i++) put(String(off[i]).padStart(10, '0') + ' 00000 n \n'); put(`trailer\n<</Size ${N}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${x}\n%%EOF`); return new Blob(parts, { type: 'application/pdf' });
}
export async function cardsPdf(p, trk, o) { const l = layoutCards(p, trk, o), P = PAPER[o.paper], out = []; for (const g of l.pages) out.push({ k: drawSheet(p, g, o), W: P.W, H: P.H }); if (!out.length) throw new Error('印刷する地点がありません。'); return pdf(out, p.name); }
export const stripPdf = (p, trk, o) => pdf([drawStrip(p, trk, o)], p.name);
