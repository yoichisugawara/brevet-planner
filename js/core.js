import { limOf } from './cue.js';
// 計算の中心。画面や通信には依存しない。時刻はすべて「出発日の0:00からの分」、距離は主催者距離のkm。
export const R = 6371.0088;
const rad = d => d * Math.PI / 180;
export function dist(a, b) {
  const p = rad(b[0] - a[0]), l = rad(b[1] - a[1]);
  const h = Math.sin(p / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(l / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const uid = () => Math.random().toString(36).slice(2, 10);

// ---------- 種別
export const TYPES = ['スタート', 'レシート', 'フォト', '有人', 'クイズ', 'ゴール', '休憩', '仮眠', '食事', '補給', 'コンビニ', 'トイレ', '寄り道', '離脱', '景色', '駅', '道の駅', '店', 'その他'];
export const isControl = t => ['スタート', 'レシート', 'フォト', '有人', 'クイズ', 'ゴール'].includes(t);

// ---------- GPX
export function parseGPX(text, DP = globalThis.DOMParser) {
  const doc = new DP().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('GPXとして読めないファイルです。');
  const get = tag => [...doc.getElementsByTagName(tag)].map(e => {
    const c = n => { const x = [...e.childNodes].find(k => k.localName === n); return x ? x.textContent.trim() : ''; };
    const el = parseFloat(c('ele'));
    return { lat: +e.getAttribute('lat'), lon: +e.getAttribute('lon'), ele: Number.isFinite(el) ? el : null, name: c('name') };
  }).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  let pts = get('trkpt'); if (pts.length < 2) pts = get('rtept');
  const nm = [...doc.getElementsByTagName('trk'), ...doc.getElementsByTagName('metadata')].map(e => [...e.childNodes].find(k => k.localName === 'name')).find(Boolean);
  return { name: nm ? nm.textContent.trim() : '', pts: pts.map(p => [p.lat, p.lon, p.ele]), wpts: get('wpt') };
}
/** 複数のGPXを、端どうしが近くなる順番でつなぐ */
export function joinTracks(list) {
  const L = list.filter(t => t.pts.length > 1);
  if (L.length < 2) return L;
  const natural = [...L].sort((a, b) => (a.file || a.name).localeCompare(b.file || b.name, 'ja', { numeric: true }));
  const gap = o => o.slice(1).reduce((s, t, i) => s + dist(o[i].pts.at(-1), t.pts[0]), 0);
  if (L.length > 6) return natural;
  let best = natural, bg = gap(natural);
  const perm = (a, r) => { if (!r.length) { const g = gap(a); if (g < bg - 0.3) { bg = g; best = a; } } else r.forEach((x, i) => perm([...a, x], [...r.slice(0, i), ...r.slice(i + 1)])); };
  perm([], natural);
  return best;
}
/** 誤差 tol m 以内で点を間引く(標高の山谷は残す) */
export function simplify(pts, tol = 6) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]], k = Math.cos(rad(pts[0][0])) * 111320;
  while (st.length) {
    const [a, b] = st.pop(); let m = 0, mi = -1;
    const ax = pts[a][1] * k, ay = pts[a][0] * 111320, dx = pts[b][1] * k - ax, dy = pts[b][0] * 111320 - ay, L2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][1] * k - ax, py = pts[i][0] * 111320 - ay;
      const t = L2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / L2)) : 0;
      let d = Math.hypot(px - t * dx, py - t * dy);
      if (pts[i][2] != null && pts[a][2] != null && pts[b][2] != null) d = Math.max(d, Math.abs(pts[i][2] - (pts[a][2] + (pts[b][2] - pts[a][2]) * (i - a) / (b - a))) * 0.8);
      if (d > m) { m = d; mi = i; }
    }
    if (m > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** 距離で引けるルート。total を渡すと主催者距離に合わせて伸縮する */
export class Track {
  constructor(pts, total) {
    this.pts = pts; const D = new Float64Array(pts.length);
    for (let i = 1; i < pts.length; i++) D[i] = D[i - 1] + dist(pts[i - 1], pts[i]);
    this.raw = D[D.length - 1] || 0; this.total = total || this.raw;
    const k = this.raw ? this.total / this.raw : 1; this.k = k;
    for (let i = 0; i < D.length; i++) D[i] *= k;
    this.D = D; this.hasEle = pts.some(p => p[2] != null);
  }
  idx(km) { const D = this.D; let a = 0, b = D.length - 1; while (a < b - 1) { const m = (a + b) >> 1; if (D[m] <= km) a = m; else b = m; } return a; }
  at(km) {
    km = Math.max(0, Math.min(this.total, km)); const i = this.idx(km), p = this.pts[i], q = this.pts[i + 1] || p, L = (this.D[i + 1] ?? this.D[i]) - this.D[i], t = L > 0 ? (km - this.D[i]) / L : 0;
    const e = p[2] != null && q[2] != null ? p[2] + (q[2] - p[2]) * t : (p[2] ?? q[2]);
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, e];
  }
  slice(a, b) { const o = [this.at(a)]; for (let i = this.idx(a) + 1; i < this.pts.length && this.D[i] < b; i++) if (this.D[i] > a) o.push(this.pts[i]); o.push(this.at(b)); return o; }
  bearing(km, span = 5) {
    const a = this.at(Math.max(0, Math.min(km, this.total - span))), b = this.at(Math.min(this.total, Math.max(km, 0) + span));
    return (Math.atan2((b[1] - a[1]) * Math.cos(rad(a[0])), b[0] - a[0]) * 180 / Math.PI + 360) % 360;
  }
  /** 点に近いルート上の位置。往復で重なるときのため候補をすべて返す */
  nearest(lat, lon, near) {
    const k = Math.cos(rad(lat)) * 111.32, c = []; let best = null, prev = Infinity, rising = true;
    for (let i = 0; i < this.pts.length - 1; i++) {
      const p = this.pts[i], q = this.pts[i + 1], ax = (p[1] - lon) * k, ay = (p[0] - lat) * 111.32, dx = (q[1] - p[1]) * k, dy = (q[0] - p[0]) * 111.32, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy), km = this.D[i] + (this.D[i + 1] - this.D[i]) * t;
      const cand = { km, d };
      const last = c[c.length - 1];
      if (last && km - last.km < 2) { if (d < last.d) c[c.length - 1] = cand; } else c.push(cand);
      if (!best || d < best.d) best = cand;
    }
    if (!best) return null;
    const ok = c.filter(x => x.d <= best.d + 0.06);
    if (near != null && ok.length > 1) best = ok.reduce((a, b) => Math.abs(b.km - near) < Math.abs(a.km - near) ? b : a);
    return { ...best, all: ok };
  }
  climb(a = 0, b = this.total) { let up = 0, ref = null; for (let km = a; km <= b; km += 0.1) { const e = this.at(km)[2]; if (e == null) continue; if (ref == null) ref = e; if (e > ref + 3) { up += e - ref; ref = e; } else if (e < ref - 3) ref = e; } return up; }
}

// ---------- 主催者の制限時刻(ACP/BRM)
const CL = [[600, 15], [1000, 11.428], [1200, 13.333]], OP = [[200, 34], [400, 32], [600, 30], [1000, 28], [1200, 26]];
const walk = (km, T) => { let h = 0, a = 0; for (const [b, v] of T) { if (km <= a) break; h += (Math.min(km, b) - a) / v; a = b; } if (km > a) h += (km - a) / T.at(-1)[1]; return h; };
export const BRM_TOTAL = { 200: 13.5, 300: 20, 400: 27, 600: 40, 1000: 75, 1200: 90 };
export function nominal(total) { return [200, 300, 400, 600, 1000, 1200].filter(n => total >= n * 0.985).at(-1) || null; }
/** 閉鎖までの分。60km以内は20km/h+1時間 */
export function closeMin(km) { const d = Math.round(km); return Math.round((d <= 60 ? d / 20 + 1 : walk(d, CL)) * 60); }
export function openMin(km) { return Math.round(walk(Math.round(km), OP) * 60); }
export function goalLimit(total) { const n = nominal(total); return n && total < n * 1.25 ? Math.round(BRM_TOTAL[n] * 60) : closeMin(total); }

// ---------- 計画
export function newPlan(name = '新しい計画') {
  return { v: 1, id: uid(), name, date: null, start: 360, startFixed: false, ref: 15, total: 0, track: [], points: [], segs: [], cues: [], trains: [], detours: [], ride: null, weather: null, updated: Date.now() };
}
export const sortPts = p => p.points.sort((a, b) => a.km - b.km || (a.type === 'スタート' ? -1 : b.type === 'スタート' ? 1 : a.type === 'ゴール' ? 1 : b.type === 'ゴール' ? -1 : 0));
/** 区間 segs は {to, v}。必ず 0 から total までを覆うように整える */
export function normSegs(p) {
  let s = (p.segs || []).filter(x => x.to > 0.05 && x.v > 0).sort((a, b) => a.to - b.to);
  if (!s.length) s = [{ to: p.total, v: p.ref }];
  s = s.filter((x, i) => x.to < p.total - 0.05 || i === s.length - 1); s = s.filter((x, i) => i === 0 || x.to - s[i - 1].to > 0.05);
  s[s.length - 1].to = p.total; p.segs = s; return s;
}
export function segsFromControls(p, v = p.ref) { p.segs = p.points.filter(x => x.type !== 'スタート' && isControl(x.type)).map(x => ({ to: x.km, v })); normSegs(p); }
export const speedAt = (p, km) => (p.segs.find(s => km < s.to - 1e-6) || p.segs.at(-1)).v;
export function splitSeg(p, km) { const i = p.segs.findIndex(s => km < s.to - 0.05); if (i < 0) return; const a = i ? p.segs[i - 1].to : 0; if (km - a < 0.05) return; p.segs.splice(i, 0, { to: km, v: p.segs[i].v }); }
/** a→b の走行時間(分) */
export function rideMin(p, a, b, factor = 1) { let t = 0, x = 0; for (const s of p.segs) { const lo = Math.max(a, x), hi = Math.min(b, s.to); if (hi > lo) t += (hi - lo) / (s.v * factor) * 60; x = s.to; } return t; }
const extraMin = (p, q, f = 1) => (q.extra || 0) / (speedAt(p, q.km) * f) * 60;
/** その距離の制限時刻(仮想クローズ)。正規の距離で決まり、寄り道では動かない */
export const closeAt = (p, km) => p.start + Math.min(closeMin(km), goalLimit(p.total));
/** 地点の休む時間。離脱ポイントは、立ち寄り先の合計 */
export const restOf = q => q.stops ? q.stops.reduce((s, x) => s + (x.rest || 0), 0) : q.rest || 0;

// ---------- チェックでの停車。店で休めるPCと、写真や手続きだけで出る所を分ける
export const CONV = /セブン|ファミリーマート|ファミマ|ローソン|ミニストップ|デイリー|セイコーマート|ポプラ|ニューデイズ|NewDays|コンビニ|7\s*-?\s*(Eleven|11)|Seven\s*-?\s*Eleven|Family\s*Mart|LAWSON|MINI\s*STOP/i;
/** 種類ごとの停車時間の初期値(分)。conv=コンビニのPC、photo=写真やクイズ、other=有人チェックや、コンビニ以外のPC */
export const STOPD = { conv: 10, photo: 3, other: 5 };
export const stopKind = (q, p) => q.type === 'フォト' || q.type === 'クイズ' ? 'photo' : q.type === '有人' ? 'other' : q.type !== 'レシート' ? '' : CONV.test(String(q.name).normalize('NFKC')) || /^(PC|CP|通過|チェック)[\s\d-]*$/i.test(String(q.name).normalize('NFKC')) && p?.cues?.some(c => Math.abs(c.km - q.km) < .05 && CONV.test(c.info || '')) ? 'conv' : 'other';
/** そこで休むか。写真や手続きだけの所は、10分以上にしたときだけ休憩とみなす */
export const isBreak = (q, p) => { const k = stopKind(q, p); return !isControl(q.type) ? restOf(q) > 0 : k === 'conv' ? !q.av : !!k && (q.rest || 0) >= 10; };
/** 停車時間の初期値を入れる。q.ra=初期値のまま。all なら、まだ0分のチェックにも入れる。手で入れた時間は変えない。q.av=混雑を避けて代わりに休む店 */
export function fillStops(p, all = false) {
  for (const q of p.points) if (q.av && !p.points.some(x => x.id === q.av.id)) { delete q.av; if (p.stp) q.ra = 1; else q.rest = STOPD.conv; } // 代わりに休む店を消したら、PCで休む形に戻す
  if (!p.stp) return; for (const q of p.points) { const k = stopKind(q, p); if (!k) { if (q.ra) { q.rest = 0; delete q.ra; } continue; } if (all && !q.rest && !q.av) q.ra = 1; if (q.ra) q.rest = p.stp[q.av ? 'other' : k]; }
}
/** PCではレシートだけにして、近くの店 x(計画の地点)で休む */
export function avoidPC(p, q, x, add) { unavoid(p, q); const t = q.rest || (p.stp || STOPD).conv; if (!p.points.includes(x)) p.points.push(x); q.av = { id: x.id, ...(add ? { add: 1 } : { was: x.rest || 0 }) }; x.rest = Math.max(x.rest || 0, t); q.rest = (p.stp || STOPD).other; if (p.stp) q.ra = 1; else delete q.ra; sortPts(p); }
/** PCで休む形に戻す。そのために足した店は消す */
export function unavoid(p, q) { const a = q.av; if (!a) return; const x = p.points.find(y => y.id === a.id); delete q.av; q.rest = x?.rest || (p.stp || STOPD).conv; if (p.stp && q.rest === p.stp.conv) q.ra = 1; else delete q.ra; if (x) { if (a.add) p.points = p.points.filter(y => y !== x); else x.rest = a.was || 0; } }

/**
 * 通過予定。ride があれば実績と遅れを反映する。
 * 返り値の各行: arr 到着, dep 出発, lim 制限, left 制限までの余裕, vlim 仮想クローズを含む制限(ref なら参考), sav 貯金(vlim までの余裕),
 * km 正規の距離, act 寄り道込みで実際に走る距離(サイコンの表示)
 * savd は発つときの貯金
 * 離脱ポイントの行には outs [{s, arr, dep, act}] と back {t, act, sav} が付く。arr は離れる時刻、dep は戻る時刻
 */
export function compute(p, opt = {}) {
  const useRide = opt.ride && p.ride, f = opt.factor || 1, cut = opt.cutRest || {}, rows = [];
  let t = p.start, km = 0, add = 0;
  const act = useRide ? p.ride.log || {} : {}, delays = useRide ? [...(p.ride.delays || [])] : [];
  const lastKm = useRide ? Math.max(-1, ...p.points.filter(q => act[q.id]).map(q => q.km)) : -1;
  for (const q of p.points) {
    const ff = q.km > lastKm ? f : 1;
    let arr = t + rideMin(p, km, q.km, ff);
    for (const d of delays) if (d.km >= km && d.km < q.km + 1e-6 && !d._ && !(act[q.id])) { arr += d.min; }
    const a = act[q.id]; if (a && a.arr != null) arr = a.arr;
    const rest0 = restOf(q), rest = cut[q.id] != null ? cut[q.id] : rest0, ex = extraMin(p, q, ff);
    let dep = arr + rest + ex; if (a && a.dep != null) dep = a.dep;
    const lim = q.lim ?? null;
    const vlim = lim ?? (q.type === 'スタート' ? null : q.type === 'ゴール' ? p.start + goalLimit(p.total) : closeAt(p, q.km)), sv = m => vlim == null ? null : vlim - Math.round(m);
    const r = { q, km: q.km, act: q.km + add, arr, dep, rest, ex, lim, left: lim == null ? null : lim - Math.round(arr), vlim, ref: lim == null, sav: sv(arr), savd: sv(dep), done: !!(a && a.arr != null) };
    add += q.extra || 0;
    if (q.stops) { const v = speedAt(p, q.km) * ff, k = rest0 ? rest / rest0 : 0; let m = arr, d = r.act; r.outs = q.stops.map((s, i) => { m += q.legs[i] / v * 60; d += q.legs[i]; const o = { s, arr: m, act: d, rest: (s.rest || 0) * k, sav: sv(m) }; m += o.rest; o.dep = m; return o; }); r.back = { t: dep, act: q.km + add, sav: sv(dep) }; }
    rows.push(r); t = dep; km = q.km;
  }
  return rows;
}
export function timeAt(p, rows, km) { let r = null; for (const x of rows) if (x.km <= km + 1e-6) r = x; return r ? r.dep + rideMin(p, r.km, km) : p.start + rideMin(p, 0, km); }
/** 正規の距離 km の地点に着く時刻。その地点での休憩は含めない */
export function arrAt(p, rows, km) { let r = null; for (const x of rows) { if (Math.abs(x.km - km) < 1e-6) return x.arr; if (x.km < km) r = x; } return r ? r.dep + rideMin(p, r.km, km) : p.start; }
/** 正規の距離 km が、寄り道込みで何kmになるか(サイコンの表示)。incl なら、そこが離脱ポイントのとき戻ったあとの距離 */
export const actAt = (p, km, incl = false) => km + p.points.reduce((s, q) => s + (q.extra && (q.km < km - 1e-6 || incl && q.km <= km + 1e-6) ? q.extra : 0), 0);
export const extraTotal = p => p.points.reduce((s, q) => s + (q.extra || 0), 0);

/** 走行中の助言。margin 分の余裕を次以降の全制限で確保するための速度倍率と休憩の削り方 */
export function advise(p, margin = 30) {
  const base = compute(p, { ride: true }), next = base.filter(r => !r.done && r.lim != null);
  if (!next.length) return null;
  const minLeft = o => Math.min(...compute(p, { ride: true, ...o }).filter(r => !r.done && r.lim != null).map(r => r.left));
  const now = minLeft({}); let f = 1;
  if (now < margin) { let lo = 1, hi = 3; if (minLeft({ factor: hi }) < margin) f = null; else { for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; minLeft({ factor: m }) >= margin ? hi = m : lo = m; } f = hi; } }
  else { let lo = 0.3, hi = 1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; minLeft({ factor: m }) >= margin ? hi = m : lo = m; } f = hi; }
  const nx = next[0], prev = base.filter(r => r.done).at(-1), rests = base.filter(r => (!r.done || r === prev) && r.km < nx.km && r.rest > 0 && !(p.ride?.log?.[r.q.id] || {}).dep);
  return { now, factor: f, next: nx, rests, margin };
}
/** 計画の段階で借金になる所。v=借金をなくすのに要る平均時速(休憩を除く)、f=今の速度の何倍か、cuts=代わりに減らす休憩 [{q, from, to}](減らしても足りなければ null) */
export function debts(p) {
  const bad = L => L.filter(r => r.q.type !== 'スタート' && (isControl(r.q.type) || r.rest) && r.q.limWarn == null && (r.sav < 0 || r.q.type !== 'ゴール' && r.savd < 0)), rows = compute(p), L = bad(rows); if (!L.length) return null;
  let f = null; if (!bad(compute(p, { factor: 4 })).length) { let lo = 1, hi = 4; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; bad(compute(p, { factor: m })).length ? lo = m : hi = m; } f = hi; }
  const cut = {}, w = r => Math.round(r.rest), low = () => 5; let cuts = null;
  for (let n = 0; n < 200; n++) {
    const R = compute(p, { cutRest: cut }), d = bad(R)[0]; if (!d) { cuts = Object.entries(cut).map(([id, to]) => { const r = rows.find(r => r.q.id === id); return { q: r.q, from: w(r), to }; }); break; }
    const need = Math.ceil(-(d.sav < 0 ? d.sav : d.savd)), C = R.filter(r => r.q.type !== '仮眠' && !r.q.stops && isBreak(r.q, p) && (r.km < d.km || r === d && d.sav >= 0) && w(r) > low(r)).sort((a, b) => w(b) - w(a)); if (!C.length) break;
    const x = C[0], next = C[1] ? w(C[1]) : low(x); cut[x.q.id] = Math.max(low(x), w(x) - need, Math.min(next, w(x) - 1)); // 長い休憩から順に削る
  }
  const km = Math.max(...L.map(r => r.km)), worst = L.reduce((a, r) => Math.min(r.sav, r.q.type === 'ゴール' ? r.sav : r.savd) < Math.min(a.sav, a.q.type === 'ゴール' ? a.sav : a.savd) ? r : a); let a = 0, t = 0; for (const s of p.segs) { t += (s.to - a) / s.v; a = s.to; }
  return { rows: L, first: L[0], worst, km, f, now: p.total / t, v: f && p.total / t * f, cuts };
}
/** r を発ってから、次の制限地点に間に合う、いちばん遅い平均時速。途中の休憩と寄り道も数える */
export function needNext(p, rows, r) { const i = rows.indexOf(r), nx = rows.slice(i + 1).find(x => x.vlim != null && isControl(x.q.type)); if (!nx) return null; let t = nx.vlim - r.dep, d = nx.km - r.km; for (const x of rows.slice(i + 1, rows.indexOf(nx))) { t -= x.rest; d += x.q.extra || 0; } return { r: nx, km: d, v: t > 0 ? d / t * 60 : null }; }
/** 次の制限地点に margin 分残して着くための平均時速 */
export function speedToNext(p, margin = 30, nowMin = null, nowKm = null) {
  const rows = compute(p, { ride: true }), nx = rows.find(r => !r.done && r.lim != null); if (!nx) return null;
  const pv = rows.filter(r => r.done).at(-1); const km0 = nowKm ?? (pv ? pv.km : 0), t0 = nowMin ?? (pv ? pv.dep : p.start);
  const rest = rows.filter(r => r.km > km0 + 1e-6 && r.km < nx.km).reduce((s, r) => s + r.rest, 0), ex = rows.filter(r => r.km > km0 + 1e-6 && r.km < nx.km).reduce((s, r) => s + (r.q.extra || 0), 0);
  const av = nx.lim - margin - t0 - rest; if (av <= 0) return { next: nx, v: null };
  return { next: nx, v: (nx.km - km0 + ex) / av * 60, plan: (nx.km - km0) / rideMin(p, km0, nx.km) * 60, margin };
}

// ---------- 上り下りからの速度提案
/** 同じ出力で走ったときの速度(m/s)。総重量85kg、舗装路 */
function vAt(P, g, wind = 0) { let lo = 0.8, hi = 25; const m = 85 * 9.81; for (let i = 0; i < 40; i++) { const v = (lo + hi) / 2, rel = v + wind; const need = (m * (g + 0.006) + 0.5 * 1.2 * 0.36 * rel * Math.abs(rel)) * v; need < P ? lo = v : hi = v; } return Math.min(lo, 12.5); }
/** 今の走行時間の合計を変えずに、区間ごとの速度を上り下りに合わせて配り直す */
export function suggestSpeeds(p, trk, windAt = null) {
  if (!trk.hasEle) return null;
  const step = 0.2, n = Math.max(1, Math.round(p.total / step)), ele = [];
  for (let i = 0; i <= n; i++) ele.push(trk.at(i * p.total / n)[2] ?? 0);
  const sm = ele.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - 2); j <= Math.min(n, i + 2); j++) { s += ele[j]; c++; } return s / c; });
  const d = p.total / n, G = []; for (let i = 0; i < n; i++) G.push([Math.max(-0.12, Math.min(0.15, (sm[i + 1] - sm[i]) / (d * 1000))), windAt ? windAt((i + 0.5) * d) : 0]);
  const goal = rideMin(p, 0, p.total);
  const tot = P => { const c = new Map(); let t = 0; const ts = G.map(([g, w]) => { const k = Math.round(g * 400) + '/' + Math.round(w); if (!c.has(k)) c.set(k, d * 1000 / vAt(P, Math.round(g * 400) / 400, Math.round(w)) / 60); const x = c.get(k); t += x; return x; }); return [t, ts]; };
  let lo = 20, hi = 600; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; tot(m)[0] > goal ? lo = m : hi = m; }
  const ts = tot((lo + hi) / 2)[1]; let a = 0;
  return p.segs.map(s => { let t = 0; for (let i = 0; i < n; i++) { const x = (i + 0.5) * d; if (x >= a && x < s.to) t += ts[i]; } const v = t ? (s.to - a) / t * 60 : s.v; a = s.to; return { to: s.to, v: Math.round(v * 10) / 10 }; });
}

// ---------- 風
export const relWind = (bearing, from) => { const to = (from + 180) % 360, d = Math.abs(((bearing - to + 540) % 360) - 180); return d <= 60 ? '追い風' : d >= 120 ? '向かい風' : '横風'; };
export const headComp = (bearing, from, v) => Math.cos(rad(bearing - from)) * v; // 正が向かい風
export const DIR16 = d => ['北', '北北東', '北東', '東北東', '東', '東南東', '南東', '南南東', '南', '南南西', '南西', '西南西', '西', '西北西', '北西', '北北西'][Math.round(((d % 360) + 360) % 360 / 22.5) % 16];

// ---------- 時刻の表示
export const hm = t => { t = Math.round(t); const m = ((t % 1440) + 1440) % 1440; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
export const dayOf = t => Math.floor(Math.round(t) / 1440);
export const dur = m => { m = Math.abs(Math.round(m)); const h = Math.floor(m / 60), r = m % 60; return h ? `${h}時間${r ? r + '分' : ''}` : `${r}分`; };
export const sgn = m => { m = Math.round(m); return `${m < 0 ? '−' : '＋'}${Math.floor(Math.abs(m) / 60)}:${String(Math.abs(m) % 60).padStart(2, '0')}`; };
export function parseHM(s, near = null) {
  const x = String(s).normalize('NFKC').match(/^\s*(\d{1,3})\s*[:時]?\s*(\d{2})?\s*分?\s*$/); if (!x) return null;
  let h = +x[1], m = +(x[2] || 0); if (!x[2] && x[1].length === 3) { h = Math.floor(+x[1] / 100); m = +x[1] % 100; }
  if (m > 59) return null; let t = h * 60 + m;
  if (near != null && h < 24) while (t < near - 720) t += 1440;
  return t;
}
export function parseHM4(s, near) { const z = String(s).normalize('NFKC').trim(); return /^\d{4}$/.test(z) ? parseHM(z.slice(0, 2) + ':' + z.slice(2), near) : parseHM(z, near); }

// ---------- キューシート(行の配列 → 地点と曲がり角)
const num = v => { const n = parseFloat(String(v ?? '').normalize('NFKC').replace(/km/i, '')); return Number.isFinite(n) ? n : null; };
/** 記号(┳や╋など)と改行を取った地点名 */
export const plainName = s => String(s).replace(/[\uFE0E\uFE0F]/g, '').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}「『（(【]+/u, '').trim();
export { readCueSheet, readCueSheets } from './cue.js';
const SHOP = 'ファミリーマート|ファミマ|セブンイレブン|セブン-イレブン|セブン|ローソン|ミニストップ|デイリーヤマザキ|ポプラ|セイコーマート|ヤマザキショップ|すき家|吉野家|松屋|なか卯|ガスト|サイゼリヤ|ジョイフル|マクドナルド|道の駅';
// 「スタッフに見せる」のような文もあるので、レシートや写真と書いてあればそちらを優先する
const kindOf = (nm, inf) => { const s = nm + ' ' + inf; return /有人/.test(s) ? '有人' : /クイズ|シークレット/.test(nm) ? 'クイズ' : /フォト|PHOTO|写真|撮影|[+＋]\s*ブルベカード/i.test(s) ? 'フォト' : /レシート/.test(s) ? 'レシート' : /スタッフ|サイン/.test(s) ? '有人' : 'レシート'; };
export function classifyCue(c, i, n) {
  c = { ...c, name: plainName(c.name) || c.name }; const nm = c.name.normalize('NFKC'), inf = c.info.normalize('NFKC'), tm = c.lim || limOf(c.info) || undefined;
  const ctl = /^(PC|通過|CP|チェック|CHECK|フォト|PHOTO|コントロール|CONTROL|クイズ|シークレット)[\s-]*\d*/i.test(nm) || /通過チェック|有人チェック|フォト|PHOTO|写真(?!あり|参照|の通り|例)/i.test(nm + inf);
  if (i === 0) return { type: 'スタート', name: c.name };
  if (i === n - 1 || /^(ゴール|フィニッシュ)(?!受付|方面)/.test(c.dir) || /^(ゴール|フィニッシュ)(?!受付|方面)/.test(inf)) return { type: 'ゴール', name: c.name, tm };
  if (ctl) return { type: kindOf(nm, inf), name: c.name, tm };
  const m = inf.match(new RegExp(`(左前|右前|左側|右側|左|右|正面)?[にの]?\\s*(${SHOP})`));
  if (m) return { type: /すき家|吉野家|松屋|なか卯|ガスト|サイゼ|ジョイフル|マクド/.test(m[2]) ? '食事' : /道の駅/.test(m[2]) ? '道の駅' : 'コンビニ', name: `${m[2]}${m[1] ? `（${m[1]}）` : ''}`, opt: true };
  if (/トイレ|WC/i.test(inf)) return { type: 'トイレ', name: `公衆トイレ${/左/.test(inf) ? '（左）' : /右/.test(inf) ? '（右）' : ''}`, opt: true };
  if (/駅/.test(nm) && !/^S/.test(nm)) return { type: '駅', name: c.name, opt: true };
  return null;
}
// AIが読んだ行は、AIの分類を優先する。始点と終点の位置だけは確かめる
function classifyAi(c, i, n) { let k = classifyCue(c, i, n); const t = c.kind === 'スタート' && i || c.kind === 'ゴール' && i !== n - 1 ? '' : c.kind; if (t && i && i !== n - 1) k = { type: t, name: c.name, tm: k?.tm }; else if (!t && k && !k.opt && i && i !== n - 1 && !/^(PC|CP)\s*\d/i.test(c.name.normalize('NFKC'))) k = null; if (k && c.close) k.tm = [0, c.open, c.close]; return k; }
const seq = (t, near) => { if (t == null) return null; while (t < near - 720) t += 1440; return t; };
/** キューシートの内容を計画に入れる */
// 地点名だけの一覧(印刷カードのPDFなど)から種別を決める
function classifyName(c, i, n) { const nm = c.name.normalize('NFKC'), m = nm.match(/[(（](\d{1,2}:\d{2})[)）]\s*$/), name = m ? c.name.replace(/[（(]\s*\d{1,2}[:：]\d{2}\s*[)）]\s*$/, '').trim() : c.name, tm = m ? [0, null, m[1]] : null;
  if (i === 0) return { type: 'スタート', name: name.replace(/^S\s*(?=[^\x00-\x7f])/, '') }; if (i === n - 1) return { type: 'ゴール', name: name.replace(/^G\s*(?=[^\x00-\x7f])/, ''), tm };
  if (/^(PC|CP|通過|CHECK)/i.test(nm)) return { type: 'レシート', name, tm }; if (/^(PHOTO|フォト)/i.test(nm)) return { type: 'フォト', name, tm };
  return { type: /道の駅/.test(nm) ? '道の駅' : /駅(\s|[(（]|$)/.test(nm) ? '駅' : /セブン|ファミマ|ファミリーマート|ローソン|ミニストップ|デイリー|コンビニ/.test(nm) ? 'コンビニ' : /トイレ/.test(nm) ? 'トイレ' : 'その他', name }; }
export function applyCues(p, cs, { keepShops = true } = {}) {
  p.cues = cs.list ? [] : cs.cues.map(({ kind, open, close, bad, lim, ...c }) => c); if (cs.start != null) p.start = cs.start; if (cs.date) p.date = cs.date;
  const old = p.points.filter(q => !isControl(q.type) && !q.cue); p.points = [];
  cs.cues.forEach((c, i) => { const k = cs.ai ? classifyAi(c, i, cs.cues.length) : (cs.list ? classifyName : classifyCue)(c, i, cs.cues.length); if (!k || (k.opt && !keepShops)) return;
    const q = { id: uid(), km: c.km, name: k.name, type: k.type, rest: 0, memo: '', cue: true };
    if (isControl(k.type) && k.type !== 'スタート') { const est = p.start + closeMin(c.km); if (k.tm) { q.open = k.tm[1] ? seq(parseHM(k.tm[1]), p.start + openMin(c.km)) : null; q.lim = seq(parseHM(k.tm[2]), est); q.limSrc = k.tm.ref ? '主催者の参考' : '主催者'; if (Math.abs(q.lim - est) > 25 && k.type !== 'ゴール') q.limWarn = est; } else { q.lim = k.type === 'ゴール' ? p.start + goalLimit(cs.total) : est; q.limSrc = '計算'; } if (k.type === '有人') q.memo = c.info.replace(/.*\d{1,2}:\d{2}\s*[~〜～\-−–―]\s*\d{1,2}:\d{2}/s, '').trim(); }
    p.points.push(q); });
  p.points.push(...old.filter(q => q.km < cs.total)); sortPts(p);
}
export function ensureEnds(p) {
  if (!p.points.some(q => q.type === 'スタート')) p.points.unshift({ id: uid(), km: 0, name: 'スタート', type: 'スタート', rest: 0, memo: '' });
  if (!p.points.some(q => q.type === 'ゴール')) p.points.push({ id: uid(), km: p.total, name: 'ゴール', type: 'ゴール', rest: 0, memo: '', lim: p.start + goalLimit(p.total), limSrc: '計算' });
  sortPts(p);
}
export function setTotal(p, total) { const k = p.total ? total / p.total : 1; if (p.total && Math.abs(k - 1) > 1e-9) { const g = p.points.find(q => q.type === 'ゴール'); if (g) g.km = total; p.segs.forEach(s => { if (Math.abs(s.to - p.total) < 0.01) s.to = total; }); } p.total = total; normSegs(p); }
/** 出発時刻を動かしたとき、制限時刻も一緒にずらす */
export function shiftStart(p, t) { const d = t - p.start; p.start = t; p.points.forEach(q => { if (q.lim != null) q.lim += d; if (q.open != null) q.open += d; }); }
export function autoLimit(p, q) { q.lim = q.type === 'ゴール' ? p.start + goalLimit(p.total) : p.start + closeMin(q.km); q.limSrc = '計算'; delete q.limWarn; }

// ---------- 離脱ポイントと立ち寄り先。ルートを離れたら、必ず同じ地点に戻る
const r2 = v => Math.round(v * 100) / 100;
/** ends: [離脱地点, 立ち寄り先...], legs: 各区間のkm(最後は戻り), path: 往復の線 */
export function setOut(q, { legs, path }) { q.legs = legs.map(r2); q.extra = r2(q.legs.reduce((a, b) => a + b, 0)); q.path = path; return q; }
export const newOut = (km, stops, r, o = {}) => setOut({ id: uid(), km, name: '離脱ポイント', type: '離脱', rest: 0, memo: '', ...o, stops }, r);
/** 道が分からないときの見積もり。直線の1.3倍 */
export function guessOut(c, stops) { const P = [c, ...stops.map(s => [s.lat, s.lon]), c]; return { legs: P.slice(1).map((x, i) => Math.max(.05, dist(P[i], x) * 1.3)), path: P.map(x => [x[0], x[1], null]), guess: true }; }
/** 以前の形(地点そのものに往復の道が付いている)を、離脱ポイントと立ち寄り先に直す。時刻と距離は変わらない */
export function modern(p) {
  p.points = p.points.map(q => { if (q.stops || !q.path || !(q.extra > 0) || isControl(q.type)) return q; const { id, km, name, type, rest, memo, lat, lon, src, path, extra } = q, s = { id: uid(), name, type, rest: rest || 0, memo: memo || '' }; if (lat != null) { s.lat = lat; s.lon = lon; } if (src) s.src = src; return { id, km, name: '離脱ポイント', type: '離脱', rest: 0, memo: '', stops: [s], legs: [extra / 2, extra / 2], extra, path }; });
  return p;
}
// ---------- ルート変更
export const pathLen = pts => pts.slice(1).reduce((s, q, i) => s + dist(pts[i], q), 0);
/** a〜b km の線を newPts に置き換える。ほかの地点の距離も合わせて動かす */
export function replaceSection(p, trk, a, b, newPts) {
  const head = trk.slice(0, a), tail = trk.slice(b, trk.total), mid = newPts.map(q => [q[0], q[1], q[2] ?? null]);
  const nl = (pathLen(mid) + dist(head.at(-1), mid[0]) + dist(mid.at(-1), tail[0])) * trk.k, d = nl - (b - a);
  const mv = km => km <= a ? km : km >= b ? km + d : a + (km - a) * (nl / Math.max(0.001, b - a));
  p.points.forEach(q => q.km = mv(q.km)); p.segs.forEach(s => s.to = mv(s.to)); p.cues = p.cues.filter(c => c.km <= a + 0.05 || c.km >= b - 0.05); p.cues.forEach(c => c.km = Math.round(mv(c.km) * 10) / 10);
  p.track = [...head, ...mid, ...tail]; p.total += d; const g = p.points.find(q => q.type === 'ゴール'); if (g) g.km = p.total; normSegs(p); sortPts(p); fillEle(p.track); return d;
}
export function fillEle(pts) { if (!pts.some(q => q[2] != null)) return; let i = 0; while (i < pts.length) { if (pts[i][2] != null) { i++; continue; } let j = i; while (j < pts.length && pts[j][2] == null) j++; const a = i ? pts[i - 1][2] : pts[j]?.[2] ?? 0, b = pts[j]?.[2] ?? a; for (let k = i; k < j; k++) pts[k][2] = Math.round((a + (b - a) * (k - i + 1) / (j - i + 1)) * 10) / 10; i = j; } }

// ---------- 共有ファイル
const enc = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 32) { s += String.fromCharCode((32 | (v & 31)) + 63); v >>>= 5; } return s + String.fromCharCode(v + 63); };
export function packLine(pts) { let a = 0, b = 0, c = 0, s = ''; const e = pts.some(q => q[2] != null); for (const q of pts) { const x = Math.round(q[0] * 1e5), y = Math.round(q[1] * 1e5), z = Math.round(q[2] ?? 0); s += enc(x - a) + enc(y - b) + (e ? enc(z - c) : ''); a = x; b = y; c = z; } return { e, s }; }
export function unpackLine({ e, s }) { let i = 0, a = 0, b = 0, c = 0; const o = [], rd = () => { let r = 0, k = 0, v; do { v = s.charCodeAt(i++) - 63; if (!(v >= 0 && v < 64)) throw new Error('壊れたファイルです。'); r |= (v & 31) << k; k += 5; } while (v >= 32); return r & 1 ? ~(r >> 1) : r >> 1; }; while (i < s.length) { a += rd(); b += rd(); if (e) c += rd(); o.push([a / 1e5, b / 1e5, e ? c : null]); } return o; }
export const FILE_KIND = 'brevet-plan';
export function toShare(p) { const { track, weather, prep, edited, src, ...o } = p, s = src && { ...src, ...(src.route?.u && { route: { ...src.route, u: src.route.u.filter(u => !u.code) } }) }; /* 非公開ルートの鍵は送らない */ return JSON.stringify({ kind: FILE_KIND, ...o, ...(s && { src: s }), line: packLine(track), weather, points: p.points.map(q => q.path ? { ...q, path: packLine(q.path) } : q) }); }
const F = (v, lo, hi, d = null) => { v = typeof v === 'number' ? v : NaN; return Number.isFinite(v) && v >= lo && v <= hi ? v : d; }, S = (v, n = 200) => String(v ?? '').slice(0, n);
/** 人から届くファイルなので、決めた形のものだけを取り出す */
export function fromShare(text) {
  let o; try { o = JSON.parse(text); } catch { throw new Error('計画のファイルとして読めませんでした。'); }
  if (o?.kind !== FILE_KIND || !o.line) throw new Error('このアプリの計画ファイルではありません。');
  const p = newPlan(S(o.name) || '受け取った計画'); p.track = unpackLine(o.line); if (p.track.length < 2) throw new Error('ルートが入っていません。');
  p.id = /^[a-z0-9]{4,16}$/.test(o.id) ? o.id : uid(); p.total = F(o.total, 0.1, 5000, new Track(p.track).raw); p.start = F(o.start, 0, 1440, 360); p.ref = F(o.ref, 3, 60, 15); p.date = /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : null; p.updated = F(o.updated, 0, 1e14, Date.now());
  p.points = (o.points || []).slice(0, 2000).map(q => { const r = { id: /^[a-z0-9]{4,16}$/.test(q.id) ? q.id : uid(), km: F(q.km, 0, 5000, 0), name: S(q.name), type: S(q.type, 12) || 'その他', rest: F(q.rest, 0, 2880, 0), memo: S(q.memo, 1000) }; for (const k of ['lim', 'open', 'limWarn']) { const v = F(q[k], -1440, 30000); if (v != null) r[k] = v; } if (q.limSrc) r.limSrc = S(q.limSrc, 10); if (q.cue) r.cue = true; if (q.ra) r.ra = 1; if (q.av && /^[a-z0-9]{4,16}$/.test(q.av.id)) r.av = { id: q.av.id, ...(q.av.add ? { add: 1 } : { was: F(q.av.was, 0, 2880, 0) }) }; if (q.nmk) r.nmk = 1; if (q.nm) r.nm = S(q.nm); if (Array.isArray(q.nml)) r.nml = q.nml.slice(0, 6).map(x => [F(x?.[0], 0, 5000, 0), S(x?.[1], 80)]); if (Array.isArray(q.noff)) r.noff = [F(q.noff[0], 0, 5000, 0), S(q.noff[1], 80)]; if (F(q.lat, -90, 90) != null && F(q.lon, -180, 180) != null) { r.lat = q.lat; r.lon = q.lon; } if (F(q.extra, 0, 500)) r.extra = q.extra; if (q.path?.s) r.path = unpackLine(q.path);
    if (Array.isArray(q.stops) && q.stops.length && Array.isArray(q.legs) && r.path) { r.stops = q.stops.slice(0, 30).map(x => { const y = { id: /^[a-z0-9]{4,16}$/.test(x?.id) ? x.id : uid(), name: S(x?.name) || '立ち寄り先', type: S(x?.type, 12) || '寄り道', rest: F(x?.rest, 0, 2880, 0), memo: S(x?.memo, 1000) }; if (F(x?.lat, -90, 90) != null && F(x?.lon, -180, 180) != null) { y.lat = x.lat; y.lon = x.lon; } return y; }); r.rest = 0; r.extra = F(q.extra, 0, 500, 0); r.legs = r.stops.map((_, i) => F(q.legs[i], 0, 500, 0)); r.legs.push(Math.max(0, r.extra - r.legs.reduce((a, b) => a + b, 0))); if (Array.isArray(q.via)) r.via = r.legs.map((_, i) => (Array.isArray(q.via[i]) ? q.via[i] : []).slice(0, 30).filter(c => Array.isArray(c) && F(c[0], -90, 90) != null && F(c[1], -180, 180) != null).map(c => [c[0], c[1]])); } return r; });
  if (o.stp && typeof o.stp === 'object') p.stp = Object.fromEntries(Object.keys(STOPD).map(k => [k, F(o.stp[k], 0, 600, STOPD[k])]));
  p.segs = (o.segs || []).slice(0, 500).map(s => ({ to: F(s.to, 0, 5000, 0), v: F(s.v, 1, 60, p.ref) }));
  p.cues = (o.cues || []).slice(0, 3000).map(c => ({ km: F(c.km, 0, 5000, 0), name: S(c.name), dir: S(c.dir, 40), road: S(c.road, 60), info: S(c.info, 500) }));
  p.trains = (o.trains || []).slice(0, 300).map(t => ({ id: uid(), km: F(t.km, 0, 5000, 0), st: S(t.st, 60), dep: S(t.dep, 8), arr: S(t.arr, 8), to: S(t.to, 60), fare: S(t.fare, 20), memo: S(t.memo) }));
  if (o.ride) { p.ride = { log: {}, delays: (o.ride.delays || []).slice(0, 200).map(d => ({ km: F(d.km, 0, 5000, 0), min: F(d.min, -2880, 2880, 0), why: S(d.why, 60) })) }; for (const [k, v] of Object.entries(o.ride.log || {})) if (/^[a-z0-9]{4,16}$/.test(k)) { const a = F(v.arr, 0, 30000), d = F(v.dep, 0, 30000); p.ride.log[k] = { ...(a != null && { arr: a }), ...(d != null && { dep: d }) }; } }
  if (o.weather?.at && Array.isArray(o.weather.pts)) p.weather = { at: F(o.weather.at, 0, 1e14, 0), src: S(o.weather.src, 40), pts: o.weather.pts.slice(0, 200).map(w => ({ km: F(w.km, 0, 5000, 0), t0: F(w.t0, -1e5, 1e6, 0), h: (w.h || []).slice(0, 400).map(x => Array.isArray(x) ? x.slice(0, 6).map(v => F(v, -1000, 1000)) : null) })) };
  const G = o.weather?.grid; if (p.weather && G && Array.isArray(G.v)) { const g = { la: F(G.la, -90, 90), lo: F(G.lo, -180, 180), da: F(G.da, .001, 10), dn: F(G.dn, .001, 10), ny: F(G.ny, 2, 20), nx: F(G.nx, 2, 20), t0: F(G.t0, -1e5, 1e6), v: G.v.slice(0, 200).map(x => Array.isArray(x) ? x.slice(0, 800).map(v => F(v, -1500, 1500)) : []) }; if (Object.values(g).every(x => x != null) && g.v.length === g.ny * g.nx) p.weather.grid = g; }
  if (o.src && typeof o.src === 'object') { p.src = {}; for (const k of ['cue', 'route']) { const s = o.src[k]; if (!s?.n) continue; const r = p.src[k] = { n: S(s.n, 300), at: F(s.at, 0, 1e14, 0) }; if (k === 'cue' && /^(e\/)?[A-Za-z0-9_-]{20,120}$/.test(s.u?.id)) r.u = { id: s.u.id, gid: /^\d{1,12}$/.test(s.u.gid) ? s.u.gid : '' }; if (k === 'route' && Array.isArray(s.u)) { const L = s.u.slice(0, 6).filter(u => /^(routes|trips)$/.test(u?.kind) && /^\d{1,12}$/.test(u.id)).map(u => ({ kind: u.kind, id: u.id, code: '' })); if (L.length) r.u = L; } } }
  if (o.done) p.done = { speed: !!o.done.speed, rest: !!o.done.rest }; ensureEnds(p); normSegs(p); return modern(p);
}

// ---------- 天気(h[i] = [気温, 降水確率, 降水量, 天気コード, 風速, 風向]。t0 は最初の時刻の分)
export function wxAt(p, km, t) {
  const W = p.weather?.pts; if (!W?.length) return null; let b = W[0]; for (const w of W) if (Math.abs(w.km - km) < Math.abs(b.km - km)) b = w;
  const i = Math.round((t - b.t0) / 60), h = b.h[i]; if (!h || h[0] == null) return null;
  return { temp: h[0], pop: h[1], rain: h[2], code: h[3], ws: h[4], wd: h[5] };
}
/** 地図全体の風。G = { la, lo, da, dn, ny, nx, t0, v: [格子点ごとに [東向き, 北向き, …] を0.1m/s単位で1時間おき] } の中を、場所と時刻でなめらかに補う */
export function windAt(G, lat, lon, t) {
  if (!G) return null; const y = (lat - G.la) / G.da, x = (lon - G.lo) / G.dn, z = (t - G.t0) / 60; if (!(y >= 0 && x >= 0 && z >= 0 && y <= G.ny - 1 && x <= G.nx - 1)) return null;
  const i = Math.min(G.ny - 2, Math.floor(y)), j = Math.min(G.nx - 2, Math.floor(x)), k = Math.floor(z), fz = z - k; let u = 0, v = 0;
  for (const [a, b, w] of [[i, j, (1 - y + i) * (1 - x + j)], [i, j + 1, (1 - y + i) * (x - j)], [i + 1, j, (y - i) * (1 - x + j)], [i + 1, j + 1, (y - i) * (x - j)]]) { const H = G.v[a * G.nx + b]; for (const [n, f] of [[k, 1 - fz], [k + 1, fz]]) { if (w * f < 1e-9) continue; const U = H?.[n * 2], W = H?.[n * 2 + 1]; if (U == null || W == null) return null; u += U * w * f; v += W * w * f; } }
  return { ws: Math.hypot(u, v) / 10, wd: (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360 };
}
export const wxName = c => c == null ? '' : c <= 1 ? '晴れ' : c === 2 ? '晴れ時々くもり' : c <= 48 ? (c >= 45 ? '霧' : 'くもり') : c >= 95 ? '雷雨' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? '雪' : '雨';

// ---------- 同じ道を2回以上通るところ
const LAP = new WeakMap();
/** km の地点を通る回をすべて返す。[{ km, t, same }] 通るのが1回だけなら空。t は「行き」「帰り」か「1回目」…、same は km の回と同じ向きか */
export function laps(trk, km) {
  let M = LAP.get(trk); if (!M) LAP.set(trk, M = { at: new Map(), S: null });
  const raw = k => { const c = trk.at(k), dir = x => trk.bearing(Math.max(0, x - .1), .2), b = dir(k), L = (trk.nearest(c[0], c[1])?.all || []).filter(x => x.d <= .06 && Math.abs(x.km - k) > 1.5).map(x => ({ km: x.km, cos: Math.cos(rad(dir(x.km) - b)) })).filter(x => Math.abs(x.cos) > .7); /* 交差しているだけの道は数えない */ return L.length ? [{ km: k, same: true }, ...L.map(x => ({ km: x.km, same: x.cos > 0 }))].sort((a, b) => a.km - b.km) : []; };
  const id = Math.round(km * 20); if (M.at.has(id)) return M.at.get(id); const L = raw(km);
  // 行き帰りと呼ぶのは、逆向きに2回通り、往復の部分が片道でルート全体の1割以上あるときだけ
  if (L.length === 2 && L[0].same !== L[1].same) { M.S ||= (() => { const o = []; for (let k = .5; k < trk.total; k += 1) { const r = raw(k); if (r.length === 2 && r[0].same !== r[1].same && Math.abs(r[0].km - k) < 1e-9) o.push(r[0].km + r[1].km); } return o; })(); const s = L[0].km + L[1].km; if (M.S.filter(x => Math.abs(x - s) < 6).length >= trk.total * .1) { L[0].t = '行き'; L[1].t = '帰り'; } }
  L.forEach((x, i) => x.t ||= `${i + 1}回目`); M.at.set(id, L); return L;
}
