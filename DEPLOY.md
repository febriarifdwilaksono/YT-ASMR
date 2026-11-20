# Deploy AuraFlow ke Produksi

Panduan dari VPS kosong sampai AuraFlow online di domain lu dengan HTTPS, database Postgres, backup harian, dan (opsional) penyimpanan video di Cloudflare R2.

Isi stack (`deploy/docker-compose.yml`):

| Service | Fungsi |
|---|---|
| `app` | AuraFlow (web + render worker + ffmpeg 7) |
| `db` | Postgres 16, tidak dibuka ke internet |
| `caddy` | Reverse proxy + HTTPS otomatis (Let's Encrypt) |
| `backup` | `pg_dump` harian ke `deploy/backups/`, simpan 14 hari |

---

## 1. Siapkan server

**Spesifikasi minimum:**
- 4 vCPU, 8 GB RAM, 80 GB SSD, Ubuntu 24.04. Render 4K 2 jam itu berat; mulai dari sini, lalu naikkan atau tambah mesin render (lihat bagian 9).
- Penyedia apa saja bisa: Hetzner, DigitalOcean, Vultr, Contabo, dll.

**Install Docker:**
```bash
curl -fsSL https://get.docker.com | sh
```

**Firewall: buka hanya SSH, 80 dan 443:**
```bash
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
```

## 2. Domain

Di pengelola DNS domain lu, buat record **A** (dan **AAAA** kalau server punya IPv6), misalnya `studio.domainlu.com`, yang mengarah ke IP server. Tunggu sampai `ping studio.domainlu.com` menunjukkan IP server lu.

## 3. Ambil kode & isi konfigurasi

```bash
git clone <repo-auraflow-lu> auraflow && cd auraflow/deploy
cp env.example .env
```

Buat secret acak:
```bash
openssl rand -hex 32
```

Lalu buka `.env` (`nano .env`) dan isi minimal:

| Variabel | Isi |
|---|---|
| `DOMAIN`, `APP_URL` | `studio.domainlu.com` dan `https://studio.domainlu.com` |
| `AUTH_SECRET` | hasil `openssl rand -hex 32` |
| `SECRETS_KEY` | hasil `openssl rand -hex 32` (yang berbeda). Mengenkripsi semua API key dan token Google di database. **Simpan salinannya di password manager**: kalau hilang, semua key harus dimasukkan ulang |
| `POSTGRES_PASSWORD` | hasil `openssl rand -hex 24` |
| `SEED_EMAIL`, `SEED_PASSWORD` | akun Owner pertama lu (password kuat, 10+ karakter) |
| `SMTP_URL`, `EMAIL_FROM` | untuk undangan, reset password, notifikasi (Gmail App Password / Resend) |

> AuraFlow **menolak start** kalau `AUTH_SECRET`, `SEED_PASSWORD`, `SEED_EMAIL` atau `APP_URL` masih kosong/default. Pesannya muncul di log dan menyebut apa yang harus diperbaiki.

## 4. Jalankan

```bash
docker compose up -d --build
```

Pantau log sampai muncul `configuration checks passed`:
```bash
docker compose logs -f app
```

Buka `https://studio.domainlu.com`, lalu login dengan `SEED_EMAIL` / `SEED_PASSWORD`. Sertifikat HTTPS dibuat otomatis oleh Caddy dalam beberapa detik.

Cek kesehatan sistem (pakai untuk UptimeRobot / BetterStack):
```bash
curl https://studio.domainlu.com/api/health
```

## 5. Hubungkan layanan AI (di dalam aplikasi)

**Settings → API Keys:**
- **kie.ai (direkomendasikan):** satu key untuk gambar, image-to-video, sound effect dan musik. Pilih model per tier di tab **AI Models**; badge menunjukkan mana yang termurah dan mana yang direkomendasikan.
- **Gemini atau OpenAI** untuk AI Director (naskah, scene, SEO).
- Matikan **Preview mode** kalau sudah siap render video 1–2 jam beneran.

**Settings → YouTube Accounts:**
1. Di Google Cloud Console: aktifkan **YouTube Data API v3** dan **YouTube Analytics API**.
2. Buat OAuth client (Web), dengan redirect URI: `https://studio.domainlu.com/api/youtube/callback`.
3. Isi Client ID & Secret di AuraFlow, lalu klik **Connect with Google** per channel.

## 6. Penyimpanan video di Cloudflare R2 (disarankan)

Tanpa R2, video disimpan di volume `appdata` di server, yang cepat penuh untuk render 4K.

1. Cloudflare → R2 → buat bucket, misalnya `auraflow-renders`.
2. Buat **API token** dengan izin Object Read & Write.
3. Isi di `.env`: `S3_BUCKET`, `S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`, `S3_REGION=auto`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
4. Restart, lalu cek di Settings → API Keys bahwa status penyimpanan "Reachable":
   ```bash
   docker compose up -d
   ```
5. Pasang **lifecycle rule** di bucket (misalnya hapus setelah 60 hari). Video sudah tersimpan di YouTube.

## 7. Billing (hanya kalau lu menjual AuraFlow)

Ikuti blok "Billing" di `env.example`:
- Price bulanan per paket di Stripe.
- Webhook ke `https://studio.domainlu.com/api/stripe/webhook` dengan 5 event yang tercantum.
- Customer Portal diaktifkan.

Tes dulu dengan `sk_test_...` dan kartu `4242 4242 4242 4242`.

## 8. Backup & restore

- Backup otomatis jalan setiap hari jam `BACKUP_HOUR_UTC` (default 03:00 UTC) ke `deploy/backups/`, dan file lebih dari `BACKUP_KEEP_DAYS` hari dihapus.
- **Backup manual sekarang:**
  ```bash
  docker compose exec backup sh /backup.sh now
  ```
- **Restore** (aplikasi berhenti sebentar, dan ada konfirmasi):
  ```bash
  ./restore.sh backups/auraflow-20261120-030000.dump
  ```
- **Simpan salinan di luar server.** Kalau server hilang, backup lokal ikut hilang. Contoh sinkron ke R2 dengan rclone lewat cron harian:
  ```bash
  rclone sync deploy/backups r2:auraflow-backups
  ```
- Data mentah Postgres ada di volume `pgdata`. Snapshot VPS dari penyedia juga perlindungan tambahan yang bagus.

## 9. Mesin render terpisah (kalau antrean mulai panjang)

Video dikerjakan oleh worker mana pun yang terhubung ke database yang sama. Semua mesin harus memakai **R2/S3** supaya file bisa diakses dari mana saja.

- Di server web, set `RUN_WORKER=0` (web saja).
- Di mesin render: jalankan image yang sama dengan `.env` yang sama, `DATABASE_URL` mengarah ke Postgres server utama (buka port 5432 hanya untuk IP mesin render), dan atur `MAX_PARALLEL_JOBS` sesuai CPU/RAM.

## 10. Update ke versi baru

Ambil kode terbaru dan build ulang:
```bash
cd auraflow && git pull && cd deploy
docker compose up -d --build
```

Skema database diperbarui otomatis saat start (perubahannya idempotent). Buat backup manual dulu sebelum update besar.

## 11. Checklist keamanan

- [ ] `.env` tidak pernah di-commit ke git (sudah di `.gitignore`).
- [ ] `SECRETS_KEY` disimpan di password manager, terpisah dari backup database (backup tanpa key = API key tidak bisa dibaca; itu memang tujuannya).
- [ ] Ganti `SECRETS_KEY` (rotasi): pindahkan nilai lama ke `SECRETS_KEY_PREVIOUS`, isi `SECRETS_KEY` baru, restart sekali, lalu hapus `SECRETS_KEY_PREVIOUS`.
- [ ] Password Owner diganti setelah login pertama (Settings → Team → Your account).
- [ ] `DISABLE_SIGNUP=1` kalau AuraFlow hanya untuk tim lu sendiri.
- [ ] Port 5432 (Postgres) tidak dibuka ke internet.
- [ ] Monitor `/api/health` dan disk usage.
- [ ] Backup diuji restore minimal sekali.

## Troubleshooting

| Gejala | Penyebab / solusi |
|---|---|
| App tidak mau start, log berisi `Refusing to start` | Isi variabel yang disebut di log |
| HTTPS gagal | DNS belum mengarah ke server, atau port 80/443 tertutup |
| `ffmpeg lacks the 'gradients' filter` | Pakai image resmi (Debian 13, ffmpeg 7); jangan ganti base image ke Debian 12 |
| Render 4K gagal / container restart | Memori kurang: naikkan `APP_MEMORY_LIMIT` atau turunkan `MAX_PARALLEL_JOBS` |
| kie.ai `402` | Kredit kie.ai habis; isi ulang di dashboard kie.ai |
| Log: `could not decrypt a stored secret` | `SECRETS_KEY` salah atau hilang. Pasang key yang benar; tidak ada data yang dihapus selama itu |
