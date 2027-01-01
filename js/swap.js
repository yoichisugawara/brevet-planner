// 作った計画のルートやキューシートを、入れた地点や休憩を残したまま入れ替える
import * as C from './core.js'; import { trackDiff } from './diff.js';
const { isControl } = C, r1 = v => Math.round(v * 10) / 10, END = ['スタート', 'ゴール'];
/** 古い距離を新しい距離に直す。元の場所に近い新ルート上の位置を使い、近くを通らなければ距離の割合で決める */
function mover(oldT, newT, whole, sh) { const cache = new Map(); return (km, lat, lon) => { const key = km + '|' + lat; if (cache.has(key)) return cache.get(key); let o; if (km <= .05) o = { km: 0, far: false }; else if (km >= oldT.total - .05) o = { km: newT.total, far: false }; else { const c = oldT.at(km), n = newT.nearest(c[0], c[1]), g = sh ? sh(km) : whole ? km * newT.total / oldT.total : km, H = (n?.all || []).filter(h => h.d <= .3).sort((a, b) => Math.abs(a.km - g) - Math.abs(b.km - g)); o = H.length ? { km: r1(sh && Math.abs(H[0].km - g) < .2 ? g : H[0].km), far: false } : { km: r1(Math.min(newT.total, km * newT.total / oldT.total)), far: true }; } cache.set(key, o); return o; }; }
/**
 * p を書き換える。track: 新しい線(なければ今のまま)、cue: 新しいキューシート
 * 戻り値 { far: 新しいルートから離れている地点, moved: 往復の道を引き直す地点, lost: キューシートにないため外れたチェックポイント }
 */
export function swap(p, { track = null, raw = 0, cue = null, cues = null, start = null, date = undefined, name = null }) {
  const oldT = new C.Track(p.track, p.total), far = [], moved = [], lost = [], p0 = p.points.map(q => ({ ...q })), auto = q => q.limSrc === '計算';
  if (track) {
    const same = Math.abs(raw / oldT.raw - 1) < .03, P = same ? trackDiff(oldT, new C.Track(track, raw * oldT.total / oldT.raw)).map(x => { const len = r => r ? r[1] - r[0] : 0, c = x.was ? null : new C.Track(track, raw * oldT.total / oldT.raw).at(x.now[0]); return { at: x.was ? x.was[1] : oldT.nearest(c[0], c[1], x.now[0])?.km ?? x.now[0], d: len(x.now) - len(x.was) }; }) : []; // 道が変わった所の長さの差だけ、そこから先の距離を動かす
    const total = cue ? cue.total : same ? r1(p.total + P.reduce((s, x) => s + x.d, 0)) : r1(raw), T = new C.Track(track, total), mv = mover(oldT, T, same, same && !cue ? km => km + P.reduce((s, x) => s + (x.at <= km + .05 ? x.d : 0), 0) : null);
    for (const q of p.points) { const m = mv(q.km), was = oldT.at(q.km); q.km = m.km; if (m.far && !END.includes(q.type)) far.push(q); if (q.path && C.dist(was, T.at(q.km)) > .03) moved.push(q.id); }
    p.segs.forEach(s => s.to = mv(s.to).km); p.trains.forEach(t => { if (t.km != null) t.km = mv(+t.km).km; }); p.cues = p.cues.map(c => ({ ...c, km: mv(c.km).km })).sort((a, b) => a.km - b.km); if (!p.cues.length && cues) p.cues = cues.map(({ m, km, ...x }) => ({ ...x, km: r1(km * total / raw) }));
    p.track = track; p.total = total; const g = p.points.find(q => q.type === 'ゴール'); if (g) g.km = total; C.normSegs(p); C.sortPts(p); p.points.filter(q => q.lim != null && auto(q)).forEach(q => C.autoLimit(p, q)); p.weather = null;
  }
  if (cue) {
    const s0 = p.start, d0 = p.date, before = p.points.map(q => ({ ...q })); C.setTotal(p, cue.total); C.applyCues(p, cue); p.date = d0 || p.date; const used = new Set();
    const mate = q => before.filter(o => !used.has(o.id) && (isControl(o.type) || o.cue) && isControl(o.type) === isControl(q.type) && (END.includes(q.type) || END.includes(o.type) ? o.type === q.type : Math.abs(o.km - q.km) < (isControl(q.type) ? Math.max(1, cue.total * .01) : .3))).sort((a, b) => Math.abs(a.km - q.km) - Math.abs(b.km - q.km))[0];
    for (const q of p.points) { if (!q.cue) continue; const o = mate(q); if (!o) continue; used.add(o.id); q.id = o.id; q.rest = o.rest || q.rest; q.ra = o.ra; if (o.ra == null) delete q.ra; if (o.av) q.av = o.av; if (o.memo) q.memo = o.memo; for (const k of ['lat', 'lon', 'src', 'path', 'extra']) if (o[k] != null) q[k] = o[k]; }
    // キューシートの店のうち休憩を入れたものと、対応する地点がないチェックポイント
    for (const o of before) { if (used.has(o.id) || p.points.some(q => q.id === o.id) || END.includes(o.type)) continue; if (isControl(o.type)) { if (o.cue) lost.push(o); else p.points.push(o); } else if (o.cue && o.rest) p.points.push(o); }
    p.points = p.points.filter(q => q.km <= p.total + .05); if (start == null) start = cue.start ?? s0;
  }
  if (start != null && start !== p.start) { C.shiftStart(p, start); p.weather = null; } if (date !== undefined && date !== p.date) { p.date = date || null; p.weather = null; } if (name) p.name = name;
  p.points.forEach(q => { if (p.stp && q.cue && !p0.some(o => o.id === q.id) && C.stopKind(q, p)) q.ra = 1; }); C.fillStops(p);
  C.ensureEnds(p); C.normSegs(p); C.sortPts(p); const kept = p0.filter(o => !isControl(o.type) && p.points.some(q => q.id === o.id)).length;
  return { far, moved: moved.filter(id => p.points.some(q => q.id === id && q.path)), lost, kept };
}
