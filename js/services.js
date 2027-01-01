// 外のサービスとのやり取り。キーは端末の中にだけ保存し、計画ファイルには入れない
import * as SP from './shops.js'; import { Track, dist, wxAt, relWind, simplify, pathLen, timeAt, wxName, rideMin } from './core.js';
const J = async (u, o = {}, ms = 25000) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(u, { ...o, signal: c.signal, referrerPolicy: 'strict-origin-when-cross-origin' }); let j = null; try { j = await r.json(); } catch { } if (!r.ok) { const e = new Error(j?.reason || j?.message || j?.error?.message || `通信エラー ${r.status}`); e.status = r.status; throw e; } return j; } catch (e) { if (e.name === 'AbortError') throw new Error('応答がありませんでした。時間をおいて試してください。'); if (e instanceof TypeError) throw new Error(navigator.onLine === false ? '圏外のため取得できません。' : 'つながりませんでした。時間をおいて試してください。'); throw e; } finally { clearTimeout(t); } };

// ---------- 天気
export function samplePoints(p, max = 40) {
  const need = p.points.map(q => q.km), step = Math.max(10, p.total / 25); for (let k = 0; k <= p.total; k += step) need.push(k); need.sort((a, b) => a - b);
  const gap = Math.max(3, p.total / max); const o = []; for (const k of need) if (!o.length || k - o.at(-1) >= gap) o.push(Math.round(k * 10) / 10); return o.slice(0, 60);
}
const jd = d => d.replace(/^0*(\d+)-0*(\d+)-0*(\d+)$/, '$1年$2月$3日');
const dayStart = d => Date.parse(d + 'T00:00:00+09:00');
export async function fetchWeather(p, trk, rows, keys) {
  if (!p.date) throw new Error('先に出発日を入れてください。');
  const t0 = dayStart(p.date), end = t0 + rows.at(-1).arr * 60000, now = Date.now();
  if (t0 + p.start * 60000 > now + 15.5 * 864e5) throw new Error(`出発日が${jd(p.date)}になっています。天気予報は、出発の約2週間前から取得できます。日付が違うときは、出発日を直してください。`);
  if (end < now - 2 * 864e5) throw new Error(`出発日が${jd(p.date)}になっていて、過ぎているため予報はありません。日付が違うときは、出発日を直してください。`);
  const [w, grid] = await Promise.all([keys.wx === 'openweather' && keys.openweather ? openWeather(p, trk, t0, keys.openweather) : openMeteo(p, trk, t0, end), windGrid(p, trk, t0, end).catch(() => null)]); if (grid) w.grid = grid; return w;
}
/** 地図全体の風。ルートを囲む四角を、多くても48点の格子で取る。圏外でも見られるように計画と一緒に保存する */
async function windGrid(p, trk, t0, end) {
  let a = 90, b = -90, c = 180, d = -180; for (const q of trk.slice(0, p.total)) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); d = Math.max(d, q[1]); }
  const my = Math.max(.08, (b - a) * .2), mx = Math.max(.1, (d - c) * .2); a -= my; b += my; c -= mx; d += mx; const H = b - a, W = (d - c) * Math.cos((a + b) / 2 * Math.PI / 180), s = Math.max(.05, Math.sqrt(H * W / 36)), clamp = n => Math.max(3, Math.min(12, n)); let ny = clamp(Math.round(H / s) + 1), nx = clamp(Math.round(W / s) + 1); while (ny * nx > 48) { if (ny > nx) ny--; else nx--; }
  const da = H / (ny - 1), dn = (d - c) / (nx - 1), la = [], lo = []; for (let i = 0; i < ny; i++) for (let j = 0; j < nx; j++) { la.push((a + da * i).toFixed(3)); lo.push((c + dn * j).toFixed(3)); }
  const today = Date.parse(iso(Date.now()) + 'T00:00:00+09:00'), A = iso(Math.max(t0, today - 864e5)), B = iso(Math.min(Math.max(end + 36e5, t0), today + 15 * 864e5));
  const r = await J(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&timezone=Asia%2FTokyo&wind_speed_unit=ms&start_date=${A}&end_date=${B}&models=jma_seamless,best_match&hourly=wind_speed_10m,wind_direction_10m`), T = r[0].hourly.time.map(x => Math.round((Date.parse(x + ':00+09:00') - t0) / 60000)), i0 = Math.max(0, T.findIndex(t => t > p.start - 120)), i1 = T.findLastIndex(t => t < (end - t0) / 60000 + 180) + 1;
  return { la: a, lo: c, da, dn, ny, nx, t0: T[i0], v: r.map(({ hourly: h }) => { const o = []; for (let i = i0; i < i1; i++) { const g = k => h[`${k}_jma_seamless`]?.[i], m = g('wind_speed_10m') != null && g('wind_direction_10m') != null ? 'jma_seamless' : 'best_match', s = h['wind_speed_10m_' + m]?.[i], q = h['wind_direction_10m_' + m]?.[i] * Math.PI / 180; o.push(...s == null || isNaN(q) ? [null, null] : [Math.round(-Math.sin(q) * s * 10), Math.round(-Math.cos(q) * s * 10)]); } return o; }) };
}
const iso = t => new Date(t + 9 * 36e5).toISOString().slice(0, 10);
async function openMeteo(p, trk, t0, end) {
  const kms = samplePoints(p), c = kms.map(k => trk.at(k)), la = c.map(q => q[0].toFixed(3)).join(), lo = c.map(q => q[1].toFixed(3)).join();
  const today = Date.parse(iso(Date.now()) + 'T00:00:00+09:00'), a = iso(Math.max(t0, today - 864e5)), b = iso(Math.min(Math.max(end, t0), today + 15 * 864e5));
  const base = `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&timezone=Asia%2FTokyo&wind_speed_unit=ms&start_date=${a}&end_date=${b}`;
  const arr = x => Array.isArray(x) ? x : [x];
  // 気象庁モデルを優先し、足りない時間と降水確率は総合モデルで埋める
  const [g, j] = await Promise.all([J(base + '&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_direction_10m'), J(base + '&models=jma_seamless&hourly=temperature_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m').catch(() => null)]);
  const G = arr(g), K = j ? arr(j) : [];
  return { at: Date.now(), src: 'Open-Meteo（気象庁モデル優先）', pts: G.map((x, i) => { const h = x.hourly, q = K[i]?.hourly; return { km: kms[i], t0: Math.round((Date.parse(h.time[0] + ':00+09:00') - t0) / 60000), h: h.time.map((_, n) => { const u = q && q.temperature_2m?.[n] != null && q.wind_speed_10m?.[n] != null ? q : h; return [u.temperature_2m[n], h.precipitation_probability?.[n] ?? null, u.precipitation?.[n] ?? null, u.weather_code?.[n] ?? h.weather_code?.[n] ?? null, u.wind_speed_10m[n], u.wind_direction_10m[n]]; }) }; }) };
}
const owCode = id => id == null ? null : id < 300 ? 95 : id < 600 ? 61 : id < 700 ? 71 : id < 800 ? 45 : id === 800 ? 0 : id <= 802 ? 2 : 3;
async function openWeather(p, trk, t0, key) {
  const kms = samplePoints(p, 14).slice(0, 18), out = [];
  for (const k of kms) { const c = trk.at(k), r = await J(`https://api.openweathermap.org/data/3.0/onecall?lat=${c[0].toFixed(3)}&lon=${c[1].toFixed(3)}&exclude=current,minutely,alerts&units=metric&appid=${encodeURIComponent(key)}`).catch(e => { throw new Error(e.status === 401 ? 'OpenWeatherのキーが使えません。One Callの申し込みが済んでいるか確かめてください。' : e.message); });
    out.push({ km: k, t0: Math.round((r.hourly[0].dt * 1000 - t0) / 60000), h: r.hourly.map(x => [x.temp, Math.round((x.pop ?? 0) * 100), x.rain?.['1h'] ?? x.snow?.['1h'] ?? 0, owCode(x.weather?.[0]?.id), x.wind_speed, x.wind_deg]) }); }
  return { at: Date.now(), src: 'OpenWeather', pts: out };
}
/** stepキロ(標準は5km)ごとの風。隣り合う同じ向きはまとめる */
export function windRuns(p, trk, rows, step = 5) {
  if (!p.weather) return []; const n = Math.max(1, Math.round(p.total / step)), o = [];
  for (let i = 0; i < n; i++) { const a = p.total * i / n, b = p.total * (i + 1) / n, m = (a + b) / 2, w = wxAt(p, m, timeAt(p, rows, m)); const t = w ? relWind(trk.bearing(m - step / 2, step), w.wd) : null; const l = o.at(-1); if (l && l.t === t) { l.b = b; l.s += w ? w.ws : 0; l.n++; } else o.push({ a, b, t, s: w ? w.ws : 0, n: 1 }); }
  return o.map(x => ({ a: x.a, b: x.b, t: x.t, v: x.s / x.n }));
}

/** 天気の帯の種類。雨は1時間の雨量で3段階 */
export const SKY = { 晴れ: '#FFD23F', くもり: '#BFC5CE', 弱い雨: '#8CC4FF', 雨: '#2E7BEF', 強めの雨: '#1438B8', 雪: '#F48FC0' };
export function skyOf(w) { if (!w) return null; const c = w.code, r = w.rain || 0, n = wxName(c); if (n === '雪') return '雪'; if (n === '雷雨') return '強めの雨'; if (n === '雨' || r >= .1) return r >= 3 ? '強めの雨' : r >= 1 ? '雨' : '弱い雨'; return c == null ? null : c <= 2 ? '晴れ' : 'くもり'; }
const WET = ['弱い雨', '雨', '強めの雨', '雪'];
/** 走りにくい風。向かい風は5m/s、ほかの向きは8m/sから */
export const isStrong = (w, t) => !!w && w.ws >= (t === '向かい風' ? 5 : 8);
/** 通過時刻の天気。隣り合う同じ天気はまとめる */
export function skyRuns(p, rows, step = 2.5) { if (!p.weather) return []; const n = Math.max(1, Math.round(p.total / step)), o = []; for (let i = 0; i < n; i++) { const a = p.total * i / n, b = p.total * (i + 1) / n, m = (a + b) / 2, t = skyOf(wxAt(p, m, timeAt(p, rows, m))), l = o.at(-1); if (l && l.t === t) l.b = b; else o.push({ a, b, t }); } return o; }
/** 線の芯。風の向きと、強い風かどうかで分ける */
export function coreRuns(p, trk, rows, step = 5) { const o = []; for (const r of windRuns(p, trk, rows, step)) { const n = Math.max(1, Math.round((r.b - r.a) / step)); for (let i = 0; i < n; i++) { const a = r.a + (r.b - r.a) * i / n, b = r.a + (r.b - r.a) * (i + 1) / n, m = (a + b) / 2, s = isStrong(wxAt(p, m, timeAt(p, rows, m)), r.t), l = o.at(-1); if (l && l.t === r.t && l.s === s) l.b = b; else o.push({ a, b, t: r.t, s }); } } return o; }
/** 雨(雪)の区間、強い風の区間、両方の区間。[{ a, b, ta, tb, wet, wind, rain, pop, ws, dirs, lo, hi, sky }] */
export function roughParts(p, trk, rows, nights = []) {
  if (!p.weather) return null; const n = Math.max(1, Math.round(p.total)), L = Array.from({ length: n }, (_, i) => { const a = p.total * i / n, b = p.total * (i + 1) / n, m = (a + b) / 2, w = wxAt(p, m, timeAt(p, rows, m)), t = w && relWind(trk.bearing(Math.max(0, m - 2.5), 5), w.wd), s = skyOf(w); return { a, b, w, t, s, wet: WET.includes(s), wind: isStrong(w, t), min: rideMin(p, a, b), dark: nights.some(r => m >= r.a && m < r.b) }; });
  // 道の曲がりで細かく切れないように、5km未満の途切れはつなぎ、3km未満だけの強い風は外す
  const runs = k => { const o = []; for (const [i, x] of L.entries()) { const l = o.at(-1); if (l && l.v === x[k]) l.j = i; else o.push({ v: x[k], i, j: i }); } return o; }, set = (k, r, v) => { for (let i = r.i; i <= r.j; i++) if (L[i].w) L[i][k] = v; };
  for (const k of ['wet', 'wind']) runs(k).forEach((r, i, R) => { if (!r.v && i && i < R.length - 1 && r.j - r.i + 1 < 5) set(k, r, true); }); runs('wind').forEach(r => { if (r.v && r.j - r.i + 1 < 3) set('wind', r, false); });
  const o = []; for (const x of L) { const l = o.at(-1), k = `${x.wet}${x.wind}`; if (l && l.k === k) { l.b = x.b; l.x.push(x); } else o.push({ k, a: x.a, b: x.b, wet: x.wet, wind: x.wind, x: [x] }); }
  const sum = x => { const W = x.map(y => y.w).filter(Boolean), f = (g, k) => W.length ? Math[g](...W.map(y => y[k] ?? 0)) : null, D = {}; for (const y of x) if (y.w) D[y.t] = Math.max(D[y.t] || 0, y.w.ws); const S = x.map(y => y.s).filter(s => WET.includes(s)).sort((p, q) => WET.indexOf(q) - WET.indexOf(p)); return { rain: f('max', 'rain'), pop: f('max', 'pop'), ws: f('max', 'ws'), lo: f('min', 'temp'), hi: f('max', 'temp'), dirs: Object.entries(D).sort((p, q) => q[1] - p[1]), sky: S[0] || '', none: x.filter(y => !y.w).length }; };
  const tot = f => L.filter(f).reduce((s, x) => ({ km: s.km + x.b - x.a, min: s.min + x.min }), { km: 0, min: 0 }), wet = tot(x => x.wet), wind = tot(x => x.wind); return { list: o.filter(x => x.wet || x.wind).map(({ x, k, ...r }) => ({ ...r, ...sum(x), min: x.reduce((s, y) => s + y.min, 0), dark: x.some(y => y.dark), ta: timeAt(p, rows, r.a), tb: r.b >= p.total - .01 ? rows.at(-1).arr : timeAt(p, rows, r.b) })), all: sum(L), wet, wind, wetDark: tot(x => x.wet && x.dark), sky: WET.map(s => [s, tot(x => x.s === s)]).filter(([, v]) => v.km) };
}

// ---------- 雨雲(気象庁)
const jt = s => Date.UTC(+s.slice(0, 4), s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12));
export async function radarFrames() {
  const B = 'https://www.jma.go.jp/bosai/jmatile/data/', [n1, n2, r] = await Promise.all(['nowc/targetTimes_N1.json', 'nowc/targetTimes_N2.json', 'rasrf/targetTimes.json'].map(u => J(B + u, { cache: 'no-store' }).catch(() => [])));
  const f = [], now = [...n1].sort((a, b) => a.validtime < b.validtime ? 1 : -1)[0];
  const nc = x => f.push({ t: jt(x.validtime), url: `${B}nowc/${x.basetime}/none/${x.validtime}/surf/hrpns/{z}/{x}/{y}.png`, max: 10, kind: 'ナウキャスト' }); if (now) nc(now); n2.filter(x => x.elements.includes('hrpns')).forEach(nc);
  const last = Math.max(0, ...f.map(x => x.t)), best = new Map();
  for (const x of r) { if (!x.elements.includes('rasrf') || x.validtime <= x.basetime) continue; const t = jt(x.validtime); if (t <= last) continue; const o = best.get(t); if (!o || o.basetime < x.basetime) best.set(t, x); }
  best.forEach((x, t) => f.push({ t, url: `${B}rasrf/${x.basetime}/${x.member}/${x.validtime}/surf/rasrf/{z}/{x}/{y}.png`, max: 10, kind: '降水短時間予報' }));
  if (!f.length) throw new Error('雨雲のデータを取得できませんでした。'); return f.sort((a, b) => a.t - b.t);
}

// ---------- 店や駅の検索(OpenStreetMap)
const fqq = r => `nwr[amenity~"^(fast_food|restaurant|cafe)$"][name~"${r}",i]`, fq = (k, on) => ({ k, fq: SP.FQ[k], q: [fqq(SP.FQ[k])], on, type: '食事', t: g => /^(fast_food|restaurant|cafe)$/.test(g.amenity || '') && new RegExp(SP.FQ[k], 'i').test(g.name || '') });
// ジャンルの色(白い文字が読める濃さ)
export const COL = { コンビニ: '#1E7B34', 牛丼: '#B8400B', ファミレス: '#8E1F45', ファストフード: '#876000', 'そば、うどん、ラーメン': '#9A3412', '定食、カレー': '#7C5200', カフェ: '#5D4037', スーパー: '#00707A', 公衆トイレ: '#1B72B8', 道の駅: '#6F35A5', 自転車店: '#6B4A2F', 最寄り駅: '#3A4657', 'ホテル、宿': '#4A3FB5', 入浴施設: '#C2185B', '快活CLUB、ネットカフェ': '#7A4B00', 食事: '#B8400B', 補給: '#876000', トイレ: '#1B72B8', 駅: '#3A4657', 店: '#00707A', 仮眠: '#4A3FB5', 休憩: '#946200', 寄り道: '#B93A00', 離脱: '#8A2BC2', 景色: '#577000', その他: '#5B6675' };
const NC = '快活|自遊空間|まんが喫茶|漫画喫茶|マンガ喫茶|アプレシオ|ネットカフェ|コミックバスター';
export const CATS = [
  { k: 'コンビニ', q: ['nwr[shop=convenience]'], on: 1, type: 'コンビニ', t: g => g.shop === 'convenience' },
  fq('牛丼', 1), fq('ファミレス'), fq('ファストフード'), fq('そば、うどん、ラーメン'), fq('定食、カレー'), fq('カフェ'),
  { k: 'スーパー', q: ['nwr[shop=supermarket]'], type: '店', t: g => g.shop === 'supermarket' },
  { k: '公衆トイレ', q: ['nwr[amenity=toilets][access!=private][access!=customers]'], type: 'トイレ', t: g => g.amenity === 'toilets' },
  { k: '道の駅', q: ['nwr[name~"^道の駅"]'], on: 1, type: '道の駅', t: g => /^道の駅/.test(g.name || '') },
  { k: '自転車店', q: ['nwr[shop=bicycle]'], type: '店', t: g => g.shop === 'bicycle' },
  { k: '最寄り駅', q: ['nwr[railway~"^(station|halt)$"][station!=subway]'], type: '駅', r: 3000, t: g => /^(station|halt)$/.test(g.railway || '') },
  { k: 'ホテル、宿', q: ['nwr[tourism~"^(hotel|hostel|guest_house|motel)$"]'], type: '仮眠', r: 2000, t: g => /^(hotel|hostel|guest_house|motel)$/.test(g.tourism || '') },
  { k: '快活CLUB、ネットカフェ', q: ['nwr[amenity=internet_cafe]', `nwr[name~"${NC}"]`], type: '仮眠', r: 2000, t: g => !g.shop && (g.amenity === 'internet_cafe' || new RegExp(NC).test(g.name || '')) },
  { k: '入浴施設', q: ['nwr[amenity=public_bath]'], type: '仮眠', r: 2000, t: g => g.amenity === 'public_bath' },
];
// 有志が運営する公開サーバー。使う時間とメモリを小さく申告しないと、混雑時に504で断られる
const OP = ['https://ovp.dresel.systems/api-as/interpreter', 'https://overpass.private.coffee/api/interpreter'];
let opGood = 0; const wait = ms => new Promise(r => setTimeout(r, ms));
async function overpass(q) {
  let er; for (let k = 0; k < 3; k++) { if (k) await wait([0, 2500, 6000][k] * (overpass.pace ?? 1)); for (let i = 0; i < OP.length; i++) { const n = (opGood + i) % OP.length; try { const r = await J(OP[n], { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) }, 35000); if (!Array.isArray(r?.elements)) throw new Error('検索サービスが混んでいます'); if (r.remark && /error|timed out/i.test(r.remark)) throw new Error('検索に時間がかかりすぎました'); opGood = n; return r; } catch (e) { er = e; } } }
  throw er;
}
export const setPace = v => { overpass.pace = v; };
/** ルートを約5kmの四角に分け、25kmずつ調べる。失敗した区間は miss に入れて、残りは続ける */
export async function searchPOI(p, trk, { ranges, have = [], radius, cats, onPart }) {
  const found = new Map(have.map(x => [x.id, x])), parts = [], miss = []; for (const [a, b] of ranges) { const n = Math.max(1, Math.ceil((b - a) / 25)); for (let i = 0; i < n; i++) parts.push([a + (b - a) * i / n, a + (b - a) * (i + 1) / n]); }
  const fs = cats.filter(c => c.fq), ask = fs.length > 1 ? [...cats.filter(c => !c.fq), { q: [fqq(fs.map(c => c.fq).join('|'))] }] : cats; /* 飲食店は1回の問い合わせにまとめる(混んだサーバーで断られにくい) */
  const list = () => [...found.values()].sort((x, y) => x.km - y.km); let next = 0, done = 0, bad = 0, last;
  const one = async ([a, b]) => {
    const n = Math.max(1, Math.ceil((b - a) / 5)), body = []; for (let i = 0; i < n; i++) { const L = trk.slice(a + (b - a) * i / n, a + (b - a) * (i + 1) / n); let s = 90, w = 180, e = -180, t = -90; for (const q of L) { s = Math.min(s, q[0]); t = Math.max(t, q[0]); w = Math.min(w, q[1]); e = Math.max(e, q[1]); } for (const c of ask) { const d = (Math.max(radius, c.r || 0) + 30) / 111000, dx = d / Math.cos(s * Math.PI / 180), bb = [s - d, w - dx, t + d, e + dx].map(x => x.toFixed(4)).join(); for (const q of c.q) body.push(`${q}(${bb});`); } }
    const r = await overpass(`[out:json][timeout:25][maxsize:67108864];(${body.join('')});out center tags;`);
    for (const x of r.elements) { const lat = x.lat ?? x.center?.lat, lon = x.lon ?? x.center?.lon, g = x.tags || {}; if (lat == null) continue; const c = cats.find(c => c.t(g)); if (!c) continue; const lim = Math.max(radius, c.r || 0) / 1000 + 0.02, near = trk.nearest(lat, lon); if (!near) continue;
      for (const h of near.all.filter(h => h.km >= a - 0.2 && h.km <= b + 0.2 && h.d <= lim)) { const nm = String(g.name || g.brand || g.operator || c.k).normalize('NFKC').replace(/快活\s*(クラブ|CLUB)/i, '快活CLUB'), id = `${x.type}${x.id}@${Math.round(h.km)}`; if (found.has(id) || [...found.values()].some(f => f.name === nm && Math.abs(f.km - h.km) < 0.08)) continue;
        const br = trk.bearing(Math.max(0, h.km - 0.05), 0.1), c0 = trk.at(h.km), an = Math.atan2((lon - c0[1]) * Math.cos(lat * Math.PI / 180), lat - c0[0]) * 180 / Math.PI, side = ((an - br + 540) % 360) - 180 >= 0 ? '右' : '左';
        found.set(id, { id, km: h.km, d: h.d, side, name: String(nm).slice(0, 80) + (g.branch && !String(nm).includes(g.branch) ? ' ' + g.branch : ''), cat: c.k, type: c.type, lat, lon, oh: g.opening_hours || '', ...(g.toilets === 'yes' || g['toilets:wheelchair'] === 'yes' ? { wc: 1 } : {}) }); } }
  };
  const work = async () => { while (next < parts.length) { const k = parts[next++]; if (bad >= 2) { miss.push(k); continue; } try { await one(k); bad = 0; } catch (e) { last = e; bad++; miss.push(k); } done++; onPart?.(done, parts.length, list()); } };
  const OF = Promise.all(ranges.map(([a, b]) => SP.near(trk, radius / 1000 + .02, a, b))).then(x => x.flat()).catch(() => []); await Promise.all([work(), work(), work()]); const shops = await OF; miss.sort((x, y) => x[0] - y[0]); const M = []; for (const [a, b] of miss) { const m = M.at(-1); if (m && Math.abs(m[1] - a) < 0.01) m[1] = b; else M.push([a, b]); }
  return { list: SP.merge(list(), shops, { cats: cats.map(c => c.k), radius: radius / 1000 }), miss: M, error: last?.message };
}
/** 24時間営業と分かっているか */
export const is24 = oh => /^(24\/7|((Mo-Su|PH)[, ]*)*00:00-24:00)$/.test((oh || '').trim());
/** 営業時間を日本語に。「Mo-Fr 07:00-23:00」→「月〜金 7:00〜23:00」 */
export const ohJa = oh => is24(oh) ? '24時間営業' : String(oh || '').replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, d => ({ Mo: '月', Tu: '火', We: '水', Th: '木', Fr: '金', Sa: '土', Su: '日', PH: '祝' })[d]).replace(/月-日\s*/g, '').replace(/,祝\s/g, '、祝 ').replace(/\b(off|closed)\b/g, '休み').replace(/\b0(\d:)/g, '$1').replace(/\s*-\s*/g, '〜').replace(/\s*;\s*/g, '、').replace(/,\s*/g, '、').trim();
/** 営業時間。true=開いている false=閉まっている null=不明 */
export function isOpen(oh, dateMs) {
  if (!oh) return null; const s = oh.trim(); if (/^24\s*\/\s*7$/.test(s)) return true; if (/[A-Z][a-z]{2} \d|week|SH|easter|sunrise|sunset|"/.test(s)) return null;
  const d = new Date(dateMs + 9 * 36e5), wd = (d.getUTCDay() + 6) % 7, m = d.getUTCHours() * 60 + d.getUTCMinutes(), N = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']; const day = [null, null]; // 当日と前日
  for (const rule of s.split(';').map(x => x.trim()).filter(Boolean)) {
    const x = rule.match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:\s*-\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))?\s*,?\s*)*)(.*)$/); const sel = x[1].trim(), tm = x[2].trim(); let days = [0, 1, 2, 3, 4, 5, 6];
    if (sel) { days = []; for (const t of sel.split(',').map(y => y.trim()).filter(Boolean)) { const [a, b] = t.split('-').map(y => N.indexOf(y.trim())); if (a < 0) continue; for (let i = a; ; i = (i + 1) % 7) { days.push(i); if (b == null || i === b) break; } } if (!days.length) continue; }
    let v; if (/^(off|closed)$/i.test(tm)) v = []; else { v = []; for (const r of tm.split(',')) { const q = r.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/); if (!q) return null; let a = +q[1] * 60 + +q[2], b = +q[3] * 60 + +q[4]; if (b <= a) b += 1440; v.push([a, b]); } }
    if (days.includes(wd)) day[0] = v; if (days.includes((wd + 6) % 7)) day[1] = v;
  }
  return (day[0] || []).some(([a, b]) => m >= a && m < b) || (day[1] || []).some(([a, b]) => m + 1440 >= a && m + 1440 < b);
}

// ---------- 道引き(自転車)
export async function route(pts) {
  const r = await J(`https://routing.openstreetmap.de/routed-bike/route/v1/driving/${pts.map(q => q[1].toFixed(6) + ',' + q[0].toFixed(6)).join(';')}?overview=full&geometries=geojson&continue_straight=false`);
  if (r.code !== 'Ok' || !r.routes?.[0]) throw new Error('道が見つかりませんでした。'); const x = r.routes[0]; return { km: x.distance / 1000, legs: x.legs?.map(l => l.distance / 1000), pts: x.geometry.coordinates.map(c => [c[1], c[0], null]) };
}

// ---------- 圏外用の地図
const tx = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z), ty = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); };
export function corridorTiles(trk) { const s = new Set(); for (let z = 5; z <= 14; z++) for (let k = 0; k <= trk.total; k += z >= 13 ? 0.4 : 1) { const [la, lo] = trk.at(k), x = tx(lo, z), y = ty(la, z), r = z >= 14 ? 0 : 1; if (z === 13) { for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) s.add(`${z}/${x + dx}/${y + dy}`); } else for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) s.add(`${z}/${x + dx}/${y + dy}`); } return [...s]; }
export const MAP_CACHE = 'map-offline-v1';
export const tileKey = (z, x, y) => `https://tiles.openfreemap.org/offline/${z}/${x}/${y}.pbf`;
/** OpenFreeMapの決まり: 1回3,000枚・50MBまで、同時4本まで */
export async function saveOffline(trk, onProg, stop = () => false) {
  if (!('caches' in window)) throw new Error('このブラウザでは地図を保存できません。');
  const c = await caches.open(MAP_CACHE), OF = 'https://tiles.openfreemap.org/'; const put = async u => { const r = await fetch(u); if (!r.ok) throw new Error('地図を保存できませんでした。'); await c.put(u, r.clone()); return r; };
  const st = await (await put(OF + 'styles/liberty')).json(), pl = await (await put(OF + 'planet')).json(), tpl = pl.tiles[0];
  for (const x of ['.json', '.png', '@2x.json', '@2x.png']) await put(st.sprite + x).catch(() => { });
  const fonts = new Set(); st.layers.forEach(l => { const f = l.layout?.['text-font']; if (Array.isArray(f) && typeof f[0] === 'string') fonts.add(f.join()); }); for (const f of fonts) for (const r of ['0-255', '256-511', '8192-8447']) await put(st.glyphs.replace('{fontstack}', encodeURIComponent(f).replace(/%2C/g, ',')).replace('{range}', r)).catch(() => { });
  const all = corridorTiles(trk), todo = []; for (const k of all) if (!(await c.match(tileKey(...k.split('/'))))) todo.push(k); const lot = todo.slice(0, 2900); let bytes = 0, n = 0, i = 0, fail = 0, full = false;
  await Promise.all([0, 1, 2, 3].map(async () => { while (i < lot.length && !stop() && !full) { const [z, x, y] = lot[i++].split('/'); try { const r = await fetch(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y)); if (!r.ok && r.status !== 204 && r.status !== 404) throw 0; const b = r.ok && r.status !== 204 ? await r.arrayBuffer() : new ArrayBuffer(0); bytes += b.byteLength; await c.put(tileKey(z, x, y), new Response(b, { headers: { 'Content-Type': 'application/x-protobuf' } })); n++; } catch { fail++; } if (bytes > 48e6) full = true; onProg?.(all.length - todo.length + n, all.length, bytes); } }));
  return { saved: n, total: all.length, left: todo.length - n, fail, bytes, full };
}
