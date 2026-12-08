// Isi dengan konfigurasi proyek Firebase kamu:
// Firebase Console > Project settings (ikon roda gigi) > Your apps > Web app > "SDK setup and configuration" > Config.
// Nilai ini BUKAN rahasia (memang tampil di browser); keamanan dijaga oleh firestore.rules.
export const firebaseConfig = {
  apiKey: 'GANTI',
  authDomain: 'GANTI.firebaseapp.com',
  projectId: 'GANTI',
  appId: 'GANTI',
};
// Dipakai hanya saat pengujian lokal dengan emulator (jangan diubah di produksi).
export const useEmulator = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('emulator');
