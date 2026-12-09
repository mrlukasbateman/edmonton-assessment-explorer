// Builds read-only SoQL queries for the City of Edmonton open data API.
// Every user-supplied value is escaped; questions are parsed into a small set
// of known query shapes, so free text can never become arbitrary SoQL.

export const BASE = 'https://data.edmonton.ca/resource';
export const CURRENT = 'q7d6-ambg';     // Property Assessment Data (Current Calendar Year)
export const HISTORICAL = 'qi6a-xuwt';  // Property Assessment Data (Historical), 2012 onward

export const CLASSES = ['RESIDENTIAL', 'COMMERCIAL', 'OTHER RESIDENTIAL', 'FARMLAND'];

export function lit(s) {
  return `'${String(s).replace(/'/g, "''")}'`;
}

export function url(dataset, params) {
  const q = Object.entries(params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `${BASE}/${dataset}.json?${q}`;
}

function cls(c) {
  const up = String(c || 'RESIDENTIAL').toUpperCase();
  if (!CLASSES.includes(up)) throw new Error(`Unknown class: ${c}`);
  return up;
}

// "10160 104 Street" or "10160 104 St NW" -> { house: "10160", street: "104 STREET" }
export function parseAddress(input) {
  const s = String(input).toUpperCase().replace(/[.,#]/g, ' ').replace(/\s+/g, ' ').trim();
  const m = s.match(/^(\d+[A-Z]?)\s+(.+)$/);
  if (!m) return null;
  let street = m[2]
    .replace(/\b(NW|SW|NE|SE)\b/g, '')
    .replace(/\bST\b/g, 'STREET').replace(/\bAVE?\b/g, 'AVENUE').replace(/\bRD\b/g, 'ROAD')
    .replace(/\bDR\b/g, 'DRIVE').replace(/\bBLVD\b/g, 'BOULEVARD').replace(/\bCRES\b/g, 'CRESCENT')
    .replace(/\bWAY\b/g, 'WAY').replace(/\s+/g, ' ').trim();
  if (!street) return null;
  return { house: m[1], street };
}

export function addressSearch(input) {
  const a = parseAddress(input);
  if (!a) return null;
  return url(CURRENT, {
    $select: 'account_number,suite,house_number,street_name,neighbourhood,ward,assessed_value,mill_class_1,latitude,longitude',
    $where: `house_number=${lit(a.house)} AND starts_with(upper(street_name), ${lit(a.street)})`,
    $order: 'suite',
    $limit: 50,
  });
}

export function propertyHistory(accountNumber) {
  if (!/^\d+$/.test(String(accountNumber))) throw new Error('Bad account number');
  return url(HISTORICAL, {
    $select: 'assessment_year,assessed_value,year_built,zoning,lot_size,mill_class_1',
    $where: `account_number=${lit(accountNumber)}`,
    $order: 'assessment_year',
    $limit: 50,
  });
}

export function neighbourhoodList() {
  // Skip names with only a handful of records (e.g. a leftover row under a
  // neighbourhood's old name), so the dropdown only offers real neighbourhoods.
  return url(CURRENT, { $select: 'neighbourhood', $group: 'neighbourhood', $having: 'count(*) >= 10', $order: 'neighbourhood', $limit: 1000 });
}

export function neighbourhoodSummary(name, klass = 'RESIDENTIAL') {
  return url(CURRENT, {
    $select: 'count(*) as properties, median(assessed_value) as median_value, avg(assessed_value) as avg_value, min(assessed_value) as min_value, max(assessed_value) as max_value',
    $where: `neighbourhood=${lit(String(name).toUpperCase())} AND mill_class_1=${lit(cls(klass))} AND assessed_value > 0`,
  });
}

export function neighbourhoodTrend(name, klass = 'RESIDENTIAL') {
  return url(HISTORICAL, {
    $select: 'assessment_year, median(assessed_value) as median_value, count(*) as properties',
    $where: `neighbourhood_name=${lit(String(name).toUpperCase())} AND mill_class_1=${lit(cls(klass))} AND assessed_value > 0`,
    $group: 'assessment_year',
    $order: 'assessment_year',
    $limit: 50,
  });
}

export function neighbourhoodPoints(name, klass = 'RESIDENTIAL', limit = 800) {
  return url(CURRENT, {
    $select: 'house_number,street_name,suite,assessed_value,latitude,longitude',
    $where: `neighbourhood=${lit(String(name).toUpperCase())} AND mill_class_1=${lit(cls(klass))} AND assessed_value > 0`,
    $limit: Math.min(Number(limit) || 800, 2000),
  });
}

export function topNeighbourhoods(klass = 'RESIDENTIAL', order = 'DESC', n = 10, minProperties = 50) {
  const dir = order === 'ASC' ? 'ASC' : 'DESC';
  return url(CURRENT, {
    $select: 'neighbourhood, median(assessed_value) as median_value, count(*) as properties',
    $where: `mill_class_1=${lit(cls(klass))} AND assessed_value > 0`,
    $group: 'neighbourhood',
    $having: `count(*) >= ${Math.max(1, Number(minProperties) | 0)}`,
    $order: `median_value ${dir}`,
    $limit: Math.min(Math.max(1, Number(n) | 0), 50),
  });
}

// Plain-English questions -> one of the known query shapes.
// Pattern matching, not AI: predictable and free.
export function parseQuestion(q, neighbourhoods = []) {
  const s = String(q).toLowerCase().trim();
  const klass = /\bcommercial|non[- ]?res/.test(s) ? 'COMMERCIAL' : 'RESIDENTIAL';
  const n = Number((s.match(/\btop (\d{1,2})\b/) || [])[1]) || 10;
  const hood = neighbourhoods
    .slice().sort((a, b) => b.length - a.length)
    .find((h) => s.includes(h.toLowerCase()));

  // Check "cheapest" first: "top 5 cheapest" is a low-to-high ranking.
  if (/\b(least|lowest|cheapest|affordable)\b/.test(s) && /neighbou?rhoods?/.test(s) && !hood) {
    return { kind: 'top', klass, order: 'ASC', n };
  }
  if (/\b(most|highest|priciest|expensive|top)\b/.test(s) && /neighbou?rhoods?/.test(s) && !hood) {
    return { kind: 'top', klass, order: 'DESC', n };
  }
  if (hood && /\b(change|changed|trend|since|over time|grow|grew|history|increase|decrease|drop)\b/.test(s)) {
    return { kind: 'trend', neighbourhood: hood, klass };
  }
  if (hood) return { kind: 'summary', neighbourhood: hood, klass };
  if (/^\s*\d+[a-z]?\s+\S+/.test(s)) return { kind: 'address', address: q };
  return null;
}

// Percent change between the first and last points of a trend.
export function percentChange(rows) {
  const pts = rows.filter((r) => Number(r.median_value) > 0);
  if (pts.length < 2) return null;
  const a = Number(pts[0].median_value), b = Number(pts[pts.length - 1].median_value);
  return { from: Number(pts[0].assessment_year), to: Number(pts[pts.length - 1].assessment_year), pct: ((b - a) / a) * 100 };
}
