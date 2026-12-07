# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Pelamar CASN / CPNS Nasional 2026 di Indonesia (lulusan SLTA/SMK, D-III, D-IV, S-1, Profesi, hingga S-2/S-3) yang mencari kecocokan program studi, mengaudit kuota dan estimasi penghasilan, serta memverifikasi aturan penempatan kerja di perangkat desktop maupun mobile sebelum mengunci pilihan formasi di portal SSCASN BKN.

## Product Purpose

Katalog formasi dan auditor penempatan CASN 2026 berbasis data resmi BKN yang akurat tanpa duplikasi kuota (`28.683` formasi CASN Nasional + `2.012` Sekolah Rakyat, `4.472` program studi ternormalisasi), sekaligus menghubungkan pelamar langsung ke portal dan dokumen pengumuman PDF resmi pada instansi berpola penempatan tertutup atau berkode kluster. Berjalan ganda sebagai server lokal Node.js/SQLite FTS5 dengan jalur sinkronisasi BKN serta arsip statis 24/7 untuk GitHub Pages.

## Positioning

Berbeda dari pencarian standar SSCASN atau agregator lowongan biasa:
1. Menghitung kuota tanpa duplikasi dengan memisahkan baris formasi/unit kerja dari daftar program studi (`SUM(jumlah)` cocok dengan data resmi BKN).
2. Mengklasifikasikan 6 sistem penempatan nyata (`UNIT_LOCKED`, `REGIONAL_LOCKED`, `CLUSTER_CODE`, `NATIONAL_POOL`, `HQ_ONLY`, `GLOBAL_ROTATION`) beserta detektor konflik filter dan penjelasannya secara otomatis.
3. Memberikan tautan langsung ke portal pengumuman dan lampiran PDF resmi `.go.id` tepat pada formasi Kode Kluster (`CLUSTER_CODE` seperti Kemenimipas `UPT 1..22` / `Kanwil 1..7`) dan rincian instansi.

## Operating Context

- Digunakan intensif untuk membandingkan puluhan hingga ratusan formasi lintas instansi di desktop (penyaringan cepat, ekspor CSV) dan pemindaian satu tangan di mobile (pencarian prodi/jabatan, ringkasan gaji, syarat wajib seperti STR/TOEFL/BMI, serta akses cepat dokumen resmi).
- Filter Provinsi/Wilayah menempatkan `Aceh` di urutan paling atas daftar wilayah, namun saat halaman pertama kali dibuka tetap menampilkan `Semua Wilayah` agar formasi Pool Nasional (mis. BPK, BPKP, Kemenkeu, MA, Kejagung) dan Kode Kluster Kemenimipas tidak ikut tersembunyi secara tidak sengaja. Default tampilan menggunakan mode Gelap (`dark`) yang nyaman di mata dengan opsi beralih ke mode Terang (`light`).
- Tautan Web & Pengumuman PDF resmi (seperti `seleksicasn.kemenimipas.go.id` Pengumuman No. `SDM/SA.02.01/19/2026`, `casn.kemenkum.go.id` No. `SEK.2-KP.02.01-326`, dan portal resmi seluruh 24 K/L Pusat) muncul langsung di baris/kartu Kode Kluster pada daftar utama, banner informasi filter Kode Kluster, halaman Detail Formasi, dan Audit 24 Instansi.
- Konteks regulasi yang melekat pada keputusan pelamar meliputi larangan pindah instansi 5 tahun (PermenPANRB No. 18/2026 Pasal 55), mekanisme optimalisasi formasi kosong (Pasal 40), dan aturan STR tenaga kesehatan.

## Capabilities and Constraints

- Mempertahankan penuh struktur & tata letak utama model awal CASNHub (susunan navbar, ringkasan KPI & rekonsiliasi, filter cepat jenjang & sistem penempatan, panel 9 filter terstruktur termasuk Gaji Minimum & Autocomplete Prodi sinkron filter aktif, tabel/kartu, modal instansi, serta 4 halaman `index.html`, `instansi.html`, `detail.html`, `instansi-detail.html`), seluruh baris formasi, pencocokan program studi, audit rekonsiliasi 24 instansi terhadap target `154.052` kursi, ekspor CSV, sinkronisasi URL query, serta dukungan mode Terang (Light) dan Gelap (Dark).
- Palet warna **Garuda Ledger** (arsitektur neutral carbon bersih `#0A0B0D` / `#14161A` di mode gelap dan kanvas kertas arsip `#F2F3F5` / `#FFFFFF` di mode terang, garis atas 3px solid Garuda Crimson `#C81E1E`/`#D92D20`, aksi utama solid berbalikan kontras tinggi tanpa gradasi/glow, tautan Federal Ultramarine, Emerald kuota, serta Amber terkendali khusus Kluster), bundling font lokal **Plus Jakarta Sans** + **JetBrains Mono**, pengurangan kebisingan warna chip, penghapusan border bertumpuk/putus-putus, serta penataan bingkai logo aman di Dark Mode.
- Harus tetap kompatibel dengan arsitektur ganda: backend Node.js + SQLite FTS5 (`server.js`, `db.js`) dan generator snapshot statis tanpa server (`export-static.js`, `static-api.js` untuk `dist/` / GitHub Pages).
- Menghindari ketergantungan aset berat eksternal; font lokal woff2 tetap bekerja offline/mandiri di bundle statis.

## Brand Commitments

- Nama resmi produk: `CASNHub 2026` — Katalog Formasi, Kuota & Audit Penempatan CASN Nasional.
- Tetap jujur terhadap keterbatasan data SSCASN BKN (menandai jelas Kode Kluster tertutup, deskripsi tugas kosong seperti pada sebagian baris Kemenkum, dan instansi yang belum tayang penuh di snapshot).

## Evidence on Hand

- `data/casnhub.db`: `30.695` total baris formasi (`28.683` baris / `142.954` kursi untuk event `Seleksi CASN Nasional 2026`), `4.472` program studi unik ternormalisasi, `23/24` instansi target sudah memiliki data live di snapshot.
- `data/instansi-2026.json`: Registry resmi 24 instansi pusat target `154.052` kursi (`118.208` PHTC + `35.844` prioritas lainnya), termasuk ringkasan sistem penempatan, catatan kritis, logo resmi, dan URL portal/pengumuman.
- `dist/data/snapshot.json`: Bundel data terkompresi/interned untuk tayangan statis 24/7 di GitHub Pages (`SyukurGit/casnhub-2026`).

## Product Principles

1. **Akurasi Angka Tanpa Ilusi**: Setiap kuota, gaji, syarat, dan progres rekonsiliasi tampil apa adanya tanpa pembengkakan jumlah akibat multi-prodi.
2. **Kejelasan Risiko Sebelum Mengunci Pilihan**: Risiko penempatan tertutup, pool nasional, dan syarat penggugur administrasi terlihat seketika di hasil pencarian, bukan tersembunyi di sub-halaman.
3. **Kenyamanan Mata dan Kendali Cepat di Desktop maupun Mobile**: Keterbacaan data tinggi untuk pemindaian berulang tanpa rasa penuh, berantakan, atau melelahkan mata.
4. **Jalan Pintas ke Sumber Primer Resmi**: Ketika data API BKN menyembunyikan lokasi kerja dalam kode kluster atau deskripsi kosong, pengguna langsung diberi tautan sah menuju web/PDF pengumuman instansi terkait.

## Accessibility & Inclusion

- Nyaman dibaca mata di mode Terang (siang/ruang terang) maupun mode Gelap (malam hari) dengan kontras teks memenuhi WCAG AA.
- Ukuran teks nyaman dibaca (tidak ada teks di bawah 12px), area sentuh tombol/kontrol minimal `44px` di layar sentuh, dan input form minimal `16px` di mobile untuk mencegah auto-zoom iOS.
- Seluruh fitur inti dapat dipakai dengan keyboard maupun operasi satu tangan di layar sempit (`360px`–`430px`) tanpa horizontal overflow.
