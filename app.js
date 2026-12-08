import { decodeFile, orderTourAir, parseSchedule, activeOn } from './core.js';
import { Alkis } from './alkis.js';
const T = {
  ar: { title: 'SmartTour', imp: 'استيراد ملف .smarttour', none: 'لا توجد جولات. استورد ملفاً.', order: 'ترتيب محلي (مسافة جوية، بدون إنترنت)', geo: 'جاري البحث عن المواقع الرسمية…', done: (m, k, r) => `تم الترتيب: ${r} محطة، حوالي ${m} دقيقة، ${k} كم (خط مستقيم، تقدير فقط)`, off: 'غير متاح اليوم', nopt: 'بلا موقع', exp: 'تصدير', del: 'حذف الجولة', back: 'رجوع', settings: 'الإعدادات', key: 'مفتاح ORS (يُحفظ على هذا الجهاز فقط، غير مستخدم بعد)', nav: 'فتح في الخرائط', lang: 'اللغة', note: 'ترتيب بالطرق عبر الإنترنت غير متاح في هذه النسخة بعد. البيانات تبقى على جهازك.', err: 'ملف غير صالح', geoDone: (a, b) => `مواقع رسمية: ${a} من ${b}`, attr: 'بيانات العناوين: GeoBasis-DE/LVermGeo SH, CC BY 4.0 (معدّلة)' },
  de: { title: 'SmartTour', imp: '.smarttour-Datei importieren', none: 'Keine Touren. Datei importieren.', order: 'Lokal ordnen (Luftlinie, ohne Internet)', geo: 'Amtliche Punkte werden gesucht…', done: (m, k, r) => `Geordnet: ${r} Stopps, ca. ${m} min, ${k} km (Luftlinie, nur Schätzung)`, off: 'heute nicht verfügbar', nopt: 'ohne Punkt', exp: 'Exportieren', del: 'Tour löschen', back: 'Zurück', settings: 'Einstellungen', key: 'ORS-Schlüssel (nur auf diesem Gerät gespeichert, noch ungenutzt)', nav: 'In Karten öffnen', lang: 'Sprache', note: 'Straßen-Routing über das Internet gibt es in dieser Version noch nicht. Die Daten bleiben auf dem Gerät.', err: 'Ungültige Datei', geoDone: (a, b) => `Amtliche Punkte: ${a} von ${b}`, attr: 'Adressdaten: GeoBasis-DE/LVermGeo SH, CC BY 4.0 (verändert)' },
  en: { title: 'SmartTour', imp: 'Import .smarttour file', none: 'No tours. Import a file.', order: 'Order locally (straight line, no internet)', geo: 'Looking up official points…', done: (m, k, r) => `Ordered: ${r} stops, about ${m} min, ${k} km (straight line, estimate only)`, off: 'not available today', nopt: 'no point', exp: 'Export', del: 'Delete tour', back: 'Back', settings: 'Settings', key: 'ORS key (kept on this device only, not used yet)', nav: 'Open in Maps', lang: 'Language', note: 'Road routing over the internet is not in this version yet. Your data stays on this device.', err: 'Invalid file', geoDone: (a, b) => `Official points: ${a} of ${b}`, attr: 'Address data: GeoBasis-DE/LVermGeo SH, CC BY 4.0 (modified)' },
};
const S = { tours: JSON.parse(localStorage.getItem('st_tours') || '[]'), lang: localStorage.getItem('st_lang') || 'ar', cur: null, msg: '', settings: false };
const save = () => localStorage.setItem('st_tours', JSON.stringify(S.tours));
const t = () => T[S.lang];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let alkis = null;
async function getAlkis() { if (!alkis) alkis = new Alkis(await (await fetch('13-alkis_sh.json')).json()); return alkis; }
function plot(tour) {
  const p = tour.stops.filter(s => s.lat != null); if (p.length < 2) return '';
  const la = p.map(s => s.lat), lo = p.map(s => s.lon), a0 = Math.min(...la), a1 = Math.max(...la), o0 = Math.min(...lo), o1 = Math.max(...lo), k = Math.cos(a0 * Math.PI / 180);
  const W = 400, H = 260, sc = Math.min((W - 20) / ((o1 - o0) * k || 1e-6), (H - 20) / ((a1 - a0) || 1e-6));
  const xy = s => [10 + (s.lon - o0) * k * sc, H - 10 - (s.lat - a0) * sc];
  const pts = p.map(xy); return `<svg viewBox="0 0 ${W} ${H}"><polyline fill="none" stroke="#1b5e20" stroke-width="1.5" points="${pts.map(q => q.join(',')).join(' ')}"/>${p.map((s, i) => `<circle cx="${pts[i][0]}" cy="${pts[i][1]}" r="3.5" fill="${i === 0 ? '#c62828' : '#1b5e20'}"/>`).join('')}</svg>`;
}
function initMap(tour) {   // real street map: OSM raster tiles only (tile requests carry the viewed area, never addresses or names). Leaflet is served from this site.
  const LF = window.L, el = document.getElementById('map'); if (!LF || !el) return;
  const pts = tour.stops.map((s, i) => ({ s, i })).filter(x => x.s.lat != null && x.s.lon != null); if (!pts.length) { el.style.display = 'none'; return; }
  const m = LF.map(el, { zoomControl: true }); LF.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(m);
  const ll = pts.map(x => [x.s.lat, x.s.lon]); LF.polyline(ll, { color: '#1b5e20', weight: 4, opacity: .8 }).addTo(m);
  pts.forEach(x => LF.marker([x.s.lat, x.s.lon], { icon: LF.divIcon({ className: '', html: `<div class="pin${(() => { const sc = parseSchedule(x.s.schedule); return !sc.empty && !activeOn(sc, new Date()) ? ' off' : ''; })()}">${x.i + 1}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(m));
  m.fitBounds(ll, { padding: [24, 24] }); window.__map = m;
}
function render() {
  const el = document.getElementById('app'); document.documentElement.lang = S.lang; document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
  const L = t();
  if (S.settings) { el.innerHTML = `<h1>${L.settings}</h1><div class="row"><label>${L.lang}</label><select id="lang">${['ar', 'de', 'en'].map(l => `<option ${l === S.lang ? 'selected' : ''} value="${l}">${l}</option>`).join('')}</select></div>
    <div class="row"><label>${L.key}</label><input id="key" type="password" autocomplete="off" value="${esc(localStorage.getItem('st_key') || '')}"></div><p><small>${L.note}</small></p><div class="row"><button id="back">${L.back}</button></div>`;
    el.querySelector('#lang').onchange = e => { S.lang = e.target.value; localStorage.setItem('st_lang', S.lang); render(); };
    el.querySelector('#key').onchange = e => localStorage.setItem('st_key', e.target.value.trim()); el.querySelector('#back').onclick = () => { S.settings = false; render(); }; return; }
  const tour = S.tours.find(x => x.id === S.cur);
  if (!tour) { el.innerHTML = `<h1>${L.title}</h1><div class="row"><label class="btn p">${L.imp}<input id="file" type="file" hidden></label><button id="set">${L.settings}</button></div>${S.msg ? `<p class="warn">${esc(S.msg)}</p>` : ''}
    ${S.tours.length ? S.tours.map(x => `<div class="stop"><a href="#" data-id="${x.id}"><b>${esc(x.name || x.routeNumber)}</b> <small>${x.stops.length}</small></a></div>`).join('') : `<p>${L.none}</p>`}<p><small>${L.attr}</small></p>`;
    el.querySelector('#file').onchange = async e => { try { const tours = await decodeFile(await e.target.files[0].arrayBuffer()); S.tours.push(...tours); save(); S.msg = ''; } catch (err) { S.msg = L.err + ': ' + err.message; } render(); };
    el.querySelector('#set').onclick = () => { S.settings = true; render(); }; el.querySelectorAll('a[data-id]').forEach(a => a.onclick = ev => { ev.preventDefault(); S.cur = a.dataset.id; render(); }); return; }
  const today = new Date();
  el.innerHTML = `<div class="row"><button id="back">${L.back}</button><b>${esc(tour.name || tour.routeNumber)}</b></div>${S.msg ? `<p>${esc(S.msg)}</p>` : ''}<div id='map'></div>
    <div class="row"><button class="p" id="ord">${L.order}</button><button id="exp">${L.exp}</button><button id="del">${L.del}</button></div>
    ${tour.stops.map((s, i) => { const sc = parseSchedule(s.schedule), off = !sc.empty && !activeOn(sc, today), np = s.lat == null; return `<div class="stop ${off || np ? 'off' : ''}"><span class="n">${i + 1}</span><span style="flex:1">${esc(s.street)} ${esc(s.houseNo)}<br><small>${esc(s.postal)} ${esc(s.city)} ${off ? ' · ' + L.off : ''}${np ? ' · ' + L.nopt : ''}</small></span>${s.lat != null ? `<a href="https://maps.apple.com/?daddr=${s.lat},${s.lon}">${L.nav}</a>` : ''}</div>`; }).join('')}`;
  initMap(tour);
  el.querySelector('#back').onclick = () => { S.cur = null; S.msg = ''; render(); };
  el.querySelector('#del').onclick = () => { S.tours = S.tours.filter(x => x !== tour); S.cur = null; save(); render(); };
  el.querySelector('#exp').onclick = () => { const blob = new Blob([JSON.stringify({ format: 'smarttour-routes', version: 1, includes: 'tours,stops,coordinates,order', tours: [{ ...tour, stops: tour.stops.map((s, i) => ({ ...s, position: i })) }] })], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (tour.name || 'tour') + '.smarttour'; a.click(); };
  el.querySelector('#ord').onclick = async () => {
    S.msg = L.geo; render(); const A = await getAlkis(); let ok = 0;
    for (const s of tour.stops) { if (s.pinned || (s.lat != null && s.lon != null && s.pinned)) { ok++; continue; } const h = A.resolve(s.street, s.houseNo, s.postal || tour.defaultPostal, s.city || tour.defaultCity); if (h) { s.lat = h.lat; s.lon = h.lon; ok++; } }
    const r = orderTourAir(tour, new Date()), byId = new Map(tour.stops.map(s => [s.id, s])); tour.stops = r.order.map(id => byId.get(id)); save();
    S.msg = L.geoDone(ok, tour.stops.length) + '. ' + L.done(r.driveMin, r.km.toFixed(1), r.routed); render(); };
}
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
