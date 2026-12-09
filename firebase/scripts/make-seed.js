'use strict';
// Membuat data/seed.json (TIDAK dipublikasikan ke hosting, agar harga tidak bisa diunduh umum) (format Firestore: satu dokumen per kategori) dari ../seed/*.json
const fs = require('fs'), path = require('path');
const out = [];
let sort = 0;
for (const f of ['pricelist.json', 'pricelist_distributor.json']) {
  for (const [name, c] of Object.entries(JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'seed', f), 'utf8')))) {
    const id = String(sort).padStart(2, '0') + '-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    out.push({
      id, name, brand: c.brand || '', group_name: c.group || '', unit: c.unit || 'dus', qty_low: c.qty_low || 1, sort: sort++,
      items: c.items.map((it, n) => ({
        id: `${id}-${n + 1}`, name: it.name, variant: it.variant || '', code: it.code && it.code !== it.name ? it.code : '',
        pack_size: it.pack_size ?? 1, pack_unit: it.pack_unit ?? c.pack_unit ?? '', price_1: it.price_1, price_5: it.price_5 ?? null,
      })),
    });
  }
}
fs.writeFileSync(path.join(__dirname, '..', 'data', 'seed.json'), JSON.stringify(out));
console.log(out.length, 'kategori,', out.reduce((n, c) => n + c.items.length, 0), 'item ->', 'data/seed.json');
