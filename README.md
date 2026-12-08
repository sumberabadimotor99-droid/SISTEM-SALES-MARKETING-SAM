# Sistem Harga Grosir - Sumber Abadi Motor

Katalog price list grosir untuk customer (`/`) dan panel admin (`/admin`). Harga berubah real-time (SSE) di semua layar yang terbuka. Tema putih-merah-hitam (`public/style.css`).

## Menjalankan
```bash
ADMIN_PASSWORD='ganti-password-kuat' npm start   # Node.js >= 22, tanpa dependency
```
Tanpa `ADMIN_PASSWORD`, server membuat password sementara dan menampilkannya di log. Data tersimpan di `data/grosir.db` (SQLite). Saat start, kategori dari `seed/*.json` yang belum ada otomatis diimpor (kategori yang sudah ada tidak ditimpa). Database versi lama dimigrasi otomatis.

## Isi katalog (597 item, 27 kategori)
- **Ban Luar Motor** (Tube, Tubeless) dan **Gear Set**: `seed/pricelist.json`
- **Oli & Pelumas, Cairan & Grease, Oli Shell Advance, Ban Dalam, Shockbreaker Luminaire/Scorch**: `seed/pricelist_distributor.json`

Aturan harga: ban dipesan per pcs (min. 3 dan 5 pcs); lainnya per dus (min. 1 dus dan 5 dus). Harga oli, grease, ban dalam, dan shockbreaker adalah **per botol/pcs/set**, total = harga × isi per dus × jumlah dus. Shockbreaker hanya punya satu harga (min. 1 dus).

## Fitur admin
Tambah/ubah/hapus item, tambah kategori, kosongkan harga 5 (untuk item satu harga), naikkan/turunkan semua harga satu kategori dengan persen (dibulatkan Rp100), riwayat perubahan harga. Login dibatasi 5 kali gagal per 15 menit.

## Impor ulang dari PDF
```bash
pdftotext -layout PRICELIST_BAN_DAN_GEAR_SET.pdf a.txt && python3 scripts/parse_pricelist.py a.txt
pdftotext -layout "PRICELIST GROSIR.pdf" b.txt      && python3 scripts/parse_distributor.py b.txt
```
Koreksi yang dikonfirmasi pemilik (salah ketik / baris salinan di PDF) ada di `CORRECTIONS` pada `parse_pricelist.py` dan blok "Koreksi" pada `parse_distributor.py`. Kedua skrip mencetak baris `PERIKSA` / `ANOMALI` untuk angka yang janggal, dan `parse_distributor.py` memvalidasi jumlah baris terhadap jumlah harga di teks PDF. Koreksi salah ketik yang sudah dikonfirmasi ada di `CORRECTIONS` pada `parse_pricelist.py`. Untuk memuat seed baru, hapus `data/` lalu jalankan ulang server.

## Tes
```bash
npm test
```

## Deploy
Butuh hosting yang menjalankan Node 22 atau Docker, dengan **penyimpanan permanen** (database SQLite disimpan di file).
- Docker: `docker build -t harga-grosir .` lalu
  `docker run -d -p 3000:3000 -v grosir-data:/data -e ADMIN_PASSWORD='password-kuat' harga-grosir`
- Tanpa Docker: `ADMIN_PASSWORD='password-kuat' DB_FILE=/var/lib/grosir/grosir.db TRUST_PROXY=1 npm start`
- Di Railway/Render/Fly: pakai `Dockerfile` ini, pasang volume di `/data`, set `ADMIN_PASSWORD`, health check ke `/healthz`.
- Pasang HTTPS (hampir semua hosting sudah menyediakan). `TRUST_PROXY=1` hanya dipakai jika server berada di belakang proxy hosting; cookie login otomatis `Secure` bila proxy mengirim `X-Forwarded-Proto: https`.
- Jangan jalankan lebih dari satu instance (sesi login disimpan di memori).

## Versi Firebase (gratis, tanpa server)
Folder `firebase/` berisi versi yang berjalan di Firebase Hosting + Firestore + Authentication (paket Spark gratis), dengan tampilan dan fitur yang sama. Lihat `firebase/PANDUAN.md`. Versi Node + SQLite di atas tetap ada sebagai alternatif bila kamu punya server sendiri.
