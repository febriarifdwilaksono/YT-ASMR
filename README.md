# AuraFlow Studio

Studio otomatis untuk channel YouTube ASMR / ambience. Dari satu konsep, AuraFlow membuat:

- **Naskah lengkap:** judul, scene, sound design dan SEO, ditulis oleh AI Director (Claude).
- **Visual:** gambar dan klip image-to-video lewat kie.ai, atau aset upload kamu sendiri.
- **Suara:** bed dan trigger dengan gaya field recording.
- **Video panjang:** 1 sampai 9 jam, plus Short, thumbnail dan watermark channel.
- **Upload:** langsung ke YouTube sebagai draft privat.

Panduan ini untuk instalasi di **komputer sendiri** (Windows, macOS, atau Linux). Untuk server online dengan domain dan HTTPS, lihat [DEPLOY.md](DEPLOY.md).

---

## 1. Alat yang perlu diinstal

| Alat | Versi | Untuk apa | Download |
|---|---|---|---|
| **Node.js** | 20 LTS atau lebih baru (teruji di 26) | Menjalankan aplikasi | https://nodejs.org |
| **Git** | terbaru | Mengambil kode dari GitHub | https://git-scm.com |
| **FFmpeg** (berisi `ffmpeg` dan `ffprobe`) | 6 atau lebih baru (teruji di 9) | Render video dan audio | Windows: https://www.gyan.dev/ffmpeg/builds/ (pilih *full build*) · macOS: `brew install ffmpeg` · Linux: `sudo apt install ffmpeg` |

### Opsional

| Alat | Untuk apa |
|---|---|
| Driver GPU terbaru (NVIDIA, AMD atau Intel) | Render jauh lebih cepat lewat encoder hardware (`h264_nvenc`, `h264_amf`, `h264_qsv`). Tanpa GPU tetap jalan dengan `libx264`, hanya lebih lambat. |
| PostgreSQL 16 | Hanya untuk banyak pengguna atau banyak server. Instalasi pribadi cukup memakai file `data/db.json`. |

### Akun dan API key

Semua key ini diisi di dalam aplikasi, bukan di file `.env`.

| Layanan | Wajib? | Untuk apa |
|---|---|---|
| **kie.ai** | Wajib (kecuali hanya pakai aset upload sendiri) | Gambar, image-to-video, sound effect dan musik. Satu key untuk semuanya. |
| **Anthropic (Claude)** | Wajib | AI Director: konsep, naskah scene, judul dan deskripsi. |
| **Google Cloud (OAuth client)** | Untuk upload ke YouTube | Membutuhkan YouTube Data API v3 dan YouTube Analytics API. |

### Cek instalasi

Buka terminal baru, lalu jalankan:

```powershell
node -v
```
```powershell
git --version
```
```powershell
ffmpeg -version
```
```powershell
ffprobe -version
```

Semua perintah harus menampilkan versi. Kalau `ffmpeg` tidak dikenali di Windows, berarti foldernya belum masuk PATH:

1. Ekstrak FFmpeg, misalnya ke `C:\ffmpeg`.
2. Tambahkan `C:\ffmpeg\bin` ke **Environment Variables → Path**.
3. Tutup terminal, lalu buka terminal baru.

---

## 2. Instalasi

### 2.1 Ambil kode

```powershell
git clone https://github.com/febriarifdwilaksono/YT-ASMR.git AuraFlow-ASMR
```
```powershell
cd AuraFlow-ASMR
```

### 2.2 Instal dependensi

```powershell
npm ci
```

### 2.3 Buat file `.env`

Salin contoh konfigurasinya:

```powershell
Copy-Item .env.example .env
```

Buat dua secret acak yang **berbeda**, satu untuk `AUTH_SECRET` dan satu untuk `SECRETS_KEY`. Jalankan perintah ini dua kali:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Lalu buka `.env` dan isi minimal ini untuk instalasi di komputer sendiri:

```env
# kosongkan / hapus DATABASE_URL supaya memakai file lokal data/db.json
# DATABASE_URL=

AUTH_SECRET=<hasil acak pertama>
SECRETS_KEY=<hasil acak kedua>
SEED_EMAIL=email-kamu@gmail.com
SEED_PASSWORD=<password kuat, minimal 10 karakter>
APP_URL=http://localhost:3000
MAX_PARALLEL_JOBS=1
```

| Variabel | Arti |
|---|---|
| `AUTH_SECRET` | Mengunci sesi login. |
| `SECRETS_KEY` | Mengenkripsi semua API key dan token YouTube yang tersimpan. |
| `SEED_EMAIL` / `SEED_PASSWORD` | Akun Owner pertama untuk login. |
| `APP_URL` | Alamat aplikasi. `http://localhost:3000` berarti hanya bisa dibuka dari komputer ini. |
| `MAX_PARALLEL_JOBS` | Jumlah video yang dirender bersamaan. Gunakan 1 untuk PC biasa. |

> **Penting:**
> - Simpan salinan `SECRETS_KEY` di tempat aman, misalnya password manager. Kalau hilang, semua API key dan koneksi YouTube harus dimasukkan ulang.
> - Jangan pernah commit `.env` atau folder `data/` ke GitHub. Keduanya sudah ada di `.gitignore`.

### 2.4 Build dan jalankan

```powershell
npm run build
```
```powershell
npm start
```

Tunggu sampai muncul dua baris ini di terminal:

```
[startup] ✓ configuration checks passed
✓ Ready
```

Lalu buka http://localhost:3000 dan login dengan `SEED_EMAIL` / `SEED_PASSWORD`.

Untuk pengembangan (reload otomatis saat kode diubah), jalankan `npm run dev` sebagai pengganti `npm start`.

---

## 3. Pengaturan pertama di aplikasi

### 3.1 API key

Buka **API & Settings → API Keys**, lalu:

1. Isi key **kie.ai**.
2. Isi key **Anthropic**.
3. Matikan **Preview mode** kalau sudah siap render video sungguhan.

### 3.2 Model AI

Di tab **AI Models**, pilih model gambar, video, suara dan thumbnail. Badge di tiap model menunjukkan mana yang termurah dan mana yang direkomendasikan.

### 3.3 YouTube

Siapkan Google Cloud Console dulu:

1. Buat project baru.
2. Aktifkan **YouTube Data API v3** dan **YouTube Analytics API**.
3. Buat **OAuth consent screen**. Mode *Testing* cukup; tambahkan email Google kamu sebagai test user.
4. Buat **OAuth client ID** dengan tipe *Web application*.
5. Isi Authorized redirect URI dengan `http://localhost:3000/api/youtube/callback`.

Lalu di AuraFlow, buka **API & Settings → YouTube Accounts**:

1. Isi Client ID dan Client Secret.
2. Klik **Connect with Google** untuk tiap channel.

### 3.4 Channel

Di **Channels**, buat channel dan atur Treatment-nya: niche, bahasa, dan watermark (logo serta nama channel).

### 3.5 Buat video

Di **Studio**, tulis konsep atau klik **Generate new concept**, atur durasi dan jumlah scene, lalu klik **Launch Full Auto Pipeline**. Progres tampil di Studio dan di daftar video.

---

## 4. Perawatan

| Tugas | Cara |
|---|---|
| Update aplikasi | Saat ada versi baru, bar **Update available** muncul di atas aplikasi. Klik **Update now**: aplikasi mengunduh, build, menunggu sampai tidak ada video yang antre atau dirender, lalu restart sendiri. Kalau gagal, versi lama dijalankan lagi. Cek manual: **API & Settings → API Keys → App version**. Syarat: diinstal dengan `git clone`, dijalankan di `http://localhost`, dan login memakai akun `SEED_EMAIL`. Repo privat: komputer harus pernah login GitHub (jalankan `git pull` sekali). |
| Update manual | `git pull`, `npm ci`, `npm run build`, lalu `npm start`, saat tidak ada video yang antre atau dirender. |
| Ruang disk | **API & Settings → API Keys → Disk space**: hapus video lokal yang sudah ada di YouTube, cache, dan upload yang tidak terpakai. |
| Backup | Salin folder `data/` dan file `.env` ke tempat aman. |
| Tes | `npm test` (vitest) dan `npm run typecheck` (TypeScript). |

---

## 5. Masalah umum

| Gejala | Solusi |
|---|---|
| `ffmpeg is not installed or not on PATH` | Instal FFmpeg, tambahkan ke PATH, lalu buka terminal baru. |
| `ffmpeg lacks the 'gradients' filter` | FFmpeg terlalu lama. Pasang versi 6 atau lebih baru (Windows: *full build* dari gyan.dev). |
| Login gagal terus | Pastikan `APP_URL=http://localhost:3000` dan buka alamat yang sama persis: http://localhost:3000. |
| `kie.ai rejected the API key (401)` | Key salah atau kedaluwarsa. Ganti di API Keys. |
| `kie.ai: not enough credits (402)` | Isi ulang credit di kie.ai. |
| Klip video gagal dengan `Internal Error` | Masalah di sisi kie.ai dan tidak ditagih. Klik **Resume**, atau pilih model video lain di AI Models. |
| `redirect_uri_mismatch` saat Connect with Google | Redirect URI di Google Cloud harus sama persis dengan `APP_URL` + `/api/youtube/callback`. |
| Render lambat | Pilih encoder GPU di Studio dan perbarui driver GPU. |
