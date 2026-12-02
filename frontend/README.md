# AeroSpatial — Pemantauan Kualitas Udara Bandar Lampung

Aplikasi React 19, TypeScript, Vite, Tailwind CSS, dan Leaflet untuk melihat sebaran PM2.5/ISPU, riwayat, serta pemutaran rute spasial di Bandar Lampung.

## Menjalankan aplikasi

Persyaratan: Node.js yang kompatibel dengan Vite 8.

```sh
npm install
npm run dev
```

Pemeriksaan TypeScript dan build produksi:

```sh
npm run lint
npm run build
```

## Sumber data

- Tanpa backend yang dikonfigurasi, aplikasi memakai **dataset simulasi sintetis** dengan koordinat koridor Bandar Lampung. Nilai ini bukan hasil pembacaan sensor; panel menandainya sebagai mode simulasi.
- Untuk backend, salin `.env.example` menjadi `.env.local`, lalu isi `VITE_AIR_QUALITY_API_URL` dengan base URL backend, misalnya `http://localhost:8000`. Variabel `VITE_` tersedia di browser, jadi jangan menyimpan kredensial rahasia di dalamnya.
- Backend dapat menyediakan `GET /api/forecast/`, `GET /api/terkini/`, dan salah satu endpoint pengukuran: `/api/pengukuran/`, `/api/logs/`, `/api/riwayat/`, atau `/api/peta/?jam=168`.
- Respons pengukuran dapat berupa array JSON, objek berisi `results`/`data`/`records`, atau GeoJSON `FeatureCollection`. Rekaman perlu memiliki PM2.5 dan koordinat latitude/longitude (untuk GeoJSON, geometry memakai urutan longitude, latitude). Endpoint `terkini` menggunakan `ada_data`, `alat_aktif`, dan `data`; endpoint prediksi menggunakan `pm25_prediksi` dan opsional `ispu` serta `waktu_prediksi`.
- Jika backend tidak tersedia atau tidak mengembalikan rekaman valid, aplikasi menampilkan pemberitahuan dan kembali ke dataset simulasi.

## Pengolahan data

- ISPU PM2.5 dihitung dengan interpolasi breakpoint PM2.5 KLHK: 0–15,5 → ISPU 0–50; 15,6–55,4 → 51–100; 55,5–150,4 → 101–200; 150,5–250,4 → 201–300; dan 250,5–500 → 301–500.
- Proyeksi lokal +3 jam adalah estimasi heuristik dari bacaan terbaru dan rerata hingga 10 bacaan terakhir. Ini **bukan model LSTM atau model AI**, dan tidak menyertakan skor confidence buatan. Prediksi backend ditampilkan jika endpoint tersedia.
- Filter GPS membatasi titik ke area Bandar Lampung dan menyingkirkan lonjakan lebih dari 500 m terhadap median lokal.
- Impor mendukung CSV dan JSON (termasuk GeoJSON); ekspor CSV meng-escape kolom agar lokasi dengan koma/kutipan tetap terbaca.

