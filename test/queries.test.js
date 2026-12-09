import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Q from '../src/queries.js';

const decode = (u) => decodeURIComponent(u);

test('quotes are escaped so a name cannot break out of the literal', () => {
  assert.equal(Q.lit("O'LEARY"), "'O''LEARY'");
  const u = decode(Q.neighbourhoodSummary("X' OR 1=1 --"));
  assert.match(u, /neighbourhood='X'' OR 1=1 --'/);
});

test('address parsing normalizes street suffixes and drops the quadrant', () => {
  assert.deepEqual(Q.parseAddress('10160 104 St NW'), { house: '10160', street: '104 STREET' });
  assert.deepEqual(Q.parseAddress('8315 Jasper Ave'), { house: '8315', street: 'JASPER AVENUE' });
  assert.equal(Q.parseAddress('Jasper Ave'), null);
});

test('account numbers must be digits', () => {
  assert.throws(() => Q.propertyHistory("1' OR '1'='1"));
  assert.match(decode(Q.propertyHistory('10000001')), /account_number='10000001'/);
});

test('unknown assessment class is rejected', () => {
  assert.throws(() => Q.neighbourhoodTrend('GARNEAU', 'castle'));
});

test('limits are clamped', () => {
  assert.match(decode(Q.topNeighbourhoods('RESIDENTIAL', 'DESC', 9999)), /\$limit=50/);
  assert.match(decode(Q.neighbourhoodPoints('GARNEAU', 'RESIDENTIAL', 99999)), /\$limit=2000/);
});

const HOODS = ['GARNEAU', 'STRATHCONA', 'DOWNTOWN', 'OLIVER', 'GLENORA'];

test('questions map to known query shapes', () => {
  assert.deepEqual(Q.parseQuestion('How has Strathcona changed since 2012?', HOODS), { kind: 'trend', neighbourhood: 'STRATHCONA', klass: 'RESIDENTIAL' });
  assert.deepEqual(Q.parseQuestion('top 5 most expensive neighbourhoods', HOODS), { kind: 'top', klass: 'RESIDENTIAL', order: 'DESC', n: 5 });
  assert.deepEqual(Q.parseQuestion('cheapest commercial neighbourhoods', HOODS), { kind: 'top', klass: 'COMMERCIAL', order: 'ASC', n: 10 });
  assert.deepEqual(Q.parseQuestion('Tell me about Glenora', HOODS), { kind: 'summary', neighbourhood: 'GLENORA', klass: 'RESIDENTIAL' });
  assert.equal(Q.parseQuestion('10160 104 street', HOODS).kind, 'address');
  assert.equal(Q.parseQuestion('what is the meaning of life', HOODS), null);
});

test('percent change uses first and last non-zero years', () => {
  const r = Q.percentChange([{ assessment_year: '2012', median_value: '0' }, { assessment_year: '2013', median_value: '100' }, { assessment_year: '2025', median_value: '150' }]);
  assert.deepEqual(r, { from: 2013, to: 2025, pct: 50 });
});

test('"top 5 cheapest" ranks low to high, not high to low', () => {
  assert.deepEqual(Q.parseQuestion('Top 5 cheapest neighbourhoods'), { kind: 'top', klass: 'RESIDENTIAL', order: 'ASC', n: 5 });
  assert.equal(Q.parseQuestion('top 10 most expensive neighbourhoods').order, 'DESC');
});
