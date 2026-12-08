import * as Q from './queries.js';

const $ = (id) => document.getElementById(id);
const money = (v) => (v == null || Number.isNaN(Number(v)) ? 'n/a' : Number(v).toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }));
const title = (s) => String(s).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\b(Nw|Sw|Ne|Se)\b/g, (q) => q.toUpperCase());
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function get(u) {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`City API answered ${r.status}`);
  return r.json();
}

// ---------- map ----------
const map = L.map('map', { scrollWheelZoom: false }).setView([53.5461, -113.4938], 11);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);
let layer = L.layerGroup().addTo(map);

function quantileColor(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const q = (p) => sorted[Math.floor(p * (sorted.length - 1))];
  const cuts = [q(0.2), q(0.4), q(0.6), q(0.8)];
  const colors = ['#d4e4f7', '#9cc3ea', '#5c9bd6', '#2d6cb5', '#123f7a'];
  return { color: (v) => colors[cuts.filter((c) => v > c).length], cuts, colors };
}

function plotPoints(rows) {
  layer.clearLayers();
  const pts = rows.filter((r) => r.latitude && r.longitude);
  if (!pts.length) return;
  const { color, cuts, colors } = quantileColor(pts.map((r) => Number(r.assessed_value)));
  for (const r of pts) {
    L.circleMarker([Number(r.latitude), Number(r.longitude)], { radius: 5, weight: 0.5, color: '#fff', fillColor: color(Number(r.assessed_value)), fillOpacity: 0.9 })
      .bindPopup(`${esc(r.suite ? `${r.suite}-` : '')}${esc(r.house_number || '')} ${esc(title(r.street_name || ''))}<br><b>${money(r.assessed_value)}</b>`)
      .addTo(layer);
  }
  map.fitBounds(L.latLngBounds(pts.map((r) => [Number(r.latitude), Number(r.longitude)])), { padding: [20, 20] });
  $('legend').innerHTML = colors.map((c, i) => `<span><i style="background:${c}"></i>${i === 0 ? `under ${money(cuts[0])}` : i === 4 ? `over ${money(cuts[3])}` : `${money(cuts[i - 1])} to ${money(cuts[i])}`}</span>`).join('');
}

// ---------- chart ----------
function lineChart(rows, key, label) {
  const pts = rows.filter((r) => Number(r[key]) > 0).map((r) => ({ x: Number(r.assessment_year), y: Number(r[key]) }));
  if (pts.length < 2) return '<p class="muted">Not enough history to chart.</p>';
  const W = 640, H = 220, P = { l: 70, r: 16, t: 14, b: 28 };
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const yMin = Math.min(...ys) * 0.95, yMax = Math.max(...ys) * 1.05;
  const sx = (x) => P.l + ((x - x0) / (x1 - x0)) * (W - P.l - P.r);
  const sy = (y) => H - P.b - ((y - yMin) / (yMax - yMin)) * (H - P.t - P.b);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
  const ticks = [yMin, (yMin + yMax) / 2, yMax];
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${esc(label)}">
    ${ticks.map((t) => `<line x1="${P.l}" x2="${W - P.r}" y1="${sy(t)}" y2="${sy(t)}" class="grid"/><text x="${P.l - 8}" y="${sy(t) + 4}" text-anchor="end">${money(t)}</text>`).join('')}
    ${[x0, Math.round((x0 + x1) / 2), x1].map((x) => `<text x="${sx(x)}" y="${H - 8}" text-anchor="middle">${x}</text>`).join('')}
    <path d="${path}" class="line"/>
    ${pts.map((p) => `<circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="3" class="dot"><title>${p.x}: ${money(p.y)}</title></circle>`).join('')}
  </svg>`;
}

// ---------- views ----------
function show(html) { $('result').innerHTML = html; $('result').hidden = false; }
function busy(msg) { show(`<p class="muted">${esc(msg)}</p>`); }
function fail(err) { show(`<p class="error">Something went wrong: ${esc(err.message)}. The City's API may be busy; try again.</p>`); }

async function viewNeighbourhood(name, klass = 'RESIDENTIAL', focus = 'summary') {
  busy(`Loading ${title(name)}...`);
  try {
    const [[s], trend, pts] = await Promise.all([
      get(Q.neighbourhoodSummary(name, klass)), get(Q.neighbourhoodTrend(name, klass)), get(Q.neighbourhoodPoints(name, klass)),
    ]);
    const ch = Q.percentChange(trend);
    const change = ch ? `${ch.pct >= 0 ? '+' : ''}${ch.pct.toFixed(1)}% (${ch.from} to ${ch.to})` : 'n/a';
    show(`
      <h2>${esc(title(name))} <span class="pill">${esc(title(klass))}</span></h2>
      ${focus === 'trend' && ch ? `<p class="answer">The median ${esc(klass.toLowerCase())} assessment in ${esc(title(name))} went from ${money(trend.find((r) => Number(r.assessment_year) === ch.from).median_value)} in ${ch.from} to ${money(trend.find((r) => Number(r.assessment_year) === ch.to).median_value)} in ${ch.to}, a change of ${change.split(' (')[0]}.</p>` : ''}
      <div class="stats">
        <div><b>${Number(s?.properties || 0).toLocaleString()}</b><span>properties</span></div>
        <div><b>${money(s?.median_value)}</b><span>median assessment</span></div>
        <div><b>${money(s?.avg_value)}</b><span>average</span></div>
        <div><b>${change}</b><span>median change</span></div>
      </div>
      <h3>Median assessment by year</h3>
      ${lineChart(trend, 'median_value', `Median assessment by year in ${title(name)}`)}
      <p class="muted">Map shows up to 800 properties. Counts include condo units, parking stalls and storage units, which is why medians and averages can differ a lot.</p>`);
    plotPoints(pts);
  } catch (e) { fail(e); }
}

async function viewTop(klass, order, n) {
  busy('Ranking neighbourhoods...');
  try {
    const rows = await get(Q.topNeighbourhoods(klass, order, n));
    layer.clearLayers(); $('legend').innerHTML = '';
    show(`
      <h2>${order === 'ASC' ? 'Lowest' : 'Highest'} median ${esc(klass.toLowerCase())} assessments</h2>
      <p class="muted">Neighbourhoods with at least 50 ${esc(klass.toLowerCase())} properties.</p>
      <table><thead><tr><th>#</th><th>Neighbourhood</th><th>Median</th><th>Properties</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr><td>${i + 1}</td><td><a href="#" data-hood="${esc(r.neighbourhood)}" data-class="${esc(klass)}">${esc(title(r.neighbourhood))}</a></td><td>${money(r.median_value)}</td><td>${Number(r.properties).toLocaleString()}</td></tr>`).join('')}
      </tbody></table>`);
  } catch (e) { fail(e); }
}

async function viewAddress(input) {
  const u = Q.addressSearch(input);
  if (!u) return show('<p class="error">Type a street address with a house number, like "10720 84 Avenue NW".</p>');
  busy('Looking up the address...');
  try {
    const rows = await get(u);
    if (!rows.length) return show(`<p>No property found at "${esc(input)}". Check the street type (Street vs Avenue) and quadrant.</p>`);
    if (rows.length > 1) {
      plotPoints(rows);
      return show(`<h2>${rows.length} units at ${esc(rows[0].house_number)} ${esc(title(rows[0].street_name))}</h2>
        <table><thead><tr><th>Unit</th><th>Assessment</th><th>Class</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td><a href="#" data-acct="${esc(r.account_number)}">${esc(r.suite || '(building)')}</a></td><td>${money(r.assessed_value)}</td><td>${esc(title(r.mill_class_1 || ''))}</td></tr>`).join('')}
        </tbody></table>`);
    }
    await viewProperty(rows[0]);
  } catch (e) { fail(e); }
}

async function viewProperty(p) {
  busy('Loading history...');
  try {
    const hist = await get(Q.propertyHistory(p.account_number));
    const lastWith = (k) => [...hist].reverse().find((h) => h[k] != null && h[k] !== '')?.[k];
    const last = { year_built: lastWith('year_built'), zoning: lastWith('zoning') };
    const ch = Q.percentChange(hist.map((h) => ({ assessment_year: h.assessment_year, median_value: h.assessed_value })));
    plotPoints([p]); map.setView([Number(p.latitude), Number(p.longitude)], 16);
    show(`
      <h2>${esc(p.suite ? `${p.suite}-` : '')}${esc(p.house_number)} ${esc(title(p.street_name))}</h2>
      <p class="muted">${esc(title(p.neighbourhood))} · ${esc(p.ward || '')} ward · account ${esc(p.account_number)}</p>
      <div class="stats">
        <div><b>${money(p.assessed_value)}</b><span>latest assessment</span></div>
        <div><b>${ch ? `${ch.pct >= 0 ? '+' : ''}${ch.pct.toFixed(1)}%` : 'n/a'}</b><span>${ch ? `since ${ch.from}` : 'change'}</span></div>
        <div><b>${last.year_built ? Math.round(Number(last.year_built)) : 'n/a'}</b><span>year built</span></div>
        <div><b>${esc(last.zoning || 'n/a')}</b><span>zoning</span></div>
      </div>
      <h3>Assessment by year</h3>
      ${lineChart(hist, 'assessed_value', 'Assessment by year')}
      <p><a href="#" data-hood="${esc(p.neighbourhood)}" data-class="${esc(p.mill_class_1 || 'RESIDENTIAL')}">Compare with ${esc(title(p.neighbourhood))}</a></p>`);
  } catch (e) { fail(e); }
}

// ---------- wiring ----------
let hoods = [];

async function ask(q) {
  const intent = Q.parseQuestion(q, hoods);
  if (!intent) return show(`<p>I can answer questions about neighbourhood trends, rankings and specific addresses. Try one of the examples. <span class="muted">(Questions are matched to a few known query types; nothing free-form is sent to the City's API.)</span></p>`);
  if (intent.kind === 'top') return viewTop(intent.klass, intent.order, intent.n);
  if (intent.kind === 'trend') return viewNeighbourhood(intent.neighbourhood, intent.klass, 'trend');
  if (intent.kind === 'summary') return viewNeighbourhood(intent.neighbourhood, intent.klass);
  return viewAddress(intent.address);
}

document.addEventListener('click', async (e) => {
  const a = e.target.closest('a[data-hood], a[data-acct], button[data-q]');
  if (!a) return;
  e.preventDefault();
  if (a.dataset.q) { $('q').value = a.dataset.q; return ask(a.dataset.q); }
  if (a.dataset.hood) return viewNeighbourhood(a.dataset.hood, a.dataset.class || 'RESIDENTIAL');
  if (a.dataset.acct) {
    const rows = await get(Q.url(Q.CURRENT, { $where: `account_number=${Q.lit(a.dataset.acct)}` }));
    if (rows[0]) viewProperty(rows[0]);
  }
});
$('ask').addEventListener('submit', (e) => { e.preventDefault(); ask($('q').value); });
$('hood').addEventListener('change', () => $('hood').value && viewNeighbourhood($('hood').value, $('klass').value));
$('klass').addEventListener('change', () => $('hood').value && viewNeighbourhood($('hood').value, $('klass').value));

get(Q.neighbourhoodList()).then((rows) => {
  hoods = rows.map((r) => r.neighbourhood).filter(Boolean);
  for (const h of hoods) $('hood').add(new Option(title(h), h));
}).catch(fail);
