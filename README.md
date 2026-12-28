# EU Mobile 27™ — Standalone Voting Website

Website voting mandiri dengan backend Node.js + Express dan database SQLite.

## Fitur
- Dua kategori: Indonesia dan International.
- Roster pilihan tetap: 123 kreator Indonesia dan 41 kreator internasional (164 total).
- Pemilih memilih kreator dari dropdown; nama, posisi, dan negara tidak bisa diedit oleh pemilih.
- Entri dengan negara `Unknown` tidak dimasukkan. RatiuFCM dimasukkan ke kategori International (Romania).
- Satu pengiriman berisi satu pilihan untuk masing-masing kategori.
- Satu IP address mendapat tepat 2 suara per submission: satu suara untuk kategori Indonesia dan satu suara untuk kategori International. Keduanya dikirim sekaligus.
- Hasil dapat dilihat publik: total suara dan TOP 3 kreator terbanyak untuk masing-masing kategori, lengkap dengan persentase, posisi, dan negara.
- Persentase diperbarui otomatis setiap 15 detik.
- IP tidak disimpan dalam bentuk asli; server menyimpan HMAC-SHA256 hash.
- Roster disimpan di `roster.json`; daftar ini menjadi sumber resmi pilihan voting dan leaderboard.

## Menjalankan di komputer

Persyaratan: Node.js 22.5 atau lebih baru.

1. Buka folder project di terminal.
2. Instal dependency:
   ```bash
   npm install
   ```
3. Salin `.env.example` menjadi `.env`, lalu ubah `IP_HASH_SECRET` menjadi string acak panjang minimal 32 karakter.
4. Untuk lokal, atur `NODE_ENV=development` dan `TRUST_PROXY=false` di `.env`. File `.env` dibaca otomatis saat server dimulai.
5. Jalankan:
   ```bash
   npm start
   ```
6. Buka `http://localhost:3000`.

## Deployment ke hosting

Upload seluruh folder project ke hosting Node.js yang mendukung Node 22.5+ dan persistent disk/storage. Jalankan `npm install` lalu `npm start`.

Atur environment variables di dashboard hosting:
- `NODE_ENV=production`
- `IP_HASH_SECRET`: rahasia acak minimal 32 karakter, jangan dibagikan.
- `PORT`: biasanya diisi otomatis oleh hosting.
- `TRUST_PROXY`: atur sesuai dokumentasi platform. Jika aplikasi berada di belakang tepat satu reverse proxy tepercaya, biasanya nilainya `1`. Jangan menebak nilai ini; konfigurasi yang salah dapat membuat pemeriksaan IP tidak akurat.

Folder `data/` berisi database `voting.sqlite`. Pastikan hosting menyediakan persistent storage dan folder ini ikut dicadangkan. Jika database hilang atau server dipindah tanpa database, data voting ikut hilang.

## Catatan penting tentang aturan satu IP satu vote

- Pembatasan ini berlaku untuk satu alamat IP publik. Pengguna dalam satu rumah, kantor, sekolah, kampus, atau jaringan Wi-Fi bersama dapat berbagi satu IP; akibatnya hanya satu submission yang diterima dari jaringan tersebut.
- Pengguna dapat memperoleh IP baru dari jaringan seluler/dinamis atau menggunakan VPN. Jadi pembatasan IP mengurangi vote berulang, tetapi bukan jaminan identitas satu orang satu suara.
- Persentase dihitung per kategori: jumlah vote kreator dibagi total vote yang masuk pada kategori tersebut.
- Website ini belum memiliki panel admin, autentikasi pemilih, maupun jadwal buka/tutup voting.


## Aturan peringkat
- Halaman hasil menampilkan 3 kreator dengan suara terbanyak pada kategori Indonesia dan 3 kreator dengan suara terbanyak pada kategori International.
- Persentase masing-masing kreator = suara kreator ÷ total suara kategori × 100%.
- Kedua kategori memiliki total dan persentase masing-masing.
- Semua pengunjung dapat membuka halaman hasil tanpa login.
