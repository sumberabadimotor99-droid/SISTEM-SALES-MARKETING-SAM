// Isi dengan konfigurasi proyek Firebase kamu:
// Firebase Console > Project settings (ikon roda gigi) > Your apps > Web app > "SDK setup and configuration" > Config.
// Nilai ini BUKAN rahasia (memang tampil di browser); keamanan dijaga oleh firestore.rules.
export const firebaseConfig = {
  apiKey: 'AIzaSyAP3oxQRkEUGr0YGUyjdMzhOUC530_SEH8',
  authDomain: 'harga-grosir.firebaseapp.com',
  projectId: 'harga-grosir',
  storageBucket: 'harga-grosir.firebasestorage.app',
  messagingSenderId: '783289784214',
  appId: '1:783289784214:web:9c10971e6b24bbfd152fb7',
};
// Dipakai hanya saat pengujian lokal dengan emulator (jangan diubah di produksi).
export const useEmulator = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('emulator');
