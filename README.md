# CASNHub 2026 Lokal

Aplikasi lokal super ringan (Node.js v24 + SQLite FTS5 + Vanilla HTML/CSS/JS, **tanpa `node_modules`**) untuk menarik, mengaudit kuota, memfilter, dan menganalisis sistem penempatan seluruh formasi **CASN Nasional 2026** secara akurat.

## Fitur Utama

- **100% Akurat Tanpa Double-Counting:** Mengambil payload resmi per-event BKN 2026 (`https://api-rekrutmen.bkn.go.id/portal/api/event` dan `/portal/api/spf/{event_id}`) di mana 1 baris = 1 `id` UUID unik, dan menormalisasi ribuan program studi (`nama_pendidikan`) ke tabel relasi `formasi_pendidikan` sehingga `SUM(jumlah)` persis cocok dengan data resmi.
- **Pencarian Instan & Filter Gaji / Prodi Sinkron:** Cari lintas jabatan, instansi, program studi (autocomplete otomatis mengikuti filter jenjang/wilayah/instansi/gaji aktif), filter gaji minimum, unit penempatan, kabupaten/provinsi, estimasi gaji, hingga syarat khusus (`TOEFL`, `BMI`, `Bela Diri`, `STR`, `SKCK`).
- **Klasifikasi Sistem Penempatan Nyata (6 Model):**
  - `📍 Kunci Kantor / UPT`: Lokasi kerja spesifik hingga satker/balai/PTKN/KPPG/Polda.
  - `🗺️ Provinsi / Regional`: Kunci tingkat Provinsi (BPS, BKKBN) atau Regional Pulau (BPK) / Wilayah Gakkum (Kemenhut).
  - `🧩 Kode Kluster`: Kode numerik tertutup seperti `UPT 1..22` / `Kanwil 1..7` (Kemenimipas — wajib padankan dengan PDF).
  - `🇮🇩 Pool Nasional / Eselon I`: Pilih jabatan/Eselon I, lokasi fisik seluruh RI ditentukan Pusat (Kemenkeu, MA, Kejagung, BPKP, Kemenkum Kanwil, KemenHAM).
  - `🏢 Kantor Pusat`: Unit utama/pusat (BSSN, Kemenkop, Setjen).
  - `🌍 Pusat + Rotasi LN`: Kemenlu (Jakarta + KBRI/KJRI/PTRI).
- **Audit Rekonsiliasi 24 Instansi Pusat (`/instansi`):** Membandingkan kuota live BKN terhadap target nasional `154.052` kursi dan mendeteksi instansi yang masih menunggu tayang di API SSCASN.
- **3 Jalur Sync Anti-Gagal:**
  1. **Direct API** (`npm run sync:direct`)
  2. **Chrome Relay Live Fetch** (`npm run sync:live` via port `9225`)
  3. **Chrome Relay Cache** (`npm run sync:cache` — membaca langsung cache IndexedDB `portal-sscasn` dari tab SSCASN di Chrome dalam ~1 detik)
- **Export CSV Siap Excel:** Ekspor hasil filter langsung lewat `/api/formasi/export.csv`.

## Cara Menjalankan

```bash
cd C:\laragon\www\ai-project\casnhub
npm run sync         # Tarik data terbaru BKN (Direct API → fallback Chrome Relay)
npm start            # Jalankan web server di http://127.0.0.1:3002
```

## Perintah CLI

- `npm run test:api` — Tes konektivitas Direct API BKN & Chrome Relay + jumlah cache.
- `npm run sync` — Sync otomatis (Direct API → fallback Chrome Relay Live → Chrome Relay Cache).
- `npm run sync:cache` — Sync instan dari cache IndexedDB Chrome SSCASN.
- `npm run sync:live` — Paksa tarik fresh JSON langsung lewat browser Chrome Relay.
- `node sync.js --file path/to/spf.json` — Impor manual file JSON BKN.

## Lokasi Database

Seluruh data tersimpan dalam 1 file SQLite WAL di `data/casnhub.db`.
