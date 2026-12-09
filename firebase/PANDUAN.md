# Panduan: Price List Grosir di Firebase (gratis)

Versi ini berjalan sepenuhnya di Firebase **paket Spark (gratis, tanpa kartu kredit)**: halaman web di Firebase Hosting, harga di Firestore (real-time), login admin lewat Firebase Authentication. Tidak ada server yang perlu diurus.

Waktu pengerjaan sekitar 20-30 menit, cukup sekali.

## 1. Buat proyek Firebase
1. Buka https://console.firebase.google.com, login dengan akun Google, klik **Create a project**, beri nama (mis. `harga-sam`). Google Analytics boleh dimatikan.
2. Pastikan paketnya **Spark** (default; jangan upgrade ke Blaze).

## 2. Aktifkan database dan login
1. **Build > Firestore Database > Create database**. Pilih lokasi **asia-southeast2 (Jakarta)** (tidak bisa diubah nanti), mode **Production**.
2. **Build > Authentication > Get started > Sign-in method > Email/Password > Enable**.
3. Tab **Users > Add user**: isi email dan password untuk admin (pakai password kuat). Setelah jadi, **salin kolom "User UID"** (deretan huruf-angka panjang).

## 3. Isi pengaturan di kode
1. Di **Project settings** (ikon roda gigi) > **Your apps** > ikon web `</>` > daftarkan aplikasi (Hosting tidak perlu dicentang). Salin blok `firebaseConfig`.
2. Tempel nilainya ke `firebase/public/firebase-config.js` (apiKey, authDomain, projectId, appId). Nilai ini bukan rahasia.
3. Buka `firebase/firestore.rules`, ganti UID di baris `request.auth.uid == '...'` dengan UID admin dari langkah 2.3. **Ini yang membuat hanya kamu yang bisa mengubah harga.**

## 4. Deploy
Di komputer dengan Node.js 18+ (folder `firebase/` dari repo ini):
```bash
npm install -g firebase-tools
firebase login
firebase deploy
```
Selesai: alamat web tampil di terminal (`https://NAMA-PROYEK.web.app`).

## 5. Pertama kali dipakai
1. Buka `https://NAMA-PROYEK.web.app/admin`, login dengan email dan password admin.
2. Klik **Impor price list awal** (27 kategori, 597 item). Cukup sekali.
3. Halaman customer ada di `https://NAMA-PROYEK.web.app/`. Setiap perubahan harga dari admin langsung muncul di semua layar yang terbuka.
4. (Opsional) Di Authentication > Settings > User actions, matikan pembuatan akun baru oleh pengguna. Keamanan sudah dijaga aturan UID di langkah 3.3, tapi ini menambah lapisan.

## Batas gratis dan cara menjaganya
Paket Spark memberi 50.000 pembacaan dan 20.000 penulisan dokumen per hari. Satu kategori = satu dokumen, jadi membuka seluruh katalog = 27 pembacaan (sekitar 1.800 kunjungan penuh per hari). Kalau batas terlewati, halaman berhenti memuat data sampai kuota harian direset dan **tidak ada tagihan**, karena Spark tidak menagih. Pantau di **Usage** pada Firestore. Cek juga kuota Hosting di dokumentasi Firebase.

## Menguji di komputer sendiri (tanpa proyek sungguhan)
```bash
cd firebase
npx firebase-tools emulators:exec --only firestore,auth,hosting --project demo-grosir "node test/e2e.js"
```
Butuh Java dan Playwright. Uji ini memeriksa aturan keamanan, login, real-time, impor, edit harga, dan kenaikan massal.

## Akses pelanggan (harga rahasia)
Harga hanya terbuka untuk pelanggan terdaftar. Alurnya: admin menu **Pelanggan** > isi nama + nomor HP > **Buat link** > kirim lewat WhatsApp. Pelanggan menekan link, mengetik nomor HP yang sama, dan harga terbuka di HP itu.
**Sekali saja sebelum deploy:** Firebase Console > Authentication > Sign-in method > aktifkan **Anonymous** (dipakai untuk mengenali HP pelanggan, tanpa akun/password).
Deploy: `firebase deploy --only hosting,firestore:rules`. File `data/seed.json` tidak ikut di-hosting.

## Memperbarui seed
Bila `../seed/*.json` berubah: `node scripts/make-seed.js`, lalu `firebase deploy` (impor awal lewat menu Daftar Harga memakai file `data/seed.json`). Impor awal hanya jalan jika katalog masih kosong, jadi data yang sudah diubah admin tidak tertimpa.
