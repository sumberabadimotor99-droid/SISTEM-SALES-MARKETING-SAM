'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const SEED_DIR = path.join(__dirname, '..', 'seed');
const SEED_FILES = ['pricelist.json', 'pricelist_distributor.json'];

const PRODUCTS_DDL = (name) => `
  CREATE TABLE ${name} (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER NOT NULL REFERENCES categories(id),
    name TEXT NOT NULL,
    variant TEXT NOT NULL DEFAULT '',          -- isi / varian / keterangan (mis. "1 liter", warna, nama motor)
    code TEXT NOT NULL DEFAULT '',             -- kode barang (opsional)
    pack_size INTEGER NOT NULL DEFAULT 1,      -- isi per dus; 0 = belum diketahui
    pack_unit TEXT NOT NULL DEFAULT '',        -- satuan isi: botol / pcs / set
    base_price INTEGER NOT NULL CHECK (base_price >= 0),   -- harga tier-1 (per pack_unit)
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

function names(db, table) { return db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name); }

function openDb(file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'grosir.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      brand TEXT NOT NULL DEFAULT '',
      sort INTEGER NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'dus',        -- satuan pesanan (dus / pcs)
      qty_low INTEGER NOT NULL DEFAULT 1,      -- jumlah minimum untuk harga tier-1
      group_name TEXT NOT NULL DEFAULT ''      -- kelompok untuk tab di halaman customer
    );
    ${PRODUCTS_DDL('products').replace('CREATE TABLE products', 'CREATE TABLE IF NOT EXISTS products')};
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

  // --- migrasi database versi lama (data dipertahankan) ---
  const ccols = names(db, 'categories');
  if (!ccols.includes('unit')) db.exec("ALTER TABLE categories ADD COLUMN unit TEXT NOT NULL DEFAULT 'dus'");
  if (!ccols.includes('qty_low')) db.exec('ALTER TABLE categories ADD COLUMN qty_low INTEGER NOT NULL DEFAULT 1');
  if (!ccols.includes('group_name')) db.exec("ALTER TABLE categories ADD COLUMN group_name TEXT NOT NULL DEFAULT ''");
  if (!names(db, 'products').includes('pack_size')) {
    db.exec('PRAGMA foreign_keys = OFF; BEGIN;');
    try {
      db.exec(PRODUCTS_DDL('products_new'));
      db.exec(`INSERT INTO products_new (id,category_id,name,pack_unit,base_price,updated_at)
               SELECT id,category_id,name,unit,base_price,updated_at FROM products;
               DROP TABLE products; ALTER TABLE products_new RENAME TO products;`);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; } finally { db.exec('PRAGMA foreign_keys = ON'); }
  }
  return db;
}

// Mengimpor kategori dari seed/*.json yang belum ada (berdasarkan nama). Aman dijalankan berulang.
function seedIfEmpty(db, dir = SEED_DIR) {
  const getC = db.prepare('SELECT id, group_name FROM categories WHERE name = ?');
  const addC = db.prepare('INSERT INTO categories (name,brand,sort,unit,qty_low,group_name) VALUES (?,?,?,?,?,?)');
  const setG = db.prepare('UPDATE categories SET group_name = ? WHERE id = ?');
  const addP = db.prepare('INSERT INTO products (category_id,name,variant,code,pack_size,pack_unit,base_price) VALUES (?,?,?,?,?,?,?)');
  const addT = db.prepare('INSERT INTO price_tiers (product_id,min_qty,price) VALUES (?,5,?)');
  let sort = db.prepare('SELECT COALESCE(MAX(sort),-1)+1 n FROM categories').get().n;
  db.exec('BEGIN');
  try {
    for (const f of SEED_FILES) {
      const file = path.join(dir, f);
      if (!fs.existsSync(file)) continue;
      for (const [name, c] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))) {
        const ex = getC.get(name);
        if (ex) { if (!ex.group_name && c.group) setG.run(c.group, ex.id); continue; }
        const cid = addC.run(name, c.brand || '', sort++, c.unit || 'dus', c.qty_low || 1, c.group || '').lastInsertRowid;
        for (const it of c.items) {
          const code = it.code && it.code !== it.name ? it.code : '';
          const pid = addP.run(cid, it.name, it.variant || '', code, it.pack_size ?? 1, it.pack_unit ?? c.pack_unit ?? '', it.price_1).lastInsertRowid;
          if (it.price_5 != null) addT.run(pid, it.price_5);
        }
      }
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { openDb, seedIfEmpty };
