'use strict';
// Uji end-to-end dengan emulator Firebase (tanpa proyek sungguhan):
//   cd firebase && npx firebase-tools emulators:exec --only firestore,auth,hosting --project demo-grosir "node test/e2e.js"
// Membutuhkan Java dan Playwright (NODE_PATH ke modul global playwright bila perlu).
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const assert = require('assert');
const BASE = 'http://127.0.0.1:5000', AUTH = 'http://127.0.0.1:9099', FS = 'http://127.0.0.1:8080';
const post = async (url, body, method = 'POST', headers = {}) => { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const signUp = (email, password) => post(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, { email, password, returnSecureToken: true }).then(r => r.body);

(async () => {
  const admin = await signUp('admin@toko.test', 'rahasia123'); const stranger = await signUp('orang@toko.test', 'rahasia123');
  const rules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8').replace(/request\.auth\.uid in \[[^\]]*\]/, `request.auth.uid in ['${admin.localId}']`);
  assert.equal((await post(`${FS}/emulator/v1/projects/demo-grosir:securityRules`, { rules: { files: [{ name: 'firestore.rules', content: rules }] } }, 'PUT')).status, 200);
  const doc = (p) => `${FS}/v1/projects/demo-grosir/databases/(default)/documents/${p}`;
  // aturan keamanan: orang asing tidak bisa menulis, siapa pun bisa membaca
  const w = (tok) => post(doc('categories') + '?documentId=x', { fields: { name: { stringValue: 'x' } } }, 'POST', tok ? { Authorization: 'Bearer ' + tok } : {});
  assert.equal((await w(null)).status, 403, 'tanpa login harus ditolak');
  assert.equal((await w(stranger.idToken)).status, 403, 'bukan admin harus ditolak');
  assert.equal((await fetch(doc('categories'))).status, 403, 'harga tertutup untuk umum (harus login sebagai pelanggan terdaftar/admin)');
  assert.equal((await fetch(doc('history'))).status, 403, 'riwayat hanya admin');
  console.log('OK aturan keamanan Firestore');

  assert.match(await (await fetch(`${BASE}/admin`)).text(), /Login Admin/); const mf = await (await fetch(`${BASE}/admin-manifest.webmanifest`)).json(); assert.equal(mf.start_url, '/admin'); for (const i of mf.icons) assert.equal((await fetch(BASE + i.src)).status, 200); assert.equal((await fetch(`${BASE}/sw.js`)).status, 200); console.log('OK alamat /admin + manifest aplikasi admin');
  const b = await chromium.launch(); const errs = [];
  const mk = async (w = 1100) => { const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    // hanya untuk pratinjau tampilan: font Google disajikan dari berkas lokal (FONT_FILE) bila jaringan tidak tersedia
    if (process.env.FONT_FILE) await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.request().url().includes('googleapis') ? r.fulfill({ contentType: 'text/css', body: "@font-face{font-family:'Plus Jakarta Sans';font-style:normal;font-weight:200 800;font-display:swap;src:url(https://fonts.gstatic.com/pjs.woff2) format('woff2')}" }) : r.fulfill({ contentType: 'font/woff2', body: fs.readFileSync(process.env.FONT_FILE) }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  const adm = await mk(); await adm.goto(`${BASE}/admin.html?emulator`);
  await adm.fill('#em', 'admin@toko.test'); await adm.fill('#pw', 'salah'); await adm.click('#btnLogin');
  await adm.waitForFunction(() => document.getElementById('lerr').textContent.length > 0); assert.match(await adm.textContent('#lerr'), /salah/);
  await adm.fill('#pw', ''); await adm.locator('#pw').pressSequentially('rahasia123'); assert.equal(await adm.inputValue('#pw'), 'rahasia123', 'password harus bisa diketik'); await adm.press('#pw', 'Enter'); await adm.waitForSelector('#app:not(.hid)');
  // admin: menu tiga garis di HP, lalu daftarkan pelanggan -> link pribadi
  const hp = await mk(390); await hp.goto(`${BASE}/admin.html?emulator`); await hp.fill('#em', 'admin@toko.test'); await hp.fill('#pw', 'rahasia123'); await hp.press('#pw', 'Enter'); await hp.waitForSelector('#app:not(.hid)');
  assert.equal(await hp.locator('#drawer').evaluate(d => d.getBoundingClientRect().right <= 0), true, 'menu tertutup di HP'); await hp.click('#menuBtn'); await hp.waitForFunction(() => document.getElementById('drawer').getBoundingClientRect().right > 100); await hp.waitForTimeout(400); if (process.env.SHOT_DIR) await hp.screenshot({ path: process.env.SHOT_DIR + '/admin-menu.png' });
  await hp.click('[data-nav=customers]'); assert.match(await hp.textContent('#viewTitle'), /Pelanggan/); await hp.waitForFunction(() => document.getElementById('drawer').getBoundingClientRect().right <= 0); await hp.close();
  await adm.click('[data-nav=customers]');
  await adm.fill('#cuName', 'Toko Budi'); await adm.fill('#cuPhone', '+62 812-3456-7890'); await adm.click('#btnCust'); await adm.waitForSelector('#cuNew:not(.hid) code');
  const link = (await adm.textContent('#cuNew code')).trim() + '&emulator'; assert.match(link, /\/\?k=[A-Za-z0-9]{18}&emulator$/);
  await adm.fill('#cuName', 'Dobel'); await adm.fill('#cuPhone', '0812 3456 7890'); await adm.click('#btnCust'); await adm.waitForFunction(() => /sudah terdaftar/.test(document.getElementById('msg').textContent));
  assert.match(await adm.getAttribute('#custs .btnlink', 'href'), /^https:\/\/wa\.me\/6281234567890\?text=/); console.log('OK admin: pelanggan didaftarkan, link dibuat, nomor ganda ditolak');
  // pelanggan: tanpa link tertutup; link + nomor salah ditolak; link + nomor benar terbuka
  const nolink = await mk(); await nolink.goto(`${BASE}/?emulator`); await nolink.waitForSelector('#gLock:not([hidden])'); assert.match(await nolink.textContent('#gLock'), /Harga khusus pelanggan/); assert.equal(await nolink.locator('#list').isVisible(), false); if (process.env.SHOT_DIR) { await nolink.setViewportSize({ width: 390, height: 780 }); await nolink.screenshot({ path: process.env.SHOT_DIR + '/gate-lock.png' }); }
  const access = async (pg, phone = '0812 3456 7890') => { await pg.goto(link); await pg.fill('#gPhone', phone); await pg.click('#gGo'); };
  const cust = await mk(); await cust.goto(link); await cust.fill('#gPhone', '0899 1111 2222'); await cust.click('#gGo'); await cust.waitForFunction(() => /tidak cocok/.test(document.getElementById('gErr').textContent));
  assert.equal(await cust.locator('#list').isVisible(), false); await cust.fill('#gPhone', '0812 3456 7890'); await cust.click('#gGo');
  await cust.waitForFunction(() => document.getElementById('liveTxt').textContent === 'Live'); assert.match(await cust.textContent('#hello'), /Toko Budi/); assert.ok(!cust.url().includes('k='), 'token dihapus dari alamat');
  assert.match(await cust.textContent('#list'), /Katalog belum diisi/); console.log('OK customer: tanpa link tertutup, nomor salah ditolak, nomor benar terbuka + Live');
  await adm.click('[data-nav=prices]'); await adm.waitForSelector('#importBox:not(.hid)'); await adm.setInputFiles('#seedFile', require('path').join(__dirname, '..', 'data', 'seed.json'));
  await adm.click('#btnImport'); await adm.waitForFunction(() => document.getElementById('msg').textContent.includes('diimpor'));
  console.log('OK admin: login salah ditolak, login benar, impor:', await adm.textContent('#msg'));
  await cust.waitForSelector('.cards .card'); assert.equal(await cust.locator('.cards .card').count(), 7, '7 kartu merek'); assert.equal(await cust.locator('details.cat').count(), 0, 'layar awal tanpa daftar'); console.log('OK real-time: customer langsung melihat 7 merek tanpa refresh');

  // navigasi per merek, lalu pilihan di dalam merek
  const SHOT = process.env.SHOT_DIR;
  assert.deepEqual((await cust.locator('.cards .card .bn').allInnerTexts()), ['Kingland', 'HOT53', 'Pertoasia', 'Shell', 'Gentire', 'Luminaire', 'Scorch']);
  if (SHOT) await cust.screenshot({ path: SHOT + '/landing.png' });
  await cust.click('[data-tab="Kingland"]');
  assert.deepEqual(await cust.locator('#subtabs button').allInnerTexts(), ['Semua Kingland', 'Ban Luar Motor Tube', 'Ban Luar Motor Tubeless']);
  assert.equal(await cust.locator('[data-back]').count(), 1);
  assert.equal(await cust.locator('details.cat[open]').count(), 2, 'merek kecil langsung terbuka');
  await cust.click('[data-back]'); await cust.click('[data-tab="Shell"]'); assert.equal(await cust.locator('#subtabs button').count(), 0, 'merek dengan 1 kategori tanpa baris pilihan');
  await cust.click('[data-back]'); await cust.click('[data-tab="Luminaire"]');
  assert.equal((await cust.locator('#subtabs button').allInnerTexts()).length, 8);
  assert.equal(await cust.locator('details.cat[open]').count(), 0, 'merek besar tertutup sampai memilih');
  await cust.click('#subtabs button:nth-of-type(2)'); assert.equal(await cust.locator('details.cat').count(), 1); assert.equal(await cust.locator('details.cat[open]').count(), 1);
  if (SHOT) await cust.screenshot({ path: SHOT + '/brand-luminaire.png' });
  if (SHOT) { await cust.click('[data-back]'); await cust.click('[data-tab="Pertoasia"]'); await cust.waitForSelector('details[open] tr[data-id]'); await cust.locator('input.q').nth(0).fill('2'); await cust.screenshot({ path: SHOT + '/laptop-list.png' }); await cust.click('[data-back]'); await cust.click('[data-tab="Luminaire"]'); }
  console.log('OK tampilan per merek: pilihan di dalam merek, buka otomatis hanya untuk pilihan kecil');
  // ubah harga -> customer berubah
  await cust.click('[data-back]'); await cust.click('[data-tab="Pertoasia"]');
  const row = cust.locator('tr', { hasText: 'REVOL 4T SAE 20W-50' }).filter({ hasText: '1 liter' }).first(); const id = await row.getAttribute('data-id');
  await row.locator('input.q').fill('5'); assert.equal((await row.locator('td.tot').innerText()).replace(/\s+/g,' ').trim(), 'Total Rp 6.468.000');
  await adm.click('[data-nav=prices]'); await adm.fill('#aq', 'REVOL 4T SAE 20W-50'); const ar = adm.locator(`tr[data-id="${id}"]`); await ar.waitFor(); if (SHOT) await adm.screenshot({ path: SHOT + '/admin-prices.png' });
  await ar.locator('[data-f=price_1]').fill('58000'); await ar.locator('[data-f=price_5]').fill('56000'); await ar.locator('[data-save]').click();
  await cust.waitForFunction(i => document.querySelector(`tr[data-id="${i}"]`)?.innerText.includes('58.000'), id, { timeout: 8000 });
  assert.match((await cust.locator(`tr[data-id="${id}"] td.tot`).innerText()).replace(/\s+/g,' ').trim(), /^Total Rp 6\.720\.000$/);   // 56.000 x 24 x 5 (input jumlah tidak hilang)
  console.log('OK real-time: ubah harga di admin -> customer berubah, jumlah yang diketik tetap');
  // validasi
  await ar.locator('[data-f=price_5]').fill('99999999'); await ar.locator('[data-save]').click(); await adm.waitForFunction(() => /tidak boleh lebih mahal/.test(document.getElementById('msg').textContent));
  console.log('OK validasi: harga 5 > harga 1 ditolak');
  // kenaikan massal
  await adm.fill('#aq', ''); const cat0 = (await adm.locator('details.cat').first().getAttribute('data-cat'));
  const before = await adm.locator('details.cat').first().evaluate(d => { d.open = true; return d.querySelector('[data-f=price_1]').value; });
  await adm.fill(`#pct-${cat0}`, '10'); await adm.click(`[data-inc="${cat0}"]`); await adm.waitForFunction(() => /diperbarui/.test(document.getElementById('msg').textContent));
  await adm.waitForFunction(([c, b]) => document.querySelector(`details[data-cat="${c}"] [data-f=price_1]`).value !== b, [cat0, before]);
  const after = await adm.locator(`details[data-cat="${cat0}"] [data-f=price_1]`).first().inputValue();
  assert.equal(Number(after), Math.round(Number(before) * 1.1 / 100) * 100); console.log('OK kenaikan massal +10%:', before, '->', after);
  // tambah item & hapus
  await adm.click('[data-nav=add]'); await adm.selectOption('#nCat', { index: 3 }); await adm.fill('#nName', 'ITEM UJI'); await adm.fill('#nVar', '1 liter'); await adm.fill('#nPack', '12'); await adm.fill('#nUnit', 'botol'); await adm.fill('#nP1', '50000'); await adm.fill('#nP5', '48000'); await adm.click('#btnAdd');
  await adm.waitForFunction(() => document.getElementById('msg').textContent === 'Item ditambahkan');
  await cust.fill('#q', 'item uji'); await cust.waitForSelector('tr[data-id]'); console.log('OK tambah item -> muncul di customer');
  await adm.click('[data-nav=prices]'); await adm.fill('#aq', 'ITEM UJI'); await adm.locator('tr[data-id] [data-del]').click(); await adm.waitForFunction(() => document.getElementById('msg').textContent === 'Item dihapus');
  await cust.waitForFunction(() => !document.querySelector('tr[data-id]')); console.log('OK hapus item -> hilang di customer');
  await adm.click('[data-nav=history]'); assert.match(await adm.textContent('#hist'), /REVOL 4T SAE 20W-50.*Rp 56.000|Penyesuaian \+10%/s); console.log('OK riwayat perubahan tercatat');
  // akun biasa (bukan admin)
  const st = await mk(); await st.goto(`${BASE}/admin.html?emulator`); await st.fill('#em', 'orang@toko.test'); await st.fill('#pw', 'rahasia123'); await st.click('#btnLogin'); await st.waitForSelector('#app:not(.hid)');
  await st.click('[data-nav=add]'); await st.fill('#nName', 'X'); await st.fill('#nP1', '1000'); await st.click('#btnAdd'); await st.waitForFunction(() => document.getElementById('msg').textContent.length > 0);
  console.log('OK akun non-admin:', await st.textContent('#msg'));
  assert.deepEqual(errs, [], 'error konsol: ' + errs);
  const mob = await mk(390); await access(mob); await mob.waitForSelector('.cards .card'); if (process.env.SHOT_DIR) await mob.screenshot({ path: process.env.SHOT_DIR + '/landing-mobile.png' }); await mob.click('[data-tab="Pertoasia"]'); await mob.waitForSelector('details[open] tr[data-id]');
  if (process.env.SHOT_DIR) await mob.screenshot({ path: process.env.SHOT_DIR + '/brand-mobile.png' });
  // keranjang + kirim WhatsApp
  await mob.evaluate(() => { window.__wa = null; window.open = u => { window.__wa = u; }; });
  assert.equal(await mob.locator('#cartbar.hid').count(), 1, 'keranjang tersembunyi saat kosong');
  await mob.locator('input.q').nth(0).fill('2'); await mob.locator('input.q').nth(1).fill('5');
  assert.equal(await mob.locator('#cartbar.hid').count(), 0); assert.match(await mob.textContent('#cbCount'), /2 barang/);
  await mob.click('#cbOpen'); assert.equal(await mob.locator('.crow').count(), 2);
  if (process.env.SHOT_DIR) await mob.screenshot({ path: process.env.SHOT_DIR + '/cart-mobile.png' });
  await mob.locator('[data-cq]').nth(1).fill('7'); assert.equal(await mob.locator('.crow').count(), 2, 'ubah jumlah di keranjang tidak menghilangkan baris');
  await mob.fill('#custName', 'Toko Uji'); await mob.click('#sendWa');
  assert.equal(await mob.evaluate(() => window.__wa), null, 'tanpa alamat/HP tidak terkirim'); assert.match(await mob.textContent('#shipErr'), /alamat.*provinsi.*kota.*kecamatan/);
  await mob.fill('#custPhone', '0812 3456 7890'); await mob.fill('#custAddr', 'Jl. Mawar No. 5 RT 02, Kec. Balikpapan Kota'); await mob.fill('#custCity', 'Kota Balikpapan'); await mob.selectOption('#custProv', 'Kalimantan Timur'); await mob.fill('#custKec', 'Balikpapan Selatan'); await mob.fill('#custKel', 'Sepinggan'); await mob.fill('#custZip', '76114');
  if (process.env.SHOT_DIR) await mob.screenshot({ path: process.env.SHOT_DIR + '/cart-form.png' });
  await mob.click('#sendWa');
  const wa = await mob.evaluate(() => window.__wa); assert.ok(wa.startsWith('https://wa.me/6282225238243?text='));
  const txt = decodeURIComponent(wa.split('text=')[1]); assert.match(txt, /Nama: Toko Uji/); assert.match(txt, /Kec\. Balikpapan Selatan/); assert.match(txt, /Kel\/Desa Sepinggan/); assert.match(txt, /Kota Balikpapan, Kalimantan Timur 76114/); assert.match(txt, /No\. HP: 0812 3456 7890/); assert.match(txt, /ALAMAT PENGIRIMAN:\nJl\. Mawar/); assert.match(txt, /Total barang: Rp .*belum termasuk ongkir/); assert.match(txt, /info ongkos kirim/); assert.match(txt, /pembayaran harus lunas/); assert.match(txt, /1\. /); assert.match(txt, /7 dus/);
  // rekap pesanan di admin; Pesanan Saya + batal di pelanggan
  await adm.click('[data-nav=home]'); await adm.waitForFunction(() => document.getElementById('kOrd').textContent !== '0'); assert.match(await adm.textContent('#recent'), /Toko Budi/); assert.match(await adm.textContent('#viewTitle'), /Halo, Admin SAM/);
  await adm.fill('#gsearch', 'REVOL'); await adm.press('#gsearch', 'Enter'); assert.equal(await adm.inputValue('#aq'), 'REVOL'); assert.match(await adm.textContent('#viewTitle'), /Daftar Harga/); await adm.fill('#aq', ''); await adm.fill('#gsearch', '');
  await adm.click('[data-nav=home]'); if (SHOT) { await adm.setViewportSize({ width: 1366, height: 800 }); await adm.waitForTimeout(400); await adm.screenshot({ path: SHOT + '/admin-home-laptop.png' }); await adm.setViewportSize({ width: 390, height: 844 }); await adm.waitForTimeout(300); await adm.screenshot({ path: SHOT + '/admin-home-hp.png', fullPage: true }); await adm.setViewportSize({ width: 1280, height: 720 }); } console.log('OK beranda admin');
  await adm.click('[data-nav=orders]'); await adm.waitForSelector('details[data-ord]'); assert.match(await adm.textContent('#orders'), /Toko Budi/); assert.match(await adm.textContent('#orders'), /Balikpapan Selatan/);
  assert.match(await adm.textContent('#ordCount'), /1 baru dari 1/); assert.equal(await adm.textContent('#navBadge'), '1');
  await adm.locator('details[data-ord] summary').click(); await adm.selectOption('[data-ordst]', 'selesai'); await adm.waitForFunction(() => /Selesai/.test(document.querySelector('details[data-ord] summary').textContent));
  assert.equal((await fetch(doc('orders'))).status, 403, 'pesanan tidak boleh dibaca publik');
  assert.equal((await post(doc('orders') + '?documentId=bad', { fields: { status: { stringValue: 'selesai' } } })).status, 403, 'pesanan tidak valid ditolak');
  await mob.click('#cartClose'); await mob.click('#myBtn'); await mob.waitForSelector('#myList .ord'); assert.match(await mob.textContent('#myList'), /Selesai/); assert.equal(await mob.locator('[data-cancel]').count(), 0, 'pesanan yang sudah diproses tidak bisa dibatalkan pelanggan');
  await adm.selectOption('[data-ordst]', 'baru'); await mob.waitForSelector('[data-cancel]'); if (process.env.SHOT_DIR) await mob.screenshot({ path: process.env.SHOT_DIR + '/mine-mobile.png' }); if (process.env.SHOT_DIR) { await mob.setViewportSize({ width: 1100, height: 900 }); await mob.waitForTimeout(300); await mob.screenshot({ path: process.env.SHOT_DIR + '/laptop-mine.png' }); await mob.setViewportSize({ width: 390, height: 900 }); }
  if (process.env.SHOT_DIR) { const lp = await mk(1100); await access(lp); await lp.waitForSelector('.cards .card'); await lp.screenshot({ path: process.env.SHOT_DIR + '/laptop-home.png' }); await lp.close(); }
  await mob.click('[data-cancel]'); await mob.waitForFunction(() => /Dibatalkan/.test(document.getElementById('myList').textContent)); assert.equal(await mob.locator('[data-cancel]').count(), 0);
  await adm.waitForFunction(() => /Batal/.test(document.querySelector('details[data-ord] summary').textContent)); await adm.selectOption('[data-ordst]', 'baru');
  assert.equal(await mob.locator('#waFab').isVisible(), true, 'tombol WhatsApp admin terlihat'); assert.match(await mob.getAttribute('#waFab', 'href'), /^https:\/\/wa\.me\/6282225238243/);
  await mob.click('#myClose');
  console.log('OK rekap pesanan + Pesanan Saya + batal sendiri hanya saat status baru + tombol WhatsApp');
  await mob.click('#cbOpen'); await mob.click('[data-cdel]'); assert.equal(await mob.locator('.crow').count(), 1);
  await mob.reload(); await mob.waitForSelector('.cards .card'); assert.match(await mob.textContent('#cbCount'), /1 barang/, 'pesanan tersimpan setelah refresh');
  console.log('OK keranjang: pilih -> kirim WhatsApp (pesan terisi, alamat & HP wajib), ubah/hapus, tersimpan');
  // cabut akses: harga langsung tertutup; aktifkan lagi: terbuka lagi
  await adm.click('[data-nav=customers]'); await adm.click('[data-toggle]'); await cust.waitForSelector('#gLock:not([hidden])', { timeout: 10000 }); assert.match(await cust.textContent('#lockMsg'), /dinonaktifkan/);
  await adm.click('[data-toggle]'); await adm.waitForFunction(() => /Cabut akses/.test(document.getElementById('custs').textContent)); await cust.reload(); await cust.waitForSelector('.cards .card');
  console.log('OK cabut akses menutup harga seketika, aktifkan lagi membukanya');
  // hapus pelanggan: akses tertutup, daftar bersih
  if (process.env.SHOT_DIR) { await adm.screenshot({ path: process.env.SHOT_DIR + '/admin-laptop.png' }); }
  await adm.click('[data-delcust]'); await adm.waitForFunction(() => /Belum ada pelanggan/.test(document.getElementById('custs').textContent));
  await cust.waitForSelector('#gLock:not([hidden])', { timeout: 10000 }); await cust.reload(); await cust.waitForSelector('#gLock:not([hidden])');
  console.log('OK hapus pelanggan: hilang dari daftar dan aksesnya tertutup');
  await b.close(); console.log('SEMUA LULUS');
})().catch(e => { console.error('GAGAL:', e); process.exit(1); });
