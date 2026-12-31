// PDFのキューシートを読む。罫線があれば罫線で、なければ文字の並びで表に戻す
import { parseHM } from './core.js';
const nk = s => String(s ?? '').normalize('NFKC');
let lib; async function load() {
  if (!lib) lib = (async () => { const [P, W, M] = await Promise.all([import('../vendor/pdf.min.js'), import('../vendor/pdf.worker.min.js'), import('../vendor/cmaps-ja.js')]); globalThis.pdfjsWorker = W; if (typeof window !== 'undefined') P.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';
    class Data { async fetch({ kind, filename }) { const b = kind === 'cMapUrl' && M.default[filename.replace(/\.bcmap$/, '')]; if (!b) throw new Error('なし'); return Uint8Array.from(atob(b), c => c.charCodeAt(0)); } } return { P, Data }; })().catch(e => { lib = null; throw e; });
  return lib;
}
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]], ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
async function page(P, pg) {
  const vp = pg.getViewport({ scale: 1 }).transform, items = [], H = [], V = [];
  for (const i of (await pg.getTextContent()).items) { if (!i.str?.trim()) continue; const m = mul(vp, i.transform), h = Math.hypot(m[2], m[3]) || i.height, a = Math.atan2(m[1], m[0]); if (Math.abs(a) > 0.2) continue; items.push({ s: i.str.trim(), x0: m[4], x1: m[4] + i.width, y: m[5] - h * 0.35, h, n: items.length }); }
  const op = await pg.getOperatorList(), O = P.OPS, st = []; let m = vp;
  const seg = (a, b) => { const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]); if (dx < 1 && dy > 3) V.push([(a[0] + b[0]) / 2, Math.min(a[1], b[1]), Math.max(a[1], b[1])]); else if (dy < 1 && dx > 3) H.push([(a[1] + b[1]) / 2, Math.min(a[0], b[0]), Math.max(a[0], b[0])]); };
  op.fnArray.forEach((f, k) => { const a = op.argsArray[k];
    if (f === O.save) st.push(m); else if (f === O.restore) m = st.pop() || vp; else if (f === O.transform) m = mul(m, a); else if (f === O.paintFormXObjectBegin) { st.push(m); if (a?.[0]) m = mul(m, a[0]); } else if (f === O.paintFormXObjectEnd) m = st.pop() || vp;
    else if (f === O.constructPath) { const stroke = [O.stroke, O.closeStroke, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke].includes(a[0]), fill = [O.fill, O.eoFill].includes(a[0]); if (!stroke && !fill) return; const d = a[1]?.[0]; if (!d?.length) return;
      const subs = []; let c = null; for (let i = 0; i < d.length;) { const t = d[i++]; if (t === 0) { c = [ap(m, d[i], d[i + 1])]; subs.push(c); i += 2; } else if (t === 1) { c?.push(ap(m, d[i], d[i + 1])); i += 2; } else if (t === 2) { c?.push(ap(m, d[i + 4], d[i + 5])); i += 6; } else if (t === 3) { c?.push(ap(m, d[i + 2], d[i + 3])); i += 4; } else if (t === 4) { if (c) c.push(c[0]); } else break; }
      for (const q of subs) { if (stroke) for (let i = 1; i < q.length; i++) seg(q[i - 1], q[i]); else { const xs = q.map(p => p[0]), ys = q.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); if (x1 - x0 < 2.5 && y1 - y0 > 3) V.push([(x0 + x1) / 2, y0, y1]); else if (y1 - y0 < 2.5 && x1 - x0 > 3) H.push([(y0 + y1) / 2, x0, x1]); } } } });
  return { items, H, V };
}
const group = (L, tol) => { const o = []; for (const s of [...L].sort((a, b) => a[0] - b[0])) { const g = o.at(-1); if (g && s[0] - g.at < tol) { g.len += s[2] - s[1]; g.at = s[0]; g.all.push(s); } else o.push({ at: s[0], len: s[2] - s[1], all: [s] }); } return o; };
const KM = /積算|累計|総距離|合計|通算|ODO|TOTAL/i, NAME = /通過点|地点|ポイント|交差点|場所|目印/, isKm = s => /^\d{1,4}(\.\d+)?\s*(km)?$/i.test(nk(s)) && !/^0\d/.test(nk(s));
// 積算距離の列を探す。下へ行くほど増える数字の並びで、行番号ではないもの
function kmCol(items, near) {
  const num = items.filter(i => isKm(i.s)).map(i => ({ ...i, v: parseFloat(nk(i.s)) })), G = [];
  for (const i of num.sort((a, b) => a.y - b.y)) { const g = G.find(g => Math.min(i.x1, g.x1) - Math.max(i.x0, g.x0) > -2 && (Math.abs(i.x1 - g.x1) < 8 || Math.abs(i.x0 - g.x0) < 8 || Math.abs((i.x0 + i.x1 - g.x0 - g.x1) / 2) < 5)); if (g) { g.L.push(i); g.x0 = Math.min(g.x0, i.x0); g.x1 = Math.max(g.x1, i.x1); } else G.push({ x0: i.x0, x1: i.x1, L: [i] }); }
  let best = null; for (const g of G) { const v = g.L.map(i => i.v), n = v.length; if (n < 2) continue; let up = 0, one = 0; for (let i = 1; i < n; i++) { if (v[i] >= v[i - 1]) up++; if (v[i] === v[i - 1] + 1) one++; } if (up < (n >= 5 ? Math.min((n - 1) * 0.9, n - 2) : (n - 1) * 0.9) || one > (n - 1) * 0.8 && v.every(Number.isInteger)) continue; const hit = near && near.x0 - 4 < g.x1 && near.x1 + 4 > g.x0; const sc = n * (1 + (v.at(-1) - v[0]) / 1000) * (hit ? 4 : 1); if (!best || sc > best.sc) best = { ...g, sc }; }
  return best;
}
function table(pg, prev) {
  const it = [...pg.items].sort((a, b) => a.y - b.y), hw = it.filter(i => i.s.length < 16 && KM.test(nk(i.s).replace(/\s/g, ''))), near = hw.find(w => it.some(j => j !== w && Math.abs(j.y - w.y) < w.h * 2.5 && (NAME.test(nk(j.s)) || /区間|進路|方向|ルート|道路/.test(nk(j.s))))) || (prev ? prev.near : hw[0]);
  const c = kmCol(near && hw.includes(near) ? it.filter(i => i.y > near.y) : it, near); if (!c) return null; const A = c.L, y0 = A[0].y, y1 = A.at(-1).y, head = near && hw.includes(near) && near.y < y0;
  // 列
  let X = null; const span = Math.max(y1 - y0, 10), vs = group(pg.V.map(v => [v[0], Math.max(v[1], y0), Math.min(v[2], y1)]).filter(v => v[2] > v[1]), 2).filter(g => g.len > span * 0.5).map(g => g.all.reduce((s, a) => s + a[0], 0) / g.all.length);
  const ruled = vs.length >= 4 && vs.some(x => x <= c.x0 + 4) && vs.some(x => x >= c.x1 - 4); if (ruled) X = vs; else if (!head && prev?.X) X = prev.X;
  if (!X) { // 罫線なし: 文字が縦に途切れている所を列の境目にする
    const body = it.filter(i => i.y > y0 - 2 && i.y < y1 + 2), cuts = [], xs = body.map(i => [i.x0, i.x1]).sort((a, b) => a[0] - b[0]), e = new Map(); const lo = Math.min(...xs.map(x => x[0])), hi = Math.max(...xs.map(x => x[1])); let s = null; for (let x = lo; x <= hi; x++) { const n = body.filter(i => i.x0 < x && i.x1 > x).length; if (n <= A.length * 0.04) s ??= x; else if (s != null) { if (x - s >= 2) cuts.push((s + x) / 2); s = null; } }
    X = [lo - 5, ...cuts, hi + 5]; }
  const col = i => { const m = Math.min(i.x0 + (i.x1 - i.x0) * 0.5, i.x0 + 6); const q = isKm(i.s) ? (i.x0 + i.x1) / 2 : m; let k = X.findIndex((x, j) => q >= x && q < (X[j + 1] ?? 1e9)); return k < 0 ? 0 : k; };
  // 行
  const cx = (c.x0 + c.x1) / 2, hs = group(pg.H.filter(h => h[1] < cx && h[2] > cx), 2).map(g => g.at), nh = Math.min(X[0], c.x0); let R; const cell = hs.length > A.length * 0.8;
  if (cell) R = a => { const k = hs.findIndex((h, j) => a.y >= h && a.y < (hs[j + 1] ?? 1e9)); return [hs[k] ?? -1e9, hs[k + 1] ?? 1e9]; }; else R = (a, i) => [i ? (A[i - 1].y + a.y) / 2 : a.y - Math.min(12, (A[1].y - a.y) / 2 + 1), A[i + 1] ? (A[i + 1].y + a.y) / 2 : a.y + Math.max(8, (a.y - A[A.length - 2].y) / 2)];
  const join = L => { L.sort((a, b) => Math.abs(a.y - b.y) > Math.min(a.h, b.h) * 0.5 ? a.y - b.y : a.x0 - b.x0); let o = ''; L.forEach((i, j) => { const p = L[j - 1]; o += (p && (Math.abs(p.y - i.y) > i.h * 0.5 ? /[\w)）]$/.test(o) && /^[\w(（]/.test(i.s) : i.x0 - p.x1 > i.h * 0.2) ? ' ' : '') + i.s; }); return o; };
  const cells = L => { const o = Array.from({ length: X.length }, () => []); for (const i of L) o[col(i)].push(i); return o.map(join); }, used = new Set(), rows = A.map((a, i) => { const [t, b] = R(a, i), L = it.filter(q => q.y >= t && q.y < b); L.forEach(q => used.add(q)); const r = cells(L); r[col(a)] = String(a.v); return r; });
  let hr = null, title = ''; if (head) { const [a, b] = cell ? R(near) : [near.y - near.h * 3, Math.min(y0 - 1, near.y + near.h * 3)]; let L = it.filter(q => q.y >= a && q.y <= b && !used.has(q)); if (!cell) { const w = L.filter(q => KM.test(nk(q.s)) || NAME.test(nk(q.s)) || /区間|進路|方向|ルート|道路|備考|情報/.test(nk(q.s))), t = Math.min(...w.map(q => q.y)); L = L.filter(q => q.y >= t - near.h * 0.6); } hr = cells(L); hr[col({ s: 'x', x0: c.x0, x1: c.x1 })] ||= '積算距離'; hr[X.findIndex((x, j) => cx >= x && cx < (X[j + 1] ?? 1e9))] = '積算距離'; const top = Math.min(...L.map(q => q.y)); title = join(it.filter(q => q.y < top && !L.includes(q)).slice(0, 12)); }
  return { X, near: head ? { x0: near.x0, x1: near.x1 } : prev?.near, hr, title, rows, k0: A[0].v, k1: A.at(-1).v, kc: X.findIndex((x, j) => cx >= x && cx < (X[j + 1] ?? 1e9)) };
}
// 見出しがない表は、中身から列の役割を決める
function guess(rows, kc) { const n = rows[0].length, h = Array(n).fill(''); h[kc] = '積算距離'; const avg = Array.from({ length: n }, (_, j) => rows.reduce((s, r) => s + nk(r[j]).replace(/[\d.\s]/g, '').length, 0) / rows.length); const dir = avg.findIndex((_, j) => rows.filter(r => /^[ 　]*(左|右|直)/.test(r[j])).length > rows.length * 0.5 && avg[j] < 5); if (dir >= 0) h[dir] = '進路'; const c = avg.map((v, j) => [v, j]).filter(([v, j]) => v > 1 && j !== kc && j !== dir).sort((a, b) => a[1] - b[1]); if (!c.length) return null; h[c[0][1]] = '通過点'; if (c.length > 1) h[c.slice(1).sort((a, b) => b[0] - a[0])[0][1]] = '備考'; return h; }
// 「地点名」「距離km 時刻」が交互に並ぶ一覧(印刷カードなど)
function list(pages) { const L = [], line = /^(\d{1,4}(?:\.\d+)?)\s*km(?:\s+(\d{1,2}:\d{2}))?$/i; let first = '', st = null; for (const pg of pages) { let buf = []; pg.items.forEach((i, k) => { const s = nk(i.s).trim(), m = s.match(line); if (m) { const nx = nk(pg.items[k + 1]?.s ?? ''), t = m[2] || (/^\d{1,2}:\d{2}$/.test(nx) ? nx : ''), name = buf.join('').replace(/^[①-⑳\d]?\s*[①-⑳]\s*/, '').trim(); buf = []; if (name) L.push({ km: +m[1], name, t }); } else if (!/^\d{1,2}:\d{2}$/.test(s) && !/^[①-⑳]$/.test(i.s)) { if (!first && !L.length) first = i.s; buf.push(i.s); } }); }
  if (L.length < 4) return null; if (!/BRM|\d{3}/i.test(nk(first)) || /^(PC|PHOTO|フォト|通過)/i.test(nk(first))) first = ''; const o = []; for (const c of [...L].sort((a, b) => a.km - b.km)) if (!o.some(x => Math.abs(x.km - c.km) < 0.05)) o.push(c); if (o[0].km < 0.05 && o[0].t) st = parseHM(o[0].t); if (o[0].name.startsWith(first) && o[0].name.length > first.length) o[0].name = o[0].name.slice(first.length); return { title: first, start: st, date: null, list: true, cues: o.map(c => ({ km: c.km, name: c.name, dir: '', road: '', info: '' })), total: o.at(-1).km }; }
// 照らし合わせ用に、PDFの文字だけを取り出す
export async function pdfText(buf) { const { P, Data } = await load(), d = await P.getDocument({ data: new Uint8Array(buf), BinaryDataFactory: Data, useWorkerFetch: false, useSystemFonts: true, verbosity: 0, cMapPacked: true, isEvalSupported: false }).promise; const o = []; for (let i = 1; i <= Math.min(d.numPages, 40); i++) o.push((await (await d.getPage(i)).getTextContent()).items.map(x => x.str).join('\n')); await d.loadingTask?.destroy?.(); const t = o.join('\n'); return t.replace(/\s/g, '').length > 30 ? t : ''; }
export async function readPdf(buf) {
  const { P, Data } = await load(); let d; try { d = await P.getDocument({ data: new Uint8Array(buf), BinaryDataFactory: Data, useWorkerFetch: false, useSystemFonts: true, verbosity: 0, cMapPacked: true, isEvalSupported: false }).promise; } catch (e) { throw new Error(e.name === 'PasswordException' ? 'パスワード付きのPDFは読めません。' : 'PDFとして読めませんでした。'); }
  const pages = []; for (let i = 1; i <= Math.min(d.numPages, 40); i++) pages.push(await page(P, await d.getPage(i))); await d.loadingTask?.destroy?.();
  if (!pages.some(p => p.items.length > 5)) throw new Error('文字の情報がないPDF（スキャンした画像など）です。');
  const li = list(pages); if (li) return { list: li, tables: [] };
  const T = []; let prev = null; for (const pg of pages) { const t = table(pg, prev); if (!t) continue; const g = T.at(-1); if (g && t.k0 >= g.k1 - 0.05 && t.X.length === g.X.length) { g.rows.push(...t.rows); g.k1 = t.k1; } else { if (!t.hr && prev?.hr && t.X.length === prev.X.length) t.hr = prev.hr; T.push(t); } prev = { ...t, hr: t.hr || prev?.hr, near: t.near || prev?.near }; }
  return { list: null, tables: T.filter(t => t.rows.length > 1).map(t => { let h = t.hr; if (!h || !h.some((x, j) => j !== t.kc && NAME.test(nk(x)))) h = guess(t.rows, t.kc) || h; return [[t.title], h || [], ...t.rows]; }) };
}
