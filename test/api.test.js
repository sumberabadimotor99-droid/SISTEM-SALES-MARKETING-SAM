'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { openDb, seedIfEmpty } = require('../src/db');
const { createServer } = require('../src/server');

async function withServer(fn) {
  const db = openDb(':memory:'); seedIfEmpty(db);
  const server = createServer(db);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { server.close(); }
}
const j = (base, p, opt) => fetch(base + p, opt && { method: opt.method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(opt.body) }).then(async (r) => ({ status: r.status, body: await r.json() }));

test('hitung harga via API dengan level', () => withServer(async (b) => {
  const r = await j(b, '/api/price?product_id=1&qty=48&level_id=3');
  assert.equal(r.status, 200);
  assert.equal(r.body.unit_price, 46550); // 49000 - 5%
}));

test('tambah produk + tier lalu hitung', () => withServer(async (b) => {
  const p = await j(b, '/api/products', { method: 'POST', body: { sku: 'X1', name: 'Tes', base_price: 1000 } });
  assert.equal(p.status, 201);
  await j(b, `/api/products/${p.body.id}/tiers`, { method: 'POST', body: { min_qty: 10, price: 900 } });
  assert.equal((await j(b, `/api/price?product_id=${p.body.id}&qty=10`)).body.subtotal, 9000);
}));

test('validasi: SKU duplikat dan qty salah', () => withServer(async (b) => {
  assert.equal((await j(b, '/api/products', { method: 'POST', body: { sku: 'OLI-1L', name: 'dup', base_price: 1 } })).status, 400);
  assert.equal((await j(b, '/api/price?product_id=1&qty=0')).status, 400);
  assert.equal((await j(b, '/api/price?product_id=999&qty=1')).status, 404);
}));
