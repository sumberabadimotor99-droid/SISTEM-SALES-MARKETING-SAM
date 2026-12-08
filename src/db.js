'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

function openDb(file = path.join(__dirname, '..', 'data', 'grosir.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'pcs',
      base_price INTEGER NOT NULL CHECK (base_price >= 0)
    );
    CREATE TABLE IF NOT EXISTS price_tiers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      min_qty INTEGER NOT NULL CHECK (min_qty >= 2),
      price INTEGER NOT NULL CHECK (price >= 0),
      UNIQUE (product_id, min_qty)
    );
    CREATE TABLE IF NOT EXISTS customer_levels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      discount_percent REAL NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100)
    );
  `);
  return db;
}

function seedIfEmpty(db) {
  if (db.prepare('SELECT COUNT(*) c FROM products').get().c > 0) return;
  const addP = db.prepare('INSERT INTO products (sku,name,unit,base_price) VALUES (?,?,?,?)');
  const addT = db.prepare('INSERT INTO price_tiers (product_id,min_qty,price) VALUES (?,?,?)');
  const p1 = addP.run('OLI-1L', 'Oli Mesin 1 Liter', 'botol', 55000).lastInsertRowid;
  addT.run(p1, 12, 52000); addT.run(p1, 48, 49000); addT.run(p1, 120, 46500);
  const p2 = addP.run('KMP-001', 'Kampas Rem Depan', 'set', 85000).lastInsertRowid;
  addT.run(p2, 6, 80000); addT.run(p2, 24, 75000);
  const addL = db.prepare('INSERT INTO customer_levels (name,discount_percent) VALUES (?,?)');
  addL.run('Eceran', 0); addL.run('Reseller', 3); addL.run('Agen', 5); addL.run('Distributor', 8);
}

module.exports = { openDb, seedIfEmpty };
