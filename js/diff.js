// 2つの計画(前と後)で、ルートの線、チェックポイント、進路の案内がどこで変わったかを調べる
import { Track, dist, isControl } from './core.js';
const nk = s => String(s ?? '').normalize('NFKC').replace(/\s+/g, '').replace(/〜/g, '~');
// 線を30mごとの点にして、約200m四方の箱に分けておく
function grid(trk) { const G = new Map(), K = (a, b) => a * 1e6 + b, c = Math.cos(trk.pts[0][0] * Math.PI / 180) || 1, cell = q => [Math.floor(q[0] / .002), Math.floor(q[1] * c / .002)]; const P = trk.pts; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], n = Math.max(1, Math.ceil(dist(a, b) / .03)), dy = b[0] - a[0], dx = (b[1] - a[1]) * c, L = Math.hypot(dx, dy) || 1; for (let k = 0; k <= n; k++) { const q = [a[0] + dy * k / n, a[1] + (b[1] - a[1]) * k / n], [x, y] = cell(q), id = K(x, y); if (!G.has(id)) G.set(id, []); G.get(id).push([q[0], q[1], dx / L, dy / L]); } }
  /** 同じ向きに走る線までの距離(km)。近くになければ Infinity */
  return (q, hx, hy) => { const [x, y] = cell(q); let m = Infinity; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const r of G.get(K(x + i, y + j)) || []) if (r[2] * hx + r[3] * hy > -.35) { const d = dist(q, r); if (d < m) m = d; } return m; }; }
/** b の線のうち、a から60m以上離れる区間 [{ a, b, max }] (bの距離) */
function away(A, B, tol = .06) { const near = grid(A), T = B.total, n = Math.max(20, Math.min(12000, Math.ceil(T / .05))), o = [], c = Math.cos(B.pts[0][0] * Math.PI / 180) || 1; for (let i = 0; i <= n; i++) { const k = T * i / n, q = B.at(k), e = B.at(Math.min(T, k + .03)), s = B.at(Math.max(0, k - .03)), x = (e[1] - s[1]) * c, y = e[0] - s[0], L = Math.hypot(x, y) || 1, d = near(q, x / L, y / L), l = o.at(-1); if (d <= tol) continue; if (l && k - l.b < .4) { l.b = k; l.max = Math.max(l.max, d); } else o.push({ a: k, b: k, max: d }); } return o.filter(r => r.b - r.a >= .15 || r.max > .15); }
/** ルートの線の違い。[{ now: [a, b] | null, was: [a, b] | null }] */
export function trackDiff(A, B) {
  const N = away(A, B), W = away(B, A), used = new Set(), o = N.map(n => { const s = B.at(n.a), e = B.at(n.b), w = W.find(w => !used.has(w) && (dist(A.at(w.a), s) < .6 || dist(A.at(w.b), e) < .6)); if (w) used.add(w); return { now: [n.a, n.b], was: w ? [w.a, w.b] : null }; });
  for (const w of W) if (!used.has(w)) o.push({ now: null, was: [w.a, w.b] }); return o.sort((x, y) => (x.now || x.was)[0] - (y.now || y.was)[0]);
}
/** 進路の案内の違い。{ add, del, chg: [{ a, b, f }], shift: [{ n, from, to, d }] }。距離だけが同じだけずれた行は shift にまとめる */
export function cueDiff(a, b) {
  const key = c => nk(c.name) + '|' + nk(c.dir) + '|' + nk(c.road), A = a.map(key), B = b.map(key); let s = 0, e = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++; while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const n = Math.min(3000, A.length - s - e), m = Math.min(3000, B.length - s - e), w = m + 1, S = new Int32Array((n + 1) * w), sc = (i, j) => { const x = a[s + i], y = b[s + j]; if (A[s + i] === B[s + j]) return 10; const nm = nk(x.name) === nk(y.name), d = Math.abs(x.km - y.km); return nm && nk(x.name).length > 2 ? 6 : d < .35 && (nm || nk(x.dir) === nk(y.dir)) ? 4 : d < .05 ? 3 : -1; };
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) { const c = sc(i, j); S[i * w + j] = Math.max(S[(i + 1) * w + j], S[i * w + j + 1], c > 0 ? c + S[(i + 1) * w + j + 1] : 0); }
  const pair = []; for (let i = 0; i < s; i++) pair.push([i, i]); let i = 0, j = 0; const add = [], del = []; while (i < n && j < m) { const c = sc(i, j); if (c > 0 && S[i * w + j] === c + S[(i + 1) * w + j + 1]) pair.push([s + i++, s + j++]); else if (S[(i + 1) * w + j] >= S[i * w + j + 1]) del.push(a[s + i++]); else add.push(b[s + j++]); } while (i < n) del.push(a[s + i++]); while (j < m) add.push(b[s + j++]); for (let k = e; k > 0; k--) pair.push([A.length - k, B.length - k]);
  const chg = [], shift = []; for (const [x, y] of pair) { const p = a[x], q = b[y], f = ['name', 'dir', 'road', 'info'].filter(k => nk(p[k]) !== nk(q[k])), d = Math.round((q.km - p.km) * 10) / 10; if (f.length) { chg.push({ a: p, b: q, f, d }); continue; } if (Math.abs(d) < .05) continue; const l = shift.at(-1); if (l && l.d === d) { l.n++; l.to = q.km; } else shift.push({ n: 1, from: q.km, to: q.km, d, b: q }); }
  return { add, del, chg, shift };
}
const nm = q => q.nm || q.name;
/** チェックポイントの違い。制限時刻は、出発時刻を変えた分を除いて比べる */
export function ctlDiff(a, b) {
  const P = a.points.filter(q => isControl(q.type)), Q = b.points.filter(q => isControl(q.type)), used = new Set(), o = [], ds = b.start - a.start;
  for (const q of Q) { const p = P.find(p => !used.has(p) && p.id === q.id) || P.find(p => !used.has(p) && p.type === q.type && (['スタート', 'ゴール'].includes(q.type) || nk(nm(p)) === nk(nm(q)) && Math.abs(p.km - q.km) < 5)); if (!p) { o.push({ q, km: q.km, t: 'add' }); continue; } used.add(p); const f = []; if (Math.abs(p.km - q.km) >= .05) f.push('km'); if (nk(nm(p)) !== nk(nm(q))) f.push('name'); if (p.type !== q.type) f.push('type'); if (q.type !== 'スタート' && (p.lim == null) !== (q.lim == null) || p.lim != null && q.lim != null && q.type !== 'スタート' && Math.round(q.lim - p.lim - ds)) f.push('lim'); o.push({ p, q, km: q.km, t: f.length ? 'chg' : 'same', f }); }
  for (const p of P) if (!used.has(p)) o.push({ p, km: p.km, t: 'del' }); return o.sort((x, y) => x.km - y.km);
}
export function planDiff(a, b) {
  const A = new Track(a.track, a.total), B = new Track(b.track, b.total), same = a.track === b.track || a.track.length === b.track.length && a.track.every((q, i) => q[0] === b.track[i][0] && q[1] === b.track[i][1]);
  const d = { A, B, track: same ? [] : trackDiff(A, B), raw: [A.raw, B.raw], total: [a.total, b.total], cue: cueDiff(a.cues, b.cues), ctl: ctlDiff(a, b), start: [a.start, b.start], date: [a.date, b.date], name: [a.name, b.name] };
  d.dist = Math.abs(a.total - b.total) >= .05; d.cues = d.cue.add.length + d.cue.del.length + d.cue.chg.length + d.cue.shift.length; d.ctls = d.ctl.filter(x => x.t !== 'same').length; d.org = !!(d.dist || d.track.length || d.cues || d.ctls); d.any = d.org || a.start !== b.start || (a.date || '') !== (b.date || '') || a.name !== b.name; return d;
}
