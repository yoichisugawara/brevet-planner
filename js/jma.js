// 気象庁ホームページの予報と警報・注意報。公式のAPIではないので、読めないときは「読めなかった」と伝え、ほかの予報はそのまま使う
// 出典: 気象庁ホームページ。警報は r8 の形式(2026年5月からの新しい防災気象情報)。古い warning/data/warning/ は更新が止まっている
const B = 'https://www.jma.go.jp/bosai/', NM = {
  10: '大雨注意報', '03': '大雨警報', 43: '大雨危険警報', 33: '大雨特別警報', 29: '土砂災害注意報', '09': '土砂災害警報', 49: '土砂災害危険警報', 39: '土砂災害特別警報', 19: '高潮注意報', '08': '高潮警報', 48: '高潮危険警報', 38: '高潮特別警報',
  15: '強風注意報', '05': '暴風警報', 35: '暴風特別警報', 13: '風雪注意報', '02': '暴風雪警報', 32: '暴風雪特別警報', 12: '大雪注意報', '06': '大雪警報', 36: '大雪特別警報', 16: '波浪注意報', '07': '波浪警報', 37: '波浪特別警報',
  14: '雷注意報', 17: '融雪注意報', 20: '濃霧注意報', 21: '乾燥注意報', 22: 'なだれ注意報', 23: '低温注意報', 24: '霜注意報', 25: '着氷注意報', 26: '着雪注意報' };
const LV = { 10: 2, 29: 2, 19: 2, '03': 3, '09': 3, '08': 3, 43: 4, 49: 4, 48: 4, 33: 5, 39: 5, 38: 5 }, SUB = { '014030': '014100', '460040': '460100' };
const get = async u => { const r = await fetch(B + u, { cache: 'no-store', signal: AbortSignal.timeout?.(15000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }, tidy = s => String(s ?? '').replace(/[\s　]+/g, '');
/** 予報文。{ at, a: { 区域: { d: [[時刻, 天気, 風]], p: [[時刻, 降水確率]] } } } */
export function readForecast(j) {
  const f = j?.[0]; if (!Array.isArray(f?.timeSeries) || !f.reportDatetime) throw new Error('予報の形が変わっています。'); const a = {}, at = Date.parse(f.reportDatetime), A = c => a[c] ||= { d: [], p: [] };
  for (const s of f.timeSeries) { const T = s.timeDefines.map(t => Date.parse(t)); for (const x of s.areas) { const c = x.area.code; if (x.weathers) A(c).d = T.map((t, i) => [t, tidy(x.weathers[i]), tidy(x.winds?.[i])]); if (x.pops) A(c).p = T.map((t, i) => [t, x.pops[i] === '' || x.pops[i] == null ? null : +x.pops[i]]).filter(y => y[1] != null); } }
  if (!Object.values(a).some(x => x.d.length)) throw new Error('予報の形が変わっています。'); return { at, a };
}
/** 出ている警報・注意報だけを、市区町村の区域ごとに。解除と「なし」は除く。知らない状態は残す */
export function readWarn(j) {
  if (!Array.isArray(j) || !j.every(r => Array.isArray(r?.warning?.class20Items))) throw new Error('警報の形が変わっています。'); const a = {};
  for (const r of j) for (const x of r.warning.class20Items) for (const k of x.kinds || []) { if (!k.code || k.status === '解除' || /なし/.test(k.status || '')) continue; const n = NM[k.code] || `警報・注意報（${k.code}）`; (a[x.areaCode] ||= []).push([k.code, LV[k.code] ? `レベル${LV[k.code]}${n}` : n, Date.parse(r.reportDatetime)]); }
  return { a };
}
export const rank = n => /特別警報/.test(n) ? 4 : /危険警報/.test(n) ? 3 : /警報/.test(n.replace('警報・注意報', '')) ? 2 : 1;
/** 府県予報区ごとに取りに行く。取れたものだけを入れ替え、失敗した区を miss に残す */
export async function update(old, offices, now = Date.now()) {
  const o = { f: { ...old?.f }, w: { ...old?.w }, miss: [], at: now }, F = [...new Set(offices.map(x => SUB[x] || x))]; let n = 0;
  await Promise.all([...F.map(c => get(`forecast/data/forecast/${c}.json`).then(j => { o.f[c] = readForecast(j); n++; }).catch(() => o.miss.push('f' + c))), ...[...new Set(offices)].map(c => get(`warning/data/r8/${c}.json`).then(j => { o.w[c] = { ...readWarn(j), at: now }; n++; }).catch(() => o.miss.push('w' + c)))]); if (!n && offices.length) o.fail = true; return o;
}
/** ある区域の、時刻 a〜b(ミリ秒)にかかる予報。まだ出ていない日は null */
export function forArea(J, office, c10, a, b = a) {
  const f = J?.f?.[SUB[office] || office], x = f?.a[c10]; if (!x) return null; const day = t => Math.floor((t + 9 * 36e5) / 864e5), d = x.d.filter(y => day(y[0]) >= day(a) && day(y[0]) <= day(b)); if (!d.length) return null;
  return { at: f.at, d, p: x.p.filter(y => y[0] < b + 1 && y[0] + 6 * 36e5 > a) };
}
export const page = { forecast: o => `${B}forecast/#area_type=offices&area_code=${o}`, warning: o => `${B}warning/#area_type=offices&area_code=${o}` };
