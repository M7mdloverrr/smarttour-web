import { orderTourAir, parseSchedule, activeOn, solveOrder, airMatrix, parseTourFile } from './core.js';
import fs from 'fs'; import assert from 'assert';
// schedule
const sc = parseSchedule('d=135;f=12-01;t=03-31;s=360;e=900'); assert.deepEqual(sc.days, [1, 3, 5]); assert.equal(sc.startMin, 360);
assert.equal(activeOn(sc, new Date(2027, 0, 4)), true);   // Mon 4 Jan, in season
assert.equal(activeOn(sc, new Date(2027, 0, 5)), false);  // Tue
assert.equal(activeOn(sc, new Date(2027, 5, 7)), false);  // June
assert.equal(parseSchedule(null).empty, true);
// synthetic 45 points: deterministic, not worse than nearest neighbour
let seed = 7; const r = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const pts = Array.from({ length: 46 }, () => ({ lat: 54.4 + r() * .2, lon: 9.4 + r() * .3 })); const m = airMatrix(pts);
const t0 = Date.now(), a = solveOrder(m.dur, 45), ms = Date.now() - t0, b = solveOrder(m.dur, 45); assert.deepEqual(a, b);
const cost = o => { let p = 0, c = 0; for (const i of o) { c += m.dur[p][i + 1]; p = i + 1; } return c; };
const left = [...Array(45).keys()], nn = []; let p = 0; while (left.length) { let bi = 0; for (let k = 1; k < left.length; k++) if (m.dur[p][left[k] + 1] < m.dur[p][left[bi] + 1]) bi = k; const x = left.splice(bi, 1)[0]; nn.push(x); p = x + 1; }
assert(cost(a) <= cost(nn) + 1e-9); console.log('SYN ok ms=' + ms, cost(a).toFixed(0), 'nn', cost(nn).toFixed(0));
// tour with a no-point and an inactive stop
const tour = { stops: [0, 1, 2, 3, 4].map(i => ({ id: 's' + i, lat: 54.5 + i * .01, lon: 9.5, schedule: i === 3 ? 'd=6' : null })) }; tour.stops[1].lat = null;
const o = orderTourAir(tour, new Date(2027, 0, 4)); assert.deepEqual(o.tail.map(x => x.why).sort(), ['inactive', 'no_point']); assert.equal(o.order.length, 5); console.log('TAIL ok', o.order.join());
if (process.argv[2]) { const tr = parseTourFile(fs.readFileSync(process.argv[2], 'utf8'))[0]; const x = orderTourAir(tr, new Date(2026, 11, 8)); console.log('REAL stops', tr.stops.length, 'routed', x.routed, 'tail', x.tail.length, 'driveMin(air)', x.driveMin, 'km', x.km.toFixed(1)); }
console.log('ALL_OK');
