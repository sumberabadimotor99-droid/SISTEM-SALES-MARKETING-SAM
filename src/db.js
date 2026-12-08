'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

function openDb(file = path.join(__dirname, '..', 'data', 'grosir.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      brand TEXT NOT NULL DEFAULT '',
      sort INTEGER NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'dus',        -- satuan kategori (dus / pcs)
      qty_low INTEGER NOT NULL DEFAULT 1       -- jumlah minimum untuk harga tier-1
    );
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL REFERENCES categories(id),
      name TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'dus',
      base_price INTEGER NOT NULL CHECK (base_price >= 0),   -- harga min. 1 dus
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (category_id, name)
    );
    CREATE TABLE IF NOT EXISTS price_tiers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      min_qty INTEGER NOT NULL CHECK (min_qty >= 2),
      price INTEGER NOT NULL CHECK (price >= 0),
      UNIQUE (product_id, min_qty)
    );
    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_name TEXT NOT NULL,
      old_price_1 INTEGER, new_price_1 INTEGER,
      old_price_5 INTEGER, new_price_5 INTEGER,
      note TEXT NOT NULL DEFAULT '',
      changed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  const cols = db.prepare('PRAGMA table_info(categories)').all().map((c) => c.name);   // migrasi database lama
  if (!cols.includes('unit')) db.exec("ALTER TABLE categories ADD COLUMN unit TEXT NOT NULL DEFAULT 'dus'");
  if (!cols.includes('qty_low')) db.exec('ALTER TABLE categories ADD COLUMN qty_low INTEGER NOT NULL DEFAULT 1');
  return db;
}

// Isi awal dari seed/pricelist.json (hasil scripts/parse_pricelist.py), hanya jika database masih kosong.
function seedIfEmpty(db, file = path.join(__dirname, '..', 'seed', 'pricelist.json')) {
  if (db.prepare('SELECT COUNT(*) c FROM categories').get().c > 0 || !fs.existsSync(file)) return;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const addC = db.prepare('INSERT INTO categories (name,brand,sort,unit,qty_low) VALUES (?,?,?,?,?)');
  const addP = db.prepare('INSERT INTO products (category_id,name,unit,base_price) VALUES (?,?,?,?)');
  const addT = db.prepare('INSERT INTO price_tiers (product_id,min_qty,price) VALUES (?,?,?)');
  let sort = 0;
  db.exec('BEGIN');
  try {
    for (const [name, c] of Object.entries(data)) {
      const cid = addC.run(name, c.brand, sort++, c.unit || 'dus', c.qty_low || 1).lastInsertRowid;
      for (const it of c.items) {
        const pid = addP.run(cid, it.name, c.unit || 'dus', it.price_1).lastInsertRowid;
        addT.run(pid, 5, it.price_5);
      }
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { openDb, seedIfEmpty };
