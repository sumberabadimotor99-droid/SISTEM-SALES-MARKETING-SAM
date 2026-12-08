'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { openDb, seedIfEmpty } = require('./db');
const { calculatePrice } = require('./pricing');

const PUBLIC = path.join(__dirname, '..', 'public');
const PAGES = { '/': 'index.html', '/admin': 'admin.html', '/style.css': 'style.css' };
const SESSION_MS = 12 * 3600e3;
const MAX_FAILS = 5, FAIL_WINDOW_MS = 15 * 60e3;

class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();

function createServer(db, { adminPassword }) {
  if (!adminPassword) throw new Error('adminPassword wajib diisi');
  const sessions = new Map(); // token -> expiry
  const fails = new Map();    // ip -> {n, until}
  const clients = new Set();  // koneksi SSE

  const q = {
    cats: db.prepare('SELECT id,name,brand,unit,qty_low,group_name FROM categories ORDER BY sort,id'),
    prods: db.prepare(`SELECT p.id,p.category_id,p.name,p.variant,p.code,p.pack_size,p.pack_unit,p.base_price AS price_1,
        (SELECT price FROM price_tiers t WHERE t.product_id=p.id AND t.min_qty=5) AS price_5, p.updated_at
        FROM products p ORDER BY p.category_id,p.id`),
    prod: db.prepare('SELECT * FROM products WHERE id=?'),
    tiers: db.prepare('SELECT min_qty,price FROM price_tiers WHERE product_id=? ORDER BY min_qty'),
    cat: db.prepare('SELECT * FROM categories WHERE id=?'),
    addCat: db.prepare('INSERT INTO categories (name,brand,sort,unit,qty_low,group_name) VALUES (?,?,(SELECT COALESCE(MAX(sort),0)+1 FROM categories),?,?,?)'),
    addProd: db.prepare('INSERT INTO products (category_id,name,variant,code,pack_size,pack_unit,base_price) VALUES (?,?,?,?,?,?,?)'),
    setProd: db.prepare("UPDATE products SET name=?,variant=?,code=?,pack_size=?,pack_unit=?,category_id=?,base_price=?,updated_at=datetime('now') WHERE id=?"),
    delTier5: db.prepare('DELETE FROM price_tiers WHERE product_id=? AND min_qty=5'),
    setTier: db.prepare('INSERT INTO price_tiers (product_id,min_qty,price) VALUES (?,5,?) ON CONFLICT(product_id,min_qty) DO UPDATE SET price=excluded.price'),
    delProd: db.prepare('DELETE FROM products WHERE id=?'),
    hist: db.prepare('INSERT INTO price_history (product_name,old_price_1,new_price_1,old_price_5,new_price_5,note) VALUES (?,?,?,?,?,?)'),
    histList: db.prepare('SELECT * FROM price_history ORDER BY id DESC LIMIT 100'),
    lastUpdate: db.prepare('SELECT MAX(updated_at) m FROM products'),
    p5: db.prepare('SELECT price FROM price_tiers WHERE product_id=? AND min_qty=5'),
  };

  const tx = (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const json = (res, code, body, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }); res.end(JSON.stringify(body)); };
  const broadcast = () => { for (const c of clients) c.write(`event: change\ndata: ${Date.now()}\n\n`); };
  const rupiah = (v, name) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 1e9) throw new HttpError(400, `${name} harus bilangan bulat Rupiah >= 0`); return n; };
  const text = (v, name, max = 120) => { const s = String(v ?? '').trim(); if (!s || s.length > max) throw new HttpError(400, `${name} wajib diisi (maks ${max} karakter)`); return s; };
  const idOf = (v) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw new HttpError(400, 'id tidak valid'); return n; };
  const optPrice = (v, name) => (v === null || v === undefined || v === '' ? null : rupiah(v, name));
  const opt = (v, max = 120) => String(v ?? '').trim().slice(0, max);
  const packSize = (v) => { const n = Number(v ?? 1); if (!Number.isInteger(n) || n < 0 || n > 100000) throw new HttpError(400, 'pack_size harus bilangan bulat >= 0'); return n; };
  const setTier5 = (pid, p5) => (p5 == null ? q.delTier5.run(pid) : q.setTier.run(pid, p5));
  const checkPair = (p1, p5) => { if (p5 != null && p5 > p1) throw new HttpError(400, 'Harga min. 5 dus tidak boleh lebih mahal dari harga min. 1 dus'); };

  const readBody = (req) => new Promise((resolve, reject) => {
    let data = '', big = false;
    req.on('data', (c) => { data += c; if (data.length > 1e6) { big = true; req.destroy(); } });
    req.on('end', () => { if (big) return reject(new HttpError(413, 'Data terlalu besar')); try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new HttpError(400, 'JSON tidak valid')); } });
    req.on('error', reject);
  });

  const cookieToken = (req) => /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
  const isAdmin = (req) => { const t = cookieToken(req); const exp = t && sessions.get(t); if (exp && exp > Date.now()) return true; if (t) sessions.delete(t); return false; };
  const requireAdmin = (req) => { if (!isAdmin(req)) throw new HttpError(401, 'Silakan login sebagai admin'); };

  const catalog = () => {
    const prods = q.prods.all();
    return {
      updated_at: q.lastUpdate.get().m,
      categories: q.cats.all().map((c) => ({ ...c, items: prods.filter((p) => p.category_id === c.id) })),
    };
  };

  async function handleApi(req, res, url, parts) {
    const [, a, b, c] = parts; const m = req.method;
    if (m !== 'GET' && !/^application\/json/.test(req.headers['content-type'] || '')) throw new HttpError(415, 'Content-Type harus application/json');

    if (a === 'healthz' && m === 'GET') return json(res, 200, { ok: true });
    if (a === 'catalog' && m === 'GET') return json(res, 200, catalog());

    if (a === 'price' && m === 'GET') {
      const prod = q.prod.get(idOf(url.searchParams.get('product_id')));
      if (!prod) throw new HttpError(404, 'Produk tidak ada');
      const qty = Number(url.searchParams.get('qty'));
      if (!Number.isInteger(qty) || qty < 1) throw new HttpError(400, 'qty harus bilangan bulat >= 1');
      const r = calculatePrice(prod, q.tiers.all(prod.id), qty);
      return json(res, 200, { name: prod.name, pack_size: prod.pack_size, ...r, total: prod.pack_size > 0 ? r.subtotal * prod.pack_size : null });
    }

    if (a === 'events' && m === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 3000\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }

    if (a === 'login' && m === 'POST') {
      const ip = (process.env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress; const f = fails.get(ip);
      if (f && f.n >= MAX_FAILS && f.until > Date.now()) throw new HttpError(429, 'Terlalu banyak percobaan, coba lagi nanti');
      const body = await readBody(req);
      if (!crypto.timingSafeEqual(sha(body.password), sha(adminPassword))) {
        const cur = f && f.until > Date.now() ? f : { n: 0, until: Date.now() + FAIL_WINDOW_MS };
        cur.n++; fails.set(ip, cur);
        throw new HttpError(401, 'Password salah');
      }
      fails.delete(ip);
      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(token, Date.now() + SESSION_MS);
      const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      return json(res, 200, { ok: true }, { 'Set-Cookie': `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${secure}` });
    }
    if (a === 'logout' && m === 'POST') {
      const t = cookieToken(req); if (t) sessions.delete(t);
      return json(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    }
    if (a === 'me' && m === 'GET') return json(res, 200, { admin: isAdmin(req) });

    if (a !== 'admin') throw new HttpError(404, 'Endpoint tidak ada');
    requireAdmin(req);

    if (b === 'history' && m === 'GET') return json(res, 200, q.histList.all());

    if (b === 'categories' && !c && m === 'POST') {
      const body = await readBody(req);
      const id = Number(q.addCat.run(text(body.name, 'name', 80), String(body.brand || '').slice(0, 80), body.unit === 'pcs' ? 'pcs' : 'dus', Math.min(Math.max(parseInt(body.qty_low, 10) || 1, 1), 5), String(body.group_name || '').trim().slice(0, 80)).lastInsertRowid);
      broadcast(); return json(res, 201, { id });
    }

    // Kenaikan harga massal per kategori: POST /api/admin/categories/:id/increase {percent}
    if (b === 'categories' && c && parts[4] === 'increase' && m === 'POST') {
      const cid = idOf(c); const body = await readBody(req);
      const pct = Number(body.percent);
      if (!(pct >= -50 && pct <= 100) || pct === 0) throw new HttpError(400, 'percent harus antara -50 dan 100 (bukan 0)');
      if (!q.cat.get(cid)) throw new HttpError(404, 'Kategori tidak ada');
      const round = (n) => Math.round(n * (1 + pct / 100) / 100) * 100; // dibulatkan ke Rp100 terdekat
      const n = tx(() => {
        const items = q.prods.all().filter((p) => p.category_id === cid);
        for (const p of items) {
          const n1 = round(p.price_1), n5 = p.price_5 == null ? null : Math.min(round(p.price_5), n1);
          q.setProd.run(p.name, p.variant, p.code, p.pack_size, p.pack_unit, cid, n1, p.id);
          if (n5 != null) q.setTier.run(p.id, n5);
          q.hist.run(p.name + (p.variant ? ' ' + p.variant : ''), p.price_1, n1, p.price_5, n5, `Penyesuaian ${pct > 0 ? '+' : ''}${pct}%`);
        }
        return items.length;
      });
      broadcast(); return json(res, 200, { updated: n });
    }

    if (b === 'products' && !c && m === 'POST') {
      const body = await readBody(req);
      const cid = idOf(body.category_id); if (!q.cat.get(cid)) throw new HttpError(404, 'Kategori tidak ada');
      const name = text(body.name, 'name'), p1 = rupiah(body.price_1, 'price_1'), p5 = optPrice(body.price_5, 'price_5');
      const variant = opt(body.variant), code = opt(body.code, 60), size = packSize(body.pack_size), unit = opt(body.pack_unit, 20);
      checkPair(p1, p5);
      const id = tx(() => { const i = Number(q.addProd.run(cid, name, variant, code, size, unit, p1).lastInsertRowid); if (p5 != null) q.setTier.run(i, p5); q.hist.run(name + (variant ? ' ' + variant : ''), null, p1, null, p5, 'Item baru'); return i; });
      broadcast(); return json(res, 201, { id });
    }
    if (b === 'products' && c && m === 'PUT') {
      const pid = idOf(c); const old = q.prods.all().find((p) => p.id === pid);
      if (!old) throw new HttpError(404, 'Produk tidak ada');
      const body = await readBody(req);
      const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
      const name = text(body.name ?? old.name, 'name'), cid = idOf(body.category_id ?? old.category_id);
      const variant = has('variant') ? opt(body.variant) : old.variant, code = has('code') ? opt(body.code, 60) : old.code;
      const size = has('pack_size') ? packSize(body.pack_size) : old.pack_size, unit = has('pack_unit') ? opt(body.pack_unit, 20) : old.pack_unit;
      const p1 = rupiah(body.price_1 ?? old.price_1, 'price_1'), p5 = has('price_5') ? optPrice(body.price_5, 'price_5') : old.price_5;
      checkPair(p1, p5); if (!q.cat.get(cid)) throw new HttpError(404, 'Kategori tidak ada');
      tx(() => { q.setProd.run(name, variant, code, size, unit, cid, p1, pid); setTier5(pid, p5);
        if (p1 !== old.price_1 || p5 !== old.price_5) q.hist.run(name + (variant ? ' ' + variant : ''), old.price_1, p1, old.price_5, p5, 'Ubah harga'); });
      broadcast(); return json(res, 200, { ok: true });
    }
    if (b === 'products' && c && m === 'DELETE') { q.delProd.run(idOf(c)); broadcast(); return json(res, 200, { ok: true }); }

    throw new HttpError(404, 'Endpoint tidak ada');
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const parts = url.pathname.split('/').filter(Boolean);
    try {
      if (parts[0] === 'api') return await handleApi(req, res, url, parts);
      const file = PAGES[url.pathname];
      if (!file || req.method !== 'GET') throw new HttpError(404, 'Tidak ditemukan');
      res.writeHead(200, { 'Content-Type': file.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-cache' });
      res.end(fs.readFileSync(path.join(PUBLIC, file)));
    } catch (e) {
      if (res.headersSent) return res.end();
      if (e instanceof HttpError) return json(res, e.code, { error: e.message });
      const msg = /UNIQUE/.test(e.message) ? 'Data sudah ada (duplikat)' : null;
      if (!msg) console.error(e);
      json(res, msg ? 400 : 500, { error: msg || 'Terjadi kesalahan server' });
    }
  });
  const hb = setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 25000);
  server.on('close', () => { clearInterval(hb); for (const c of clients) c.end(); });
  return server;
}

if (require.main === module) {
  let pw = process.env.ADMIN_PASSWORD;
  if (!pw) { pw = crypto.randomBytes(9).toString('base64url'); console.log(`ADMIN_PASSWORD belum diset. Password sementara (hilang saat restart): ${pw}`); }
  const db = openDb(); seedIfEmpty(db);
  const port = process.env.PORT || 3000;
  createServer(db, { adminPassword: pw }).listen(port, () => console.log(`Katalog: http://localhost:${port}  |  Admin: http://localhost:${port}/admin`));
}

module.exports = { createServer };
