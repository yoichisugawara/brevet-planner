// 休憩場所の自動選び。距離か時間の目安ごとに、通過時刻と店の左右から候補を選ぶ(AIは使わない)
export const CONV = /セブン|ファミリーマート|ファミマ|ローソン|ミニストップ|デイリー|セイコーマート|ポプラ|ニューデイズ|NewDays|コンビニ/i;
export const DEF = { km: 40, h: 2.5, rest: 10, meal: true, mrest: 30, gap: 25 };
const FOOD = ['牛丼', 'ファミレス', 'ファストフード', '食事'], fmt = m => m >= 60 ? `${Math.floor(m / 60)}時間${Math.round(m % 60) ? Math.round(m % 60) + '分' : ''}` : Math.round(m) + '分';
export const lastMsg = (a, b, goal) => `${goal ? 'ゴールまでの' : 'この先'}${(b - a).toFixed(0)}km、コンビニがありません`;
const sideOf = n => /左/.test(n) ? '左' : /右/.test(n) ? '右' : '';
/**
 * points: 計画の地点、timeAt(km): 今の計画での通過時刻(分)、pois: 検索結果、miss: 調べられていない区間、open(oh, 分): 営業中か
 * 戻り値 stops: [{km, x, alts, rest, why, last}]、notes: [文]
 */
export function suggest({ points, total, timeAt, pois, miss = [], opt = {}, open = () => null }) {
  const o = { ...DEF, ...opt }, notes = [], stops = []; const after = []; /* コンビニが長くない区間の、すぐあとの店 */ const KM = o.km > 0 ? o.km : Infinity, MIN = o.h > 0 ? o.h * 60 : Infinity; if (KM === Infinity && MIN === Infinity && !(o.gap > 0)) return { stops, notes };
  // 計画に入っている店も候補にする。同じ店が検索結果にもあれば、計画の方を使う
  const own = points.filter(q => ['コンビニ', '食事', '道の駅', 'トイレ', '店', '補給'].includes(q.type)).map(q => { const m = pois.find(x => Math.abs(x.km - q.km) < .35 && (x.type === q.type) && (q.src === x.id || Math.abs(x.km - q.km) < .2 || q.name.slice(0, 4) === x.name.slice(0, 4))); return { id: q.id, own: q.id, km: q.km, name: q.name, cat: q.type, type: q.type, side: sideOf(q.name) || m?.side || '', d: m?.d ?? 0, oh: m?.oh || '', lat: m?.lat, lon: m?.lon, src: m?.id, rest: q.rest || 0 }; });
  const all = [...own, ...pois.filter(x => !own.some(w => w.src === x.id))].filter(x => x.km > .5 && x.km < total - 1).sort((a, b) => a.km - b.km);
  const stopT = q => ['レシート', '有人'].includes(q.type) || q.rest > 0; const fixed = points.filter(q => q.km > .5 && q.km < total - .5 && stopT(q)).map(q => ({ km: q.km, rest: 0 }));
  const added = km => stops.reduce((s, x) => s + (x.km < km - 1e-6 ? x.rest : 0), 0), T = km => timeAt(km) + added(km), ok = x => !x.gone && !/^(サークルK|サンクス)/.test(x.name) /* 2018年までに終わった店名 */ && open(x.oh, T(x.km)) !== false, blind = (a, b) => miss.some(m => m[0] < b - .5 && m[1] > a + .5);
  const right = x => x.d < .03 && x.side !== '右' ? 0 : x.side === '右' ? 1 : 0, isC = x => (x.cat === 'コンビニ' || x.type === 'コンビニ') && (x.own || !/銀行|信用金庫|信金|信用組合|農協|郵便局/.test(x.name)) /* 種別が間違って登録されている */, nx = b => b.e ? '' : `次は${b.km.toFixed(1)}kmの${b.pc || `${b.name}${b.side && !sideOf(b.name) ? `（${b.side}側）` : ''}`}です。`;
  // 1. コンビニが長くない区間の手前
  if (o.gap > 0) {
    const pc = points.filter(q => ['レシート', '有人'].includes(q.type) && CONV.test(q.name)).map(q => ({ km: q.km, pc: q.name })), c = [...all.filter(x => isC(x) && ok(x)), ...pc].sort((a, b) => a.km - b.km), K = [{ km: 0, s: 1 }, ...c, { km: total, e: 1 }];
    for (let i = 1; i < K.length; i++) { const a = K[i - 1], b = K[i], g = b.km - a.km; if (g < o.gap) continue; if (blind(a.km, b.km)) { notes.push(`${a.km.toFixed(0)}〜${b.km.toFixed(0)}kmには、店を調べられていない区間があります。コンビニがないとは限りません。`); continue; }
      const far = lastMsg(a.km, b.km, b.e); if (a.s) { notes.push(`${b.e ? 'ゴールまで、ルート沿いにコンビニが見つかりません。' : `${nx(b).replace('次は', '最初のコンビニは')}スタートからそこまで、ルート沿いにコンビニがありません。`}補給は出発前に済ませておくと安心です。`); if (!b.e && !b.pc) after.push([b, g]); continue; }
      if (!b.e && !b.pc) after.push([b, g]);
      const near = c.filter(x => x.km > a.km - 3 && x.km <= a.km), P = near.find(x => x.pc && a.km - x.km < 1); if (P) { notes.push(`${P.pc}がラストコンビニです。${far}。${nx(b)}`); continue; }
      const L = near.filter(x => !x.pc).sort((x, y) => right(x) - right(y) || y.km - x.km); if (!L.length) continue; const x = L[0]; stops.push({ km: x.km, x, alts: L.slice(1, 5), rest: x.rest || o.rest, last: lastMsg(x.km, b.km, b.e), to: b.km, goal: !!b.e, why: `ラストコンビニ。${lastMsg(x.km, b.km, b.e)}${x !== L.find(y => y.km === a.km) && right(a) ? '。最後の店は右側なので、手前の左側を選びました' : ''}` }); } }
  // 2. 目安ごとに選ぶ。すでに休むことになっている地点を過ぎたら、そこから数え直す
  let last = 0, meals = []; const mealAt = t => { const m = ((t % 1440) + 1440) % 1440; return m >= 660 && m <= 810 ? '昼' : m >= 1050 && m <= 1170 ? '夕' : ''; };
  if (KM < Infinity || MIN < Infinity) for (let n = 0; n < 200 && last < total; n++) {
    const t0 = T(last) + (stops.find(s => s.km === last)?.rest || points.filter(q => Math.abs(q.km - last) < .01).reduce((s, q) => s + (q.rest || 0), 0)); let tgt = Math.min(total, last + KM); if (MIN < Infinity) for (let k = last; k <= tgt; k += .5) if (T(k) - t0 > MIN) { tgt = k; break; }
    const D = Math.max(3, tgt - last), next = [...fixed, ...stops, { km: total }].map(x => x.km).filter(k => k > last + .3).sort((a, b) => a - b)[0]; if (next <= last + D * 1.2) { last = next; continue; }
    const score = x => { const t = T(x.km), m = o.meal && mealAt(t), day = Math.floor(t / 1440) + m, food = FOOD.includes(x.cat), M = m && !meals.includes(day); return Math.abs(x.km - tgt) / D * (x.km > tgt ? 1.5 : 1) + right(x) * .3 + (x.d > .3 ? .25 : x.d > .1 ? .1 : 0) + (food ? (M ? -.45 : .4) : 0) + (/トイレ/.test(x.cat) ? .35 : 0) + (x.cat === '道の駅' && open(x.oh, t) == null && (t % 1440 < 540 || t % 1440 > 1050) ? .4 : 0); };
    const pick = (a, b) => all.filter(x => x.km >= a && x.km <= b && !(x.type === '店') && (isC(x) || x.cat !== 'コンビニ') && ok(x)).map(x => [score(x), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]); const lim = next - Math.min(D * .2, 5), wc = x => /トイレ/.test(x.cat), both = (a, b) => { const A = pick(a, Math.min(lim, b)); return [A.filter(x => !wc(x)), A.filter(wc)]; };
    // 補給できる店を先に選ぶ。トイレだけの場所は、目安の2倍まで見ても店や休む地点がないときだけ
    let [L, W] = both(last + D * .5, last + D * 1.25); if (!L.length) [L, W] = both(last + D * .25, last + D * 2); if (!L.length && next <= last + D * 2) { last = next; continue; } L = [...L.slice(0, W.length ? 5 : 6), ...W];
    if (!L.length) { const b = Math.min(next, last + D * 1.25); notes.push(blind(last, b) ? `${last.toFixed(0)}〜${b.toFixed(0)}kmは、店を調べられていないため選べていません。` : `${last.toFixed(0)}〜${b.toFixed(0)}kmには、休めそうな店が見つかりませんでした。`); last = b; continue; }
    const x = L[0], t = T(x.km), food = FOOD.includes(x.cat), m = o.meal && mealAt(t); if (food && m) meals.push(Math.floor(t / 1440) + m); stops.push({ km: x.km, x, alts: L.slice(1, 6), rest: x.rest || (food && m ? o.mrest : o.rest), why: `前の休憩から${(x.km - last).toFixed(0)}km、${fmt(t - t0)}${food && m ? `。${m}食の時間です` : ''}` }); stops.sort((a, b) => a.km - b.km); last = x.km;
  }
  // 長くコンビニがなかったあとの店は、選ばれなくても見られるように、外した状態で候補に載せる
  for (const [x, g] of after) { const s = stops.find(s => s.x === x), w = x === after[0][0] && Math.abs(g - x.km) < .01 ? '最初のコンビニ' : `${g.toFixed(0)}kmぶりのコンビニ`; if (s) s.why = `${w}。${s.why}`; else if (!stops.some(s => s.alts.includes(x) && Math.abs(s.km - x.km) < 3)) stops.push({ km: x.km, x, alts: [], rest: x.rest || o.rest, off: true, why: `${w}。寄るときは右のボタンを入れてください` }); }
  stops.sort((a, b) => a.km - b.km); return { stops, notes };
}
