'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { openDb, seedIfEmpty } = require('./db');
const { calculatePrice } = require('./pricing');

const PUBLIC = path.join(__dirname, '..', 'public');

function createServer(db) {
  const q = {
    products: db.prepare('SELECT * FROM products ORDER BY name'),
    product: db.prepare('SELECT * FROM products WHERE id = ?'),
    tiers: db.prepare('SELECT min_qty, price FROM price_tiers WHERE product_id = ? ORDER BY min_qty'),
    levels: db.prepare('SELECT * FROM customer_levels ORDER BY discount_percent'),
    level: db.prepare('SELECT * FROM customer_levels WHERE id = ?'),
    addProduct: db.prepare('INSERT INTO products (sku,name,unit,base_price) VALUES (?,?,?,?)'),
    delProduct: db.prepare('DELETE FROM products WHERE id = ?'),
    addTier: db.prepare('INSERT OR REPLACE INTO price_tiers (product_id,min_qty,price) VALUES (?,?,?)'),
    delTier: db.prepare('DELETE FROM price_tiers WHERE product_id = ? AND min_qty = ?'),
    addLevel: db.prepare('INSERT INTO customer_levels (name,discount_percent) VALUES (?,?)'),
    delLevel: db.prepare('DELETE FROM customer_levels WHERE id = ?'),
  };

  const send = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };
  const readBody = (req) => new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('JSON tidak valid')); } });
  });
  const int = (v, name, min = 0) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < min) throw new Error(`${name} harus bilangan bulat >= ${min}`);
    return n;
  };

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const parts = url.pathname.split('/').filter(Boolean);
    try {
      if (parts[0] !== 'api') {
        const file = url.pathname === '/' ? 'index.html' : path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, '');
        const full = path.join(PUBLIC, file);
        if (!full.startsWith(PUBLIC) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return send(res, 404, { error: 'Tidak ditemukan' });
        res.writeHead(200, { 'Content-Type': full.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain' });
        return res.end(fs.readFileSync(full));
      }

      const [, resource, id, sub, subId] = parts;
      const m = req.method;

      if (resource === 'products') {
        if (!id && m === 'GET') return send(res, 200, q.products.all().map((p) => ({ ...p, tiers: q.tiers.all(p.id) })));
        if (!id && m === 'POST') {
          const b = await readBody(req);
          if (!b.sku || !b.name) throw new Error('sku dan name wajib diisi');
          const r = q.addProduct.run(String(b.sku), String(b.name), String(b.unit || 'pcs'), int(b.base_price, 'base_price'));
          return send(res, 201, { id: Number(r.lastInsertRowid) });
        }
        if (id && !sub && m === 'DELETE') { q.delProduct.run(int(id, 'id', 1)); return send(res, 200, { ok: true }); }
        if (id && sub === 'tiers' && m === 'POST') {
          const b = await readBody(req);
          const pid = int(id, 'id', 1);
          if (!q.product.get(pid)) return send(res, 404, { error: 'Produk tidak ada' });
          q.addTier.run(pid, int(b.min_qty, 'min_qty', 2), int(b.price, 'price'));
          return send(res, 201, { ok: true });
        }
        if (id && sub === 'tiers' && subId && m === 'DELETE') { q.delTier.run(int(id, 'id', 1), int(subId, 'min_qty', 2)); return send(res, 200, { ok: true }); }
      }

      if (resource === 'levels') {
        if (!id && m === 'GET') return send(res, 200, q.levels.all());
        if (!id && m === 'POST') {
          const b = await readBody(req);
          const d = Number(b.discount_percent);
          if (!b.name || !(d >= 0 && d <= 100)) throw new Error('name wajib dan discount_percent 0-100');
          return send(res, 201, { id: Number(q.addLevel.run(String(b.name), d).lastInsertRowid) });
        }
        if (id && m === 'DELETE') { q.delLevel.run(int(id, 'id', 1)); return send(res, 200, { ok: true }); }
      }

      if (resource === 'price' && m === 'GET') {
        const product = q.product.get(int(url.searchParams.get('product_id'), 'product_id', 1));
        if (!product) return send(res, 404, { error: 'Produk tidak ada' });
        const lid = url.searchParams.get('level_id');
        const level = lid ? q.level.get(int(lid, 'level_id', 1)) : null;
        const qty = int(url.searchParams.get('qty'), 'qty', 1);
        return send(res, 200, { product: { id: product.id, sku: product.sku, name: product.name, unit: product.unit }, ...calculatePrice(product, q.tiers.all(product.id), qty, level) });
      }

      send(res, 404, { error: 'Endpoint tidak ada' });
    } catch (e) {
      const msg = /UNIQUE/.test(e.message) ? 'Data sudah ada (duplikat)' : e.message;
      send(res, 400, { error: msg });
    }
  });
}

if (require.main === module) {
  const db = openDb();
  seedIfEmpty(db);
  const port = process.env.PORT || 3000;
  createServer(db).listen(port, () => console.log(`Sistem harga grosir jalan di http://localhost:${port}`));
}

module.exports = { createServer };
