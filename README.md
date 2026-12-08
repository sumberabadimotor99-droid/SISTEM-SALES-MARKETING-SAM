# Sistem Harga Grosir - Sumber Abadi Motor

Katalog price list grosir untuk customer (`/`) dan panel admin (`/admin`). Harga berubah real-time (SSE) di semua layar yang terbuka.

## Menjalankan
```bash
ADMIN_PASSWORD='ganti-password-kuat' npm start   # Node.js >= 22, tanpa dependency
```
Tanpa `ADMIN_PASSWORD`, server membuat password sementara dan menampilkannya di log. Data tersimpan di `data/grosir.db` (SQLite) dan diisi awal dari `seed/pricelist.json` saat database masih kosong.

## Fitur
- **Customer**: lihat harga per kategori, cari tipe, hitung total per jumlah. Ban: min. 3 pcs dan 5 pcs; gear set: per dus (1 dus dan 5 dus).
- **Admin** (`/admin`): tambah item/kategori, ubah harga, hapus item, naikkan semua harga satu kategori sebesar persen tertentu (dibulatkan Rp100), riwayat perubahan harga.

## Impor ulang price list dari PDF
```bash
pdftotext -layout PRICELIST.pdf out.txt && python3 scripts/parse_pricelist.py out.txt
```
Skrip mencetak `ANOMALI` bila selisih harga 1 dus dan 5 dus bukan Rp5.000, supaya salah ketik di PDF bisa dicek. Hapus `data/` lalu jalankan ulang server untuk memuat seed baru.

## Tes
```bash
npm test
```
