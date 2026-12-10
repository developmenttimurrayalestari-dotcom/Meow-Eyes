# Penyelesaian Step 3–9 dan panduan rilis

Dokumen ini melanjutkan fondasi MySQL pada Step 1 dan migrasi aplikasi pada
Step 2. Pengguna telah menyetujui pengerjaan sampai tahap terakhir. Target
database tetap **Oracle MySQL 5.7.24-log**. Backend tetap FastAPI dan SQLAlchemy;
frontend tetap React. Tidak ada pergantian framework atau fallback MongoDB.

Kode dan pengujian lokal disediakan dalam paket ini. Migrasi data toko,
pemasangan pada server produksi, dan transaksi nyata DOKU/Everpro memerlukan
akses serta konfigurasi lingkungan toko. Hasil uji yang benar-benar dijalankan
tercantum di [VALIDATION](mysql-migration/VALIDATION.md).

## Fitur pelanggan dan admin

### Menjalankan frontend dan backend dengan PM2

File [ecosystem.config.js](../ecosystem.config.js) mendefinisikan `meow-backend`
(Uvicorn, port 4001) dan `meow-frontend` (development server CRACO seperti
`npm start`, port 4000). Frontend dijalankan melalui launcher
`frontend/scripts/start-pm2.cjs` yang menetapkan `NODE_ENV` dan `BABEL_ENV` ke
`development` sebelum memuat CRACO dengan argumen `start`. Ini mencegah konflik
React Refresh jika environment proses sebelumnya berisi `production`, dan
bekerja di Windows dan Linux. Field
`script` PM2 merupakan path executable/script, bukan nama perintah npm.

Backend memakai Python virtual environment `backend/.venv_backend`: pada Linux
`bin/python`, pada Windows `Scripts/python.exe`. Satu proses dan satu worker
menjaga maintenance scheduler tidak berjalan ganda. Konfigurasi backend tetap
berasal dari `backend/.env.mysql`.

Pasang PM2 sekali dengan `npm install -g pm2`. Di folder frontend, jalankan
`npm ci` bila dependencies belum terpasang. Sesuaikan `REACT_APP_BACKEND_URL`
pada `frontend/.env` dengan alamat backend yang dapat diakses browser pelanggan.
Samakan origin frontend dengan `CORS_ORIGINS` dan `PUBLIC_FRONTEND_URL` backend.

Hentikan proses manual yang menggunakan port sama, lalu dari folder `Meow-Eyes`:

```bash
pm2 start ecosystem.config.js
pm2 status
```

Jika sebelumnya frontend memakai server statis `serve`, ganti proses frontend
agar entry dan environment lama tidak dipakai kembali:

```bash
pm2 delete meow-frontend
pm2 start ecosystem.config.js --only meow-frontend
pm2 save
pm2 logs meow-frontend --lines 30
```

Jalankan perintah dengan akun OS yang sama dengan akun pemilik proses PM2.
Port dapat diubah melalui `FRONTEND_PORT`/`BACKEND_PORT` pada file ecosystem.
Setelah perubahan environment atau port, terapkan dengan:

```bash
pm2 restart ecosystem.config.js --update-env
pm2 save
```

Frontend mode ini mengompilasi source saat berjalan dan memperbarui tampilan
setelah source diedit. Perubahan `frontend/.env` memerlukan restart frontend.
Frontend development ini tidak membutuhkan `frontend/build/index.html`.

Mode server statis `serve` memerlukan hasil `npm run build` di folder frontend.
Error `ENOENT ... frontend/build/index.html` berarti file build belum tersedia.
Mengganti `script: 'serve'` menjadi `script: 'start'` saja tidak menjalankan
`npm start`; gunakan konfigurasi CRACO di ecosystem yang disediakan.

Periksa kesiapan API pada `http://127.0.0.1:4001/api/health/ready` (sesuaikan port).
Perintah pengelolaan:

```bash
pm2 logs meow-backend --lines 50
pm2 restart meow-backend
pm2 stop meow-frontend
pm2 resurrect
```

`pm2 save` menyimpan daftar proses; `pm2 resurrect` memulihkannya. Pada AlmaLinux,
jalankan `pm2 startup systemd` dan ikuti instruksinya, lalu `pm2 save` untuk
pemulihan setelah boot. Pada Windows, buat Task Scheduler **At log on** dengan
akun yang sama, menjalankan path lengkap `pm2.cmd` dengan argumen `resurrect`.

Referensi: [ecosystem PM2](https://pm2.keymetrics.io/docs/usage/application-declaration/),
[server statis dan SPA](https://pm2.keymetrics.io/docs/usage/expose/), dan
[startup/pemulihan proses](https://pm2.keymetrics.io/docs/usage/startup/).

Pembaruan 11 November 2026 menambahkan dompet poin dengan rate per perolehan, Manage Games dinamis, Puzzle Geser 20 level, Meow Space War, event cashback, RMA penggantian produk dengan video privat, dan halaman Virtual Try-On. Lihat [rancangan dan panduan konfigurasi](LOYALTY_GAMES_RMA.md).

| Tahap | Hasil implementasi | Lokasi utama |
| --- | --- | --- |
| 3. Checkout dan rating | Resep per item frame+lensa: SPH, CYL, AXIS, ADD untuk OD/OS, PD total atau kanan/kiri, catatan, dan foto privat. Snapshot resep disimpan pada pesanan. Rating produk/lensa dan transaksi tersedia sesudah pembayaran terkonfirmasi. | `/checkout`, `/payment/:orderNumber`, `/orders/:id` |
| 4. Flash Sale | Keanggotaan kampanye aktif menjadi sumber daftar dan harga promo. Pembuatan berdasarkan kategori, pilihan subkategori, persentase/potongan/harga tetap, kuota, jadwal, serta produk manual. | `/flash-sale`, `/admin/flash-sales` |
| 5. Storefront | Pagination 15 item, filter dan halaman pada URL, breadcrumb detail, menu New Arrival, kategori Frame New Arrival, tombol WhatsApp global, tombol berbagi serta Copy Link. | `/shop-now`, `/products`, `/new-arrival`, artikel dan Product Knowledge |
| 6. CMS | Publish/Unpublish, urutan dan URL banner, nomor/pesan WhatsApp, pengelolaan aset try-on, penambahan konten knowledge idempoten. | `/admin/articles`, `/admin/knowledge`, `/admin/banners`, `/admin/whatsapp`, `/admin/try-on` |
| 7. Virtual Try-On | Kamera atau foto lokal dengan deteksi mata/wajah otomatis, posisi/skala/rotasi frame mengikuti kepala, aset gambar transparan maupun GLB/GLTF, serta penanganan perangkat yang tidak mendukung kamera/WebGL. | Halaman detail frame dengan aset published |
| 8. DOKU | Hosted Checkout, penandatanganan request, verifikasi notifikasi, pemeriksaan nilai/identitas pesanan, proses ulang idempoten dan rekonsiliasi status. | Backend integrasi, halaman pembayaran, `/admin/integrations` |
| 9. Everpro | Tarif dari API, quote tersimpan dan dibatasi masa berlaku, booking sesudah dibayar, pilihan DROP/PICKUP, resi, pelacakan, callback terverifikasi dan pembaruan status. | Checkout, admin detail pesanan, `/admin/integrations` |

### Registrasi/login nomor telepon: nonaktif sementara

Registrasi dan login telepon saat ini **nonaktif secara default**. Pelanggan
menggunakan email/password, Google, atau Facebook yang sudah dikonfigurasi.
Kolom/pilihan telepon disembunyikan pada form, dan API menolak registrasi/login
telepon dengan HTTP 403. Semua field login (`phone`, `identifier`, maupun field
legacy `email` berisi nomor) mematuhi pembatasan yang sama. Akun, password, PIN,
poin, dan nomor yang sudah tersimpan tidak dihapus. Sesi yang masih valid tetap
berlaku; fitur ini tidak mencabut sesi pelanggan yang sudah masuk.

Untuk mengaktifkan kembali, isi pada **backend/.env.mysql di server**:

```dotenv
AUTH_PHONE_ENABLED=true
```

Kemudian restart backend dan periksa flag publik (sesuaikan port):

```bash
pm2 restart meow-backend --update-env
curl http://127.0.0.1:4001/api/auth/config
```

Hasil harus `{"phone_enabled":true}`. Refresh penuh halaman registrasi/login.
Frontend membaca flag dari API; tidak perlu flag telepon terpisah di frontend.
Untuk mematikan lagi, set `AUTH_PHONE_ENABLED=false`, restart backend, dan refresh
browser. Variabel environment proses mengungguli file `.env.mysql`; pastikan
shell/konfigurasi PM2 tidak menyimpan override yang bertentangan.

Saat diaktifkan, pendaftaran telepon memakai nama, nomor, dan password tanpa
email. Format `08?`, `628?`, dan `+628?` dinormalisasi ke `+628?` dan harus unik.
Tidak ada pengiriman/verifikasi OTP. Nomor alamat/profil tidak otomatis menjadi
identitas login akun lama. Migrasi historis `20261117_0013` tetap diperlukan;
tidak ada downgrade atau penghapusan data untuk menonaktifkan fitur ini.

### Domain www dan non-www pada reverse proxy

Jika Nginx melayani frontend dan `/api/` di kedua domain, production sebaiknya
mengosongkan `REACT_APP_BACKEND_URL` pada `frontend/.env`. API menjadi `/api`,
sehingga `https://www.meoweyes.com` memakai `https://www.meoweyes.com/api` dan
`https://meoweyes.com` memakai `https://meoweyes.com/api`. Frontend juga menyesuaikan
URL absolut lama jika origin-nya sama atau hanya berbeda awalan `www`, dengan
protokol dan port yang sama. Domain API terpisah, port backend development, dan
prefix path eksplisit tetap mengikuti konfigurasi. Pemilihan ini dipakai oleh
API utama, preview upload pada ImagePicker, dan impor read-only OptiFit.

Backend tetap memerlukan kedua origin untuk validasi login:

```dotenv
CORS_ORIGINS=https://meoweyes.com,https://www.meoweyes.com
PUBLIC_FRONTEND_URL=https://meoweyes.com
```

Untuk Facebook, tambahkan **kedua** callback berikut ke **Redirect URI OAuth Valid**:

```text
https://meoweyes.com/api/auth/facebook/callback
https://www.meoweyes.com/api/auth/facebook/callback
```

Jika API berada pada origin storefront, callback Facebook mengikuti origin awal
yang sudah diizinkan CORS dan merupakan alias www/non-www dari PUBLIC_FRONTEND_URL.
Origin awal disimpan dalam state cookie bertanda tangan agar cookie, callback,
dan halaman hasil login berada pada domain yang konsisten. Jika API memiliki
domain terpisah, FACEBOOK_REDIRECT_URI eksplisit tetap dipakai. Pasang kode terbaru,
restart backend dan frontend development PM2; untuk frontend statis lakukan build
ulang. Nginx perlu melayani `/api/` untuk kedua server_name tanpa mengalihkan
request API www ke non-www. Tidak ada migrasi database.

### Login Facebook langsung melalui Meta

Tombol **Masuk dengan Facebook** tersedia pada `/login` dan `/register`. Browser
langsung membuka Facebook pada tab yang sama melalui alur authorization code,
tanpa memuat SDK atau membuka popup. Backend menukar kode lalu memeriksa
token melalui `/debug_token`, memvalidasi App ID, user ID, masa berlaku token
dan akses data, kemudian mengambil `/me` dengan `appsecret_proof`. Identitas
lokal diikat ke `users.facebook_subject` yang unik, bukan ID/nama/email yang
dikirim bebas oleh browser. Token Meta dan App Secret tidak disimpan pada sesi
lokal atau dikirim lewat URL website. Session token aplikasi tetap di-hash;
PIN onboarding serta tujuan halaman setelah login tetap berlaku.

Konfigurasi pemilik toko pada [Meta for Developers](https://developers.facebook.com/apps/):

1. Buat/pilih aplikasi dengan use case Facebook Login untuk autentikasi pengguna.
   Lengkapi App Domains (`meoweyes.com`), Website URL HTTPS, email dukungan,
   URL kebijakan privasi dan petunjuk penghapusan data yang sudah dipublikasikan
   dari CMS. Gunakan domain yang benar-benar dipakai website.
2. Aktifkan Facebook Login untuk web, lalu tambahkan callback backend
   `https://meoweyes.com/api/auth/facebook/callback` ke **Valid OAuth Redirect URIs**.
3. Salin App ID dan App Secret ke konfigurasi **backend saja**:

   ```dotenv
   FACEBOOK_APP_ID=APP_ID_ANDA
   FACEBOOK_APP_SECRET=APP_SECRET_ANDA
   FACEBOOK_GRAPH_VERSION=v27.0
   AUTH_PHONE_ENABLED=false
   ```

4. Tambahkan origin HTTPS frontend ke `CORS_ORIGINS`, pertahankan origin lain
   yang masih dipakai, dan sesuaikan `PUBLIC_FRONTEND_URL`. Facebook SDK memerlukan
   HTTPS untuk tindakan autentikasi. App Secret tidak boleh dimasukkan ke
   `frontend/.env`, source React, log, atau dikirim melalui chat.
5. Gunakan akun dengan role aplikasi untuk pengujian Development. Untuk pelanggan
   umum, selesaikan persyaratan dashboard Meta dan aktifkan mode Live. Permintaan
   akses aplikasi dibatasi pada `public_profile,email`.

Deploy kode beserta migrasi, setelah backup database:

```bash
cd /home/vmnginx/Project/meow/Meow-Eyes/backend
.venv_backend/bin/python -m alembic upgrade head
.venv_backend/bin/python -m mysql.check_integrity
cd ..
pm2 restart meow-backend --update-env
pm2 restart meow-frontend --update-env
curl http://127.0.0.1:4001/api/auth/facebook/config
```

Hasil konfigurasi harus berisi `enabled:true`, App ID, dan versi Graph API;
App Secret tidak pernah ditampilkan. Jika App ID/Secret belum diisi, tombol
Facebook nonaktif dan menampilkan keterangan belum tersedia. Untuk frontend
statis, lakukan `npm run build` setelah mengubah source frontend.

Migrasi `20261117_0014` hanya menambahkan identitas Facebook nullable/unik tanpa
mengubah akun lama. Pendaftaran pertama membutuhkan email yang diberikan Meta.
Jika email tidak tersedia/izin ditolak, pelanggan diminta mengizinkan email
atau mendaftar melalui email. Login berikutnya tetap memakai identitas Facebook
meskipun Meta tidak mengembalikan email lagi. Email yang sudah terdaftar melalui
metode lain tidak digabung otomatis: pelanggan menggunakan metode akun lamanya.
Akun nonaktif tetap ditolak. Mengubah App ID dapat mengubah namespace identitas
Facebook; evaluasi pemetaan akun sebelum mengganti aplikasi Meta.

#### Alur tombol Facebook tanpa popup

Tombol **Masuk dengan Facebook** langsung menggunakan alur yang sebelumnya ada
pada **Lanjutkan tanpa popup**. Tombol alternatif terpisah telah dihapus dan SDK
Facebook tidak lagi dimuat. Browser membuka halaman Facebook di tab yang sama. Setelah kembali,
pelanggan tetap menyelesaikan password dan PIN sebelum menuju checkout/tujuan awal.

Konfigurasi backend production:

```dotenv
PUBLIC_FRONTEND_URL=https://meoweyes.com
FACEBOOK_REDIRECT_URI=https://meoweyes.com/api/auth/facebook/callback
```

`FACEBOOK_REDIRECT_URI` boleh kosong jika API diproksikan di origin frontend yang
sama; default-nya `PUBLIC_FRONTEND_URL` ditambah `/api/auth/facebook/callback`.
Jika API memakai domain terpisah, isi URL HTTPS API sebenarnya dengan path yang
sama, lalu pastikan CORS mengizinkan origin frontend beserta cookie. Nilai callback
ini harus sama persis dengan entri **Redirect URI OAuth Valid** di dashboard Meta.
Alamat `/auth/facebook/callback` tanpa `/api` adalah halaman hasil di frontend,
bukan URL yang didaftarkan untuk pertukaran kode oleh Meta.

Upload kode backend/frontend terbaru, restart `meow-backend`, kemudian rebuild
frontend statis atau restart `meow-frontend` jika masih menggunakan development
server. Perubahan ini tidak membutuhkan migrasi database. Menambah URL di Meta
tidak menggantikan pemasangan kode callback baru.

Alur server menggunakan authorization code, state acak dalam cookie Secure/HttpOnly
bertanda tangan dengan masa berlaku 10 menit, serta pemeriksaan origin saat mulai
login. Kode ditukar dengan token hanya di backend, kemudian identitas diverifikasi
dengan pemeriksaan yang sama seperti login SDK. Token Meta dan token sesi tidak
dimasukkan ke URL hasil; browser menerima cookie sesi HttpOnly. Cookie state dihapus
setelah callback. Query callback disamarkan pada access log Uvicorn. Hindari
pencatatan query callback OAuth pada access log proxy
karena query tersebut memuat authorization code sementara. Pengiriman email dan
reward dilakukan sesudah respons callback, sehingga SMTP tidak menahan navigasi.

Pola redirect mengikuti [panduan resmi Facebook Login](https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow).

Untuk memeriksa apakah App ID/App Secret diterima Meta tanpa menampilkan nilai
rahasia atau token, jalankan dari direktori `backend` setelah kode diperbarui:

```bash
.venv_backend/bin/python -m check_facebook --check-auth --pid "$(pm2 pid meow-backend)"
```

Di Windows gunakan `.venv_backend\Scripts\python.exe -m check_facebook --check-auth`
tanpa `--pid`. Pemeriksaan tanpa `--check-auth` hanya membaca konfigurasi lokal.
`configured: true` tidak membuktikan kredensial valid; hasil
`authentication.credentials.ok` menyatakan pasangan App ID/Secret diterima Meta,
sedangkan `authentication.graph_api.ok` memeriksa panggilan Graph API dan identitas
aplikasi. Pengujian ini tidak membuktikan bahwa domain SDK, izin, maupun status
penerbitan sudah benar. Respons provider, App Secret, dan access token tidak
dicetak. Flag `--pid` membandingkan environment awal proses Linux dengan file
saat ini; perubahan file tetap memerlukan restart agar dipakai proses berjalan.

Uji lokal menggunakan SDK/token response Meta tiruan dan database terisolasi;
login/consent Facebook nyata memerlukan App ID, App Secret, dan domain HTTPS
milik toko yang sudah dikonfigurasi. Referensi resmi:
[Facebook Login Web](https://developers.facebook.com/docs/facebook-login/web/),
[Debug Token](https://developers.facebook.com/docs/graph-api/reference/debug_token/),
[Secure Requests](https://developers.facebook.com/docs/graph-api/guides/secure-requests/),
dan [versi Graph API](https://developers.facebook.com/docs/graph-api/changelog/).

### Daftar dan login Google langsung

Halaman `/register` dan `/login` memakai tombol resmi **Google Identity Services**
(`https://accounts.google.com/gsi/client`). Backend memverifikasi token dengan
library resmi `google-auth[requests]`, kemudian menerbitkan sesi lokal aplikasi.
Alur ini menggantikan redirect dan pertukaran sesi melalui Emergent. Endpoint
lama `/api/auth/google-session` tidak dipakai lagi; bookmark `/auth/callback`
dikembalikan ke login tanpa menerima kredensial broker lama.

Konfigurasi awal oleh pemilik toko:

1. Buka [Google Auth Platform](https://console.cloud.google.com/auth/overview),
   pilih/buat proyek, lalu isi Branding dan Audience. Jika aplikasi masih dalam
   mode Testing, tambahkan akun penguji pada Audience.
2. Di Clients, buat OAuth client bertipe **Web application**. Isi Authorized
   JavaScript origins dengan `http://localhost` dan `http://localhost:3000` untuk
   pengujian lokal, serta origin HTTPS website produksi. Masukkan origin saja,
   tanpa path `/login` atau `/auth/callback`. Flow popup ini menggunakan callback
   JavaScript; tidak membutuhkan redirect ke server Emergent.
3. Salin Client ID ke `backend/.env.mysql`:

   ```dotenv
   GOOGLE_CLIENT_ID=CLIENT_ID_ANDA.apps.googleusercontent.com
   ```

4. Pastikan `CORS_ORIGINS` backend memuat origin frontend yang sama persis.
   Backend menyajikan Client ID publik lewat `GET /api/auth/google/config`;
   tidak perlu Client Secret atau konfigurasi Google terpisah di frontend.
5. Gunakan virtual environment backend, jalankan `python -m pip install -r
   requirements.txt` bila menginstal pada mesin lain, backup database lalu
   `python -m alembic upgrade head`. Jalankan ulang backend **secara manual**
   agar konfigurasi dan route baru terbaca; refresh halaman login/registrasi.

Client ID saat pembaruan belum tersedia; field konfigurasinya disiapkan kosong.
Selama kosong, UI menampilkan keterangan Google belum tersedia, dan form
email/password tetap bisa dipakai. Google membatasi origin ke HTTPS dengan
pengecualian localhost. IP LAN biasa seperti `http://192.168.x.x:3000` tidak
dapat dipakai sebagai origin Google; untuk akses perangkat lain gunakan domain
HTTPS yang terdaftar dan API HTTPS/proxy pada origin tersebut. Lihat
[panduan setup Google](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
dan [aturan origin](https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow#origin-validation).

Migrasi `20261112_0011` menambahkan `users.google_subject` nullable dan unik,
tanpa mengubah akun atau sesi lama. Identitas ditautkan memakai `sub` Google.
Akun lama dengan Gmail atau email Workspace terverifikasi dapat dipakai kembali
tanpa kehilangan password, PIN, nama, hak akses, atau poin. Akun email pihak
ketiga yang sudah ada tidak digabung otomatis; pelanggan memakai metode login
sebelumnya. Token Google diverifikasi tanda tangan, audience, issuer, waktu,
email terverifikasi dan nonce; request dari origin lain ditolak. Token Google
tidak disimpan. Uji lokal memakai token bertanda tangan dan sertifikat uji,
serta mock SDK di browser; persetujuan/login Google nyata perlu Client ID toko.
Referensi: [verifikasi token Google](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).

### Master produk dan editor deskripsi

Jenis Produk sistem mendukung **Frame, Lensa, Paket, dan Aksesoris**. Pilihan
pada form Tambah Jenis Produk dibaca dari `GET /api/admin/categories` melalui
field `product_types`, sehingga sesuai validasi backend. Tambahkan master
Aksesoris dari admin agar tersedia pada form produk dan filter katalog. Impor
produk juga menerima `product_type=accessories`. Produk Aksesoris memakai harga
dan stok biasa; tambahan Lens Index dan Virtual Try-On tetap untuk jenis produk
yang mendukungnya.

Migrasi `20261112_0012` memperbarui empat trigger validasi INSERT/UPDATE pada
`categories` dan `products` agar menerima `accessories`. Aturan harga, stok,
rating, dan larangan mengganti kode/grup kategori tetap berlaku. Migrasi ini
tidak mengubah atau menambah data master, produk, stok, akun, dan pesanan toko.
Backup dahulu, jalankan `python -m alembic upgrade head` dari backend, lalu
restart backend secara manual dan muat ulang halaman admin.

Brand dikelola dari tab **Brand** pada halaman Master Kategori dengan tambah,
edit, hapus, dan status aktif. Form Produk menampilkan pilihan Brand berupa
radio seperti pilihan kategori, termasuk Tanpa brand. Satu produk memiliki
maksimal satu Brand. Tab ini memakai master `brands` dan relasi `brand_id` yang
sudah ada, sehingga data dan filter Brand lama tetap terhubung tanpa migrasi.

Revisi `20261112_0008` menghapus Koleksi dari master yang dapat digunakan, filter
katalog, dan form tambah/edit Produk. Lima grup yang tersedia adalah Jenis
Produk, Jenis Lensa, Gender, Frame Shape, dan Material. Tag Koleksi lama dilepas
dari produk dan primary category lama dipindahkan ke master Jenis Produk.
Kategori Koleksi lama diarsipkan nonaktif untuk riwayat internal; API menolak
pembuatan atau penugasan Koleksi baru. Pemetaan asli disimpan privat pada setting
`taxonomy-0008-retired-collections`. Aturan flash sale Koleksi dilepas setelah
mengarsipkan asal item; item promo yang sudah terbentuk tetap mempertahankan
harga, kuota, penjualan, dan reservasinya. Tautan banner yang merujuk Koleksi
dilepas agar tidak menuju kategori yang sudah dihapus.

Deskripsi pada form tambah/edit Produk memakai `RichTextEditor` yang sama dengan
Product Knowledge: H1–H6, paragraf, format teks, daftar, tautan, tabel, gambar,
resize gambar, serta alignment. Deskripsi wajib berisi konten. HTML disimpan
pada field `description` yang sudah ada dan ditampilkan melalui `HtmlContent`
yang menyaring markup berbahaya serta menjaga gambar tetap responsif. Deskripsi
teks biasa yang sudah tersimpan tetap dapat dibaca dan diedit.

Jalankan `python -m alembic upgrade head` dari `backend` setelah backup.
Migrasi 0008 memerlukan koneksi online untuk arsip referensi. Restart backend
secara manual dan refresh frontend setelah pembaruan.

### Lens Index, Jenis Lensa, dan resep checkout

Di `/admin/lens-indexes`, tombol tambah dan Edit menyediakan pilihan satu atau
beberapa master Jenis Lensa. Harga Lensa memakai `lens_indexes.additional_price`.
Lens Index lama tetap tanpa relasi sampai admin mengaturnya; tidak ada pemetaan
otomatis berdasarkan nama. Lens Index tanpa relasi tetap tersedia untuk Frame.

Setiap baris checkout mempunyai pilihan Lens Index, foto resep, dan catatan
sendiri. Paket hanya menampilkan Lens Index aktif yang beririsan dengan master
Jenis Lensa pada kategori produk paket. Harga Lens Index sudah termasuk harga
paket, sehingga tambahan selalu Rp0. Frame menampilkan seluruh Lens Index aktif
dan menambahkan harganya per unit produk. Konfigurasi lensa tambahan dari detail
produk tetap dihitung seperti sebelumnya. Pilihan bersifat opsional.

Pada setiap baris checkout tersedia tombol **Gunakan resep profil** sebagai
pilihan selain upload foto. Tombol mengambil resep yang sudah disimpan pada
halaman Profil melalui `/customer/profile`, lalu menyalin SPH, CYL, AXIS, ADD,
PD dan catatan ke item tersebut. Angka 0 tetap dipertahankan sebagai angka,
bukan dianggap kolom kosong. Ukuran ditampilkan sebagai ringkasan baca-saja;
form ukuran manual tetap disembunyikan di checkout. Foto sebelumnya dilepas
saat memakai profil agar tidak tercampur dengan resep lain, dan customer dapat
melampirkan foto pendukung kembali jika diperlukan.

Klik **Simpan Resep** untuk menerapkannya. Pilihan per baris tetap terpisah;
jumlah dua atau lebih pada satu baris memakai resep yang sama. Jika profil
belum mempunyai resep atau gagal dimuat, draft item tetap ada dan customer
dapat memakai foto/catatan. Tautan **Buka Profil** membuka tab baru agar draft
checkout tidak hilang. Tombol **Gunakan foto/catatan saja (hapus ukuran)**
melepas ukuran yang sudah disalin. Pengisian resep tetap opsional untuk Frame.

Data yang disalin menjadi resep item dan snapshot pesanan melalui endpoint
yang sudah ada. Perubahan profil sesudahnya tidak mengubah resep item/pesanan
yang telah disimpan. Selama mengambil profil atau terdapat perubahan resep
yang belum disimpan, pembuatan pesanan ditahan. Fitur ini tidak memerlukan
migrasi database atau endpoint backend baru.

Pada Frame, opsi **Beli frame saja (tanpa lensa)** membolehkan checkout tanpa
Lens Index, catatan, foto, atau Simpan Resep. Jika sebelumnya terdapat tambahan
lensa, pilih opsi tersebut lalu Simpan Resep untuk melepas lensa beserta biaya
tambahannya. Form yang dikembalikan ke kondisi awal tidak menghalangi checkout.
Resep kosong tidak dibuat sebagai data resep maupun snapshot pesanan.

Klik Simpan Resep setelah mengubah pilihan. Backend memvalidasi kepemilikan dan
kecocokan Jenis Lensa, lalu checkout menghitung ulang ongkir dan total. Pesanan
menyimpan snapshot nama Lens Index, biaya tambahan, foto, dan catatan. Perubahan
master setelah pesanan dibuat tidak mengubah nilai historis tersebut.

Ringkasan menampilkan Harga produk, Tambahan lensa, dan Subtotal secara terpisah.
Harga produk mengikuti promo yang berlaku, termasuk prioritas Flash Sale.
Contoh: frame Flash Sale Rp99.000 + lensa Rp350.000 = subtotal Rp449.000;
ongkir Rp8.000 menghasilkan total Rp457.000. Harga lensa tidak ditambahkan dua
kali. Biaya tambahan lensa untuk Paket tetap Rp0. Hasil hitung lama dibuang saat
pilihan resep/lensa disimpan agar respons yang terlambat tidak menimpa total baru.

Migrasi `20261112_0010` menambahkan tabel penghubung `lens_index_types`, dengan
foreign key ke Lens Index dan kategori. Backup lalu jalankan `python -m alembic
upgrade head` dan restart backend secara manual. Atur relasi melalui Edit Lens
Index dan kategori Jenis Lensa pada produk Paket sebelum digunakan pelanggan.
SQL incremental tersedia pada `backend/sql/010_lens_index_types.sql`.

### Inventory, Receipt Stock, dan Issue Stock

Inventory memuat semua produk yang belum dihapus, termasuk produk tanpa varian
atau stok awal, dengan produk terbaru di urutan atas, pencarian SKU/nama, dan
tombol Muat Ulang. Produk tanpa varian ditampilkan pada stok nol dengan aksi
Inisialisasi Stok. Receipt Stock pertama membuat varian stok standar secara
atomik. Form Produk/varian baru dimulai dari stok nol agar stok awal dapat
dicatat melalui penerimaan di Inventory.

Form Adjust menyediakan Receipt Stock (tambah) dan Issue Stock (kurang), Nomor
TTB wajib maksimal 128 karakter, jumlah bulat positif, dan catatan opsional.
Jenis transaksi, TTB, delta, jumlah akhir, reserved, dan admin dicatat dalam
`stock_movements`. Issue Stock tidak boleh mengambil stok reserved. Produk yang
sudah dihapus dan varian nonaktif ditolak oleh backend untuk penyesuaian stok.

Produk yang dihapus tetap memiliki riwayat stok pada tabel terpisah
**Stok Produk yang Dihapus**. Baris berwarna abu-abu dengan tombol dinonaktifkan.
Pemisahan ini adalah tampilan inventory, tanpa menghapus stok historis atau
memindahkan data pesanan. Halaman memuat ulang saat kembali fokus ke tab browser.

Migrasi `20261112_0009` menambahkan kolom nullable `stock_movements.ttb_number`
tanpa mengubah saldo stok lama. Backup lalu jalankan `python -m alembic upgrade
head` dan restart backend manual. Endpoint stok menerima `adjustment_type`
(`receipt_stock`/`issue_stock`), `quantity`, `ttb_number`, dan `variant_id`.
Permintaan lama dengan signed `delta` tetap diterima untuk kompatibilitas.

### Duplikat produk

Di Admin Produk, klik **Duplikat** pada baris sumber. Sistem membuat produk
nonaktif dengan nama berakhiran `(Salinan)`, SKU produk/varian baru, dan stok
serta reserved nol. Form Edit langsung terbuka untuk menyesuaikan data sebelum
diaktifkan. Salinan tetap tersimpan jika form Edit ditutup; pengisian stok
dilakukan melalui Inventory.

Deskripsi, harga katalog, kategori independen, Brand, gambar utama/galeri,
varian, spesifikasi frame dan override per varian ikut disalin. Aset Virtual
Try-On memakai record baru berstatus draft dengan relasi varian yang baru.
Penjualan, rating, reservasi, transaksi stok, dan riwayat pesanan tetap milik
produk asal. Harga/badge Flash Sale tidak disalin sebagai promo baru.

Endpoint `POST /api/admin/products/{id}/duplicate` hanya tersedia untuk admin.
Penyalinan dilakukan dalam satu transaksi dan produk yang telah dihapus ditolak.
Fitur ini menggunakan tabel yang sudah ada dan tidak memerlukan migrasi baru.

### Hapus dan nonaktifkan produk

Admin **Produk** menyediakan aksi **Nonaktifkan** dan **Hapus** pada setiap baris.
Checkbox per produk dan checkbox header memilih semua produk pada halaman yang
sedang ditampilkan (maksimal 50 per halaman). Tombol **Nonaktifkan Terpilih** dan
**Hapus Terpilih** meminta konfirmasi jumlah produk. Pergantian pencarian atau
halaman mengosongkan pilihan agar produk yang tersembunyi tidak ikut diproses.

Nonaktifkan mengubah `is_active=false`; produk tetap terlihat di admin dan dapat
diaktifkan melalui Edit Produk. Hapus mengisi `products.deleted_at` sekaligus
menonaktifkan produk, sehingga produk hilang dari daftar admin dan katalog.
Penghapusan ini bersifat logis: ID produk/varian dan referensi pesanan, stok,
Meowsurement, serta riwayat lain tetap disimpan. Produk yang sudah dihapus tidak
dapat diaktifkan kembali melalui form edit atau impor. Pesanan yang sudah dibuat
sebelum penghapusan masih dapat menyelesaikan pembayaran menggunakan snapshot.

`POST /api/admin/products/bulk-actions` menerima
`{"action":"delete"|"deactivate","product_ids":["id1","id2"]}`. Endpoint hanya
untuk admin/super admin, membatasi 200 ID per permintaan, menghapus ID duplikat,
dan mengunci produk dengan urutan tetap dalam satu transaksi. ID yang tidak
ditemukan membatalkan seluruh batch; permintaan ulang tidak menghapus riwayat
atau mengubah waktu penghapusan pertama. `DELETE /api/admin/products/{id}` kini
menjalankan Hapus, terpisah dari Nonaktifkan.

Migrasi `20261112_0007` menambahkan kolom tanggal penghapusan dan indeks daftar
admin. Buat backup lalu jalankan `python -m alembic upgrade head` dari `backend`,
diikuti `python -m mysql.check_integrity`, dan restart backend manual. Migrasi
tidak menghapus atau menonaktifkan produk yang sudah ada, dan tidak menyalakan
server. Tidak ada endpoint pemulihan produk yang sudah dihapus pada rilis ini.

### Resep dan rating

Resep melekat pada baris keranjang frame+lensa, bukan satu isian global untuk
seluruh pesanan. Dua frame pada pesanan yang sama dapat memakai resep berbeda.
Perubahan resep harus disimpan sebelum mengonfirmasi checkout. Nilai resep pada
pesanan adalah snapshot sehingga perubahan keranjang berikutnya tidak mengubah
pesanan yang sudah dibuat.

Upload menerima foto JPEG, PNG atau WebP sampai 8 MiB dan batas dimensi/piksel
yang divalidasi server. Berkas didekode serta dinormalisasi ulang; metadata foto
tidak dipertahankan. Berkas ini disimpan di `PRIVATE_UPLOAD_ROOT`, terpisah dari
aset CMS publik. Download memakai endpoint terautentikasi
`/api/prescriptions/uploads/{upload_id}`. Pemilik serta admin dapat mengaksesnya;
staff dengan `order.view` hanya boleh membuka lampiran yang sudah terkait
pesanan. URL aset publik tidak memberikan akses ke foto resep.

Rating baru boleh dikirim setelah backend mengonfirmasi pembayaran. Backend
memeriksa pemilik pesanan dan produk/komponen yang benar-benar dibeli, serta
menolak duplikasi. Form produk dan transaksi ditampilkan setelah pembayaran
berhasil dan dapat dibuka kembali melalui detail pesanan. Rating produk tetap
mengikuti moderasi review yang sudah ada.

### Flash Sale

Produk masuk halaman Flash Sale berdasarkan baris kampanye yang aktif, berada
dalam rentang waktu tayang, dan masih mempunyai kuota. Operator tidak perlu
menambahkan badge secara manual. Harga yang dikembalikan katalog dan harga yang
dipakai checkout berasal dari kampanye yang sama; backend memeriksa kembali
harga, stok, dan kuota saat transaksi.

Untuk kampanye kategori, pilih satu atau beberapa kategori, tentukan apakah
subkategori disertakan, jenis/nilai diskon, dan kuota per produk. Produk yang
cocok dimaterialisasi saat kampanye dibuat. Diskon dihitung dari harga normal
produk (`price`), bukan harga diskon; contoh 60% dari Rp420.000 menghasilkan
Rp168.000. Tombol **Sinkronkan harga & produk kategori** memperbarui harga sesuai
aturan kategori dan memasukkan produk baru tanpa mereset kuota, jumlah terjual,
reservasi, harga manual produk, atau snapshot pesanan. Aturan kategori
kampanye yang sudah dibuat tetap dipertahankan; gunakan kampanye baru untuk
mengganti aturan tersebut. Harga, kuota, keaktifan item dan metadata kampanye
dapat dikelola tanpa mengganti identitas item.

Flash Sale mengesampingkan diskon produk. Checkout yang memiliki item Flash Sale
tidak menggabungkan voucher, penukaran poin, atau reward roulette; backend
mengabaikan promo tambahan tersebut dan tidak mengonsumsi saldo/kuotanya.

Tombol **Hapus Flash Sale** meminta konfirmasi dan menghapus kampanye beserta
item/aturan kategorinya. Kampanye dengan transaksi, reservasi, atau tautan banner
tidak dapat dihapus; gunakan Nonaktifkan untuk kampanye bersejarah, atau lepaskan
tautan banner terlebih dahulu.

Untuk mengoreksi harga kampanye kategori yang dibuat dengan rumus lama, jalankan
dari `backend` (tanpa `--apply` hanya memeriksa):

```powershell
python -m mysql.reprice_flash_sales --report private/flash-price-preflight.json
python -m mysql.reprice_flash_sales --apply --report private/flash-price-applied.json
```

Kuota yang sedang direservasi tidak boleh ditimpa atau diturunkan melewati
jumlah terjual dan dipesan. Jadwal di form menggunakan waktu lokal perangkat
admin; API dan database menyimpan waktu UTC. Kampanye yang dinonaktifkan admin
tidak otomatis diaktifkan ulang oleh scheduler.

### Konten, banner, dan New Arrival

Alamat publik halaman CMS adalah `/pages/<slug>`; daftar admin menampilkan
alamat tersebut dan tombol **Buka halaman** untuk halaman Published. Semua
halaman Published otomatis muncul di kolom **Bantuan** pada footer melalui
`GET /api/pages` (metadata tanpa isi HTML). Halaman Draft, Unpublished, dan
Archived tidak tampil di footer dan tidak dapat dibuka melalui API publik.
Alias `/terms` dan `/privacy` tetap tersedia; jika slug bawaan tidak ditemukan,
alias mencari halaman Published dengan tipe kebijakan yang sesuai.

Artikel, Product Knowledge, dan CMS Pages memakai editor visual Tiptap pada
form admin. Admin dapat memilih paragraf atau H1–H6, font dan ukuran teks,
tebal/miring/garis bawah/coret, warna/sorotan, perataan, daftar, kutipan, serta
tautan. Tabel mendukung tambah/hapus baris dan kolom, header, serta gabung/pisah
sel. Gambar dapat diunggah atau dipilih dari galeri yang sama dengan thumbnail;
tambahkan teks alternatif, lalu klik **Tambahkan gambar ke konten**. Lebarnya
dapat diatur lewat preset atau dengan menarik pegangan pada keempat sudut
gambar. Rasio gambar tetap dipertahankan; hasil resize disimpan sebagai
persentase area konten sehingga tetap responsif di mobile. Setelah gambar
diklik, pilih rata kiri/tengah/kanan pada toolbar gambar atau toolbar utama.
Pegangan resize juga mendukung tombol panah pada keyboard.

Konten disimpan sebagai HTML pada field yang sama; tidak memerlukan migrasi
database atau API key editor. Tampilan publik memakai format heading, tabel,
dan gambar yang sama. Sanitasi membatasi CSS pada tipografi yang didukung dan
menghapus skrip, event handler, URL berbahaya, serta elemen aktif. Path unggahan
tetap relatif pada data dan disesuaikan dengan alamat backend ketika ditampilkan.

Status publikasi menjadi satu sumber keputusan untuk artikel dan knowledge.
Unpublish menghilangkan konten dari daftar dan detail publik. Teks HTML CMS
dirender melalui sanitizer di frontend. Banner dapat diurutkan dengan
`sort_order`, diberi URL tujuan, serta dijadwalkan. Link yang tidak aman ditolak.

New Arrival mempunyai flag dan batas waktu opsional pada form produk. Menu
`/new-arrival` menampilkan produk aktif yang ditandai, sedangkan kategori
`frame-new-arrival` khusus untuk frame. Keanggotaan kategori ini dihitung dari
flag dan periode produk; tidak menyalin hubungan kategori secara permanen. Seed fitur melakukan satu kali pemetaan badge `new`
lama ke flag agar katalog sebelumnya tetap dapat digunakan. Marker seed
mencegah pemetaan ulang menyalakan produk yang kemudian dinonaktifkan admin.

Nomor dan pesan awal WhatsApp dikelola dari halaman terpisah. Tombol global
hanya muncul jika fitur diaktifkan dan nomor tersedia. Nomor dapat menggunakan
format internasional Indonesia, misalnya pola `628…`; pesan dimasukkan ke URL
WhatsApp dengan encoding yang sesuai.

## Menyiapkan lingkungan

### Backend dan MySQL

Gunakan Python 3.12 dan environment terpisah. Dari root proyek:

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
cp backend/.env.mysql.example backend/.env.mysql
```

Isi koneksi MySQL di `.env.mysql`, lalu jalankan dari direktori backend:

```bash
cd backend
python -m alembic upgrade head
python -m mysql.check_integrity
python seed_features.py
```

Perintah seed tanpa `--apply` menampilkan rencana. Setelah memeriksa hasilnya:

```bash
python seed_features.py --apply
python -m uvicorn server:app --host 127.0.0.1 --port 8001
```

Migrasi head kini `20261117_0014`: 68 tabel dasar, 11 tabel Meowsurement customer,
14 tabel poin, game, cashback dan RMA, serta tabel relasi Lens Index–Jenis Lensa
(94 tabel aplikasi). Lihat
[panduan fitur baru](LOYALTY_GAMES_RMA.md) dan [runbook Meowsurement](optifit/RUNBOOK.md).
Kedua revisi historis 0001/0002 tidak diubah. Pengujian nyata terhadap MySQL
5.7.24 tetap diperlukan untuk lock, collation dan trigger. Gunakan akun migrasi
untuk DDL/audit trigger dan akun aplikasi untuk operasi harian.

Sumber MongoDB sebenarnya diproses melalui prosedur dry run, rekonsiliasi, dan
cutover di [DATA_IMPORT](mysql-migration/DATA_IMPORT.md). Seed demo hanya untuk
database development/test kosong dengan password dan PIN yang disediakan
operator secara eksplisit. Jangan gunakan seed demo pada data toko.

### Konten tambahan

Seed fitur memasukkan topik berikut jika belum ada, tanpa mengganti konten
editorial yang sudah tersimpan:

- Frame Shape: Hexagonal, Kotak (Square), Bulat (Round), Half Rim, Full Rim.
- Material: Plastic, Mixed Material (contoh Acetate mix Titanium).
- Lens Type: Lensa Normal, Lensa Minus, Lensa Plus, Lensa Silinder.

Half Rim dan Full Rim dijelaskan sebagai konstruksi bingkai dalam kelompok
navigasi yang diminta. Informasi lensa bersifat penjelasan produk; nilai resep
pelanggan berasal dari isian atau dokumen mereka.

### Frontend

Gunakan Node 20–24; build paket ini diperiksa dengan Node 24. Lockfile yang
menjadi acuan adalah `frontend/package-lock.json`. `.npmrc` mempertahankan
resolusi peer dependency yang diperlukan stack React/CRA lama. Ajv 8 dipasang
secara eksplisit agar alat build tidak memasangkan `ajv-keywords` 5 dengan Ajv 6.

```bash
cd frontend
npm ci
cp .env.example .env
npm start
```

Development memakai `REACT_APP_BACKEND_URL=http://localhost:8001`. Untuk reverse
proxy produksi yang menyajikan frontend dan `/api` pada origin yang sama,
biarkan nilai ini kosong saat build. Untuk origin terpisah, isi URL backend
HTTPS dan daftarkan origin frontend secara eksplisit pada `CORS_ORIGINS`.

```bash
npm run build
```

Sajikan hasil `frontend/build` dengan fallback route SPA ke `index.html`.
Proxy `/api` ke FastAPI sebelum menerapkan fallback SPA. Berkas resep privat
hanya disajikan melalui FastAPI, bukan alias static server.

## Virtual Try-On

Pilihan produk aset mengambil master dengan `product_type IN ('frame','package')`
dan `deleted_at IS NULL`; produk Lensa dan produk yang sudah dihapus tidak
ditampilkan. Stok nol dan belum memiliki aset bukan alasan produk disembunyikan.
Frame maupun Paket mempertahankan jenis produknya. Form memuat ulang
pilihan saat dibuka, mendukung pencarian nama/SKU produk maupun SKU varian, dan
menampilkan pesan kosong/error beserta aksi muat ulang agar tidak tampak macet.

Admin memilih produk Frame/Paket, varian opsional, sumber gambar publik transparan
atau URL model GLB/GLTF, preview, urutan, dan status. Aset published dari produk
aktif tersedia pada halaman produk dan katalog Virtual Try-On, untuk Frame dan
Paket. Varian nonaktif tidak menampilkan aset spesifik variannya. API admin
`GET /api/admin/products?try_on_eligible=true` menyediakan kedua jenis produk.
Tidak diperlukan migrasi database. Restart backend manual untuk memuat aturan
validasi/katalog baru. Gunakan sumber HTTPS/CORS yang dapat diakses browser. Model
GLTF dengan tekstur/buffer eksternal memerlukan sumber dependensi yang valid;
GLB dengan aset tertanam lebih mudah dikelola.

Pratinjau kamera/foto memakai MediaPipe Face Landmarker untuk mendeteksi mata
dan wajah di browser. Frame otomatis mengikuti titik tengah mata, lebar wajah,
dan kemiringan kepala; pelanggan tidak mengisi slider atau menyeret frame.
Koordinat disesuaikan dengan rasio gambar dan kamera bercermin. Hasil kamera
dihaluskan untuk mengurangi getaran; ketika wajah hilang, frame disembunyikan.
Pratinjau ini bukan pengukuran ukuran fisik frame atau PD.

Model dan runtime disajikan dari `frontend/public/try-on/vision/`, bukan CDN
eksternal saat customer memakai fitur. Manifest menyimpan versi dan checksum.
Jika menyiapkan ulang aset, jalankan `npm run prepare:try-on` dari frontend
(memerlukan koneksi internet saat setup). Foto/video tidak dikirim ke server
oleh antarmuka try-on. Kamera hanya dibuka setelah tindakan pelanggan; stream,
loop deteksi, dan detector dilepas ketika tampilan ditutup atau kamera dihentikan.

Skala admin adalah pengali lebar frame, offset X/Y berupa proporsi lebar frame,
dan rotasi dalam derajat. JSON kalibrasi adalah metadata yang disimpan; renderer
menggunakan kolom numerik tersebut dan tidak menerapkan pengukuran fisik dari
metadata secara otomatis. Atur kalibrasi pada perangkat perwakilan sebelum
menerbitkan aset. Jika WebGL tidak tersedia, gunakan aset gambar; jika kamera
ditolak atau tidak tersedia, pelanggan dapat memilih foto lokal. HTTPS atau
localhost diperlukan browser untuk akses kamera.

## Pembayaran dan pengiriman

Detail konfigurasi, endpoint resmi, notifikasi, polling dan penanganan kondisi
belum pasti tersedia di [INTEGRATIONS](INTEGRATIONS.md).

Aktifkan `PAYMENT_PROVIDER=doku` dan `SHIPPING_PROVIDER=everpro` pada lingkungan
yang sudah mempunyai kredensial. Simpan kredensial hanya di environment atau
secret manager. Status konfigurasi yang dapat ditinjau admin tersedia pada
`/admin/integrations`; halaman ini tidak menampilkan secret.

DOKU menggunakan halaman pembayaran hosted. Kembalinya browser ke website tidak
mengubah status menjadi paid; status bersumber dari hasil server yang telah
diverifikasi. Nominal dikirim dalam rupiah bulat sesuai API DOKU. Booking
Everpro dilakukan sesudah pesanan dibayar dan operator menyiapkan paket.

Timeout saat membuat pembayaran/pengiriman dapat berarti penyedia telah
menerima request meskipun respons belum diterima aplikasi. Sistem menyimpan
identitas request dan status proses untuk rekonsiliasi. Jangan membuat transaksi
baru atau memaksa status paid untuk melewati kondisi tersebut. Gunakan tindakan
pembaruan status, scheduler, dan panduan rekonsiliasi penyedia.

Simulasi tersedia hanya pada development/test dengan flag eksplisit
`ENABLE_MOCK_PAYMENTS=1` serta provider mock. Produksi menolaknya. Pengujian
adapter dengan transport tiruan membuktikan perilaku aplikasi terhadap contoh
protokol; pengujian akun sandbox tetap harus dilakukan sebelum produksi.

## Urutan aktivasi toko

1. Siapkan backup, lingkungan staging, dan MySQL 5.7.24 dengan konfigurasi yang
   lolos readiness serta audit integritas.
2. Jalankan dry run impor MongoDB, tinjau konflik dan rekonsiliasi. Terapkan impor
   pada target yang sesuai setelah penulis sumber dihentikan sebagaimana panduan.
3. Jalankan seed fitur, lalu tinjau konten, New Arrival, banner, Flash Sale,
   pengaturan WhatsApp, serta aset try-on di dashboard.
4. Konfigurasikan akun sandbox DOKU/Everpro, origin pengiriman, URL HTTPS publik,
   notifikasi, dan satu worker scheduler. Uji pembayaran sukses/gagal/kedaluwarsa,
   notifikasi ulang, perubahan keranjang setelah quote, serta resi dan pelacakan.
5. Setelah penerimaan staging, gunakan kredensial produksi dan alamat endpoint
   produksi yang diberikan penyedia. Pantau rekonsiliasi pembayaran, stok,
   saldo/kuota, pengiriman dan readiness.

Paket ini tidak mengirim email newsletter nyata; mekanisme simulasi newsletter
warisan tetap diberi penanda `mocked`. Refund uang melalui gateway dan automatic
face tracking bukan bagian dari fitur yang diaktifkan oleh implementasi ini.

## Program member, COD, dan Add On — 20 November 2026

Migrasi `20261120_0015` menambahkan tujuh tabel dan kolom tambahan, mempertahankan transaksi, harga produk, password, PIN, dan lot poin sebelumnya. Ekspor SQL tersedia di `backend/sql/015_customer_growth_cod_addons.sql`. Skema aplikasi menjadi 101 tabel bisnis.

| Struktur | Kolom / relasi baru |
| --- | --- |
| `users` | `email_verified_at`, `referral_code` unik; akun lama memperoleh kode tanpa dianggap sudah memverifikasi email |
| `email_verifications` | FK user, hash token unik, email tujuan, kedaluwarsa, waktu pemakaian |
| `customer_referrals` | PK referee, FK referrer, snapshot aturan dan penanda reward; satu pengajak per akun baru |
| `customer_growth_rewards` | Event unik, penerima, snapshot reward/rate, status antrean; mencegah pemberian berulang |
| `customer_voucher_grants` | Pasangan user–voucher unik dan sumber klaim/reward |
| `daily_checkins` | PK user–tanggal WIB, streak dan jumlah poin |
| `vouchers` | `audience`: general, new_member, referral |
| `products` | `sale_role`: main atau add_on; independen dari jenis Frame/Lensa/Paket/Aksesori |
| `cart_item_addons` | FK baris cart dan pasangan produk–varian; satu SKU per produk Add On |
| `orders` / `payments` | `payment_mode=online/cod`, `payment_status=cod_pending`, provider pembayaran `cod` |
| `order_item_components` | Snapshot komponen `add_on` selain primary/lens; tetap satu baris paket di order |
| `addon_flash_reservations` | FK komponen order dan Flash Sale; kuota Add On ikut dicadangkan/dikonsumsi/dilepas |
| `addresses` / `order_addresses` | Latitude/longitude berpasangan dan tervalidasi; order mempertahankan snapshot titik tujuan |

### Penggunaan customer dan admin

- Profil customer menyediakan verifikasi email, kirim ulang, pembaruan kontak, tautan referral, serta check-in. Tautan verifikasi berlaku 30 menit; database hanya menyimpan hash. Pengiriman ulang memiliki jeda 60 detik, dan penggantian email membatalkan verifikasi lama. Google dengan email otoritatif dapat mengonfirmasi email melalui identitas Google yang sudah diverifikasi backend.
- Admin membuka **Program Member & COD** untuk mengaktifkan referral, memilih trigger pendaftaran/transaksi pertama selesai, mengatur reward tiap pihak, serta poin harian/streak dan masa berlakunya. Reward referral dicatat melalui antrean idempoten; scheduler mengirimkannya tiap menit, atau saat akun penerima dibuka. Akun suspend tidak menerima reward sampai diaktifkan kembali.
- Semua poin baru memakai lot/history yang sama dengan fitur lama. Rate dan versi dicatat saat hak reward diperoleh; perubahan rate berikutnya tidak mengubah nilai poin tersebut. Check-in maksimal sekali per tanggal WIB, streak putus setelah melewatkan satu hari dan siklus hadiah berulang setiap tujuh hari.
- Pada pengaturan referral dan Daily Check-in, centang **Berlaku selamanya** untuk poin tanpa kedaluwarsa. Lepas centang untuk mengisi jumlah hari (1–3650). Perubahan berlaku pada check-in berikutnya dan referral baru; aturan referral yang sudah terdaftar serta masa berlaku poin yang sudah diperoleh tetap mengikuti snapshot sebelumnya. Masa berlaku voucher tetap mengikuti pengaturan voucher.
- Pada menu **Voucher**, pilih sasaran **Member Baru**. Email wajib terverifikasi untuk klaim maupun checkout, hanya transaksi pertama dan sekali per akun. Order belum dibayar juga menahan kuota; pembatalan melepasnya. Voucher **Penerima Reward Referral** memerlukan grant pada akun yang bersangkutan.
- Menu **Pelanggan** mendukung pencarian, filter Verified/Unverified/Aktif/Suspend, pagination, edit kontak, detail transaksi, saldo/nilai poin, history dan jumlah referral. Suspend mencabut sesi login. Admin tidak dapat memalsukan tanggal verifikasi melalui form edit.
- Main Product menampilkan pilihan beberapa Add On ketika ditambahkan/dibeli. Pilihan opsional, setiap Add On mengikuti kuantitas produk utama. Server menghitung seluruh harga, berat dan kebutuhan stok; checkout menyimpan satu item dengan snapshot rincian komponen. Lens Index dan resep opsional yang sudah ada tetap mengikuti aturan Frame/Paket sebelumnya. Flash Sale pada komponen tetap menonaktifkan diskon lain.
- Ulasan produk dan pesanan tersedia setelah `shipment_status=delivered`; pembayaran berhasil saja belum membuka form atau endpoint penilaian.

### SMTP Zimbra

Isi konfigurasi backend `.env.mysql`; contoh juga tersedia pada `.env.mysql.example`:

```dotenv
SMTP_HOST=mail.trl.co.id
SMTP_PORT=587
SMTP_SECURITY=starttls
SMTP_AUTH_REQUIRED=true
SMTP_USERNAME=admin@meoweyes.com
SMTP_PASSWORD=isi_di_server
SMTP_FROM_EMAIL=admin@meoweyes.com
PUBLIC_FRONTEND_URL=https://meoweyes.com
```

Port 587/STARTTLS merupakan contoh konfigurasi; sesuaikan dengan layanan Zimbra. Jika memakai SMTPS, gunakan port 465 dan `SMTP_SECURITY=ssl`. Sertifikat TLS diverifikasi. Akun SMTP harus diizinkan mengirim sebagai `admin@meoweyes.com`. Password tetap berada di server. Pendaftaran tetap berhasil jika SMTP belum siap; UI menyediakan pengiriman ulang dan tidak menganggap email sudah terverifikasi.

### Urutan penerapan

1. Backup database dan hentikan penulisan aplikasi selama upgrade skema/guard MySQL. Jangan menggunakan `alembic stamp` untuk melewati migrasi.
2. Dari direktori backend, gunakan Python venv yang sama dengan proses backend:

   ```bash
   .venv_backend/bin/python -m alembic upgrade head
   .venv_backend/bin/python -m mysql.check_integrity
   ```

   Windows menggunakan `.venv_backend\Scripts\python.exe`. Migrasi harus selesai sebelum backend versi baru dijalankan agar tidak terjadi `schema_revision_mismatch`.
3. Isi SMTP dan titik toko `EVERPRO_ORIGIN_LATITUDE/LONGITUDE`. Aktifkan program/reward melalui admin. Jalankan tepat satu scheduler aktif untuk penyaluran reward tertunda dan rekonsiliasi.
4. Restart backend secara manual setelah environment diperbarui. Jika menggunakan PM2: `pm2 restart meow-backend --update-env`. Repository memakai frontend development loader pada PM2; restart `meow-frontend` setelah memperbarui kode/env. Jika hosting melayani build statis, jalankan `npm run build` dan terapkan build baru melalui alur deployment biasa.
5. Ikuti audit dan pengujian sandbox pada [INTEGRATIONS.md](INTEGRATIONS.md). Tidak ada proses backend/PM2 yang dijalankan otomatis oleh pembaruan ini.

Validasi lokal: 453 tes backend dan 252 tes frontend lulus. Build produksi lulus dengan peringatan MediaPipe/source map yang sudah ada. Sembilan alur desktop/mobile diperiksa dengan Edge headless dan API tiruan, tanpa error JavaScript. Uji MySQL konkurensi tetap terpisah pada database kosong `test_meow_*`; dua tes symlink Windows memerlukan hak akses khusus. SMTP dan akun merchant DOKU/Everpro belum diuji melalui jaringan nyata. Migrasi disediakan sebagai kode/SQL; belum diterapkan ke database operasional.

### Pemulihan migrasi 0015 pada MySQL 5.7 — 23 November 2026

Error `Customer growth migration preflight failed: growth_fk_missing:...` pada tabel referral, reward, voucher grant, check-in, dan Add On dapat berasal dari pembacaan aturan foreign key. MySQL 5.7 dapat menghilangkan aturan default `ON DELETE RESTRICT` dari `SHOW CREATE TABLE`, sehingga SQLAlchemy mengembalikan opsi kosong. Pemeriksaan revisi `0015` kini memperlakukan opsi kosong, `RESTRICT`, dan `NO ACTION` sebagai aturan yang setara. `CASCADE`, `SET NULL`, kolom relasi, dan tabel tujuan tetap diperiksa.

DDL MySQL yang selesai sebelum error tetap tersimpan meskipun Alembic belum mencatat revisi `0015`. Jalur migrasi online kini memeriksa struktur yang sudah ada, melewati kolom/tabel/index yang sesuai, menyelesaikan objek yang belum dibuat, lalu memasang dan mengaudit trigger. Struktur yang tidak sesuai tetap menghentikan migrasi; data transaksi dan kode referral yang sudah terisi tidak ditulis ulang. Ekspor SQL offline tetap merupakan skrip untuk penerapan awal, bukan untuk mengulang deployment parsial.

1. Buat backup database, hentikan penulisan aplikasi selama pemulihan, dan perbarui kode server, khususnya `backend/migrations/versions/20261120_0015_customer_growth_cod_addons.py`.
2. Jalankan dengan venv backend dari direktori server:

   ```bash
   cd /home/vmnginx/Project/meow/Meow-Eyes/backend
   .venv_backend/bin/python -m alembic current
   .venv_backend/bin/python -m alembic upgrade head
   .venv_backend/bin/python -m alembic current
   .venv_backend/bin/python -m mysql.check_integrity
   ```

   Hasil akhir `alembic current` harus `20261120_0015 (head)` dan audit integritas harus lulus. Jika muncul `existing schema mismatch`, periksa objek yang disebutkan sebelum melanjutkan; jangan melewati audit menggunakan `alembic stamp`, menghapus tabel, atau menonaktifkan foreign key.
3. Setelah upgrade dan audit berhasil, jalankan kembali backend. Untuk proses PM2 yang sudah ada: `pm2 restart meow-backend --update-env`.

Pengujian regresi mencakup hasil parser `SHOW CREATE TABLE` tanpa `ON DELETE`, perbedaan aturan foreign key yang sesungguhnya, struktur tidak sesuai, pengulangan deployment lengkap, serta kegagalan koneksi pada beberapa posisi DDL dan pemasangan trigger. Total 488 tes backend lulus; satu pengujian MySQL nyata dilewati karena memerlukan database kosong khusus, dan dua pengujian symlink Windows tidak dijalankan. Tes migrasi memakai simulasi inspector/DDL; penerapan ke database server tetap dilakukan melalui perintah di atas.

### Poin berlaku selamanya — revisi 0016

Checkbox **Berlaku selamanya** tersedia pada reward referral untuk masing-masing pihak, Daily Check-in, setiap game di **Manage Games** (termasuk Roulette), dan event cashback. Jika dicentang, kolom jumlah hari disembunyikan. Jika dilepas, jumlah hari sebelumnya muncul kembali; aturan permanen yang baru dibuka memakai 30 hari sebagai pilihan awal saat diubah menjadi terbatas. Customer melihat keterangan **berlaku selamanya**, bukan **0 hari**. Di API/database, nilai 0 tetap menjadi penanda aturan permanen, sedangkan tanggal kedaluwarsa lot/history disimpan NULL.

Migrasi `20261123_0016` memperbarui empat guard MySQL 5.7 untuk menerima masa berlaku poin permanen pada game/cashback, serta mengizinkan tanggal kedaluwarsa kosong pada catatan hadiah poin Roulette. Saldo, rate, riwayat, tanggal kedaluwarsa lama, snapshot ronde, dan snapshot cashback yang sudah dibuat tidak ditulis ulang. Periode event cashback tetap wajib diisi; periode event menentukan pembelian yang memenuhi syarat, sedangkan checkbox menentukan masa berlaku poin hasilnya. Reward Roulette selain poin tetap mengikuti masa berlaku reward sebelumnya.

Sebelum menerapkan kode backend terbaru, buat backup dan hentikan penulisan aplikasi. Dari direktori backend dengan venv yang biasa digunakan:

```bash
.venv_backend/bin/python -m alembic upgrade head
.venv_backend/bin/python -m mysql.check_integrity
```

Head terbaru menjadi `20261123_0016`. Setelah migrasi dan audit berhasil, jalankan kembali backend, misalnya `pm2 restart meow-backend --update-env`, lalu terapkan frontend terbaru (restart proses development, atau build/deploy ulang jika memakai hosting statis). Ekspor DDL tersedia di `backend/sql/016_optional_point_expiry.sql`. Migrasi dan restart server dilakukan oleh operator, bukan otomatis oleh perubahan kode ini.

Validasi pembaruan: 496 tes backend lulus; pengujian MySQL nyata membutuhkan database kosong khusus dan dua tes symlink Windows tidak dijalankan. Seluruh 254 tes frontend lulus, lalu tiga tes komponen masa berlaku lulus setelah penambahan kasus kolom hari kosong. Tes mencakup poin game/Roulette/cashback permanen, snapshot lama, serta checkbox yang menyembunyikan dan mengembalikan jumlah hari. Empat layar yang diubah juga lolos kompilasi JSX.

### Password dan PIN untuk akun Google/Facebook

Akun yang dibuat melalui Google/Facebook wajib melengkapi password Meow Eyes dan PIN keamanan. Setelah login, akun tanpa password diarahkan ke `/setup-password`, kemudian `/setup-pin` jika PIN belum tersedia. Akun sosial lama juga mengikuti alur ini saat belum lengkap. Password/PIN yang sudah ada dipertahankan; login berikutnya langsung melanjutkan ke tujuan semula. Tujuan lokal seperti checkout atau riwayat pesanan disimpan selama proses ini.

Password baru minimal 8 karakter, maksimal 72 byte UTF-8, dan wajib dikonfirmasi. Backend menyimpan hash bcrypt pada kolom `users.password_hash` yang sudah ada. Endpoint `POST /api/auth/password/setup` hanya dapat dipakai oleh sesi aktif akun sosial yang belum mempunyai password; endpoint menolak penimpaan password. Setelah password dan PIN lengkap, customer juga bisa masuk menggunakan email dan password Meow Eyes. Password akun Google/Facebook tidak diminta.

`GET /api/auth/me` menyertakan `has_password` dan tetap dapat digunakan selama proses pengisian. API privat menolak akun sosial tanpa password/PIN; akses untuk memeriksa akun, membuat password, mengatur PIN sesudah password dibuat, dan keluar tetap tersedia. Akun email/password mengikuti alur yang sudah ada. Tidak diperlukan migrasi database baru untuk perubahan ini. Terapkan kode frontend/backend dan restart prosesnya melalui alur deployment biasa; proses server tidak dijalankan otomatis.

Validasi lokal: 500 tes backend dan 260 tes frontend lulus. Pengujian mencakup Google/Facebook dengan maupun tanpa PIN lama, penolakan akses API sebelum akun lengkap, password/konfirmasi yang tidak sesuai, pencegahan penimpaan password, login email dengan password baru, serta pengalihan ke tujuan awal sesudah pembuatan password. Satu pengujian MySQL nyata dilewati dan dua tes symlink Windows tidak dijalankan.

### Label dan panduan pengisian form

Form admin dan customer memakai label yang tetap terlihat setelah nilai diisi.
Pembaruan mencakup produk/varian, konten artikel dan CMS, banner, FAQ, staf,
Lens Index, voucher/hadiah, newsletter, kontak, pencarian/filter, resep, dan
Meowsurement. Kolom harga mencantumkan rupiah, berat mencantumkan gram, dan
tanggal banner menjelaskan penggunaan waktu lokal perangkat. Format khusus
seperti HEX, indeks lensa, SKU otomatis, dan daftar yang dipisahkan titik koma
memiliki petunjuk. Varian produk ditampilkan dalam kelompok bernomor; form
banner dan hadiah dapat digulir agar tombol simpan tetap terjangkau.

Gunakan `frontend/src/components/FormField.jsx` untuk satu input/select/textarea
baru. Berikan `label` yang menjelaskan data, `hint` bila perlu, dan satu kontrol
sebagai anak langsung. Komponen menghubungkan label dengan ID unik dan mengaitkan
petunjuk melalui `aria-describedby`. Label yang sudah ada memakai `htmlFor`/`id`
atau membungkus kontrolnya. Setiap digit PIN mempunyai nama aksesibel dan satu
legend terlihat untuk kelompok PIN. Upload tersembunyi tetap diwakili tombol
upload yang terlihat dan label yang terkait.

Jalankan pemeriksaan sumber form dari folder `frontend`:

```bash
npm run audit:forms
npm test -- --watchAll=false --runInBand
```

Audit memeriksa kontrol native di source aplikasi, termasuk cabang form/modal
yang belum dibuka. Placeholder dan `aria-label` saja tidak dianggap sebagai
pengganti label terlihat. Primitive generik di `components/ui` diperiksa pada
tempat pemakaiannya. Perubahan ini tidak memerlukan migrasi database.

Validasi: audit 369 kontrol pada 144 berkas source tanpa label yang hilang,
266 tes frontend lulus (44 suite), dan build produksi beserta app-shell offline
berhasil. Build masih menampilkan warning dependensi MediaPipe yang sudah ada
(ekspresi dependency dinamis dan source map vendor tidak tersedia).


### Translate halaman customer dengan GTranslate

ConveyThis telah diganti dengan widget JavaScript GTranslate. Tidak ada menu
multilanguage internal, layanan Google Cloud Translation, atau API terjemahan di
backend. Halaman sumber tetap Bahasa Indonesia, dengan pilihan English dan Bahasa
Indonesia melalui tombol Translate yang tetap menempel di kiri tengah layar.
Panel memakai pilihan bahasa milik aplikasi di dalam dock yang sama; tidak ada
widget floating kedua yang menutupi navigasi mobile.

Pada `frontend/.env`, integrasi aktif secara default dan dapat dimatikan:

```dotenv
REACT_APP_GTRANSLATE_ENABLED=true
```

Key `REACT_APP_CONVEYTHIS_API_KEY` tidak digunakan lagi. Pasang frontend terbaru
lalu rebuild frontend statis atau restart development server PM2. Tidak perlu
migrasi database atau mengganti konfigurasi backend. Script eksternal yang dipakai:

- `https://cdn.gtranslate.net/widgets/latest/lib.min.js`

Engine dimuat sekali; kontrol pilihan bahasa baru aktif ketika engine siap.
Pemilihan bahasa memanggil `__GT.translator.translate('id', language)` dan
menangani kegagalan/pengembalian `false` di panel. `dropdown.js` tidak digunakan:
loader widget tersebut memperlakukan event `pointerenter`/`focusin` sebagai
callback fungsi, sehingga menghasilkan `callback is not a function` dan overlay
`Script error` pada development server. Perbaikan tidak menonaktifkan overlay
error aplikasi secara global. Script CDN tidak diberi `crossorigin="anonymous"`
karena endpoint tersebut tidak mengirim header CORS.
Panel menampilkan loading/error dan menunggu status selesai dari engine sebelum
menutup setelah pilihan pengguna. Pilihan bahasa/persistensinya dikelola provider;
engine memiliki observer untuk konten yang ditambahkan selama navigasi React.
Jika script diblokir atau layanan menolak permintaan, halaman sumber tetap bisa
dipakai dan panel menawarkan muat ulang halaman. Pemilihan bahasa tidak memanggil
ulang API cart/checkout atau mengubah angka transaksi backend.

SDK tidak dimuat di admin, termasuk variasi kapitalisasi path. Perpindahan antara
customer dan admin memakai dokumen baru agar observer penerjemah tidak mengikuti
DOM admin. Input, textarea, select, elemen `translate="no"`, serta blok yang diberi
`data-translation-private` dikecualikan dengan class `notranslate`. Penanda lama
`data-conveythis-private` tetap dikenali untuk menjaga pengecualian data pribadi,
resep, harga dan kode produk yang sudah ada. Penanda tersebut bukan integrasi
ConveyThis yang masih berjalan. Meowsurement standalone memakai dock yang sama.

Integrasi widget tidak menjamin kuota gratis atau kelayakan penggunaan komersial.
Ikuti ketentuan/paket GTranslate untuk domain toko. GTranslate menyatakan widget
free unlimited untuk penggunaan nonkomersial yang memenuhi syarat; Meow Eyes
adalah toko komersial. Tidak ada akun atau langganan berbayar yang dibuat oleh
perubahan kode ini. Pengujian lokal memeriksa adapter dan kontrol UI; respons
penerjemahan layanan nyata tetap perlu diuji pada domain/paket yang diizinkan.

Rujukan: [generator widget](https://gtranslate.io/website-translator-widget) dan
[ketentuan penggunaan widget dan komersial](https://gtranslate.io/blog/google-translate-website-widget-discontinued).

### Tampilan stok produk — 9 Desember 2026

Menu **Admin > Katalog > Tampilan Produk** (`/admin/product-display`) mengatur
dua pilihan terpisah: **Tampilkan stok di card produk** dan **Tampilkan stok di
detail produk**. Keduanya aktif secara default. Nonaktifkan pilihan yang tidak
ingin ditampilkan, lalu klik **Simpan Pengaturan**. Pelanggan melihat perubahan
setelah memuat ulang halaman. Informasi Terjual tetap ditampilkan.

Stok pada card adalah jumlah stok tersedia seluruh varian aktif, dikurangi
stok yang sedang dipesan (`stock - reserved`). Stok pada detail mengikuti varian
yang dipilih. Pengaturan card berlaku pada beranda, katalog, Flash Sale, dan
produk terkait. Menyembunyikan stok hanya mengubah label pada halaman pelanggan;
validasi stok, batas jumlah pembelian, dan inventory admin tetap berfungsi.

API `GET/PUT /api/admin/product-display` memerlukan izin `setting.view` dan
`setting.update` masing-masing. Penyimpanan memakai versi untuk mencegah perubahan
admin lain tertimpa. Nilai disimpan pada tabel `settings`, key
`storefront.product_display`. Respons produk menyediakan `available_stock` dan
`stock_display.cards/detail`, sehingga tidak memerlukan request konfigurasi
tambahan untuk setiap card. Deploy backend dan frontend terbaru; **tidak perlu
migrasi database** untuk perubahan ini.

### Status varian produk pada katalog

Form tambah/edit produk menampilkan jumlah varian total dan aktif. Setiap varian
memiliki checkbox **Aktif di katalog**; varian nonaktif ditandai abu-abu dan tidak
ditampilkan pada halaman customer. Centang checkbox lalu simpan untuk mengaktifkan
kembali varian tersebut. Varian baru aktif secara default. Menyimpan perubahan
produk lainnya mempertahankan status varian yang sudah dipilih.

Aktivasi ulang memakai ID/SKU yang sama dan tidak mengubah stok atau reservasi.
Varian aktif dengan stok habis tetap terlihat; pembelian mengikuti stok tersedia.
Foto utama produk disertakan bersama galeri tambahan tanpa duplikasi, sehingga
satu foto utama dan tiga foto tambahan tampil sebagai empat foto di detail produk.
Perubahan ini tidak memerlukan migrasi database.


### Alamat asal pengiriman melalui superadmin

Buka **Admin > Integrasi > Alamat Asal Pengiriman** (`/admin/integrations`).
Hanya akun `super_admin` yang dapat membaca atau menyimpan pengaturan ini;
endpoint juga menolak admin biasa, staf, dan customer.

Isi nama toko/pengirim, telepon, email opsional, pilih provinsi hingga
kelurahan/desa dari master Everpro, dan isi alamat lengkap. Kode pos mengikuti
kelurahan yang dipilih dan divalidasi ulang oleh backend. Latitude dan longitude
opsional harus diisi berpasangan untuk layanan Instant/Sameday.

Sebelum penyimpanan pertama, data pengirim dari env menjadi fallback agar toko
lama tetap beroperasi. Setelah **Simpan alamat asal**, database menjadi sumber
alamat pengirim; `EVERPRO_ORIGIN_*` dan `EVERPRO_SHIPPER_*` di env tidak lagi
menentukan alamat. Kredensial API/token, mode layanan DROP/PICKUP, dan ukuran
paket tetap merupakan konfigurasi integrasi server.

Alamat disimpan sebagai setting privat `shipping.origin`, tanpa tabel/migrasi
baru. Perubahan berlaku untuk permintaan ongkir baru tanpa restart. Penawaran
ongkir dari alamat asal berbeda ditolak saat checkout dan harus dihitung ulang.
Pesanan yang sudah dibuat serta retry booking memakai snapshot alamat asal pada
penawaran pesanannya, sehingga perubahan toko tidak mengubah pengiriman lama.

Deploy backend dan build/deploy frontend untuk memasang fitur ini; restart
backend sekali untuk memuat kode baru. Setelah itu pengeditan alamat melalui
superadmin tidak memerlukan perubahan env atau restart.


### Berat barang dan urutan checkout

Urutan checkout: Produk Pilihan → Lensa & Resep per Item → Alamat Pengiriman
→ Pengiriman (pilihan kurir/layanan) → Metode Pembayaran.
Total berat barang ditampilkan dalam gram dari backend,
termasuk kuantitas, lensa, dan Add On pada item yang dipilih. Berat untuk
permintaan ongkir ditampilkan terpisah bila berbeda karena batas minimum.
Angka berat lama disembunyikan selama perhitungan ulang agar sesuai tarif baru.
Perubahan ini tidak memerlukan migrasi database.

### Peta alamat dan pencarian titik pengantaran

Peta alamat memakai Leaflet 1.9.4 dengan tile OpenStreetMap. Peta dapat digeser
langsung, diperbesar dengan gulir mouse/cubit dua jari/tombol +/−, dan dipilih
dengan ketukan. Pin dapat diseret. Tombol Lihat titik kembali ke koordinat yang
disimpan; perubahan koordinat manual juga memusatkan peta ke titik baru.
Gunakan Lokasi Saya meminta izin lokasi browser; bila tidak tersedia, pencarian
alamat dan pemilihan manual tetap dapat digunakan. Kolom koordinat tersedia di
bagian Isi koordinat secara manual (opsional).

Isi Cari alamat atau nama tempat lalu tekan Cari, atau gunakan alamat yang
sudah diisi sebagai kata pencarian. Pilih salah satu hasil dan sesuaikan pin.
Pencarian hanya mengganti koordinat, tidak mengganti alamat lengkap maupun
provinsi/kota/kecamatan/kelurahan dari data EVERPRO. Pastikan lokasi pin sesuai
alamat pengiriman. Koordinat tetap opsional untuk layanan yang tidak memerlukannya.

Endpoint login `POST /api/shipping/map-search` meneruskan pencarian eksplisit ke
Photon dengan filter Indonesia, maksimal lima hasil. Tidak ada autocomplete atau
pengiriman otomatis alamat/nama/telepon saat formulir dibuka/diketik. Permintaan
provider menggunakan alamat pencarian yang dimasukkan pengguna. HTTP client
server dapat mencatat URL provider pada level INFO; sesuaikan kebijakan logging
produksi bila tidak ingin kata pencarian tersimpan di log.

Backend membatasi permintaan baru satu per detik per proses dan menyimpan cache
terbatas 128 pencarian selama lima menit. Kegagalan provider tidak menghalangi
penggunaan peta/manual. `MAP_GEOCODING_URL` bersifat opsional, default
`https://photon.komoot.io/api/`, tanpa API key. Server demo publik Photon
ditujukan untuk penggunaan wajar dan tidak menjamin ketersediaan. Untuk trafik
besar, gunakan endpoint Photon yang sesuai kapasitas dan ketentuan penyedia;
rate limit per proses bukan kuota global untuk beberapa worker. Tile OSM juga
mengikuti [kebijakan penyedia tile](https://operations.osmfoundation.org/policies/tiles/).
Lihat [dokumentasi Photon](https://github.com/komoot/photon) dan
[Leaflet](https://leafletjs.com/reference-1.9.4.html).

Pemasangan: jalankan `npm ci` di frontend, build/deploy frontend, dan restart
backend untuk memuat endpoint baru. Tidak ada migrasi database atau kredensial
peta baru yang wajib diisi. Pengaturan ini tidak mengubah sumber data wilayah
dan bearer token EVERPRO.

### Popup promo setiap kunjungan halaman beranda

Terdapat dua menu terpisah di Admin → Konten CMS:

- **Management Banner** (`/admin/banners`) untuk slider/posisi banner biasa.
- **Management Banner Popup** (`/admin/popup-banners`) untuk popup promosi.

Daftar memakai tabel dengan thumbnail kecil desktop/mobile. Tambah dan edit
tetap menyediakan upload, galeri, gambar desktop/mobile, URL tujuan, periode
tayang, perangkat, urutan, dan status aktif. Popup dibuat pada halaman khusus
dan tidak tercampur dengan daftar banner biasa. Filter API diterapkan sebelum
batas jumlah baris agar daftar popup/normal tidak saling menggeser.

Popup hanya muncul ketika halaman beranda `/` dibuka: kunjungan pertama,
refresh, kembali dari halaman lain, atau navigasi beranda yang membuat entry
history baru. Setelah ditutup, popup tidak terbuka berulang pada kunjungan
beranda yang sama. Tidak ada penanda sessionStorage; penanda lama
`meow_promo_popup_seen_v1` diabaikan tanpa perlu menghapus storage akun.

Gambar dimuat sebelum popup dibuka. Gambar mobile digunakan sampai lebar 767 px
dan fallback ke desktop bila kosong/gagal dimuat. Jika ada beberapa popup aktif,
urutan terkecil diprioritaskan, kemudian ID; gambar gagal dilanjutkan ke kandidat
berikutnya. API gagal tidak menghambat beranda. Popup dapat ditutup dengan X,
Escape, atau area luar. Klik banner membuka URL tujuan yang diatur admin.

Halaman selain beranda tidak meminta atau menampilkan popup. Status aktif,
periode, dan perangkat tetap difilter backend. Data banner/tabel tetap sama;
API admin GET `/api/admin/banners-v2` menerima `position=popup` atau
`exclude_position=popup`. Tidak ada migrasi database.

### CRUD Kategori Pilihan Beranda dan gambar latar card

Buka **Admin → Konten CMS → Kategori Pilihan Beranda**
(`/admin/home-categories`). Menu ini mengelola card pada bagian Kategori Pilihan
di beranda. Empat card awal mengikuti konfigurasi lama: Frame, Lensa, Paket
Hemat, dan Series. Semua dapat diedit atau dihapus melalui halaman ini.

- **Tambah Card**: isi judul, keterangan singkat bila perlu, dan tautan tujuan.
  Tautan dapat berupa path internal seperti `/shop-now?product_type=frame`,
  `/category/nama-kategori`, atau URL HTTP/HTTPS eksternal. Pastikan tautan
  kategori/brand sesuai data katalog toko. URL eksternal dibuka di tab baru.
- **Gambar latar**: unggah dari komputer atau pilih dari galeri melalui picker
  gambar yang sudah digunakan di admin. Gambar bersifat opsional dan mengisi
  card dengan `object-fit: cover`, sehingga tepinya dapat terpotong mengikuti
  ukuran layar. Lapisan gelap membantu keterbacaan judul/keterangan. Bila tidak
  diisi atau gambar gagal dimuat, card menggunakan warna tema dan ikon.
- **Ikon, warna tema, urutan, status**: pilih ikon dan tema, isi urutan 0–9999,
  lalu centang Tampilkan card di beranda. Card aktif ditampilkan menurut urutan
  terkecil, dengan ID sebagai pembanding bila urutannya sama. Maksimal 50 card.
- **Edit/Hapus** tersedia per card. Hapus meminta konfirmasi. Penghapusan card
  hanya menghapus konfigurasi card beranda, bukan master kategori atau produk
  yang dituju. Jika seluruh card dihapus/dinonaktifkan, bagian Kategori Pilihan
  disembunyikan dan card awal tidak dimunculkan ulang.

Pratinjau di form dan daftar admin memakai komponen card yang sama dengan
beranda. Perubahan muncul pada kunjungan/muat ulang beranda berikutnya. Staff
memerlukan permission `setting.view` untuk melihat dan `setting.update` untuk
menambah/mengubah/menghapus. Admin/superadmin memakai aturan akses yang sudah ada.

Data disimpan sebagai koleksi kecil ber-versi pada setting privat
`homepage.category_cards` menggunakan tabel `settings` yang sudah ada. Read
awal menyediakan empat card default; perubahan pertama menyimpan koleksi itu
beserta hasil edit. Snapshot versi dicek saat mutasi untuk mencegah formulir
lama menimpa konfigurasi yang sudah disimpan admin lain. Bila terjadi konflik,
tutup form dan muat ulang sebelum mengedit lagi.

Endpoint admin: `GET/POST /api/admin/home-categories`,
`PUT /api/admin/home-categories/{id}`, dan
`DELETE /api/admin/home-categories/{id}?version=...`. Field publik
`home_categories` pada `GET /api/homepage` hanya berisi card aktif, tanpa versi
setting privat. Judul, panjang teks, ikon, tema, urutan, dan URL divalidasi oleh
backend. Deploy backend terlebih dahulu, restart backend untuk memuat endpoint
baru, kemudian build/deploy frontend. Tidak perlu migrasi database atau
dependency baru.

### Manage Menu pelanggan dan URL Kategori Pilihan

Buka **Admin → Konten CMS → Manage Menu** (`/admin/menus`). Pilih lokasi
**Menu Utama**, **Footer Eksplorasi**, atau **Menu Bawah Mobile**, lalu klik
Tambah Menu. Isi nama, URL tujuan, ikon, urutan, pilihan buka di tab baru, dan
status aktif. Edit dan Hapus tersedia pada tiap baris; penghapusan meminta
konfirmasi. Item dapat dipindahkan ke lokasi lain melalui form edit. Angka urutan
terkecil tampil lebih dahulu pada lokasi yang sama. Maksimal 100 item seluruh
lokasi; menu mobile yang panjang dapat digeser secara horizontal.

Pemilih halaman cepat dapat mengisi URL halaman website atau halaman CMS yang
sudah dipublikasikan. URL juga dapat diketik manual, misalnya `/shop-now`,
`/pages/panduan-belanja`, atau URL lengkap HTTP/HTTPS. URL seperti `javascript:`
dan `//domain` ditolak backend. Meowsurement menggunakan navigasi dokumen penuh
agar aplikasi pengukurannya terbuka dengan benar. URL `/meowsurement/` berlaku
juga ketika dipasang pada card Kategori Pilihan.

Menu lama menjadi data awal yang bisa diedit. Menu aktif dimuat oleh layout
pelanggan untuk tiga lokasi tersebut; menu nonaktif disembunyikan. Semua item
dapat dihapus atau dinonaktifkan untuk menyembunyikan suatu lokasi, tanpa
memunculkan ulang item default. Footer **Bantuan** tetap menampilkan tautan CMS
terbit secara otomatis. Navigasi admin dan aturan aksesnya tetap dikelola oleh
kode aplikasi. Badge jumlah keranjang dan tujuan Masuk pada item Profil mobile
bawaan tetap tersedia.

Frontend memuat satu koleksi melalui `GET /api/menus`, memperbaruinya saat tab
kembali aktif, dan menjaga daftar terakhir jika pembaruan gagal. Bila pemuatan
awal API gagal, navigasi awal menjadi fallback agar website tetap dapat
dinavigasi. Fallback hanya berlaku untuk kegagalan API, bukan respons kosong
yang sengaja dikonfigurasi admin.

API admin: `GET/POST /api/admin/menus`, `PUT /api/admin/menus/{id}`, dan
`DELETE /api/admin/menus/{id}?version=...`. Staff membutuhkan `setting.view`
untuk membaca dan `setting.update` untuk mutasi. Data disimpan pada setting
privat `storefront.menus`. Penyimpanan koleksi versi bersama juga dipakai oleh
Kategori Pilihan agar formulir lama tidak menimpa perubahan admin lain. Konflik
versi meminta admin menutup form dan memuat ulang.

Pada **Kategori Pilihan Beranda**, kolom **URL tujuan card** mengatur tujuan
klik card di beranda. URL dapat diedit pada tambah/edit dan diuji menggunakan
tautan **Uji URL tujuan** di daftar card. Path internal dibuka di website;
URL eksternal dibuka di tab baru. Gambar latar, ikon, dan pengaturan card lain
tetap tersedia.

Deploy backend dan restart untuk memuat endpoint baru, kemudian build/deploy
frontend. Tidak diperlukan migrasi database atau dependency tambahan.

### Banner slider desktop/mobile tanpa crop

Pada **Admin → Banner** (`/admin/banners`), tambah atau edit banner dengan
**Lokasi banner: Hero**. Unggah **Banner desktop (wajib)** dan **Banner versi
mobile (opsional)** melalui picker gambar. Kedua kolom mendukung upload dari
komputer, galeri, atau URL gambar. Pratinjau di bawah kolom menampilkan kedua
versi secara utuh. Pilih **All Device** untuk menggunakan satu banner dengan
dua gambar pada desktop/mobile, kemudian simpan.

Di beranda, elemen `picture` memilih gambar mobile pada layar maksimal 767 px.
Permintaan daftar banner juga menyertakan perangkat berdasarkan lebar layar
saat beranda dimuat, sehingga pengaturan All Device/Desktop/Mobile pada admin
diterapkan oleh API.
Jika gambar mobile kosong, gambar desktop digunakan. Gambar tampil selebar area
banner (`width: 100%`) dengan tinggi mengikuti rasio asli (`height: auto`), tanpa
`object-fit: cover` atau pemaksaan tinggi slider. Banner landscape dan portrait
dapat memiliki tinggi yang berbeda; gunakan rasio konsisten antar-slide pada
masing-masing versi bila ingin pergantian tinggi lebih stabil.

Judul dan tombol tujuan berada di bawah gambar. Tombol navigasi, indikator
slide, dan kontrol autoplay juga berada di luar gambar agar tidak menutupi
materi promo. Hanya slide aktif yang menentukan tinggi slider; slide lain
disembunyikan dari pembaca layar dan fokus keyboard. Banner dengan jenis tautan
None tidak diberi tautan/tombol tujuan. Tampilan awal tanpa banner tetap tersedia.

Field database/API `image_mobile` sudah tersedia; tidak perlu migrasi database
atau perubahan konfigurasi backend. Build/deploy frontend untuk memasang
pembaruan tampilan dan form admin ini.

### Pilihan ikon Lucide dengan pencarian dan pratinjau

Form **Manage Menu** dan **Kategori Pilihan Beranda** memakai pemilih ikon
bersama. Klik **Pilih ikon**, cari nama atau istilah Indonesia seperti kamera,
kacamata, belanja, hati, paket, atau bintang, lalu klik ikon. Nama dan pratinjau
ikon terpilih ditampilkan langsung. Pilihan **Tanpa ikon** tersedia. Koleksi
Lucide 0.516.0 berisi 1.602 ikon, ditampilkan maksimal 48 per halaman agar form
tetap ringan. Pencarian dilakukan lokal tanpa mengirim kueri ke layanan luar.

Ikon lama tetap didukung. Pilihan baru disimpan sebagai `lucide:nama-ikon` dan
divalidasi terhadap daftar nama yang tersedia di backend. SVG/HTML dari input
pengguna tidak diterima. Renderer yang sama digunakan pada menu pelanggan,
preview admin, dan card beranda, sehingga ikon pilihan tampil setelah disimpan.
Koleksi SVG dimuat sebagai chunk lokal saat diperlukan; menu/ikon lama tidak
perlu memuat seluruh koleksi pada kunjungan awal.

Sumber merupakan package `lucide-react` yang sudah terpasang, tanpa dependency
atau API key tambahan. Data/daftar izin yang dihasilkan disimpan pada
`frontend/src/lib/iconCatalog.json` dan
`backend/mysql/data/lucide-icon-names.json`; keduanya harus ikut deploy.
Informasi versi/lisensi Lucide disertakan dalam katalog. Jika versi package
Lucide diperbarui, jalankan `npm run generate:icons` di frontend lalu commit
kedua file hasilnya, tes, dan build kembali.

Deploy backend dan restart untuk memuat daftar izin ikon baru/filter banner,
kemudian build/deploy frontend. Tidak perlu menjalankan migrasi database.
Ekspor tombol translate inline tetap berupa komponen kosong untuk kompatibilitas.
UI bahasa sekarang dikelola oleh tab Translate di kiri tengah layar.

### Tab Translate menempel di kiri tengah

`TranslationDock` menempatkan tab 40 px di kiri tengah viewport. Panel bahasa
berada di sebelah kanannya dan menyesuaikan lebar layar, tanpa menggeser konten.
Saat tertutup, panel disembunyikan secara visual dan dibuat `inert`/`aria-hidden`
agar tidak menangkap sentuhan atau fokus. Panel memiliki scroll sendiri
pada layar pendek. Di VTO mobile, lapisan dock berada di atas canvas kamera;
tombol Bahasa pada toolbar membuka dock yang sama.

Engine GTranslate dimuat sekali. Aplikasi membangun dropdown native `.gt_selector`
di `#meow-gtranslate-widget` pada panel. Posisi kontrol dibuat inline;
tidak ada kontrol floating kedua. Pilihan bahasa diproses engine provider dan
panel menunggu konfirmasi selesai/error sebelum ditutup. Implementasi provider
dan konfigurasi dijelaskan pada bagian **Translate halaman customer dengan GTranslate**.

Header tidak lagi menyediakan bar bahasa kosong. Tidak perlu mengubah setting
backend atau database. Build/deploy frontend untuk menerapkan perubahan.
Pengujian otomatis memeriksa kontrol bahasa, event fokus/hover, dan fixture engine;
uji terjemahan langsung tetap perlu dilakukan pada domain yang diizinkan provider.

### Layanan tinting per item checkout — 27 November 2026

Menu **Admin > Katalog > Manage Tinting** (`/admin/tinting`) menyediakan CRUD
warna tinting: kode unik, nama, HEX warna solid atau atas/tengah/bawah untuk
gradasi, kelompok warna, harga tambahan, status aktif, urutan, dan catatan
referensi internal. Staff mengikuti permission `product.view/create/update/delete`.
Pratinjau memakai kartu warna oval, pencarian kode/nama, dan filter jenis/kelompok.

Data awal diambil dari katalog tinting yang diimpor: 66 entri tersedia di admin,
61 aktif. Lima entri (`400`, `42S`, `CON`, `CONG`, `NOTE`) belum dijual pada
checkout karena belum ada pratinjau HEX atau merupakan layanan khusus/sampel.
Admin dapat melengkapi warna dan meninjau statusnya. Harga awal yang disetujui:
Rp60.000 untuk warna biasa/sunglass dan Rp120.000 untuk therapeutic. Harga
referensi premium Rp90.000 dalam sumber tidak dipakai. Data awal yang disertakan
kode berada di `backend/data/tinting-catalog.json`; jangan mengedit file ini untuk
mengubah harga toko yang sudah dikelola admin. Perubahan admin disimpan dalam
setting privat `catalog.tinting` dengan pemeriksaan versi untuk mencegah dua
admin saling menimpa perubahan. Menghapus semua warna tidak memulihkan default.

Di checkout, bagian **Tinting Lensa (Opsional)** muncul setelah lensa/resep dan
sebelum alamat. Frame, Lensa, dan Paket sebagai Main Product dapat memilih satu
warna per baris produk. Dua produk pada satu baris memakai warna sama dan biaya
dikalikan dua. Produk lain dapat memilih warna berbeda. Tinting dapat dihapus
untuk membeli tanpa layanan ini. Biaya ditampilkan terpisah dari Add On dan
Lens Index; tinting tetap berbayar untuk Paket. Warna solid/gradasi merupakan
ilustrasi layar, bukan hasil uji optik atau jaminan persis warna lensa produksi.

Pemilihan warna langsung disimpan melalui `PATCH /api/cart/{id}/tinting`.
Backend memeriksa pemilik cart, ketersediaan warna, dan harga master; harga dari
customer tidak diterima. Saat penyimpanan berlangsung/gagal, pembayaran ditahan
sampai pilihan dikonfirmasi atau dihapus. Perubahan pilihan maupun harga master
membatalkan quote ongkir lama dan memperbarui subtotal, nilai barang untuk
pengiriman, serta total pembayaran. Tinting adalah layanan, sehingga tidak
menambah berat barang atau membuat reservasi stok tersendiri. Pembelian frame
biasa berikutnya tidak digabung otomatis ke baris yang sudah memiliki tinting.

Cart menyimpan pilihan pada `cart_tintings`; snapshot kode, nama, jenis, HEX,
dan harga per produk pada pesanan disimpan di `order_item_tintings`. Keranjang,
detail pesanan customer, dan detail pesanan admin menampilkan tinting. Mengubah
atau menghapus master tidak mengubah snapshot/total pesanan lama. Warna yang
dinonaktifkan/dihapus tetap terlihat pada keranjang agar dapat diganti/dihapus,
tetapi tidak dapat diteruskan ke checkout sebelum diperbaiki.

**Penerapan:** fitur ini memerlukan migrasi baru `20261127_0017`. Kode backend
mengharuskan revisi ini sebelum startup. Terapkan kode, lalu jalankan dari folder
`backend` menggunakan virtual environment yang sama dengan aplikasi:

```bash
# Linux / server
.venv_backend/bin/python -m alembic upgrade head
pm2 restart meow-backend --update-env
```

```powershell
# Windows PowerShell
.\.venv_backend\Scripts\python.exe -m alembic upgrade head
```

Setelah itu build/deploy frontend (`npm run build` dari folder `frontend`) dan
restart proses frontend bila diperlukan. SQL incremental yang dapat ditinjau:
`backend/sql/017_tinting_services.sql`. Migrasi hanya menambahkan dua tabel;
tidak mengubah produk, stok, poin, alamat, atau pesanan lama. Katalog awal
tersedia tanpa import manual dan pertama kali disimpan ke database saat admin
mengubahnya. Downgrade yang menghapus snapshot finansial sengaja tidak disediakan.
Migrasi tidak dijalankan otomatis pada database aktif saat pengembangan fitur.

Validasi: 360 tes frontend lulus; setelah penyesuaian lebar kartu, 26 tes terkait
checkout/tinting/COD diulang dan lulus. Audit 406 kontrol form di 162 file tidak
menemukan label yang hilang. Suite backend terisolasi: 593 lulus, dua tes lama
tentang symlink dikecualikan karena Windows menolak pembuatan symlink dengan
`WinError 1314`, termasuk setelah dicoba di luar sandbox pada folder uji baru.
Tidak ada tes tinting yang dikecualikan. Tes mencakup hak akses, validasi harga
dan HEX, konflik versi, kepemilikan cart, dua warna pada baris berbeda, jumlah
dua produk, tinting berbayar pada Paket, perubahan harga membatalkan quote lama,
warna nonaktif tetap dapat dihapus, dan snapshot order tetap utuh setelah master
diubah. Edge headless memakai komponen asli dengan API fixture (tanpa login atau
backend) memeriksa tata letak checkout 390/320 piksel dan admin desktop, termasuk
warna gradasi serta tidak adanya pratinjau yang melampaui kartu.

### Konfigurasi lensa di detail produk dan katalog harga kombinasi — 27 November 2026

Pembaruan ini menggantikan posisi input lensa/resep/tinting pada checkout yang
dijelaskan dalam rilis sebelumnya. Form **Lensa & Resep per Item (Opsional)**
dan **Tinting Lensa** sekarang berada tepat di bawah tombol Tambah ke Keranjang /
Beli Sekarang pada halaman detail produk. Pilih **jenis lensa → indeks lensa**,
lalu catatan/foto resep atau resep Profil, serta warna tinting bila diperlukan.
Frame tetap dapat dibeli tanpa lensa, resep, atau tinting. Satu pilihan berlaku
untuk seluruh jumlah produk pada satu baris; biaya mengikuti jumlah tersebut.

Halaman **Admin > Katalog > Produk Lensa & Harga** (`/admin/lens-products`)
mengelola setiap kombinasi secara terpisah. Contoh: Clear 1.61 dan UV420 1.61
memiliki ID serta harga sendiri; Clear 1.67 dapat berbeda dari Clear 1.61.
Clear, UV420, Photochromic, dan UV420 + Photochromic disediakan sebagai jenis
awal. Jenis lain bisa ditambahkan pada Master Kategori > Jenis Lensa, kemudian
dipakai pada halaman harga kombinasi. Indeks diisi dua desimal (misalnya 1.61
atau 1.67); harga jual diisi admin, tidak dibuat otomatis tanpa persetujuan.
Nama tampilan menyertakan jenis dan indeks agar dapat dibaca pada cart/pesanan.

Katalog memakai tabel `lens_indexes` dan `lens_index_types` yang sudah ada.
Harga `additional_price` pada entri kombinasi adalah biaya lensa per produk
yang ditambahkan ke harga Frame. Pada Paket, pilihan tetap difilter mengikuti
Jenis Lensa yang ditetapkan pada produk dan biaya lensa tetap termasuk paket.
Tinting tetap berbayar terpisah. Lens Index lama tidak dihapus atau diberi
harga baru secara otomatis: klasifikasikan entri lama dan periksa harga melalui
halaman baru. Entah tanpa klasifikasi atau memiliki lebih dari satu jenis,
entri lama perlu diperjelas menjadi satu jenis per entri sebelum ditampilkan
pada pemilih kombinasi baru. Edit lensa lama pada keranjang menampilkan
keterangan dan menyediakan penggantian/penghapusan pilihan.

Permission mengikuti `product.view/create/update/delete`. Kombinasi jenis dan
indeks yang sama tidak dibuat dua kali; gunakan Edit untuk mengubah harga atau
mengaktifkan kembali entri. Nonaktifkan mempertahankan ID/riwayat. Perubahan
versi pada editor baru menolak penyimpanan dari form lama. Empat master jenis
awal yang belum ada dibuat saat admin menyimpan kombinasinya; GET tidak membuat
data. Pengelolaan Lens Indexes sudah digabung ke **Produk Lensa & Harga**;
URL `/admin/lens-indexes` mengarah ke `/admin/lens-products`.

Pemilihan pada detail produk masih berupa draft. Foto diunggah privat saat
penambahan produk; kemudian **satu POST /api/cart** menyimpan lensa, resep,
tinting, dan Add On dalam transaksi yang sama. Kegagalan validasi membatalkan
seluruh penambahan. Lensa kombinasi baru tidak ditumpuk lagi dengan pilihan
produk lensa dari picker bundle lama. Rekomendasi/picker bundle lama pada
detail produk digantikan oleh alur jenis → indeks ini; API bundle lama dan
data transaksi lama tetap dipertahankan.

Checkout menampilkan detail Frame/produk, lensa dan harganya, Add On, tinting,
serta resep/foto tiap baris. Tidak ada pemilih lensa, upload foto, editor resep,
atau pemilih tinting di checkout. Tautan **Ubah lensa, resep, atau tinting**
membuka `/products/{slug}?cart_item_id={id}` dengan pilihan yang sudah tersimpan.
**PATCH /api/cart/{id}/configuration** memeriksa pemilik, varian, stok, lensa,
resep, dan tinting lalu memperbarui baris yang sama secara atomik. Add On tetap
tersimpan. Daftar item checkout lain tetap dipertahankan ketika kembali dari
proses edit. Penggantian lensa bundle lama melepas komponen lensa lama agar
biayanya tidak dihitung dua kali. Perubahan pilihan/jenis/indeks/nama/harga
memerlukan quote ongkir baru. Resep yang dibaca pada ringkasan dikecualikan dari
widget penerjemah agar data resep privat tidak ikut diterjemahkan.

Penerapan membutuhkan backend dan build frontend terbaru. **Tidak ada migrasi
database tambahan pada pembaruan ini**; migrasi tinting `20261127_0017` dari
rilis sebelumnya tetap harus sudah terpasang. Jangan reset database atau
mengimpor ulang transaksi. Setelah deploy/restart, buka Produk Lensa & Harga
untuk mengklasifikasikan data lama dan mengisi harga kombinasi yang akan dijual.

Validasi alur baru: 352 tes frontend lulus; 597 tes backend lulus dengan dua tes symlink lama dikecualikan karena izin Windows. Setelah penyesuaian akhir, tes terarah checkout/detail produk, kombinasi harga, tinting, integrasi pembayaran/pengiriman, dan COD juga lulus. Audit 413 kontrol form tidak menemukan label yang hilang. Build produksi berhasil dengan peringatan dependency MediaPipe yang sudah ada. Tidak ada perubahan database aktif atau proses backend/PM2 yang dijalankan otomatis.

### Popup pemilihan tinting pada detail produk

Tombol **Pilih warna tinting / Ganti warna tinting** membuka popup berisi
pencarian, filter jenis/kelompok warna, dan kartu warna beserta harga tambahannya.
Popup menyesuaikan ukuran layar dan dapat digulir, ditutup dengan tombol X atau
Escape, serta menutup otomatis setelah warna dipilih. Ringkasan pilihan tetap
terlihat di detail produk; pilihan baru masuk ke keranjang ketika pelanggan
menekan Tambah ke Keranjang atau Beli Sekarang. Pratinjau warna menggunakan rasio 1:1
dan sudut bulat penuh agar selalu berbentuk lingkaran, termasuk di layar kecil.

Validasi pembaruan popup: 21 tes terkait tinting, detail produk, dan admin lulus;
audit 413 kontrol form tidak menemukan label yang hilang. Build produksi berhasil
dengan peringatan dependency MediaPipe yang sudah ada. Pemeriksaan browser
menggunakan data contoh pada lebar 320, 390, dan 1200 px memastikan 61 pratinjau
warna berbentuk lingkaran, isi popup dapat digulir, dan tidak meluber horizontal.

### Lensa dan resep wajib untuk produk Paket

Pada detail produk bertipe `package`, tombol **Tambah ke Keranjang** dan
**Beli Sekarang** memeriksa pilihan jenis/indeks lensa serta resep sebelum
membuka pilihan Add On atau mengunggah foto. Form Paket diberi keterangan
**Wajib** dan pesan pada bagian yang belum lengkap. Resep dapat diisi melalui
foto, resep dari Profil, atau catatan berisi ukuran resep; catatan kosong atau
hanya spasi tidak memenuhi syarat. Ukuran resep bernilai 0 tetap diterima.
Pemilihan tinting tetap opsional dan harga lensa paket tetap sudah termasuk.

API `POST /api/cart` dan `PATCH /api/cart/{id}/configuration` juga menolak
konfigurasi Paket yang belum lengkap dengan HTTP 422. Penolakan tidak mengubah
item tersimpan. Tombol Beli untuk Paket pada Virtual Try-On membuka detail
produk agar pelanggan dapat melengkapi lensa dan resep. Produk Frame tetap
dapat dibeli tanpa lensa dan tanpa resep.

Pembaruan membutuhkan backend dan build frontend terbaru, tanpa migrasi
database tambahan.

Validasi: 28 tes frontend dan 62 tes backend terkait pembelian, lensa, resep,
tinting, serta Virtual Try-On lulus. Audit 413 kontrol form tidak menemukan
label yang hilang.

### Pertambahan QTY Terjual pada produk

Form **Produk Baru** dan **Edit Produk** memiliki input **Pertambahan QTY
Terjual**, default 0, berupa bilangan bulat tidak negatif. Pratinjau form
menampilkan jumlah dari transaksi dan total yang akan dilihat pelanggan.
Angka tersimpan sebagai nilai tambahan tetap, bukan penambahan setiap kali
form disimpan. Contoh: transaksi 12 + tambahan 100 menampilkan **Terjual 112**.
Admin dapat mengganti tambahan menjadi 35 (total 47), atau 0 (total 12).

Data disimpan pada `products.sold_count_adjustment`. Konfirmasi pembayaran
tetap menambah penghitung transaksi asli satu kali dan tidak mengubah nilai
tambahan admin. Katalog, detail produk, produk terkait, Flash Sale, dan beranda
menggunakan jumlah gabungan; urutan bestseller pelanggan mengikuti total ini.
Duplikasi produk memulai ulang kedua penghitung penjualan dari 0.

**Penerapan:** update kode, lalu dari direktori `backend` jalankan
`.venv_backend/bin/python -m alembic upgrade head` pada server Linux
(Windows: `.venv_backend\Scripts\python.exe -m alembic upgrade head`).
Head baru adalah `20261130_0018`; produk lama mendapatkan tambahan 0.
Setelah migrasi, restart backend dan deploy build frontend terbaru.
Alternatif SQL incremental: `backend/sql/018_product_sold_adjustment.sql`
untuk database yang sudah berada pada `20261127_0017`.

Validasi: 35 tes frontend dan 123 tes backend lulus. Satu tes upload lama
terhalang izin pembuatan symlink Windows (WinError 1314). Audit 414 kontrol
form tidak menemukan label yang hilang. Build produksi berhasil dengan
peringatan dependency MediaPipe yang sudah ada. SQL migrasi diperiksa secara
offline; database aktif belum dimigrasikan otomatis.

### Pengaturan teks footer dan copyright

Menu **Konten CMS → Footer & Copyright** (`/admin/footer`) mengatur nama toko
di footer, deskripsi, judul kolom Bantuan/Eksplorasi, label FAQ/Kontak, dan
copyright. Form menampilkan label, petunjuk pengisian, serta pratinjau sebelum
disimpan. Gunakan `{year}` pada copyright untuk menampilkan tahun otomatis.
Deskripsi dan copyright dapat dikosongkan untuk menyembunyikannya. Teks biasa
dan baris baru didukung; teks ditampilkan tanpa dieksekusi sebagai HTML.

Tautan Eksplorasi tetap diatur melalui **Manage Menu**, dan tautan halaman
Bantuan mengikuti halaman CMS yang dipublikasikan. Pengaturan footer berlaku
pada seluruh halaman pelanggan yang memakai layout utama. Nilai bawaan tetap
digunakan selama belum ada pengaturan tersimpan atau layanan belum bisa dimuat.
Halaman yang sudah terbuka memuat ulang pengaturan ketika tab kembali aktif.

Data tersimpan pada tabel `settings` dengan key `storefront.footer`, tanpa
migrasi tambahan untuk fitur footer. `GET /api/footer` hanya mengeluarkan teks
footer beserta versinya. `GET /api/admin/footer` membutuhkan `setting.view`;
`PUT /api/admin/footer` membutuhkan `setting.update`. Penulisan memakai versi
pengaturan agar perubahan admin lain tidak tertimpa; konflik mempertahankan
draft di form dan meminta admin memuat ulang. Deploy backend dan build frontend
terbaru untuk menampilkan menu serta hasil pengaturannya.

Validasi footer: 14 tes frontend dan 13 tes backend terkait lulus; satu tes
upload lama yang memerlukan izin symlink Windows dikecualikan. Audit 421
kontrol form tidak menemukan label yang hilang. Build produksi berhasil dengan
peringatan dependency MediaPipe yang sudah ada.

### Modal admin tetap terbuka saat area luar diklik

Seluruh modal form dan detail di admin memakai aturan penutupan yang sama:
klik pada area luar modal dan tombol Escape tidak menutup modal atau menghapus
draft. Untuk membatalkan pengisian, gunakan tombol **Batal/Batalkan** yang
tersedia pada modal. Penyimpanan yang berhasil tetap mengikuti alur sebelumnya.
Aturan ini mencakup pemilih gambar serta editor produk, kategori, konten,
banner, promo, inventory, menu, tinting, lensa, pelanggan, dan pesanan.

`AdminModalBackdrop` dan `DialogContent` dari `components/AdminDialog.jsx`
menjadi komponen bersama untuk modal admin. Dialog publik tetap menggunakan
`components/ui/dialog.jsx` dengan perilaku penutupan bawaan. Tidak ada perubahan
database atau migrasi tambahan.

Validasi: 379 tes pada 64 suite frontend lulus. Tes regresi mencakup draft
produk, draft URL gambar, penutupan eksplisit, dan perilaku dialog publik.
Audit label memeriksa 415 kontrol tanpa masalah. Build produksi dan shell
offline berhasil; peringatan dependency MediaPipe yang sudah ada tetap muncul.

### Deskripsi produk di bawah galeri desktop

Pada desktop, deskripsi dan spesifikasi berada di kolom kiri tepat setelah
galeri. Kolom informasi, pembelian, resep, dan tinting menempati sisi kanan
tanpa mendorong deskripsi ke bawah. Urutan mobile tetap galeri, informasi
dan formulir produk, lalu deskripsi dan spesifikasi. Tidak ada perubahan
database. Seluruh 22 tes detail produk yang sudah ada lulus.

### Rincian pesanan admin mengikuti ringkasan checkout

Modal detail pesanan admin menampilkan gambar, SKU, varian, jumlah, harga
satuan, dan rincian biaya setiap produk. Pilihan lensa/indeks, Add On,
tinting, catatan, ukuran resep yang diisi, serta unduhan foto resep tersedia
per item. Lensa yang termasuk harga produk tetap ditampilkan dengan biaya
tambahan nol. Modal tetap terbuka ketika area luar diklik atau Escape ditekan.

Ringkasan memisahkan harga produk, tambahan lensa, Add On, tinting, subtotal,
voucher beserta kode, jumlah/nilai poin, reward roulette, ongkir, dan total.
Alamat lengkap, metode/status pembayaran, waktu pembayaran, berat ongkir,
estimasi layanan saat checkout, resi, dan status pengiriman melengkapi rincian.
Desktop memakai dua kolom; mobile menumpuk seluruh bagian dalam satu kolom.

Harga berasal dari komponen pesanan yang tersimpan, bukan master harga terbaru.
Jika pesanan lama tidak mempunyai rincian komponen yang lengkap, total asli
tetap ditampilkan tanpa mengarang pembagian harga. Berat dan estimasi berasal
dari penawaran ongkir yang dipilih, termasuk setelah penawaran kedaluwarsa;
payload mentah penyedia tidak dikirim ke frontend. Tidak ada migrasi database.

Validasi: 25 tes frontend dan 77 tes backend terkait lulus, termasuk pemisahan
harga lensa tanpa hitung ganda, lensa paket gratis, resep privat, pesanan lama,
snapshot penawaran ongkir, serta aksi pembayaran/pengiriman. Audit label
memeriksa 415 kontrol tanpa masalah. Build produksi dan shell offline berhasil
dengan peringatan dependency MediaPipe yang sudah ada. Terapkan frontend dan
backend terbaru pada server; tidak perlu menjalankan migrasi untuk perubahan ini.

### Konfirmasi pengiriman COD dan tombol Tutup

Bagian Pengiriman di detail pesanan admin menampilkan pemberitahuan langsung
selama pemrosesan, setelah berhasil, ketika resi menunggu penerbitan, atau
ketika hasil belum dapat dikonfirmasi. Nomor resi dari respons pembuatan
langsung disimpan dan ditampilkan, walaupun pembacaan pelacakan gagal.
Tombol penutup modal di bagian atas dan bawah bernama **Tutup**; tombol
**Batalkan pesanan** tetap merupakan aksi pembatalan pesanan yang berbeda.

Tombol Siapkan/Pesan pengiriman dikunci sejak permintaan dikirim, termasuk
ketika respons terputus atau resi belum diterbitkan. Riwayat permintaan di
server mempertahankan penguncian setelah modal/halaman dibuka ulang.
Gunakan **Perbarui resi & pelacakan** untuk memeriksa permintaan yang sama.
Penolakan autentikasi yang sudah dipastikan tidak dianggap pengiriman berhasil;
validasi form yang ditolak tetap dapat dikoreksi. Referensi transaksi tetap
memakai referensi asli, mengikuti pengamanan pemesanan backend yang sudah ada.

Validasi: 19 tes frontend dan 45 tes backend terkait lulus, termasuk klik cepat
berulang, respons tanpa objek order, respons/daftar pesanan yang terlambat,
resi tertunda, pemulihan timeout, serta penerimaan resi langsung dari booking.
Audit label memeriksa 415 kontrol tanpa masalah. Build produksi dan shell
offline berhasil dengan peringatan dependency MediaPipe yang sudah ada.
Terapkan frontend dan backend terbaru; tidak ada migrasi database.

### Varian produk tanpa ukuran

Form tambah/edit produk tidak lagi menampilkan **Ukuran varian** dan tidak
mengisi nilai bawaan M. Varian tetap memiliki warna, kode HEX, SKU, stok, dan
status aktif. Detail produk, keranjang, pilihan Add On, Virtual Try-On, serta
editor spesifikasi frame hanya menampilkan identitas varian yang digunakan.

API produk tidak mengeluarkan atribut ukuran pada data varian. Penyimpanan
produk mengosongkan ukuran lama dan mengabaikan ukuran yang dikirim klien lama.
Duplikasi, impor JSON, dan impor Excel tidak mengembalikan data ukuran. Kolom
`variant_size` dihapus dari template Excel; file lama yang masih memiliki kolom
itu tetap dapat diproses dan nilainya diabaikan. Label pada transaksi baru dan
laporan inventory tidak lagi menyertakan ukuran varian.

Untuk menghapus nilai ukuran yang sudah tersimpan, dari direktori `backend`
jalankan pada server setelah deploy:

```bash
.venv_backend/bin/python -m scripts.clear_variant_sizes
.venv_backend/bin/python -m scripts.clear_variant_sizes --apply
```

Perintah pertama menampilkan jumlah varian yang masih memiliki ukuran.
`--apply` mengosongkan ukuran seluruh varian, termasuk varian nonaktif, dalam
satu transaksi. ID, SKU, warna, stok, reservasi, serta snapshot dan nilai order
tetap dipertahankan. Pengulangan perintah tidak mengubah varian yang sudah
kosong. Kolom nullable lama dipertahankan untuk kompatibilitas skema, tanpa
migrasi atau revisi Alembic tambahan.

Validasi: 46 tes frontend dan 74 tes backend terkait lulus. Satu tes symlink
lama terhalang izin Windows; satu tes upload dengan kebutuhan izin serupa
dikecualikan. Audit 415 kontrol form tidak menemukan label yang hilang.
Tiga tes tambahan pembersihan teks juga lulus setelah ukuran dikeluarkan dari
daftar atribut teks varian. Build produksi berhasil dengan peringatan
dependency MediaPipe yang sudah ada. Database server belum dibersihkan
otomatis; gunakan perintah pembersihan di atas sesudah deploy.

### Penggabungan Lens Indexes ke Produk Lensa & Harga

Sidebar admin hanya menampilkan **Produk Lensa & Harga** pada
`/admin/lens-products`. URL Lens Indexes lama (`/admin/lens-indexes`) otomatis
mengarah ke halaman gabungan; editor lama tidak dimuat lagi.

Halaman ini mengelola jenis lensa, nilai indeks, harga per sepasang lensa,
rentang kekuatan, deskripsi, urutan, dan status aktif dalam satu form.
Data lama tetap terdaftar dengan ID yang sama dan tidak diduplikasi. Rentang,
deskripsi, serta atribut ketebalan lama dipertahankan saat perubahan harga
tidak menyertakan perubahan atribut tersebut. Pengelolaan memakai API
`/api/admin/lens-products` beserta pengaman versi yang sudah ada.

Entri lama tanpa jenis atau dengan beberapa jenis tetap terlihat. Admin
memilih satu jenis secara eksplisit ketika menyimpannya sebagai kombinasi
jenis/indeks/harga; tidak ada pengubahan klasifikasi massal otomatis. API
Lens Index lama dipertahankan untuk kompatibilitas integrasi yang sudah ada.
Tidak diperlukan migrasi database tambahan untuk penggabungan menu ini.

Validasi: 27 tes frontend dan 13 tes backend terkait lensa, navigasi admin,
dan pemilihan lensa produk lulus. Audit 416 kontrol form tidak menemukan label
yang hilang. Build produksi berhasil dengan peringatan dependency MediaPipe
yang sudah ada.

### Penghapusan penyebutan merek pada teks toko

Teks beranda, placeholder pencarian, kartu kategori bawaan, template impor,
dan data contoh menggunakan teks tanpa penyebutan merek yang dihapus.
Nama produk mempertahankan kata-kata lain yang tersisa; tidak dibuat merek
pengganti. Produk contoh yang tidak memiliki merek memakai relasi brand kosong.

Untuk membersihkan konten lama di database, tersedia perintah generik dari
direktori `backend`:

```bash
.venv_backend/bin/python -m scripts.replace_store_text --search "NAMA_MEREK"
.venv_backend/bin/python -m scripts.replace_store_text --search "NAMA_MEREK" --apply
```

Ganti `NAMA_MEREK` dengan teks yang ingin dihapus. Perintah pertama hanya
menampilkan jumlah perubahan; `--apply` menyimpannya dalam satu transaksi.
Pencarian tidak membedakan huruf besar/kecil. Argumen opsional `--replacement`
dapat digunakan jika suatu saat diperlukan teks pengganti; default adalah
penghapusan. Brand yang namanya menjadi kosong dilepas dari produk dan
master brand dihapus. Judul kosong dinonaktifkan pada konten dengan flag aktif,
atau dikembalikan ke draft pada artikel. Pengaturan menu/kartu/footer memakai
versi baru setelah teks berubah agar draft admin lama tidak menimpa hasilnya.

Pembersihan mencakup teks produk, kategori, artikel, CMS, FAQ, banner, kontak,
pesan WhatsApp bawaan, dan pengaturan tampilan toko. ID, slug, SKU, URL, file
gambar, data pribadi pelanggan, serta snapshot dan nilai transaksi pesanan
dipertahankan. Tidak ada migrasi skema tambahan. Database server belum diubah
otomatis; jalankan perintah pada server sesudah kode terbaru tersedia.

Validasi: 20 tes frontend dan 18 tes backend terkait lulus, termasuk preview,
penghapusan master brand kosong, relasi produk, HTML/URL, versi konten,
idempotensi, snapshot pesanan, dan seed contoh. Satu tes upload lama yang
memerlukan symlink Windows dikecualikan. Build produksi berhasil dengan
peringatan dependency MediaPipe yang sudah ada.

### Preview lensa 3D pada checkout

Setiap baris produk yang memiliki pilihan lensa menampilkan tombol **Preview
Hasil Jadi Kacamata Anda** pada checkout. Preview baru dimuat ketika tombol
diklik dan ditampilkan dalam popup modal dengan nama produk yang sesuai.
Tombol silang atau **Tutup** menutup popup. Isi modal dapat digulir pada layar
kecil; bagian judul dan tombol penutup tetap terlihat. Customer dapat menggeser lensa untuk memutar,
memilih tampilan depan/samping/perspektif, melakukan zoom, atau mengaktifkan
putaran otomatis. Preview menunjukkan lebar lensa, tinggi lensa, jarak
antarlensa, tebal bagian tengah, tebal bagian tepi, dan bagian paling tebal
untuk pasangan kanan/kiri. Warna mengikuti tinting yang dipilih. Gambar rangka
dan bentuk kedua lensa dapat mengikuti aset Virtual Try-On pada produk/varian
tersebut. Pembelian frame tanpa lensa tidak menampilkan preview ini.

Nama, kode SKU, merek, deskripsi internal simulator, dan nama internal produk
lensa hanya tersedia pada endpoint/admin yang berizin. Checkout, keranjang,
pilihan lensa produk, dan detail pesanan customer menggunakan label jenis atau
indeks yang umum. Snapshot transaksi tetap tersimpan dan dapat dilihat admin;
perubahan label customer tidak menulis ulang riwayat pesanan.

**Sumber data dan pemetaan admin:**

1. Di **Produk Lensa & Harga**, periksa bagian **Koneksi Master SKU Simulator**.
   Tombol **Perbarui Master SKU** membaca katalog aktif, bukan file backup.
2. Klik **Edit** pada kombinasi jenis/indeks/harga, cari lalu pilih **Master SKU
   simulator (internal)**. Daftar hanya menawarkan SKU aktif dengan indeks
   yang sesuai. Pastikan sendiri perlakuan lensa/serinya sesuai produk jual.
3. Pilih **Single vision — estimasi dari resep angka** untuk lensa single
   vision. Desain progresif, bifokal, dan desain khusus menggunakan pilihan
   model ilustrasi. Jika angka resep tersedia tetapi desain tidak didukung,
   customer tetap melihat angka aslinya dengan penjelasan bahwa ketebalan
   belum dapat dihitung, tanpa mengubah resep menjadi plano.
   Simpan perubahan. Harga tetap berasal dari katalog Meow
   Eyes, bukan harga sumber simulator.
4. Isi dan aktifkan spesifikasi frame pada tombol ukuran di menu **Produk**,
   termasuk untuk produk Paket: lebar A, tinggi B, dan DBL dalam mm. ED tetap
   opsional. Ukuran varian digunakan jika tersedia; selebihnya ukuran produk.

Tidak ada pemetaan otomatis berdasarkan kemiripan nama. Relasi disimpan
privat pada setting `catalog.lens_simulator.links`, dengan ID produk lensa
lokal sebagai kunci serta ID Master SKU dan model preview sebagai nilai.
Penyimpanan memvalidasi SKU/indeks terhadap sumber aktif. Pemetaan mengikuti
transaksi dan pengaman versi katalog yang sudah ada. Tidak diperlukan tabel
baru, migrasi Alembic, atau penyalinan data master simulator ke database toko.

**Resep angka dan ilustrasi plano:**

- Perkiraan dasar memakai SPH kedua mata dan AXIS saat CYL tidak nol. Angka
  resep tidak diubah menjadi 0.00 ketika pemetaan SKU, spesifikasi frame, atau
  data bahan belum tersedia. Customer mendapat keterangan asumsi ukuran dan
  penggunaan model dasar. Profil bahan khusus digunakan ketika SKU single
  vision beserta blank/rentang kekuatannya mendukung ukuran pesanan.
  Kedua mata dihitung terpisah; CYL plus ditransposisi untuk pencocokan rentang
  sumber. Resep dengan ADD selain nol, angka di luar batas model, atau AXIS
  yang belum lengkap tetap menampilkan angka tersimpan, tetapi tidak
  menampilkan perhitungan ketebalan atau contoh plano yang menyesatkan.
- Resep berupa foto/catatan tanpa angka menampilkan **Ilustrasi umum · Tanpa
  minus/plus (0.00)** dengan penjelasan bahwa contoh memakai minus/plus dan
  silinder 0.00, serta ketebalan tersebut bukan hasil resep pesanan.
  Tidak dilakukan OCR atau menebak angka dari foto. Contoh plano hanya dipakai
  ketika angka resep belum ada. Ukuran contoh saat belum tersedia adalah
  A 52, B 38, DBL 18 mm. Jika batas lensa dapat dibaca dari gambar VTO, tinggi
  dan jarak antarlensa mengikuti perbandingan gambar dengan asumsi lebar
  lensa 52 mm. Penggunaan ukuran perkiraan dijelaskan pada preview.
- PD per mata digunakan jika tersedia; PD total dibagi rata, dan pusat lensa
  diasumsikan di tengah bila PD belum ada. Tinggi pusat lensa diasumsikan di
  tengah frame. Tanpa kontur VTO yang terbaca, bentuk memakai kontur kategori
  simulator atau ilustrasi umum.
- Model permukaan sferis/torik diadaptasi dari source simulator yang diberikan.
  Model ini belum diverifikasi terhadap produksi laboratorium. Batas ketebalan
  bawaan 1,50 mm dan kurva bawaan 4 D digunakan apabila profil optik sumber
  tidak menetapkan nilainya; CT/ET blank mentah tidak dianggap sebagai tebal
  lensa jadi. Hasil akhir mengikuti verifikasi resep dan produksi toko.

**Konfigurasi server:**

Isi koneksi sumber terpisah pada `backend/.env.mysql`, menggunakan akun dengan
izin SELECT pada database simulator. Kelima nilai koneksi lokal telah diisi
dari konfigurasi simulator aktif; kredensial tidak dimasukkan ke frontend,
dokumentasi, atau source yang dilacak Git. Konfigurasi server tujuan harus
diisi pada environment server tersebut.

```dotenv
LENS_SIMULATOR_MYSQL_HOST=HOST_DATABASE_SIMULATOR
LENS_SIMULATOR_MYSQL_PORT=3306
LENS_SIMULATOR_MYSQL_DATABASE=NAMA_DATABASE_SIMULATOR
LENS_SIMULATOR_MYSQL_USER=USER_DATABASE_SIMULATOR
LENS_SIMULATOR_MYSQL_PASSWORD="PASSWORD_DATABASE_SIMULATOR"
LENS_SIMULATOR_MYSQL_SSL_MODE=verify_identity
LENS_SIMULATOR_MYSQL_SSL_CA=/path/sertifikat-ca.pem
```

Gunakan sertifikat dan hostname yang sesuai koneksi MySQL server. Environment
production mengikuti aturan TLS MySQL aplikasi yang sudah ada. Path sertifikat
relatif dihitung dari folder `.env.mysql`; variabel proses mengalahkan file,
dan password dibaca literal tanpa interpolasi. Pengaturan timeout MySQL juga
didukung dengan awalan `LENS_SIMULATOR_` yang sama.

Dari folder `backend`, periksa koneksi tanpa menampilkan kredensial/nama
katalog:

```bash
.venv_backend/bin/python -m integrations.check_lens_simulator
```

Pada Windows gunakan `.venv_backend\Scripts\python.exe`. Adapter menggunakan
transaksi baca saja dan cache privat 30 detik, tanpa mengubah database sumber.
Koneksi yang diuji pada pengembangan membaca **114 SKU, 97 produk bahan, 879
blank, dan 7.541 aturan kekuatan** dari database aktif. Jumlah dapat berubah
ketika master simulator diperbarui. Preview bersifat opsional dan dimuat hanya
ketika dibuka, sehingga kegagalannya tidak menghalangi checkout.

Penerapan membutuhkan backend dan build frontend terbaru, lalu restart backend
secara manual setelah konfigurasi tersedia. Tidak ada migrasi database tambahan
untuk fitur ini, dan proses backend pengguna tidak dijalankan ulang otomatis.

Validasi: 411 tes frontend lulus; 66 tes backend terkait katalog lensa, resep,
checkout, snapshot, privasi nama, dan konfigurasi sumber lulus. Build produksi
serta app-shell offline berhasil. Audit 418 kontrol form tidak menemukan label
yang hilang. Browser Edge headless menjalankan checkout hasil build dengan API
contoh dan renderer asli pada desktop 1440 px serta mobile 390 px: kontrol
rotasi/samping, CT/ET, label plano, penyembunyian nama, serta lebar halaman
diperiksa tanpa error JavaScript. Uji browser tersebut tidak melakukan checkout
atau pembayaran ke layanan aktif. Hasil dan gambar berada di
`docs/qa/lens-preview-browser-results.json` dan `docs/qa/lens-preview-*.png`.

Istilah pada preview customer menggunakan bahasa umum, termasuk label yang
digambar pada canvas: CT menjadi tebal bagian tengah, ET menjadi tebal bagian
tepi, A/B menjadi lebar/tinggi lensa, dan DBL menjadi jarak antarlensa. OD/OS
ditampilkan sebagai mata kanan/kiri, sedangkan SPH/CYL/AXIS menjadi minus/plus,
silinder, dan arah silinder. Bagian **Cara membaca preview ini** menjelaskan
arti ukuran dan asumsi posisi mata. Nama parameter internal, rumus, dan nilai
hasil perhitungan tidak berubah.

Validasi perubahan istilah: 13 tes checkout, preview, dan geometri lensa lulus;
build produksi dan app-shell offline berhasil. Tampilan desktop serta mobile
diperiksa ulang dengan renderer asli dan API contoh, tanpa error JavaScript
atau halaman yang melebar. Pengujian tidak mengakses data/pesanan customer.

Validasi popup: 13 tes terkait checkout, preview, dan geometri lulus; build
produksi serta app-shell offline berhasil. Pemeriksaan browser pada desktop
1440 px dan mobile 390 px memastikan preview tidak dimuat sebelum tombol
diklik, isi mobile dapat digulir, tombol **Tutup** tetap terlihat, serta fokus
kembali ke tombol pembuka setelah modal ditutup. Renderer asli menggunakan
API contoh tanpa mengakses pesanan atau pembayaran customer.

**Pembaruan resep dan gambar frame VTO:**

Tautan **Ubah lensa, resep, atau tinting** pada checkout membuka konfigurasi
baris produk. Setelah disimpan dan kembali ke checkout, tombol preview membaca
ulang resep baris tersebut dari server. Respons preview memakai
`Cache-Control: private, no-store`; cache katalog simulator tidak menyimpan
resep customer. Varian juga menjadi bagian pemicu pembaruan preview.
Pemetaan bahan/ukuran yang belum lengkap tidak lagi mengganti resep menjadi
plano. Mode `prescription` dapat memakai `estimation: basic` dengan asumsi yang
dijelaskan; mode `unavailable` menyimpan angka untuk tampilan tanpa menghitung
desain yang tidak didukung.

Backend memilih aset gambar VTO **published** milik varian aktif yang sesuai,
kemudian aset umum produk jika tidak ada yang sesuai. Aset varian lain,
draft/archived, atau file privat tidak dipakai. PNG/WebP transparan yang
terdaftar sebagai upload publik dibaca secara lokal: dua lubang lensanya
ditelusuri menjadi kontur kanan/kiri yang terpisah. Analisis dibatasi 8 MB,
20 megapiksel, dan sisi sampel 640 piksel; hasilnya di-cache berdasarkan path,
waktu perubahan, dan ukuran file. File asli tidak diubah. Tidak ada pengambilan
URL arbitrer oleh server. URL eksternal atau gambar tanpa lubang transparan
dapat ditampilkan sebagai gambar frame, dengan penjelasan bahwa bentuk 3D
masih ilustrasi bila batasnya belum dapat dibaca.

Renderer memakai kontur tiap mata dan menempatkan gambar rangka sebagai tekstur
2D pada pasangan lensa yang berputar bersama. Bentuk dan warna rangka mengikuti
gambar tersebut; kedalaman/kaki rangka tidak direkonstruksi sebagai model 3D.
Pada tampilan tepat dari samping, label canvas yang saling bertumpuk
disembunyikan; ukuran tetap terbaca pada ringkasan di bawah canvas.
Gambar yang disajikan di origin lain perlu mengizinkan CORS agar dapat dipakai
sebagai tekstur canvas. Kegagalan memuat gambar tidak menghapus angka resep.

Checkbox **Tampilkan frame kacamata** pada modal dapat dinonaktifkan untuk
melihat lensa saja. Pilihan ini juga menyembunyikan gambar frame terpisah jika
kontur belum terbaca. Frame dapat ditampilkan kembali tanpa memuat ulang
resep atau mengulang posisi kamera preview. Pilihan berlaku per baris produk
selama halaman checkout masih terbuka, termasuk setelah menutup/membuka modal.
Validasi kontrol ini: 16 tes terkait lulus, audit 419 kontrol form tidak
menemukan label yang hilang, serta build produksi/app-shell offline berhasil.
Browser desktop/mobile memverifikasi gambar frame berhenti digambar saat
checkbox dinonaktifkan dan muncul lagi saat diaktifkan; angka ketebalan tetap
konsisten. Contoh tampilan lensa saja: `docs/qa/lens-preview-lenses-only.png`.

Validasi pembaruan ini: 414 tes frontend dan 41 tes backend terkait lensa,
konfigurasi checkout, VTO, serta keamanan file publik lulus. Build produksi
dan app-shell offline berhasil. Browser dengan API contoh dan gambar frame
publik asli memeriksa desktop/mobile, tekstur frame, serta pembukaan ulang
setelah perubahan resep: ketebalan maksimum contoh berubah dari 4,45 mm
menjadi 6,46 mm. Tidak diperlukan migrasi database, pemetaan otomatis SKU,
atau perubahan snapshot pesanan. Terapkan backend terbaru dan build frontend,
lalu restart backend secara manual untuk memuat perubahan Python.

## Pembaruan katalog, akun, voucher, dan review — 4 Desember 2026

Harga per Jenis Lensa merupakan harga produk **beserta lensa**. Pada Admin →
Produk → Tambah/Edit, checklist Jenis Lensa sekarang disertai harga normal dan
harga diskon masing-masing. Pilihan indeks tidak menambah biaya pada produk
yang memakai harga ini; tinting dan Add On tetap dihitung terpisah. Katalog
menampilkan harga mulai dari pilihan aktif termurah. Harga Flash Sale tetap
diprioritaskan, dihitung dari harga normal pilihan tanpa menumpuk harga diskon.
Produk tanpa relasi harga tetap memakai aturan lama. Tambahkan master bernama
`Frame Only` bila produk juga boleh dibeli tanpa lensa; kode `frame-only`
meniadakan kewajiban indeks dan resep, termasuk untuk produk Paket.

Harga awal pilihan disimpan pada keranjang. Server memeriksa harga dan status
terbaru saat checkout; pesanan menyimpan snapshot normal, diskon, harga dibayar,
dan Jenis Lensa. Perubahan harga sesudah pemesanan tidak mengubah pesanan lama.
Duplikasi produk menyalin konfigurasi harga dengan identitas produk baru.
Keranjang yang belum menentukan Jenis Lensa setelah admin mengaktifkan matriks
harga meminta customer memperbarui pilihannya sebelum checkout.

Pada Admin → Kategori → Jenis Lensa tersedia checkbox **Aktifkan pilihan
tinting**. Master baru memakai nilai nonaktif. Migrasi mempertahankan status
tinting master lama agar konfigurasi yang ada tetap kompatibel. Customer hanya
melihat pemilih tinting pada jenis yang mengaktifkannya; pergantian ke jenis
nonaktif menghapus pilihan tinting. API menolak permintaan langsung yang
melanggar status tersebut. Item lama yang sama sekali belum diklasifikasikan
tetap memakai perilaku tinting sebelumnya.

Login menyediakan **Lupa Password?** menuju `/forgot-password`. Tautan email
membuka `/reset-password#token=...`; token segera dibersihkan dari address bar.
API `/api/auth/forgot-password` selalu memberi respons umum untuk email yang
terdaftar maupun tidak. Pengiriman memakai konfigurasi SMTP dan
`PUBLIC_FRONTEND_URL` yang sama dengan email verifikasi. Token disimpan sebagai
SHA-256, berlaku 60 menit, dibatasi satu penerbitan per menit per akun, dan
hanya dapat dipakai sekali. Reset memerlukan konfirmasi password, minimal
8 karakter dan maksimal 72 byte UTF-8, serta mencabut sesi login sebelumnya.

Checkout mempertahankan input kode manual dan menambahkan jumlah voucher
eligible serta **Pilih Voucher**. Daftar memakai master voucher aktif yang
sama dengan halaman `/vouchers`, dengan pemeriksaan periode, kuota, minimal
belanja, penerima referral/member baru, dan batas per customer. Voucher yang
belum memenuhi syarat diberi alasan. Maksimal satu voucher Diskon, satu
Cashback Poin, dan satu Gratis Ongkir dapat digunakan bersamaan. Voucher sejenis
harus dihapus dahulu sebelum diganti. Flash Sale menonaktifkan promo lainnya.

Admin → Voucher menyediakan jenis voucher dan masa berlaku poin cashback,
termasuk checkbox **Berlaku selamanya**. Cashback voucher dihitung dari nilai
barang setelah diskon/poin/reward, tidak termasuk ongkir. Poin dibulatkan ke
bawah sesuai rate yang disimpan saat checkout dan diterima sekali setelah
pesanan dibayar serta berstatus selesai. Perubahan rate atau voucher sesudah
checkout tidak mengubah snapshot ini. Kuota setiap voucher direservasi dalam
transaksi yang sama; pembatalan/kedaluwarsa melepaskan kuotanya kembali. Promo
gratis ongkir tetap mengikuti batasan COD yang sudah ada. API menerima
`voucher_codes: [...]` dan tetap mendukung `voucher_code` dari klien lama.

Admin → Review → **Tambah Review** menyediakan pencarian produk, nama reviewer,
rating 1–5, komentar, tanggal opsional, foto, dan status publikasi. Review manual
ditandai **Ditambahkan toko**, tidak diberi status pembelian terverifikasi, dan
tidak memerlukan order/customer. Create dan moderasi langsung menghitung ulang
rating serta jumlah review yang dipublikasikan. Validasi pembelian pada review
customer asli tetap berlaku.

### Migrasi dan penerapan

Empat migrasi tambahan berurutan: `20261204_0019` (harga/tinting),
`20261204_0020` (reset password), `20261204_0021` (multi-voucher), dan
`20261204_0022` (asal review). Head backend sekarang `20261204_0022`.
Migrasi tidak menghapus produk, transaksi, atau riwayat lama. Ekspor SQL tersedia
di `backend/sql/019_product_lens_prices.sql` sampai `022_manual_reviews.sql`.

Jalankan dari direktori `backend` pada server menggunakan interpreter venv:

```bash
.venv_backend/bin/python -m alembic upgrade head
.venv_backend/bin/python -m alembic current
```

Di Windows, ganti interpreter dengan `.venv_backend\Scripts\python.exe`.
Setelah migrasi berhasil, restart proses backend dan sajikan build frontend
terbaru. Implementasi ini tidak menjalankan migrasi pada database operasional
dan tidak me-restart backend/PM2 pengguna.

### Checklist pengujian

1. Buka produk lama dan produk dengan beberapa harga Jenis Lensa; ubah pilihan,
   indeks, varian, dan jumlah. Periksa harga katalog, cart, checkout, snapshot
   order, Frame Only, Paket, serta prioritas Flash Sale. Indeks tidak ditagih dua kali.
2. Aktif/nonaktifkan tinting pada master. Periksa form, penghapusan pilihan lama,
   dan penolakan request API langsung untuk jenis yang nonaktif.
3. Minta reset email terdaftar/tidak terdaftar, kirim ulang sebelum satu menit,
   coba token kedaluwarsa/dipakai ulang, konfirmasi tidak cocok, dan login sesi
   lama setelah reset. Pengujian otomatis SMTP memakai mock; uji pengiriman
   SMTP aktual pada konfigurasi server penerapan.
4. Buka pemilih voucher pada desktop/mobile, minimal belanja belum cukup,
   kuota habis, batas akun, dan audience khusus. Terapkan kode manual yang sama
   dengan pilihan modal; jumlah eligible dan alasan harus konsisten.
5. Gabungkan tiga jenis voucher; tolak dua voucher sejenis. Periksa diskon,
   ongkir, grand total, kuota saat request ulang/pembatalan/kedaluwarsa, dan
   pemberian cashback sekali dengan rate snapshot setelah pesanan selesai.
6. Buat review admin dengan/tanpa foto dan tanggal, ubah status, cek agregat
   rating dan label asal. Customer biasa tidak boleh mengakses create admin
   atau membuat review pembelian tanpa pesanan yang memenuhi syarat.

Validasi: 419 tes frontend lulus. Pengujian seluruh backend menghasilkan 637
tes lulus; setelah penyesuaian terakhir, 43 tes terkait harga, checkout,
migrasi, dan preview lensa serta tes tambahan ekspor migrasi lulus. Build
produksi dan app-shell offline berhasil. Audit 434 kontrol di 180 file tidak
menemukan label yang hilang. Pemeriksaan browser desktop/mobile pada build
produksi memakai API contoh terisolasi, tanpa membuat pesanan/pembayaran nyata,
dan tidak menemukan exception JavaScript.

Satu tes integrasi MySQL memerlukan database `test_meow_*` khusus dan tidak
dijalankan. Dua tes keamanan symlink tidak dapat selesai karena Windows
menolak hak pembuatan symlink (`WinError 1314`), termasuk setelah percobaan di
luar sandbox. Pengujian fitur menggunakan database SQLite terisolasi; DDL
MySQL diverifikasi melalui ekspor Alembic dan pemeriksaan struktur/guard.

## Peringatan kompilasi frontend — 4 Desember 2026

`Compiled with warnings` dan `webpack compiled with 2 warnings` menunjukkan
kompilasi selesai. Pesan `Critical dependency` dan source map MediaPipe yang
tidak ditemukan berasal dari bundle Virtual Try-On. Konfigurasi CRACO sekarang
mengecualikan bundle SDK tersebut dari source-map-loader dan menonaktifkan
peringatan import URL dinamis hanya pada bundle itu. Source map dan warning
modul aplikasi lainnya tetap berlaku.

Peringatan `DEP_WEBPACK_COMPILATION_ASSETS` berasal dari plugin visual editor
Emergent yang menulis asset pada hook lama. Editor sekarang nonaktif pada
`npm start`/PM2 biasa dan dapat diaktifkan untuk pengembangan dengan
`ENABLE_VISUAL_EDITS=true` di `frontend/.env`. Saat editor diaktifkan, plugin
versi tersebut masih dapat mengeluarkan peringatan API Webpack lamanya.

Setelah memperbarui kode server, jalankan dari root proyek:

```bash
pm2 restart ecosystem.config.js --only meow-frontend --update-env
pm2 logs meow-frontend --lines 30 --nostream
```

Perubahan ini tidak memerlukan migrasi database atau restart backend.

Validasi: build produksi menghasilkan `Compiled successfully`; 16 tes deteksi
wajah, tracking, dan halaman Virtual Try-On lulus. Uji Webpack dengan bundle
MediaPipe asli serta fixture source map yang hilang menghasilkan nol warning
SDK, sementara dua warning pada fixture aplikasi tetap dilaporkan.

<a id="lens-type-simulator"></a>

## Penyederhanaan Jenis Lensa dan pemetaan simulator — 4 Desember 2026

Di detail produk, **Pilih Jenis Lensa** sekarang berupa pilihan tombol seperti
varian, tepat di bawah **Pilih Varian** dan sebelum jumlah produk. Form di bawah
tombol beli hanya berisi resep profil, catatan, dan foto resep; pilihan indeks
lensa sudah dihapus. Tinting tetap mengikuti izin pada Jenis Lensa yang dipilih.
Harga per Jenis Lensa pada produk sudah mencakup produk dan lensa, tanpa biaya
indeks tambahan. Paket tetap memerlukan Jenis Lensa dan resep, kecuali pilihan
Frame Only. Frame tanpa konfigurasi harga wajib masih dapat dibeli sendiri.

Menu admin **Produk Lensa & Harga** dan **Lens Indexes** dihentikan. Kedua URL
lama diarahkan ke **Kategori**. API master lama mengembalikan HTTP 410 dengan
petunjuk memperbarui halaman, sehingga klien lama tidak membuat konfigurasi
yang sudah dihentikan.

Pemetaan preview 3D berada di **Admin → Kategori → Jenis Lensa → Edit**:

1. Klik **Muat Master SKU Simulator** untuk membaca katalog database simulator
   yang sudah dikonfigurasi. Pencarian memakai kode atau nama SKU.
2. Pilih **Master SKU simulator**, lalu **Indeks bahan untuk preview** yang
   tersedia pada SKU tersebut. Indeks ini hanya parameter perhitungan preview,
   bukan pilihan tambahan atau biaya pada halaman pelanggan.
3. Pilih desain perhitungan. Single Vision memakai angka resep yang tersimpan;
   desain khusus tetap mengikuti keterbatasan ilustrasi simulator.
4. Simpan. Pemetaan berlaku untuk seluruh produk yang memakai Jenis Lensa ini.

SKU dan nama bahan simulator hanya tersedia di admin. Respons pelanggan tetap
berisi data numerik preview, tanpa nama merek atau nama lensa sumber simulator.
Jika pemetaan belum tersedia, preview memberi keterangan bahwa bahan masih
ilustrasi umum. Resep angka tetap dipakai bila lengkap; foto/catatan saja memakai
contoh 0.00 / plano dengan label yang jelas. Kegagalan memuat katalog tidak
menghapus pemetaan yang sudah disimpan.

### Migrasi dan penerapan

Head terbaru adalah **`20261204_0023`**. Jalankan dari direktori `backend` sebelum
menjalankan versi backend baru:

```bash
.venv_backend/bin/python -m alembic upgrade head
.venv_backend/bin/python -m alembic current
```

Di Windows gunakan `.venv_backend\Scripts\python.exe`. Setelah migrasi berhasil,
restart backend dan sajikan build frontend terbaru. Perubahan kode ini belum
menjalankan migrasi pada database operasional maupun me-restart PM2.

Migrasi memindahkan pemetaan SKU/index lama ke Jenis Lensa jika hasilnya tunggal
dan tidak menimpa pemetaan baru yang sudah dipilih admin. Jika satu Jenis Lensa
memiliki beberapa pemetaan lama yang berbeda, admin harus memilih pemetaan
yang sesuai melalui form di atas. Sistem tidak menebak bahan lensa.

Relasi master lensa lama dilepas dari keranjang. Keranjang yang kehilangan
pilihan wajib ditandai untuk diperbarui sebelum checkout; resepnya dipertahankan.
Data master lama diarsipkan dan dinonaktifkan untuk pembelian baru. Tabel serta
referensi/snapshot pesanan lama dipertahankan agar riwayat transaksi tidak rusak.
Harga, stok, ongkir, dan preview pembelian baru tidak mengambil master lama.

Ekspor DDL tersedia di `backend/sql/023_retire_lens_master.sql`. Gunakan migrasi
Alembic online untuk penerapan: pemindahan pemetaan SKU memerlukan pembacaan
data saat migrasi dan tidak dijalankan oleh ekspor SQL offline tersebut.

Validasi: 416 tes frontend dan 647 tes backend lulus. Build produksi dan app-shell
offline berhasil. Audit label memeriksa 425 kontrol di 181 file tanpa temuan.
Sebelas pemeriksaan browser desktop/mobile pada build produksi memverifikasi
pilihan Jenis Lensa, harga, tinting, preview checkout, dan penyimpanan pemetaan
SKU, tanpa exception JavaScript. API contoh terisolasi digunakan; tidak ada
pesanan, pembayaran, atau perubahan layanan eksternal yang dibuat.

Satu tes integrasi MySQL dilewati karena memerlukan database `test_meow_*`
khusus. Dua tes symlink dikecualikan dari pengulangan suite setelah Windows
menolak hak pembuatannya (`WinError 1314`). Tes fitur memakai SQLite terisolasi;
DDL MySQL diverifikasi melalui ekspor Alembic. Database operasional belum
dimigrasikan atau dipakai untuk pengujian.

## Ubah password dari profil — 4 Desember 2026

Halaman **Profil → Ubah Password** menyediakan password saat ini, password baru,
dan konfirmasi password baru, beserta tombol tampilkan/sembunyikan password dan
tautan Lupa Password. Password baru minimal 8 karakter, maksimal 72 byte UTF-8,
harus cocok dengan konfirmasi, dan harus berbeda dari password saat ini.

API `POST /api/auth/password/change` memerlukan sesi aktif dan memverifikasi
password saat ini. Akun Google/Facebook yang sudah menyelesaikan pembuatan
password dan PIN dapat memakai form yang sama. Password disimpan sebagai hash;
PIN, provider login, dan data profil tidak diubah. Password saat ini yang salah
menghasilkan HTTP 400 agar pengguna dapat memperbaikinya tanpa keluar akun.

Perubahan password, pembatalan tautan reset lama, dan pencabutan sesi lain
dilakukan dalam satu transaksi. Sesi yang mengirim perubahan tetap aktif;
sesi akun tersebut di perangkat lain harus login kembali. Session diperiksa
ulang setelah akun dikunci agar permintaan dengan sesi yang sudah dicabut tidak
dapat mengganti password berdasarkan autentikasi lama.

Tidak ada migrasi database tambahan. Untuk penerapan, perbarui backend,
restart proses backend, dan sajikan build frontend terbaru. Pengujian memakai
database terisolasi: 31 tes backend terkait autentikasi/reset password serta
425 tes frontend lulus. Build produksi dan app-shell offline berhasil; audit
426 kontrol form di 182 file tidak menemukan label yang hilang.

## Tinting sebagai identifikasi warna — 4 Desember 2026

Tinting sekarang hanya mengidentifikasi warna lensa yang dipilih. **Manage
Tinting** mengatur kode, nama, warna HEX, solid/gradasi, kelompok, urutan, dan
status aktif. Kolom harga, harga pada kartu warna, serta keterangan biaya
tinting sudah dihapus. Harga produk/Jenis Lensa dan Add On mengikuti aturan
masing-masing; pilihan tinting tidak menambah harga per unit, subtotal, total,
atau dasar perhitungan voucher/poin.

Warna tinting tetap disimpan terpisah per baris keranjang dan disalin ke
pesanan. Detail produk, keranjang, checkout, riwayat pesanan, detail admin,
dan preview lensa tetap menampilkan atau memakai identitas/warna tinting.
Ringkasan harga tidak lagi memiliki baris biaya tinting, termasuk Rp 0.

Katalog awal tidak memiliki `additional_price`. Pembacaan master dan snapshot
lama membuang properti harga dari respons; CRUD admin juga membersihkan
properti tersebut pada data master yang disimpan. Keranjang lama dihitung
ulang tanpa biaya tinting walaupun master/snapshot lamanya masih menyimpan
angka harga. Request CRUD yang mencoba mengirim harga ditolak sebagai field
yang tidak didukung. Pilihan warna yang dihapus/nonaktif tetap dapat dikenali
dan dihapus dari keranjang, dengan validasi ketersediaan saat checkout.

Transaksi yang sudah dibuat mempertahankan total dan data audit tersimpan.
Harga tinting tidak ditampilkan pada detailnya. Jika rincian komponen pesanan
lama tidak cocok dengan subtotal tersimpan, admin menampilkan nilai transaksi
asli tanpa membuat rincian harga pengganti.

Tidak diperlukan migrasi database tambahan. Terapkan backend dan build
frontend terbaru, restart backend, lalu muat ulang halaman. Tarif ongkir lama
yang snapshot-nya berubah perlu dihitung ulang melalui checkout.

Validasi: 427 tes frontend dan 96 tes backend terkait tinting, perhitungan
checkout, integrasi ongkir/pembayaran, snapshot pesanan, dan preview lensa
lulus. Audit 425 kontrol form di 182 file tidak menemukan label yang hilang.
Build produksi dan app-shell offline berhasil. Delapan pemeriksaan browser
desktop/mobile memastikan pilihan warna, detail checkout, dan form admin tanpa
harga, termasuk saat respons contoh masih memuat properti harga lama; tidak
ada exception JavaScript atau halaman mobile yang melebar secara horizontal.
Pengujian backend memakai database terisolasi dan adaptor layanan contoh;
tidak ada transaksi atau konfigurasi layanan operasional yang diubah.

## Semua harga produk berdasarkan Jenis Lensa — 4 Desember 2026

Form tambah/edit produk hanya menyediakan harga normal dan diskon pada
**Harga Produk per Jenis Lensa**. Input harga produk mandiri dan harga diskon
mandiri dihapus. Produk aktif wajib memiliki minimal satu harga dengan master
Jenis Lensa aktif; produk nonaktif dapat disimpan sebagai draft. Harga baru
harus diisi secara eksplisit, tanpa mengambil nilai lama secara otomatis.

API create/update menolak `price`, `discount_price`, dan `flash_sale_price`
di level produk, serta harga override varian warna. Nilai harga yang tampil
pada respons katalog merupakan hasil dari relasi `product_lens_types`.
Katalog, filter harga, wishlist, Add On, keranjang, dan checkout tidak memakai
harga mandiri sebagai cadangan. Produk tanpa harga yang tersedia tidak dapat
dibeli. Frame tanpa lensa menggunakan pilihan **Frame Only / Tanpa Lensa**.
Untuk Add On, harga berasal dari pilihan Jenis Lensa aktif termurah; tidak
ada harga varian warna yang menggantikannya.

Flash Sale kategori tetap menerapkan persentase/potongan pada harga normal
masing-masing Jenis Lensa, tanpa menumpuk diskon biasa. Promo harga manual
menggunakan harga normal Jenis Lensa termurah sebagai acuan proporsinya.
Harga akhir dan Jenis Lensa disalin ke snapshot pesanan saat checkout.

Migrasi **`20261204_0024`** memindahkan harga produk lama yang belum memiliki
relasi harga ke seluruh Jenis Lensa yang sudah ditandai. Jika belum ada tag
Jenis Lensa, migrasi memakai **Frame Only / Tanpa Lensa**. Relasi harga yang
sudah dikonfigurasi dipertahankan. Nilai mandiri lama dikosongkan, termasuk
override varian; kolom kompatibilitas dipertahankan dengan nilai 0/NULL dan
guard MySQL mencegah pengisian ulang. Riwayat harga dan total transaksi lama
tidak ditulis ulang. Keranjang tanpa pilihan harga yang cocok perlu diperbarui.

Jalankan dari folder `backend` pada server, sebelum restart backend baru:

```bash
.venv_backend/bin/python -m alembic upgrade head
.venv_backend/bin/python -m alembic current
```

Pada Windows gunakan `.venv_backend\Scripts\python.exe`. Ekspor SQL tersedia
di `backend/sql/024_lens_owned_prices.sql`. Migrasi database operasional belum
dijalankan dalam pembaruan kode ini. Setelah migrasi, gunakan build frontend
terbaru dan restart backend.

Import Excel menghubungkan harga ke kolom `lens_type` (ID/kode/nama master);
tanpa kolom ini digunakan Frame Only. Harga berbeda per warna ditolak.
Relasi harga lain pada produk yang diperbarui melalui import dipertahankan.

Validasi: pengujian khusus migrasi, API harga, katalog, Flash Sale, keranjang,
Add On, snapshot pesanan, ekspor SQL, lifecycle, dan kontrak route lulus (31
tes backend). Build produksi dan app-shell offline berhasil. Audit 423
kontrol form di 182 file tidak menemukan label yang hilang. Database pengujian
SQLite terisolasi; migrasi belum dijalankan terhadap MySQL operasional.

### Aset frame resolusi besar pada preview lensa

Pembaca bentuk lensa tidak lagi menolak gambar berdasarkan batas 20 megapiksel.
PNG/WebP beresolusi besar diproses dalam worker terpisah dan diperkecil sementara
ke sisi maksimum 640 piksel untuk analisis batas lensa. Gambar sumber tidak
ditulis ulang. Pengaturan batas piksel Pillow dinonaktifkan hanya di worker;
proses API dan pemakai gambar lain tidak ikut berubah.

Pembacaan tetap terbatas pada aset publik yang terdaftar, file maksimum 8 MB,
dua decoder bersamaan per proses API, dan waktu eksekusi worker 20 detik.
Worker Linux membatasi ruang alamat proses hingga 1 GB (atau batas sistem yang
lebih rendah). File rusak atau proses yang tidak selesai tetap menghasilkan
ilustrasi cadangan. Tidak ada cutoff megapiksel aplikasi, tetapi kapasitas
decoder, RAM, format file, dan waktu pemrosesan tetap menentukan keberhasilan.
Hasil analisis dicache mengikuti path, waktu modifikasi, dan ukuran file;
kegagalan decoder sementara tidak disimpan ke cache.

Validasi manual menggunakan aset WebP 5113 × 5113 dari customer: pembaca normal
berhasil mendeteksi kedua lensa tanpa mengubah resolusi sumber. Pasang backend
terbaru beserta `mysql/lens_frame_worker.py`, kemudian restart backend untuk
menggunakan perubahan. Tidak memerlukan migrasi database atau upload ulang.

### Posisi tombol tinting pada detail produk

Tombol **Pilih Tinting / Warna** tampil tepat di bawah Tambah ke Keranjang dan
Beli Sekarang, sebelum form resep. Bagian tinting lama di bawah resep dihapus.
Tombol hanya tampil ketika Jenis Lensa terpilih aktif, mengaktifkan pilihan
tinting, dan bukan Frame Only. Popup warna tetap digunakan; warna terpilih
ditampilkan di bawah tombol dengan opsi Hapus. Beralih ke Jenis Lensa yang
tidak mendukung tinting membersihkan pilihan warna. Perubahan posisi ini tidak
memerlukan migrasi database tambahan. Pengujian detail produk dan pemilih
tinting mencakup 28 tes yang lulus.
