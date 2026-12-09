// Inisialisasi Firebase + helper bersama. SDK dimuat dari CDN resmi Google (tanpa build).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getFirestore, connectFirestoreEmulator } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { getAuth, connectAuthEmulator, signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { firebaseConfig, useEmulator } from './firebase-config.js';

export const configured = useEmulator || !String(firebaseConfig.projectId).startsWith('GANTI');
const cfg = useEmulator ? { apiKey: 'demo', projectId: 'demo-grosir', appId: 'demo' } : firebaseConfig;
export const app = configured ? initializeApp(cfg) : null;
export const db = app && getFirestore(app);
export const auth = app && getAuth(app);
if (useEmulator && app) {
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}
export const $ = (id) => document.getElementById(id);
export const rp = (n) => (n == null ? '-' : 'Rp ' + Number(n).toLocaleString('id-ID'));
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '');
export const sortCats = (docs) => docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.sort - b.sort);
export function notConfigured(el) {
  el.innerHTML = '<div class="empty"><b>Firebase belum dikonfigurasi.</b><br>Isi <code>public/firebase-config.js</code> dengan konfigurasi proyek Firebase kamu (lihat PANDUAN.md).</div>';
}
export const WA = '6282225238243';
// Nomor HP disimpan seragam: hanya angka, diawali 0 (62812... -> 0812...).
export const normPhone = (v) => { let d = String(v ?? '').replace(/\D/g, ''); if (d.startsWith('62')) d = '0' + d.slice(2); else if (d && !d.startsWith('0')) d = '0' + d; return d; };
export const waUrl = (phone, text) => `https://wa.me/${phone}?text=${encodeURIComponent(text || '')}`;
export const toWaNumber = (p) => '62' + normPhone(p).replace(/^0/, '');
// Tunggu status login selesai (tamu/anonim dipakai untuk mengenali HP pelanggan).
export function whenAuthReady() { return new Promise((res) => { const u = onAuthStateChanged(auth, (x) => { u(); res(x); }); }); }
export async function ensureGuest() { const u = await whenAuthReady(); return u || (await signInAnonymously(auth)).user; }
