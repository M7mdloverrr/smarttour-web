// SmartTour web core (step 1): import, schedule rules, straight-line matrix, deterministic iterated local search. Port of the Android core (StopSchedule, AirDistanceProvider, Optimizer.iterated).
export function haversineM(a, b) {
  const r = 6371000, rad = x => x * Math.PI / 180, p1 = rad(a.lat), p2 = rad(b.lat), dp = p2 - p1, dl = rad(b.lon - a.lon);
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function airMatrix(pts) {
  const n = pts.length, d = pts.map((a, i) => pts.map((b, j) => i === j ? 0 : haversineM(a, b)));
  return { dist: d, dur: d.map(row => row.map(v => v / 8)) };   // flat 8 m/s: only a cost for the solver
}
// ---- schedule rule: "d=135;f=12-01;t=03-31;s=360;e=900" (days ISO 1=Mon..7=Sun, season MM-DD or YYYY-MM-DD, minutes since midnight)
export function parseSchedule(s) {
  const out = { days: [], from: null, to: null, startMin: null, endMin: null, empty: true };
  if (!s || !String(s).trim()) return out;
  const m = {}; for (const p of String(s).split(';')) { const i = p.indexOf('='); if (i > 0) m[p.slice(0, i)] = p.slice(i + 1); }
  out.days = [...(m.d || '')].map(Number).filter(v => v >= 1 && v <= 7);
  const okMd = v => /^\d\d-\d\d$/.test(v) && !isNaN(Date.parse('2024-' + v)), okFull = v => /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v));
  const ok = v => v && (okMd(v) || okFull(v)) ? v : null;
  let f = ok(m.f), t = ok(m.t);
  if (f && t && f.length !== t.length) { f = null; t = null; }
  if (f && !t && f.length === 5) f = null; if (t && !f && t.length === 5) t = null;
  const mn = v => { const x = parseInt(v, 10); return Number.isFinite(x) && x >= 0 && x <= 1439 ? x : null; };
  out.from = f; out.to = t; out.startMin = mn(m.s); out.endMin = mn(m.e);
  out.empty = !out.days.length && !f && !t && out.startMin === null && out.endMin === null;
  return out;
}
export function activeOn(sc, date) {   // date: JS Date (local)
  const iso = (date.getDay() + 6) % 7 + 1;
  if (sc.days.length && !sc.days.includes(iso)) return false;
  const f = sc.from, t = sc.to; if (!f && !t) return true;
  const pad = v => String(v).padStart(2, '0'), md = pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  if (f && t && f.length === 5 && t.length === 5) return f <= t ? (md >= f && md <= t) : (md >= f || md <= t);
  const d = date.getFullYear() + '-' + md;
  if (f && f.length === 10 && d < f) return false;
  if (t && t.length === 10 && d > t) return false;
  return true;
}
// ---- file decoding: zip (deflate/stored), BOM, UTF-16
export async function decodeFile(buf) {
  let u8 = new Uint8Array(buf);
  if (u8[0] === 0x50 && u8[1] === 0x4b) u8 = await unzipFirst(u8);
  let text;
  if (u8[0] === 0xff && u8[1] === 0xfe) text = new TextDecoder('utf-16le').decode(u8.subarray(2));
  else if (u8[0] === 0xfe && u8[1] === 0xff) text = new TextDecoder('utf-16be').decode(u8.subarray(2));
  else text = new TextDecoder('utf-8').decode(u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf ? u8.subarray(3) : u8);
  return parseTourFile(text);
}
async function unzipFirst(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x04034b50) throw new Error('bad_zip');
  const method = dv.getUint16(8, true), csize = dv.getUint32(18, true), nlen = dv.getUint16(26, true), elen = dv.getUint16(28, true), start = 30 + nlen + elen;
  const data = u8.subarray(start, csize ? start + csize : undefined);
  if (method === 0) return data;
  if (method !== 8) throw new Error('zip_method');
  const ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter(); w.write(data); w.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}
export function parseTourFile(text) {
  const d = JSON.parse(text);
  if (d.format !== 'smarttour-routes' || !Array.isArray(d.tours)) throw new Error('not_smarttour');
  return d.tours.map((t, ti) => ({
    id: 't' + Date.now().toString(36) + ti, routeNumber: t.routeNumber || '', name: t.name || '', defaultCity: t.defaultCity || '', defaultPostal: t.defaultPostal || '', instructions: t.instructions || '',
    stops: (t.stops || []).map((s, i) => ({ id: 's' + ti + '_' + i, position: s.position ?? i, street: s.street || '', houseNo: s.houseNo || '', postal: s.postal || '', city: s.city || '', workArea: s.workArea || '', measure: s.measure ?? null, unit: s.unit || '',
      description: s.description || '', notes: s.notes || '', priority: s.priority ?? 1, locked: !!s.locked, pinned: !!s.pinned, lat: s.lat ?? null, lon: s.lon ?? null, schedule: s.schedule || null })).sort((a, b) => a.position - b.position),
  }));
}
// ---- optimizer: deterministic iterated local search (2-opt, Or-opt 1..3 incl. reversed, 40 double-bridge kicks). costs[a][b], node 0 = start, stop i = node i+1.
export function solveOrder(cost, n, { returnToStart = false } = {}) {
  const pathCost = r => { let prev = 0, c = 0; for (const i of r) { c += cost[prev][i + 1]; prev = i + 1; } if (returnToStart) c += cost[prev][0]; return c; };
  const local = r0 => {
    let r = r0, cur = pathCost(r), improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
        const c = r.slice(); for (let a = i, b = j; a < b; a++, b--) { const t = c[a]; c[a] = c[b]; c[b] = t; }
        const v = pathCost(c); if (v < cur - 1e-9) { r = c; cur = v; improved = true; }
      }
      for (let len = 1; len <= 3; len++) for (let i = 0; i + len <= n; i++) {
        const seg = r.slice(i, i + len), rest = r.filter((_, k) => k < i || k >= i + len);
        outer: for (let pos = 0; pos <= rest.length; pos++) for (let rev = 0; rev < 2; rev++) {
          if (pos === i && rev === 0) continue;
          const sg = rev ? seg.slice().reverse() : seg, c = rest.slice(0, pos).concat(sg, rest.slice(pos));
          const v = pathCost(c); if (v < cur - 1e-9) { r = c; cur = v; improved = true; break outer; }
        }
      }
    }
    return [r, cur];
  };
  if (n === 0) return [];
  const left = [...Array(n).keys()], nn = []; let prev = 0;
  while (left.length) { let bi = 0; for (let k = 1; k < left.length; k++) if (cost[prev][left[k] + 1] < cost[prev][left[bi] + 1]) bi = k; const b = left.splice(bi, 1)[0]; nn.push(b); prev = b + 1; }
  let [best, bc] = local(nn);
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  if (n >= 8) for (let it = 0; it < 40; it++) {
    const pool = [...Array(n - 1).keys()].map(x => x + 1); for (let k = pool.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [pool[k], pool[j]] = [pool[j], pool[k]]; }
    const [a, b, c] = pool.slice(0, 3).sort((x, y) => x - y);
    const kick = best.slice(0, a).concat(best.slice(b, c), best.slice(a, b), best.slice(c));
    const [r2, c2] = local(kick); if (c2 < bc - 1e-9) { best = r2; bc = c2; }
  }
  return best;
}
// ---- tour ordering: stops without a point or not available today stay last (never routed); start = first stop with a point
export function orderTourAir(tour, today = new Date()) {
  const routable = [], tail = [];
  for (const s of tour.stops) { const sc = parseSchedule(s.schedule); (s.lat == null || s.lon == null) ? tail.push({ s, why: 'no_point' }) : (!sc.empty && !activeOn(sc, today)) ? tail.push({ s, why: 'inactive' }) : routable.push(s); }
  if (routable.length < 2) return { order: tour.stops.map(s => s.id), driveMin: 0, km: 0, routed: routable.length, tail: tail.map(t => ({ id: t.s.id, why: t.why })) };
  const start = routable[0], pts = [{ lat: start.lat, lon: start.lon }, ...routable.map(s => ({ lat: s.lat, lon: s.lon }))];   // node 0 = start, a copy of the first stop
  const m = airMatrix(pts), ord = solveOrder(m.dur, routable.length);
  let drive = 0, dist = 0, prev = 0; for (const i of ord) { drive += m.dur[prev][i + 1]; dist += m.dist[prev][i + 1]; prev = i + 1; }
  return { order: ord.map(i => routable[i].id).concat(tail.map(t => t.s.id)), driveMin: Math.round(drive / 60), km: dist / 1000, routed: routable.length, tail: tail.map(t => ({ id: t.s.id, why: t.why })), label: 'AIR' };
}
