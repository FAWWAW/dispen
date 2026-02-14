# Sistem Dispensasi Siswa - SMP 1 Kudus

Aplikasi pengajuan dan pengelolaan dispensasi siswa (izin keluar sekolah).

## Fitur
- **Siswa:** Ajukan dispensasi, cek status dengan kode tracking, konfirmasi kembali (verifikasi GPS)
- **Guru:** Login, setujui/tolak dispensasi, kelola data

## Menjalankan Lokal
```bash
npm install
npm start
```
Buka http://localhost:3000

## Deploy ke Vercel
1. Push project ke GitHub (atau impor ke Vercel).
2. Di [vercel.com](https://vercel.com) pilih **New Project** → impor repo ini.
3. **Build Command:** kosongkan (atau `npm run build` jika ada).
4. **Output Directory:** kosongkan (Vercel mendeteksi Express dari `server.js`).
5. **Install Command:** `npm install`
6. Deploy.

Setelah deploy:
- Halaman utama: `https://<nama-project>.vercel.app/` atau `/index.html`
- Login guru: `/login.html`
- Dashboard guru: `/teacher-dashboard.html`

**Catatan:** Data (db.json) dan file upload di Vercel disimpan di `/tmp` (tidak persisten antar cold start). Untuk production dengan data tetap, disarankan pakai database eksternal (mis. Vercel KV, Supabase).

## Akun guru default (dari db.json)
- Username: `SIHEKAADM`
- Password: `hbtberkarakter`
