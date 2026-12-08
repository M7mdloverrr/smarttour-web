// Port of core Alkis.resolve + StreetInterpolation.placeNear. Data: alkis_sh.json (GeoBasis-DE/LVermGeo SH, CC BY 4.0, converted; kreise 58,59).
export const fold = s => {
  const t = s.replace(/[ßẞ]/g, 'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return t.replace(/strasse/g, 'str');
};
const hav = (a, b) => { const R = 6371000, r = x => x * Math.PI / 180, dp = r(b.lat - a.lat), dl = r(b.lon - a.lon), h = Math.sin(dp / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dl / 2) ** 2; return 2 * R * Math.asin(Math.min(1, Math.sqrt(h))); };
export function numbers(no) { return String(no || '').split(/[-+/,&]/).map(p => /^\s*(\d+)\s*([a-zA-Z]?)/.exec(p)).filter(Boolean).map(m => [parseInt(m[1], 10), m[2].toLowerCase()]); }
function lev(a, b) { if (Math.abs(a.length - b.length) > 2) return 3; let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[b.length]; }
export class Alkis {
  constructor(data) { this.d = data; this.bytown = null; }
  rows(sf) { const e = this.d.streets[sf]; return e ? e.r.map(r => ({ street: e.n, hnr: r[0], adz: r[1], plz: this.d.plz[r[2]], gmd: this.d.gmd[r[3]], lat: r[4], lon: r[5] })) : []; }
  streetFolds(plz, town) {
    const p = (plz || '').replace(/\D/g, ''), out = new Set();
    if (p) { for (const [sf, e] of Object.entries(this.d.streets)) if (e.r.some(r => this.d.plz[r[2]] === p)) out.add(sf); return [...out]; }
    if (town && town.trim()) { const t = town.trim().toLowerCase(); for (const [sf, e] of Object.entries(this.d.streets)) if (e.r.some(r => this.d.gmd[r[3]].toLowerCase() === t)) out.add(sf); }
    return [...out];
  }
  townOk(r, plz, town) { const p = (plz || '').replace(/\D/g, ''), t = fold(town || ''); if (!p && !t) return true; const g = fold(r.gmd); return (p && r.plz === p) || (t && (g === t || g.startsWith(t) || t.startsWith(g))); }
  resolve(streetField, houseNo, plz, town, centre = null, maxKm = 15) {
    const comma = streetField.includes(','), tail = comma ? streetField.slice(streetField.lastIndexOf(',') + 1).trim() : '';
    const tt = tail.length >= 3 && !/\d/.test(tail) ? fold(tail) : null, tailTown = tt && tt.length >= 3 ? tt : null;
    if (tailTown) { const h = this.attempt(streetField.slice(0, streetField.lastIndexOf(',')), houseNo, plz, town, centre, maxKm, tailTown); if (h) return h; }
    return this.attempt(streetField, houseNo, plz, town, centre, maxKm, null);
  }
  attempt(streetField, houseNo, plz, town, centre, maxKm, townOverride) {
    const nums = numbers(houseNo); if (!nums.length) return null;
    const inTown = r => townOverride != null ? (g => g === townOverride || g.startsWith(townOverride) || townOverride.startsWith(g))(fold(r.gmd)) : this.townOk(r, plz, town);
    const prefixes = ['im ', 'am ', 'in ', 'an ', 'auf ', 'zu ', 'zum ', 'zur '];
    const parts = streetField.split(/[/,]/).map(s => s.trim()).filter(Boolean).flatMap(p => [p, ...prefixes.filter(x => p.toLowerCase().startsWith(x)).map(x => p.slice(x.length).trim())]);
    for (const part of parts) {
      const f = fold(part); if (f.length < 3) continue;
      let fuzzy = false, rows = this.rows(f);
      if (!rows.some(inTown)) {
        const cands = this.streetFolds(townOverride != null ? null : plz, town).filter(x => x !== f && f.length >= 8 && lev(f, x) <= (f.length >= 14 ? 2 : 1));
        const cand = cands.sort((a, b) => lev(f, a) - lev(f, b))[0];
        if (cand) { rows = this.rows(cand); fuzzy = true; }
      }
      let local = rows.filter(inTown); const pd = (plz || '').replace(/\D/g, '');
      if (townOverride == null && pd && local.some(r => r.plz === pd)) local = local.filter(r => r.plz === pd);
      let townFallback = false;
      if (townOverride == null && !local.length && centre) { local = rows.filter(r => hav(centre, r) <= maxKm * 1000); townFallback = local.length > 0; }
      if (!local.length) continue;
      const label = local[0].street, found = []; let kind = 'EXACT';
      for (const [n, sfx] of nums) {
        const same = local.filter(r => r.hnr === n), ex = same.filter(r => r.adz.toLowerCase().replace(/ /g, '') === sfx);
        const pick = ex[0] || (sfx === '' ? same[0] : undefined);
        if (!ex.length && same.length && pick) kind = 'SUFFIX_DIFFERS';
        if (pick) found.push(pick); else if (same.length) { found.push(same[0]); kind = 'SUFFIX_DIFFERS'; }
      }
      if (found.length < nums.length && kind === 'EXACT') kind = 'APPROXIMATE';
      if (found.length) return { lat: found.reduce((s, r) => s + r.lat, 0) / found.length, lon: found.reduce((s, r) => s + r.lon, 0) / found.length, kind, label, fuzzy: fuzzy || townFallback };
      const seen = new Set(), anchors = local.filter(r => !seen.has(r.hnr) && seen.add(r.hnr)).map(r => [r.hnr, { lat: r.lat, lon: r.lon }]);
      const near = placeNear(anchors, nums[0][0]); if (near) return { lat: near[0].lat, lon: near[0].lon, kind: near[1] ? 'INTERPOLATED' : 'APPROXIMATE', label, fuzzy };
    }
    return null;
  }
}
function place(anchors, n) {
  const side = anchors.filter(a => a[0] % 2 === n % 2), lo = side.filter(a => a[0] < n).sort((a, b) => b[0] - a[0])[0], hi = side.filter(a => a[0] > n).sort((a, b) => a[0] - b[0])[0];
  if (!lo || !hi) return null; const t = (n - lo[0]) / (hi[0] - lo[0]);
  return { lat: lo[1].lat + (hi[1].lat - lo[1].lat) * t, lon: lo[1].lon + (hi[1].lon - lo[1].lon) * t };
}
function placeNear(anchors, n) {
  const p = place(anchors, n); if (p) return [p, true];
  const same = anchors.filter(a => a[0] % 2 === n % 2).sort((a, b) => Math.abs(a[0] - n) - Math.abs(b[0] - n));
  const pool = same.length ? same : anchors.slice().sort((a, b) => Math.abs(a[0] - n) - Math.abs(b[0] - n));
  const a1 = pool[0]; if (!a1) return null;
  const a2 = pool.slice(1).find(a => (a[0] < n) === (a1[0] < n) && a[0] !== a1[0]);
  if (a2 && Math.abs(n - a1[0]) <= 6) { const t = (n - a1[0]) / (a2[0] - a1[0]); return [{ lat: a1[1].lat + (a2[1].lat - a1[1].lat) * t, lon: a1[1].lon + (a2[1].lon - a1[1].lon) * t }, false]; }
  return [a1[1], false];
}
