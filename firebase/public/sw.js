// Service worker minimal agar admin bisa dipasang sebagai aplikasi. Tidak menyimpan cache (harga selalu langsung dari server).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
