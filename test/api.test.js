'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { openDb, seedIfEmpty } = require('../src/db');
const { createServer } = require('../src/server');

async function withServer(fn) {
  const db = openDb(':memory:'); seedIfEmpty(db);
  const server = createServer(db, { adminPassword: 'rahasia' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = { base, cookie: '' };
  ctx.j = async (p, method = 'GET', body) => {
    const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(ctx.cookie && { Cookie: ctx.cookie }) }, body: body && JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) ctx.cookie = sc.split(';')[0];
    return { status: r.status, body: await r.json() };
  };
  ctx.login = () => ctx.j('/api/login', 'POST', { password: 'rahasia' });
  try { await fn(ctx); } finally { server.closeAllConnections?.(); server.close(); }
}

test('katalog publik berisi semua kategori dari kedua price list', () => withServer(async (c) => {
  const r = await c.j('/api/catalog');
  assert.deepEqual(r.body.categories.slice(0, 3).map((x) => x.items.length), [27, 32, 5]);
  assert.equal(r.body.categories.length, 27);
  assert.equal(r.body.categories.reduce((n, x) => n + x.items.length, 0), 597);
  const it = r.body.categories[1].items.find((i) => i.name.includes('KJ/KT 70/90-14'));
  assert.equal(it.price_1, 167000); assert.equal(it.price_5, 162000);
}));

test('ban per pcs (min. 3 & 5), gear set per dus, salah ketik PDF sudah direvisi', () => withServer(async (c) => {
  const cats = (await c.j('/api/catalog')).body.categories;
  assert.deepEqual(cats.slice(0, 3).map((x) => [x.unit, x.qty_low, x.group_name]), [['pcs', 3, 'Ban Luar Motor'], ['pcs', 3, 'Ban Luar Motor'], ['dus', 1, 'Gear Set']]);
  const t = cats[0].items[0]; assert.equal(t.price_1, 114500); assert.equal(t.price_5, 109500);
  assert.equal(cats[2].items.find((i) => i.name.includes('SUPRA FIT')).price_5, 72200);
  assert.ok(cats.flatMap((x) => x.items).every((i) => i.price_5 == null || i.price_5 <= i.price_1));
}));

test('oli: harga per botol, isi per dus, dan varian', () => withServer(async (c) => {
  const cats = (await c.j('/api/catalog')).body.categories;
  const it = cats.find((x) => x.name === 'Oli Mesin Manual').items.find((i) => i.name === 'REVOL 4T SAE 20W-50' && /1 liter/i.test(i.variant));
  assert.equal(it.price_1, 55900); assert.equal(it.price_5, 53900); assert.equal(it.pack_size, 24); assert.equal(it.pack_unit, 'botol');
  const merah = cats.find((x) => x.name === 'Shell Advance').items.filter((i) => i.name.includes('AX3 MANUAL 20W-50'));
  assert.deepEqual(merah.map((i) => i.price_1), [55300, 66850]);   // baris yang ada teks promosi di ujungnya ikut terbaca
}));

test('shockbreaker: hanya 1 harga (tanpa tier 5), isi per dus dari PDF, typo 1.565.00 dikoreksi', () => withServer(async (c) => {
  const cats = (await c.j('/api/catalog')).body.categories;
  const sh = cats.filter((x) => x.group_name.startsWith('Shockbreaker'));
  assert.equal(sh.length, 14);
  assert.ok(sh.flatMap((x) => x.items).every((i) => i.price_5 == null));
  const crf = cats.flatMap((x) => x.items).find((i) => i.name === 'CRF 150' && i.price_1 > 1000000);
  assert.equal(crf.price_1, 1565000);
  // tabel Scorch "As + Tabung": baris salinan berharga 76.000/115.000 dibuang, XEON RC disamakan dengan X RIDE
  const tab = sh.find((x) => x.name === 'Scorch - As + Tabung Peredam Kejut Depan').items;
  assert.equal(tab.length, 56); assert.ok(tab.every((i) => i.price_1 !== 76000 && i.price_1 !== 115000));
  assert.deepEqual(['X RIDE', 'XEON RC', 'VIXION NEW', 'WIN'].map((n) => tab.filter((i) => i.name === n).map((i) => i.price_1)), [[190000], [190000], [380000], [253000]]);
  // GL 100 & STYLO 160: isi per dus tidak tertulis -> dihitung per dus
  for (const [n, price] of [['GL 100', 208800], ['STYLO 160', 120500]]) { const g = cats.flatMap((x) => x.items).find((i) => i.name === n && i.price_1 === price); assert.equal(g.pack_size, 1); assert.equal(g.pack_unit, 'dus'); }
  const first = sh[0].items[0]; assert.equal(first.pack_size, 20); assert.equal(first.pack_unit, 'set'); assert.equal(first.price_1, 106200);
}));

test('admin boleh mengosongkan harga 5 dan menambah item dengan varian & isi/dus', () => withServer(async (c) => {
  await c.login();
  const add = await c.j('/api/admin/products', 'POST', { category_id: 1, name: 'OLI X', variant: '1 liter', pack_size: 12, pack_unit: 'botol', price_1: 50000, price_5: 48000 });
  assert.equal(add.status, 201);
  assert.equal((await c.j(`/api/admin/products/${add.body.id}`, 'PUT', { price_5: '' })).status, 200);
  const it = (await c.j('/api/catalog')).body.categories[0].items.find((i) => i.id === add.body.id);
  assert.equal(it.price_5, null); assert.equal(it.variant, '1 liter'); assert.equal(it.pack_size, 12);
}));

test('endpoint admin ditolak tanpa login', () => withServer(async (c) => {
  assert.equal((await c.j('/api/admin/products', 'POST', { category_id: 1, name: 'x', price_1: 1, price_5: 1 })).status, 401);
  assert.equal((await c.j('/api/admin/history')).status, 401);
}));

test('login salah ditolak, benar berhasil, dan rate limit', () => withServer(async (c) => {
  assert.equal((await c.j('/api/login', 'POST', { password: 'salah' })).status, 401);
  assert.equal((await c.login()).status, 200);
  assert.equal((await c.j('/api/me')).body.admin, true);
  c.cookie = '';
  for (let i = 0; i < 5; i++) await c.j('/api/login', 'POST', { password: 'salah' });
  assert.equal((await c.login()).status, 429);
}));

test('admin tambah item, ubah harga, dan tercatat di riwayat', () => withServer(async (c) => {
  await c.login();
  const add = await c.j('/api/admin/products', 'POST', { category_id: 1, name: 'KJ TEST 80/90-17', price_1: 200000, price_5: 195000 });
  assert.equal(add.status, 201);
  assert.equal((await c.j(`/api/admin/products/${add.body.id}`, 'PUT', { price_1: 210000, price_5: 205000 })).status, 200);
  const cat = (await c.j('/api/catalog')).body.categories[0].items.find((i) => i.id === add.body.id);
  assert.equal(cat.price_1, 210000);
  const h = (await c.j('/api/admin/history')).body;
  assert.equal(h[0].old_price_1, 200000); assert.equal(h[0].new_price_1, 210000);
}));

test('validasi harga: 5 dus tidak boleh lebih mahal, harga harus bulat', () => withServer(async (c) => {
  await c.login();
  assert.equal((await c.j('/api/admin/products', 'POST', { category_id: 1, name: 'A', price_1: 100, price_5: 200 })).status, 400);
  assert.equal((await c.j('/api/admin/products', 'POST', { category_id: 1, name: 'A', price_1: -5, price_5: 1 })).status, 400);
  assert.equal((await c.j('/api/admin/products', 'POST', { category_id: 1, name: 'A', price_1: 10.5, price_5: 1 })).status, 400);
}));

test('kenaikan massal per kategori dibulatkan Rp100 dan hanya kategori itu', () => withServer(async (c) => {
  await c.login();
  const before = (await c.j('/api/catalog')).body.categories;
  const r = await c.j('/api/admin/categories/3/increase', 'POST', { percent: 10 });
  assert.equal(r.body.updated, 5);
  const after = (await c.j('/api/catalog')).body.categories;
  assert.equal(after[2].items[0].price_1, Math.round(before[2].items[0].price_1 * 1.1 / 100) * 100);
  assert.deepEqual(after[0].items, before[0].items);
}));

test('perubahan harga disiarkan real-time lewat SSE', () => withServer(async (c) => {
  await c.login();
  const got = new Promise((resolve, reject) => {
    const req = http.get(c.base + '/api/events', (res) => { res.on('data', (d) => { if (String(d).includes('event: change')) { req.destroy(); resolve(); } }); });
    req.on('error', (e) => e.code === 'ECONNRESET' ? resolve() : reject(e));
    setTimeout(() => reject(new Error('tidak ada event SSE')), 3000);
  });
  await new Promise((r) => setTimeout(r, 150));
  await c.j('/api/admin/products', 'POST', { category_id: 1, name: 'SSE', price_1: 10, price_5: 9 });
  await got;
}));

test('POST tanpa content-type JSON ditolak (anti-CSRF form)', () => withServer(async (c) => {
  const r = await fetch(c.base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"password":"rahasia"}' });
  assert.equal(r.status, 415);
}));

test('healthz untuk pengecekan hosting', () => withServer(async (c) => {
  assert.deepEqual((await c.j('/api/healthz')).body, { ok: true });
}));
