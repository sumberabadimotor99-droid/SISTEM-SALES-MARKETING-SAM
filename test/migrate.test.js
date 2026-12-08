'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { openDb, seedIfEmpty } = require('../src/db');

test('database versi lama dimigrasi tanpa kehilangan data', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grosir-'));
  const file = path.join(dir, 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`
    CREATE TABLE categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, brand TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE products (id INTEGER PRIMARY KEY AUTOINCREMENT, category_id INTEGER NOT NULL REFERENCES categories(id), name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'dus',
      base_price INTEGER NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (category_id, name));
    CREATE TABLE price_tiers (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, min_qty INTEGER NOT NULL, price INTEGER NOT NULL, UNIQUE (product_id, min_qty));
    INSERT INTO categories (name,brand,sort) VALUES ('Ban Luar Motor Tube','Kingland',0);
    INSERT INTO products (category_id,name,unit,base_price) VALUES (1,'KJ LAMA','pcs',123000);
    INSERT INTO price_tiers (product_id,min_qty,price) VALUES (1,5,120000);`);
  old.close();
  const db = openDb(file); seedIfEmpty(db);
  const p = db.prepare("SELECT * FROM products WHERE name='KJ LAMA'").get();
  assert.equal(p.base_price, 123000); assert.equal(p.pack_unit, 'pcs'); assert.equal(p.pack_size, 1);
  assert.equal(db.prepare('SELECT price FROM price_tiers WHERE product_id=?').get(p.id).price, 120000);   // tier ikut terjaga
  assert.equal(db.prepare('SELECT COUNT(*) c FROM categories').get().c, 27);                              // kategori baru dari seed masuk
  assert.equal(db.prepare("SELECT COUNT(*) c FROM products WHERE category_id=1").get().c, 1);             // kategori lama tidak ditimpa seed
  db.close(); fs.rmSync(dir, { recursive: true });
});
