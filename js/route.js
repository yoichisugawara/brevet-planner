// TCX、FIT、KML(KMZ)のルートを、GPXと同じ形 { name, pts: [[lat, lon, ele]], wpts, cues } にする
import { dist } from './core.js'; import { unzip } from './xlsx.js';
const T = (e, n) => [...e.getElementsByTagNameNS('*', n)], kid = (e, n) => [...e.children].find(c => c.localName === n), tx = (e, n) => { let x = e; for (const k of n.split('/')) { x = x && kid(x, k); } return x ? x.textContent.replace(/\s+/g, ' ').trim() : ''; }, num = s => { const v = parseFloat(s); return Number.isFinite(v) ? v : null; };
const xml = (s, n) => { const d = new DOMParser().parseFromString(s, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error(`${n}として読めないファイルです。`); return d; }, inW = (a, b) => a != null && b != null && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0);
const NOLINE = 'ルートの線が入っていません。', DIR = { left: '左折', right: '右折', straight: '直進' };
/** 曲がり角と地点。at = 線の上の距離(m)。なければ一番近い点 */
function marks(list, pts) {
  const D = [0]; for (let i = 1; i < pts.length; i++) D.push(D[i - 1] + dist(pts[i - 1], pts[i]) * 1000); let from = 0; const o = { wpts: [], cues: [] };
  for (const m of list) { let at = m.at; if (at == null && inW(m.lat, m.lon)) { let b = null; for (let i = from; i < pts.length; i++) { const d = dist(pts[i], [m.lat, m.lon]); if (!b || d < b.d - .005) b = { d, i }; if (b.d < .03 && d > .5) break; } if (b) { at = D[b.i]; from = b.i; } } if (at == null) continue;
    if (m.dir) o.cues.push({ m: at, name: m.name || m.dir, dir: m.dir, road: '', info: m.info || '' }); else if (m.name) { const p = inW(m.lat, m.lon) ? [m.lat, m.lon] : pts[Math.max(0, D.findIndex(d => d >= at))]; o.wpts.push({ lat: p[0], lon: p[1], name: m.name }); } }
  return o;
}
export function parseTCX(text) {
  const d = xml(text, 'TCX'), C = [...T(d, 'Course'), ...T(d, 'Activity')], out = [];
  for (const c of C) { const P = T(c, 'Trackpoint').map(p => ({ q: [num(tx(p, 'Position/LatitudeDegrees')), num(tx(p, 'Position/LongitudeDegrees')), num(tx(p, 'AltitudeMeters'))], t: tx(p, 'Time') })).filter(p => inW(p.q[0], p.q[1])), pts = P.map(p => p.q); if (pts.length < 2) continue;
    const L = T(c, 'CoursePoint').map(m => { const ty = tx(m, 'PointType').toLowerCase(), notes = tx(m, 'Notes'), nm = tx(m, 'Name'), full = nm && notes.startsWith(nm); /* 名前は10字までの規格なので、全文がNotesにあれば使う */ return { lat: num(tx(m, 'Position/LatitudeDegrees')), lon: num(tx(m, 'Position/LongitudeDegrees')), name: (full && nm.length >= 9 ? notes : nm || notes).slice(0, 80), info: full && nm.length >= 9 ? '' : notes.slice(0, 300), dir: DIR[ty] || '' }; });
    out.push({ name: tx(c, 'Name') || tx(c, 'Id'), pts, ...marks(L, pts) }); }
  if (!out.length) throw new Error(NOLINE); return out;
}
// FITの地点の種類 → 進路
const FD = { 6: '左折', 7: '右折', 8: '直進', 16: '斜め左', 17: '斜め右', 19: '斜め左', 20: '鋭角に左', 21: '斜め右', 22: '鋭角に右', 23: 'Uターン' };
export function parseFIT(buf) {
  const u = new Uint8Array(buf), v = new DataView(buf), n = u[0], bad = new Error('FITとして読めないファイルです。壊れているかもしれません。'); if (u.length < 14 || String.fromCharCode(...u.subarray(8, 12)) !== '.FIT') throw bad;
  const end = Math.min(u.length, n + v.getUint32(4, true)), L = {}, pts = [], cp = []; let i = n, name = '';
  const SZ = { 0: 1, 1: 1, 2: 1, 3: 2, 4: 2, 5: 4, 6: 4, 7: 1, 8: 4, 9: 8, 10: 1, 11: 2, 12: 4, 13: 1, 14: 8, 15: 8, 16: 8 };
  const val = (o, s, t, le) => { const k = t & 31; if (k === 7) { let e = o; while (e < o + s && u[e]) e++; return new TextDecoder().decode(u.subarray(o, e)).trim(); } if (s < (SZ[k] || 1)) return null; switch (k) { case 0: case 2: case 10: case 13: { const x = u[o]; return x === 255 ? null : x; } case 1: { const x = v.getInt8(o); return x === 127 ? null : x; } case 3: { const x = v.getInt16(o, le); return x === 0x7fff ? null : x; } case 4: case 11: { const x = v.getUint16(o, le); return x === 0xffff ? null : x; } case 5: { const x = v.getInt32(o, le); return x === 0x7fffffff ? null : x; } case 6: case 12: { const x = v.getUint32(o, le); return x === 0xffffffff ? null : x; } case 8: return v.getFloat32(o, le); case 9: return v.getFloat64(o, le); default: return null; } };
  try {
    while (i < end) { const h = u[i++];
      if (!(h & 0x80) && h & 0x40) { const le = !u[i + 1], g = v.getUint16(i + 2, le), c = u[i + 4]; i += 5; const F = []; for (let k = 0; k < c; k++, i += 3) F.push([u[i], u[i + 1], u[i + 2]]); let dev = 0; if (h & 0x20) { const m = u[i++]; for (let k = 0; k < m; k++, i += 3) dev += u[i + 1]; } L[h & 15] = { g, F, dev, le }; continue; }
      const d = L[h & 0x80 ? h >> 5 & 3 : h & 15]; if (!d) throw bad; const R = {}, use = [20, 31, 32].includes(d.g); for (const [f, s, t] of d.F) { if (use) R[f] = val(i, s, t, d.le); i += s; } i += d.dev; if (i > end) throw bad; if (!use) continue;
      const deg = x => x == null ? null : x * 180 / 2 ** 31;
      if (d.g === 20) { const a = deg(R[0]), b = deg(R[1]), e = R[78] ?? R[2]; if (inW(a, b)) pts.push([a, b, e != null ? e / 5 - 500 : null]); } else if (d.g === 31) name ||= R[5] || ''; else cp.push({ lat: deg(R[2]), lon: deg(R[3]), at: R[4] != null ? R[4] / 100 : null, name: String(R[6] || '').slice(0, 80), dir: FD[R[5]] || '' }); }
  } catch (e) { if (pts.length < 2) throw bad; }
  if (pts.length < 2) throw new Error(NOLINE); return [{ name, pts, ...marks(cp.sort((a, b) => (a.at ?? 0) - (b.at ?? 0)), pts) }];
}
export function parseKML(text) {
  const d = xml(text, 'KML'), out = [], wpts = [], co = s => { const [b, a, e] = s.trim().split(','); return [num(a), num(b), num(e)]; }, title = T(d, 'Document').concat(T(d, 'Folder')).map(e => tx(e, 'name')).find(Boolean) || '';
  for (const p of T(d, 'Placemark')) { const nm = tx(p, 'name'); let Q = []; for (const l of T(p, 'LineString')) { const q = (tx(l, 'coordinates') || '').split(/\s+/).filter(Boolean).map(co).filter(c => inW(c[0], c[1])); if (q.length > 1) Q.push(q); }
    for (const t of T(p, 'Track')) { const q = T(t, 'coord').map(c => { const [b, a, e] = c.textContent.trim().split(/\s+/).map(num); return [a, b, e]; }).filter(c => inW(c[0], c[1])); if (q.length > 1) Q.push(q); }
    for (const q of Q) { if (q.every(c => !c[2])) q.forEach(c => { c[2] = null; }); if (!/からの往復$/.test(nm)) out.push({ name: nm, pts: q }); } if (!Q.length) for (const t of T(p, 'Point')) { const c = co(tx(t, 'coordinates')); if (inW(c[0], c[1]) && nm) wpts.push({ lat: c[0], lon: c[1], name: nm.slice(0, 80) }); } }
  if (!out.length) throw new Error(T(d, 'NetworkLink').length ? 'このKMLには、線ではなくリンクだけが入っています。マイマップなら「KMLにエクスポート」で「ネットワークリンクで最新の状態に保つ」を外してください。' : NOLINE);
  // 1つの線が細かく分かれているときは、並んでいる順につなぐ
  const L = []; for (const t of out) { const l = L.at(-1); if (l && dist(l.pts.at(-1), t.pts[0]) < .05) l.pts.push(...t.pts.slice(1)); else L.push({ name: t.name, pts: t.pts, wpts: [], cues: [] }); } L[0].wpts = wpts; if (title) { if (L.length === 1) L[0].name = title; } return L;
}
/** 中身を見て形式を決める。ルートの形式でなければ null */
export async function readRoute(buf) {
  const u = new Uint8Array(buf); if (u.length > 12 && String.fromCharCode(...u.subarray(8, 12)) === '.FIT') return parseFIT(buf);
  if (u[0] === 0x50 && u[1] === 0x4b) { const z = await unzip(buf, /\.kml$/i), k = Object.keys(z).sort((a, b) => /doc\.kml$/i.test(b) - /doc\.kml$/i.test(a))[0]; return k ? parseKML(await z[k]()) : null; }
  const t = new TextDecoder().decode(u); if (/<([\w-]+:)?TrainingCenterDatabase/i.test(t.slice(0, 3000))) return parseTCX(t); if (/<([\w-]+:)?kml[\s>]/i.test(t.slice(0, 3000))) return parseKML(t); return null;
}
