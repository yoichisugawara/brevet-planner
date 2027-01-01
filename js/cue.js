// キューシートの表(行の配列)から、積算距離、地点名、進路などの列を決めて読む。
// 団体ごとに見出しの言葉と列の並びが違うので、見出しだけでなく、列の中身(増え方、区間との足し算、PCなどの語)でも決める
import { plainName, closeMin } from './core.js';
const nk = s => String(s ?? '').normalize('NFKC'), sq = s => nk(s).replace(/\s+/g, ''), cl = s => String(s ?? '').replace(/[\uFE0E\uFE0F\u200B]/g, '').trim();
const num = v => { const s = nk(v).trim().replace(/(\d),(?=\d{3}(\D|$))/g, '$1'); return /^-?\d+(\.\d+)?(E-?\d+)?\s*(km)?$/i.test(s) ? parseFloat(s) : null; };
const HEAD = {
  km: /積算|累計|累積|総距離|合計|通算|^(ODO|TOTAL|KMTOTAL|ADD$)|^距離$/i, lap: /区間|^(LAP|LEG|TRIP|KMPARTIEL)/i, no: /^(NO\.?|№|番号|#|CUE)$/i,
  oc: /OPEN|CLOSE|OUVERT|FERMER|FERMETURE|オープン|クローズ|制限|関門|開閉|^PC[開閉]|^TIME$|時刻|\d:\d\dスタート$/i, shape: /交差点の?形|^(CR|形状?|TYPE)$/i,
  name: /通過点|地点|ポイント|交差点|場所|目印|名称|^POINTNAME|^POINT$/i, dir: /進路|方向|進行|^DIR/i, road: /ルート|道路|路線|^(ROUTE|RT$)/i, info: /情報|備考|その他|メモ|^(NOTES?|GUIDE|REMARKS?|MEMO)/i, sig: /信号|標識|^SIG/i, mark: /^LANDMARK/i,
};
const role = v => { const s = sq(v).slice(0, 14); if (!s) return null; if (/^地点までの/.test(s)) return /道路/.test(s) ? 'road' : null; if (s === '交差') return 'shape'; if (HEAD.oc.test(s) && !/情報|備考/.test(s)) return 'oc'; if (/距離/.test(s) && /区間/.test(s)) return 'lap'; for (const k of ['km', 'lap', 'no', 'shape', 'name', 'dir', 'road', 'info', 'sig', 'mark']) if (HEAD[k].test(s)) return k; return null; };
const LB = '[【\\[(]?\\s*', CTL = new RegExp(`^${LB}(PC\\s*[-‐]?\\s*\\d|PC\\s*[:】-]|CP\\s*\\d|CHECK\\s*\\d|通過(チェック|証明|確認)|チェックポイント|(フォト|PHOTO)\\s*(チェック|ポイント|コントロール|CHECK|POINT|CONTROL)|有人チェック|クイズ|シークレット|(コントロール|CONTROL)\\s*\\d+(?!\\d|\\s*と同じ))`, 'i');
const SRT = new RegExp(`^${LB}(スタート|START|D[ée]part|出発)`, 'i'), END = new RegExp(`^${LB}(ゴール|フィニッシュ|FINISH|GOAL|Arriv[ée]e?r?)(?!\\s*(受付|方面|まで|後|へ|地点|タイム|は|時))`, 'i');
const TAG = /^(PC\s*-?\s*\d+|D[ée]part|Arriv[ée]e?r?|START|FINISH|GOAL|CHECK\s*\d+|CP\s*\d+|スタート|ゴール)$/i;
const SYM = s => !nk(s).replace(/[┳┫┣┻╋┃━┬┤├┴┼│─十丁TYXSV＋+⊥〇○◎▼▽→←↑↓↷↶・\s]|[TYL+十]?字路|交差点|止まれ|止|踏切|[()]/gi, ''), DIR = s => /^[┳┫┣┻╋┃┬┤├┴┼│YＹ\s]*(斜め?|緩く)?(左|右|直|折|U|Uターン|道なり)/i.test(s) && s.length < 9 ? 1 : /^[←→↑↓↖↗↷↶⇐⇒]$/.test(s) ? 0.6 : 0;
const ARW = { '←': '左折', '→': '右折', '↑': '直進', '↖': '左斜前', '↗': '右斜前', '↷': '折り返し', '↶': '折り返し' };
/** 時刻の書き方をそろえる。Excelの日時の数値、6時00分、10日(日)19時24分、18/ 2:48、23）04：08 → H:MM */
export function times(v) {
  const s = nk(v).replace(/[‐‑–—−〜～]/g, m => /[〜～]/.test(m) ? '~' : '-').trim(), n = num(s);
  if (n != null) { if (!(n > 0 && n < 3 && /\./.test(s) || n > 36000 && n < 60000 && /\./.test(s))) return ''; const t = Math.floor((n % 1) * 1440 + 0.02) % 1440; return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
  return s.replace(/(\d{1,2})\s*時\s*(\d{1,2})\s*分/g, (_, h, m) => `${h}:${m.padStart(2, '0')}`).replace(/(\d{1,2})\s*時(?!\d|間|頃)/g, '$1:00').replace(/(\d)\s*:\s*(?=\d{2})/g, '$1:').replace(/\d{1,2}\s*日\s*(\([^)]{1,4}\))?\s*(?=\d{1,2}:\d{2})/g, '').replace(/\d{1,2}\s*\/\s*(\d{1,2}\s+)?(?=\d{1,2}:\d{2})/g, '').replace(/(^|[^\d:])\d{1,2}\)\s*(?=\d{1,2}:\d{2})/g, '$1');
}
/** 備考などの文から [_, オープン, クローズ] を探す。参考の時刻は ref */
export function limOf(text) {
  const s = times(text).replace(/オープン/g, 'OPEN').replace(/クローズ/g, 'CLOSE').replace(/(営業|お店|店舗)[^\d]{0,12}\d{1,2}:\d{2}\s*[~-]\s*\d{1,2}:\d{2}(\s*\([^)]*\))?/g, ''), T = '(\\d{1,2}:\\d{2})'; let m, r;
  if (m = s.match(new RegExp(`${T}\\s*※?\\s*[~-]\\s*(?:参考)?\\s*(?:CLOSE)?\\s*:?\\s*${T}`, 'i'))) r = [0, m[1], m[2]];
  else if (m = s.match(new RegExp(`OPEN\\s*:?\\s*${T}[^\\d]{0,12}CLOSE\\s*:?\\s*${T}`, 'i'))) r = [0, m[1], m[2]];
  else if (m = s.match(new RegExp(`CLOSE\\s*:?\\s*${T}`, 'i')) || s.match(new RegExp(`(?:^|[^\\d:\\s])\\s*~\\s*${T}`))) r = [0, null, m[1]];
  if (!r) return null; if (/参考/.test(s.slice(Math.max(0, m.index - 9), m.index + 8))) r.ref = true; return r;
}
// PDFでは「27.1 S」のように距離と次の列の文字がくっつくことがある。距離だけを残し、後ろは次の列の頭へ移す
function apart(rows) {
  const n = Math.max(0, ...rows.slice(0, 400).map(r => r?.length || 0)), fix = []; for (let j = 0; j < n; j++) { let a = 0, t = 0, all = 0; for (const r of rows) { const s = nk(r?.[j]).trim(); if (!s) continue; all++; if (num(s) != null) a++; else if (/^\d{1,4}\.\d{1,2}\s+\D/.test(s)) t++; } if (t > 2 && a + t > all * 0.7) fix.push(j); }
  const tg = []; for (let j = 0; j < n; j++) if (rows.filter(r => /^\d{1,3}\s+(PC\s*\d+|start|finish|goal)$/i.test(nk(r?.[j]).trim())).length > 1) tg.push(j);
  if (tg.length) rows = rows.map(r => { const o = [...(r || [])]; for (const j of tg) { const m = nk(o[j]).trim().match(/^(\d{1,3})\s+(\D.*)$/); if (m) { o[j] = m[1]; o[j + 1] = [m[2], cl(o[j + 1])].filter(Boolean).join(' '); } } return o; });
  return fix.length ? rows.map(r => { const o = [...(r || [])]; for (const j of fix) { const m = nk(o[j]).trim().match(/^(\d{1,4}\.\d{1,2})\s+(\D.*)$/s); if (m) { o[j] = m[1]; o[j + 1] = [m[2], cl(o[j + 1])].filter(Boolean).join(' '); } } return o; }) : rows;
}
// 積算距離の列。下へ行くほど増え、区間距離を足した値と合う列を選ぶ。途中で戻る列(前のPCからの距離など)は選ばない
function kmCols(rows, hi, H, n) {
  const C = []; for (let j = 0; j < n; j++) { const L = []; for (let i = hi + 1; i < rows.length; i++) { const v = num(rows[i]?.[j]); if (v != null && v >= 0 && v < 5000) L.push([i, v]); } if (L.length > 1) C.push({ j, L, m: new Map(L) }); }
  let best = null;
  for (const c of C) { if (H[c.j] === 'no' || H[c.j] === 'oc') continue;
    let k = 1, one = 0, back = 0; while (k < c.L.length && c.L[k][1] >= c.L[k - 1][1] - 0.35) { if (c.L[k][1] - c.L[k - 1][1] === 1) one++; if (c.L[k][1] < c.L[k - 1][1] - 0.01) back++; k++; }
    if (k < 2 || back > k * 0.1 || one > (k - 1) * 0.8 && k > 4 || c.L[k - 1][1] - c.L[0][1] < 1) continue;
    let lap = null; for (const l of C) if (l !== c) { let ok = 0, all = 0; for (let i = 1; i < k; i++) { const v = l.m.get(c.L[i][0]); if (v == null) continue; all++; if (Math.abs(c.L[i][1] - c.L[i - 1][1] - v) < 0.16) ok++; } if (all > k * 0.6 && ok > all * 0.7 && ok / all > (lap?.r || 0)) lap = { j: l.j, r: ok / all }; }
    const sc = k * (1 + (lap ? 0.6 : 0) + (H[c.j] === 'km' ? 0.6 : H[c.j] && H[c.j] !== 'km' ? -0.5 : 0)) + Math.min(c.L[k - 1][1], 600) / 100;
    if (!best || sc > best.sc + 1e-9) best = { j: c.j, lap: lap?.j, sc, k }; }
  return best;
}
function findHead(rows) { let b = null; for (let i = 0; i < Math.min(rows.length, 90); i++) { const R = new Set(), H = []; (rows[i] || []).forEach((v, j) => { const k = role(v); if (k) { H[j] = k; R.add(k); } }); const s = R.size + (R.has('km') ? 1 : 0) + (R.has('name') ? 1 : 0); if (R.size >= 2 && (R.has('km') || R.has('lap')) && s > (b?.s || 2)) b = { i, H, s }; if (b && i > b.i + 3) break; } return b; }
// 出発時刻が書かれていないとき、2か所以上の締め切りが同じ出発時刻を指していれば、それを使う
function startOf(cues) { const L = cues.slice(1, -1).filter(c => CTL.test(nk(plainName(c.name)))).map(c => [c.km, c.lim || limOf(c.info)]).filter(x => x[1]).map(([km, l]) => { const [h, m] = l[2].split(':').map(Number); return (((h * 60 + m - closeMin(km)) % 1440) + 1440) % 1440; }), t = Math.round(L[0] / 30) * 30; return L.length > 1 && L.every(v => Math.abs(v - t) <= 4) ? t % 1440 : null; }
// 見出しが2段に分かれているとき、上か下の段の言葉も合わせる
function twoHead(rows, hd) { const X = [...(rows[hd.i] || [])]; for (const i of [hd.i - 1, hd.i + 1]) { const r = rows[i] || []; if (r.filter(v => role(v)).length < 2 || r.some(v => num(v) != null)) continue; r.forEach((v, j) => { const k = role(v); if (k && !hd.H[j]) { hd.H[j] = k; X[j] = v; } }); if (i > hd.i) hd.i2 = i; } hd.X = X; return hd; }
/** 読んだ結果を、出発の組ごとに返す。読めなければ [] */
export function readCueSheets(rows) {
  rows = apart(rows);
  const hd = findHead(rows); if (!hd) return []; twoHead(rows, hd); const hi = hd.i, H = hd.H, n = Math.max(...rows.slice(hi, hi + 200).map(r => r?.length || 0)), K = kmCols(rows, hi, H, n); if (!K) return [];
  const body = rows.slice(hi + 1), at = (r, j) => j == null ? '' : cl(r?.[j]); let D = body.filter(r => num(r?.[K.j]) != null); const e0 = D.findIndex((r, i) => i && r.some(v => END.test(nk(cl(v))))); if (e0 > 0) D = D.slice(0, e0 + 1);
  // 列の中身を数える
  const S = Array.from({ length: n }, (_, j) => { const o = { j, fill: 0, ctl: 0, sym: 0, dir: 0, tag: 0, len: 0, num: 0 }; for (const r of D) { const s = at(r, j), t = nk(s).trim(); if (!t || /^[-―ー]+$/.test(t)) continue; o.fill++; o.len += t.length; if (num(t) != null) o.num++; if (CTL.test(t) || SRT.test(t) || END.test(t)) o.ctl++; if (SYM(t)) o.sym++; o.dir += DIR(t); if (TAG.test(t)) o.tag++; } return o; });
  for (const o of S) if (!H[o.j] && o.j !== K.j && o.fill > 1) { let t = 0; for (const r of D) if (/OPEN|CLOSE/i.test(nk(at(r, o.j))) && limOf(at(r, o.j))) t++; if (t > 1 && t > o.fill * 0.7) H[o.j] = 'oc'; }
  const fr = o => o.fill / D.length, free = S.filter(o => o.fill && o.j !== K.j && o.j !== K.lap && H[o.j] !== 'no' && H[o.j] !== 'oc' && o.num < o.fill * 0.6), take = (f, min) => { let b = null; for (const o of free) { if (o.used) continue; const s = f(o); if (s > min && (!b || s > b.s)) b = { o, s }; } if (b) b.o.used = 1; return b?.o.j; };
  const tag = take(o => o.tag > 1 && o.tag >= o.fill * 0.9 ? 1 : 0, 0);
  const dir = take(o => o.dir / o.fill * (0.4 + 0.6 * fr(o)) + (H[o.j] === 'dir' ? 0.25 : 0), 0.3);
  const hn = S.map(o => H[o.j] === 'name' || !H[o.j] && H[o.j - 1] === 'name' && fr(S[o.j - 1]) < 0.5 ? 1 : 0);
  let name = take(o => (hn[o.j] ? 1.8 : 0) + Math.min(o.ctl, 5) * 0.4 + fr(o) * 0.6 - o.sym / o.fill * 1.6 - (['road', 'sig', 'mark', 'shape'].includes(H[o.j]) ? 1.5 : 0), 0.3);
  const shape = take(o => (H[o.j] === 'shape' ? 1 : 0) + o.sym / o.fill * (0.3 + fr(o)) - (['info', 'road', 'sig', 'mark'].includes(H[o.j]) ? 2 : 0), 0.35);
  let info = H[name] === 'info' && !hn[name] ? null : undefined;
  if (info === null && shape != null && fr(S[shape]) > 0.5 && !D.every(r => /^[←→↑↓┃\s]*$/.test(at(r, shape)))) { info = name; name = shape; } else info = take(o => (H[o.j] === 'info' ? 2 : 0) + (H[o.j] ? 0 : Math.min(1, o.len / o.fill / 20) * 0.5) - (['road', 'sig', 'shape', 'mark'].includes(H[o.j]) ? 2 : 0), 0.3);
  if (name == null) return [];
  const road = take(o => (H[o.j] === 'road' ? 1 : 0) + (H[o.j] === 'dir' ? 0.5 : 0), 0.4);
  // 制限時刻の列。オープンとクローズの組が並んでいれば、出発の組が複数ある
  const oc = S.filter(o => H[o.j] === 'oc' && o.fill).map(o => ({ j: o.j, h: sq(hd.X[o.j]) })), G = [];
  for (const o of oc) { const op = /OPEN|OUVERT|オープン|開$|開始/i.test(o.h), cs = /CLOSE|FERME|クローズ|閉$|制限|関門/i.test(o.h), g = G.at(-1); if (op && !cs && !/開閉/.test(o.h)) G.push({ o: o.j }); else if (cs && !op && g && g.o != null && g.c == null) g.c = o.j; else if (cs && !op) G.push({ c: o.j }); else G.push({ b: o.j }); }
  const alt = oc.length && oc.every(o => /\d:\d\dスタート$/.test(o.h)); if (alt) G.unshift({}); if (!G.length) G.push({});
  const pre = rows.slice(0, hi).flat().map(cl).filter(Boolean), under = (re, f) => { for (let i = 0; i < hi; i++) for (const [j, v] of (rows[i] || []).entries()) if (sq(v).length < 12 && re.test(sq(v))) { const x = f(rows[i + 1]?.[j]); if (x) return x; } return null; }, raw = under(/^タイトル$/, v => cl(v)) || pre.find(v => /BRM/i.test(nk(v)) && v.length < 160 && v[0] !== '\u2063') || pre.find(v => v.length > 3 && num(v) == null && v[0] !== '\u2063') || '';
  const title0 = raw.replace(/^\s*[SＳVＶ][\d.]+\s*[（(](.*?)(20\d{2}\/\d{1,2}\/\d{1,2})?\s*[）)]\s*$/s, '$1').replace(/\s+[SＳ]\d[\d.]*\s*[（(][\d/]+[）)]\s*$/, '').replace(/\s+(Ver|V|Rev|第?\d+版)[.\s]*\d.*$/is, '').replace(/\s+/g, ' ').trim().slice(0, 100), P = pre.map(nk).join(' | ');
  const T = nk(title0), mk = (y, m, d) => +m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 ? `${y}-${String(+m).padStart(2, '0')}-${String(+d).padStart(2, '0')}` : null, held = under(/開催日/, v => { const n = num(v); if (n > 36000 && n < 60000) return new Date(Math.round((n - 25569) * 864e5)).toISOString().slice(0, 10); const m = nk(v).match(/(20\d{2})\D(\d{1,2})\D(\d{1,2})/), q = nk(v).match(/^\s*(\d{1,2})\/(\d{1,2})\s*$/), Y = P.match(/20\d{2}/); return m ? mk(m[1], m[2], m[3]) : q && Y && mk(Y[0], q[1], q[2]); }), flat = P.match(/開催日.*?\s(?:(20\d{2})\/)?(\d{1,2})\/(\d{1,2})\s+\d{3,4}\s+(\S+)\s+(\d{1,2}:\d{2})/s);
  const d1 = T.match(/(20\d{2})\D{0,6}BRM\s*(\d{1,2})(\d{2})/i), d2 = P.match(/BRM\s*(\d{1,2})(\d{2})(?!\d)/i), d3 = held || flat && mk(flat[1] || P.match(/20\d{2}/)?.[0], flat[2], flat[3]) || P.match(/(20\d{2})[年/.](\d{1,2})[月/.](\d{1,2})日?\s*開催/), y = T.match(/20\d{2}/) || P.match(/(20\d{2})[年/]\d{1,2}[月/]/);
  const serDay = () => { if (!d2) return null; for (const r of rows.slice(0, hi)) for (const v of r || []) { const n = num(v); if (n > 40000 && n < 60000) { const d = new Date(Math.round((Math.floor(n) - 25569) * 864e5)).toISOString().slice(0, 10); if (d.slice(5) === `${d2[1].padStart(2, '0')}-${d2[2]}`) return d; } } return null; };
  const date = d1 ? mk(d1[1], d1[2], d1[3]) : typeof d3 === 'string' ? d3 : d3 ? mk(d3[1], d3[2], d3[3]) : serDay() ? serDay() : d2 && y ? mk(nk(y[0]).match(/\d{4}/)[0], d2[1], d2[2]) : null;
  // Excelでは開催日が日付の数値で入っていることがある。BRM1017 の月日と同じものだけを使う
  const title = flat && /^ver/i.test(title0) ? flat[4] : title0;
  const t0 = under(/スタート時間|出発時刻|スタート時刻/, times), t1 = times(P).match(/(\d{1,2}:\d{2})\s*(?:スタート|START|出発)/i)?.[1];
  const hmin = s => { const m = s && s.match(/(\d{1,2}):(\d{2})/); return m && +m[1] < 24 ? +m[1] * 60 + +m[2] : null; };
  return G.map((g, gi) => {
    const cues = []; let skipped = 0, end = false, warn = null, alt2 = 0, gone = 0, s0 = null;
    for (const r of body) { let km = num(r?.[K.j]); const tg = nk(at(r, tag)).trim(); let raw = at(r, name), nmLim = null; { const m = raw.match(/^【([^】]{1,20})】\s*(?=(PC|ＰＣ|CP|通過|フォト|コントロール)\s*[-－]?[\d０-９])/i); if (m && !CTL.test(nk(m[1]))) raw = `${raw.slice(m[0].length)}（${m[1]}）`; }
      if (km == null) { if (cues.length || ![raw, tg].some(s => SRT.test(nk(s)))) continue; km = 0; }
      let nm = raw, inf = at(r, info), dr = at(r, dir), sh = shape !== name ? at(r, shape) : ''; dr = ARW[dr] || dr;
      if (!nm && !sh && !inf && !dr) continue; if (end) { skipped++; continue; }
      // PCなどの印がほかの列にあるとき、地点名に足す
      const c0 = nk(nm), own = CTL.test(c0) || SRT.test(c0) || END.test(c0), iq = nk(inf); let mark = '';
      if (TAG.test(tg) && !own && CTL.test(tg)) mark = tg; else if (!own && !TAG.test(tg)) { const m = (CTL.test(iq) || END.test(iq) || (!nm || SYM(nm)) && !cues.length && SRT.test(iq)) && iq.match(/^[【\[(]?\s*([^】\])(：:\s【]{2,14}?\s*\d*[a-zA-Z]?)(?=[】\])(（：:\s【]|$)/); if (m || CTL.test(iq)) { if (!nm || SYM(nm) || DIR(nk(nm)) || name === shape) { nm = inf; inf = name === shape ? '' : inf; } else if (CTL.test(iq)) mark = m ? m[1].trim() : iq.match(CTL)?.[1] || ''; } }
      nm = nm.replace(/^\s*[【\[]\s*([^】\]]{2,14})\s*[】\]]\s*/, (a, t) => CTL.test(nk(t)) || SRT.test(nk(t)) || END.test(nk(t)) ? t.trim() + ' ' : a).replace(/^(PC|ＰＣ)[\s　]+(?=[\d０-９])/, '$1'); if (mark) nm = `${mark} ${nm}`.trim();
      // 「通過チェック1」だけのときは、進路やルートの列に書かれた場所を足す
      const only = nk(plainName(nm)).replace(/\s/g, ''), rd = at(r, road); let rd2 = rd; if (nm.length < 9 && (CTL.test(only) || SRT.test(only) || END.test(only)) && /^(PC|CP|CHECK|通過チェック|START|FINISH|GOAL|スタート|ゴール)\d*$/i.test(only)) { if (dr.length > 4 && !DIR(nk(dr))) { nm += ' ' + dr; dr = ''; } else if (rd.length > 7) { nm += ' ' + (rd.length > 28 ? rd.slice(0, 27) + '…' : rd); inf = [rd, inf].filter(Boolean).join(' '); rd2 = ''; } }
      // 地点名の後ろに「14:42-16:54」と書く団体もある。名前から外して、制限時刻として使う
      if (CTL.test(nk(nm)) || SRT.test(nk(nm)) || END.test(nk(nm)) || !cues.length) { const m = nm.match(/^(.{3,}?)\s*[（(]?\s*((?:参考[：:\s]*)?\d{1,2}[:：]\d{2}\s*[-~～〜－ー–]\s*\d{1,2}[:：]\d{2})\s*[)）]?\s*(.*)$/s); if (m && limOf(m[2])) { nmLim = limOf(m[2]); nm = (m[1] + (m[3] ? ' ' + m[3] : '')).trim(); inf = `${m[2].trim()} ${inf}`.trim(); } }
      const sd = nm.match(/^(\S{2,10}?)【(左側|右側)】\s*/); if (sd) { nm = `${sd[1]} ${nm.slice(sd[0].length)}`; inf = `${sd[2]} ${inf}`.trim(); } if (CTL.test(nk(nm)) || END.test(nk(nm))) { const m = nm.match(/^(.{6,}?)\s*(※.*|レシート取得.*)$/s); if (m) { nm = m[1].trim(); inf = `${m[2]} ${inf}`.trim(); } }
      if (!cues.length || END.test(nk(nm))) nm = nm.replace(/\s*(Open\s.*\d[:：]\d{2}.*|\d{1,2}[:：]\d{2}\s*(順次)?スタート.*)$/is, m => { inf = `${inf} ${m.trim()}`.trim(); return ''; }).replace(/\s*([~～〜]\s*)?\d{1,2}[:：]\d{2}\s*([(（]?\s*[~～〜].*)?$/, m => { inf = `${inf} ${m.trim()}`.trim(); return ''; });
      if (/有人チェック/.test(iq) && (!nm || name === shape || SYM(nm)) && !CTL.test(nk(nm))) nm = '有人チェック';
      const bare = nk(plainName(nm)), isEnd = END.test(bare) || END.test(tg) || END.test(nk(at(r, info))) || END.test(nk(dr)) || cues.length > 1 && /[^一-龠ぁ-んァ-ヶ]ゴール$/.test(nk(nm).trim());
      if (/^[←→↑↓○◯〇◎\s]*$/.test(nm)) nm = ''; if (!nm) nm = (/^[←→↑↓○◯〇◎\s]*$/.test(sh) ? '' : sh) || (inf && inf.length < 24 && dr.length < 4 ? inf : '') || dr || inf.slice(0, 20); if (nm === inf) inf = ''; let lim = nmLim;
      // 制限時刻。列が分かれていれば、備考の後ろに「9:18～11:12」の形で足す
      const J = (a, b) => [a, b].filter(Boolean).join(' ');
      if (g.b != null) { const x = at(r, g.b); lim = limOf(x) || lim; if (x && (alt ? /\d:\d\d/.test(nk(x)) : !/^[-\s]*$/.test(nk(x)))) { const t = times(x), l = limOf(x); if (alt) inf = inf.replace(/[（(]?\s*(参考)?[：:\s]*\d{1,2}[:：]\d{2}\s*[-~～〜]\s*\d{1,2}[:：]\d{2}[^)）]*[)）]?/, '').trim(); inf = J(inf, l || !/^\D*\d{1,2}:\d{2}\D*$/.test(t) ? x : `${/参考/.test(nk(x)) ? '参考' : ''}CLOSE ${t.match(/\d{1,2}:\d{2}/)[0]}`); } lim ||= limOf(inf); }
      else if (g.o != null || g.c != null) { const X = at(r, g.o), Y = at(r, g.c), a = times(X).match(/\d{1,2}:\d{2}/)?.[0], b = times(Y).match(/\d{1,2}:\d{2}/)?.[0], rf = /参考|^\(/.test(nk(Y).trim()) ? '参考' : ''; if (a && b) inf = J(inf, `${rf}${a}～${b}`); else if (b) inf = J(inf, `${rf}CLOSE ${b}`); else if (a) inf = J(inf, `OPEN ${a}`); if (b) { lim = [0, a || null, b]; if (rf) lim.ref = true; } }
      // 途中で距離が戻り、少し先の行が戻る前から続いているときは、間の行は別の道や取りやめた道の案内
      if (!gone && cues.length && K.lap != null && km < cues.at(-1).km - 0.35) { const p = cues.at(-1).km0, at0 = body.indexOf(r); let j = -1; for (let q = at0 + 1; q < Math.min(body.length, at0 + 16); q++) { const v = num(body[q]?.[K.j]), l = num(body[q]?.[K.lap]); if (v != null && l != null && l >= 0 && v > p && Math.abs(p + l - v) < 0.06) { j = q; break; } } if (j > 0 && !body.slice(at0, j).some(x => x.some(c => CTL.test(nk(cl(c))) || END.test(nk(cl(c)))))) { gone = j - at0; alt2 += gone; } }
      if (gone > 0) { gone--; continue; }
      if (cues.length && km < cues.at(-1).km - 0.35) warn = `${cues.at(-1).km}kmの次が${Math.round(km * 10) / 10}kmになっています`;
      if (!cues.length) s0 = [g.b != null && limOf(at(r, g.b))?.[1], g.o != null && times(at(r, g.o)), limOf(iq)?.[1], times(nk(raw)).match(/\d{1,2}:\d{2}/)?.[0], times(iq).match(/\d{1,2}:\d{2}/)?.[0]];
      if (isEnd && cues.length > 1) end = true; /* ゴールの後ろは別の経路の案内 */
      cues.push({ km0: km, km: Math.round(km * 10) / 10, name: nm, dir: dr, road: rd2, info: inf, ...(lim ? { lim } : {}), ...(end ? { kind: 'end' } : {}) }); }
    if (cues.length < 2) return null; const first = s0.map(hmin), start = (G.length > 1 ? first[0] ?? first[1] : null) ?? hmin(times(T).match(/\d{1,2}:\d{2}/)?.[0]) ?? first.find(v => v != null) ?? hmin(t0) ?? hmin(t1) ?? null, back = start == null ? startOf(cues) : null;
    return { title, start: start ?? back, ...(back != null ? { startGuess: true } : {}), date, cues: cues.map(({ kind, km0, ...c }) => c), total: cues.at(-1).km, ...(skipped ? { skipped } : {}), ...(warn ? { odd: warn } : {}), ...(alt2 ? { alt: alt2 } : {}), ...(end || /ゴール|GOAL|FINISH/i.test(nk(cues.at(-1).name + cues.at(-1).info)) ? {} : { noGoal: true }) };
  }).filter(Boolean);
}
export const readCueSheet = rows => readCueSheets(rows)[0] || null;
