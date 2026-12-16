# Kawan Sanggau — Chatbot Statistik & Audit RAG BPS Kabupaten Sanggau

Asisten statistik berbasis **Two-Stage Hybrid RAG** (BM25 + *Gemini Embedding* RRF) untuk menjawab pertanyaan data publikasi **Kecamatan Dalam Angka — BPS Kabupaten Sanggau**, dilengkapi streaming jawaban real-time (SSE), inspektor sumber & tabel BPS utuh, benchmark akurasi retrieval, penjelajah data, serta endpoint kompatibel untuk integrasi bot WhatsApp (`whatsapp-web.js`).

> Laporan audit teknis mendalam terhadap repositori sumber (`rninurazizah/project-chatbot-kawan-sanggau`) beserta daftar perbaikan tersedia di [`AUDIT_DAN_DOKUMENTASI.md`](./AUDIT_DAN_DOKUMENTASI.md) dan juga dapat dibuka langsung melalui menu **Audit & Dokumentasi** di aplikasi web.

---

## Ringkasan Fitur Utama

- **Basis Pengetahuan 1.921 Chunk (11/15 Kecamatan)**: Mencakup Balai (2025), Entikong (2026), Jangkang (2026), Kapuas (2026), **Kembayan (2026 — hasil ekstraksi baru +148 chunk)**, Meliau (2026), Mukok (2026), Noyan (2026), Sekayam (2026), Tayan Hulu (2026), dan Toba (2026).
- **100% Pengayaan `Lanjutan Tabel` (185/185) & Penyatuan Tabel Multi-Bagian**: Semua chunk lanjutan otomatis mewarisi judul tabel induknya (termasuk perbaikan typo OCR dan template standar BPS lintas kecamatan), dan tabel yang terpecah menjadi beberapa bagian disatukan kembali secara utuh sebelum dikirim ke LLM.
- **Two-Stage Hybrid Retrieval (BM25 + Gemini Embedding RRF)**:
  - Tahap 1: Pencarian leksikal BM25 dengan *field weighting* (judul, kolom, isi), sinonim domain BPS, *bigram boost*, serta dukungan perbandingan **multi-kecamatan** dan *soft-boost* glosarium.
  - Tahap 2: *Semantic reranking* memakai `gemini-embedding-2` (256 dimensi) dengan *disk cache* persisten (`data/embedding-cache.json`) dan *Reciprocal Rank Fusion* (RRF), otomatis *fallback* ke BM25 bila kuota embedding habis.
- **Antarmuka Web 4 Modul**:
  1. **Chatbot Statistik**: Streaming SSE real-time (`POST /api/chat/stream`), sumber & tabel BPS tampil seketika di panel kanan, renderer Markdown aman, memori percakapan multi-turn, pemilihan mode pencarian (*Hibrida RRF* / *BM25*), serta riwayat multi-sesi tersimpan di `localStorage` + ekspor transkrip `.md`.
  2. **Audit & Dokumentasi**: Ringkasan kelebihan, kekurangan, matriks sebelum/sesudah, dan unduh laporan `.md`.
  3. **Uji & Benchmark**: Evaluasi langsung atas 15 kueri `retrieval_eval.json` (**15/15 Top-1**) + 7 uji regresi edge-case (**7/7 lolos**).
  4. **Eksplorasi Data**: Matriks cakupan 15 kecamatan, pencarian teks, filter jenis konten (Tabel/Narasi/Glosarium), dan pratinjau tabel BPS.
- **Kompatibilitas Drop-In Bot WhatsApp**: Server Express mengekspos `GET /health`, `POST /ask`, dan `POST /ask/general` yang identik dengan kontrak API Python asli (`python-extractor/api.py`) — tanpa perlu Docker Qdrant atau FastAPI Python terpisah.

---

## Prasyarat Sistem

- **Node.js** versi `20.x` atau `22.x` (disarankan Node.js 22 LTS)
- **npm** (bawaan Node.js)
- **API Key Google Gemini** (`GEMINI_API_KEY`) yang dapat diperoleh melalui [Google AI Studio](https://aistudio.google.com/)

> Tidak diperlukan Docker, Qdrant, Python, maupun PostgreSQL untuk menjalankan aplikasi ini. Seluruh korpus BPS (`data/chunks.jsonl`) sudah termuat secara lokal dan ringan di memori.

---

## Instalasi & Konfigurasi

### 1. Pasang Dependensi

```bash
npm install
```

### 2. Konfigurasi Variabel Lingkungan (`.env`)

Salin berkas contoh `.env.example` menjadi `.env`:

```bash
cp .env.example .env
```

Kemudian isi `GEMINI_API_KEY` di dalam `.env`:

```env
# Wajib untuk generasi jawaban (gemini-3.5-flash-lite) & reranking semantik (gemini-embedding-2)
GEMINI_API_KEY="MASUKKAN_GEMINI_API_KEY_ANDA"

# Opsional: port server (default 3000)
PORT=3000

# Opsional: URL publik aplikasi jika di-deploy
APP_URL="http://localhost:3000"
```

> **Catatan Keamanan**: Jangan pernah meng-commit berkas `.env` ke Git dan jangan menaruh API key di kode frontend. Semua pemanggilan Gemini API dilakukan murni di sisi server (`server.ts`).

---

## Menjalankan Aplikasi

### Mode Pengembangan (Development)

Menjalankan server Express (`server.ts`) sekaligus frontend Vite React pada satu port (`http://localhost:3000`):

```bash
npm run dev
```

Setelah server aktif, buka browser ke:

```text
http://localhost:3000
```

### Mode Produksi (Build & Start)

1. Bangun bundel frontend statis ke folder `dist/`:

```bash
npm run build
```

2. Jalankan server produksi dengan `NODE_ENV=production`:

```bash
NODE_ENV=production PORT=3000 npx tsx server.ts
```

> Catatan: pada Node.js `>= 22.6` yang mendukung eksekusi TypeScript native, Anda juga dapat menjalankan `NODE_ENV=production npm start`. Pada Node.js `20.x`, gunakan `NODE_ENV=production npx tsx server.ts`.

---

## Menjalankan Pengujian & Validasi

Proyek ini memiliki **16 unit & regression test otomatis** berbasis `node:test` atas 1.921 chunk BPS asli, mencakup:
- Validasi integritas 1.921 chunk & 11/15 kecamatan (termasuk Kembayan 2026)
- Validasi 100% pengayaan `Lanjutan Tabel` (185/185, termasuk Kapuas `4.2.4` dan typo OCR `7,1.4`)
- Pencarian multi-kecamatan, *guard* 4 kecamatan tanpa PDF sumber, memori multi-turn, dan *table stitching*
- Perhitungan `cosineSimilarity`, `computeRrfScore`, parser Markdown & normalisasi satuan `km²`
- Benchmark ketat 15/15 Top-1 dan 7/7 uji regresi

Jalankan seluruh pengujian:

```bash
npm test
```

Pemeriksaan tipe TypeScript (`tsc --noEmit`):

```bash
npm run lint
```

---

## Integrasi dengan Bot WhatsApp (`whatsapp-web.js`)

Server Kawan Sanggau dapat langsung menggantikan backend Python/Qdrant/NVIDIA NIM pada repositori bot WhatsApp asli (`rninurazizah/project-chatbot-kawan-sanggau`).

### Opsi A — Sambungkan Langsung Bot WhatsApp Asli (Drop-In)

1. Pastikan server Kawan Sanggau aktif di port `3000` (`npm run dev` atau mode produksi).
2. Pada berkas `.env` repositori bot WhatsApp asli, arahkan `PYTHON_API_URL` ke server ini:

```env
PYTHON_API_URL=http://127.0.0.1:3000
```

3. Jalankan bot WhatsApp seperti biasa (`npm start` di repositori WA) dan pindai kode QR. Semua panggilan dari `src/python-rag.js` ke `/health`, `/ask`, dan `/ask/general` akan otomatis dilayani oleh mesin Hybrid RAG ini.

### Opsi B — Gunakan Klien Jembatan Multi-Turn (`scripts/whatsapp-bridge.mjs`)

Jika Anda ingin menambahkan memori percakapan multi-turn per nomor pengirim WhatsApp secara ringan:

```js
import { forwardWhatsAppMessage } from './scripts/whatsapp-bridge.mjs';

// Di dalam handler client.on('message', ...)
const reply = await forwardWhatsAppMessage(msg.from, msg.body);
await msg.reply(reply);
```

Atur URL backend (opsional, default `http://127.0.0.1:3000`):

```bash
KAWAN_SANGGAU_API_URL=http://127.0.0.1:3000
```

---

## Referensi Endpoint API

Server berjalan secara default di `http://localhost:3000`.

| Method | Endpoint | Fungsi |
|---|---|---|
| `GET` | `/api/health` dan `/health` | Status server, model Gemini & embedding, jumlah chunk (`1921`), daftar 11 kecamatan terindeks & 4 kecamatan belum tersedia, serta jumlah cache vektor. |
| `POST` | `/api/chat/stream` | Chat RAG utama dengan **Server-Sent Events (SSE)**: mengirim `event: sources` seketika, diikuti `event: delta` per token, lalu `event: done` (atau `event: error`). |
| `POST` | `/api/chat` | Chat RAG versi JSON standar (non-streaming). Mendukung `question`, `history`, `topK`, `kecamatanFilter`, dan `retrievalMode` (`"hybrid_rrf"` \| `"lexical_bm25"`). |
| `POST` | `/ask` | Endpoint kompatibilitas drop-in untuk `src/python-rag.js` (format payload `question`, `top_k`, `history`). |
| `POST` | `/ask/general` | Endpoint kompatibilitas drop-in untuk jawaban admin umum non-statistik. |
| `GET` | `/api/benchmark` | Menjalankan benchmark langsung atas 15 kueri asli + 7 uji regresi dan mengembalikan ringkasan skor. |
| `GET` | `/api/chunks` | Eksplorasi & pencarian korpus BPS. Query params: `q`, `kecamatan`, `type` (`table`/`narrative`/`glossary`), `onlyEnriched` (`true`/`false`), `limit`, `offset`. |
| `GET` | `/api/audit-report` | Mengunduh laporan audit lengkap dalam format `text/markdown`. |

### Contoh Uji Cepat via `curl`

Cek kesehatan server:

```bash
curl -s http://localhost:3000/api/health
```

Uji pertanyaan statistik (JSON):

```bash
curl -s -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{
    "question": "Berapa luas wilayah dan jumlah desa di Kecamatan Kembayan?",
    "retrievalMode": "hybrid_rrf",
    "topK": 5
  }'
```

Uji endpoint streaming SSE:

```bash
curl -N -X POST http://localhost:3000/api/chat/stream \
  -H "Content-Type: application/json" \
  -d '{"question": "Bandingkan luas daerah Kecamatan Sekayam dan Kecamatan Entikong"}'
```

---

## Skrip Utilitas (`scripts/`)

| Skrip | Fungsi & Cara Pakai |
|---|---|
| `scripts/extract-kembayan.ts` | Mengekstrak PDF ke-13 (*Kecamatan Kembayan Dalam Angka 2026*) berbasis `pdfjs-dist` ke `data/chunks.jsonl` secara idempoten. (Data Kembayan sudah termasuk di `data/chunks.jsonl` sehingga tidak perlu dijalankan ulang kecuali memproses ulang PDF). |
| `scripts/build-embeddings.ts` | Pre-indexer massal vektor `gemini-embedding-2` (256-dim) untuk kunci API berbayar dengan kuota RPM tinggi (`npx tsx scripts/build-embeddings.ts`). **Catatan**: untuk kunci API *free tier* (batas 100 request/menit), cukup gunakan *on-demand cache* bawaan di `server.ts` tanpa menjalankan skrip ini. |
| `scripts/whatsapp-bridge.mjs` | Modul klien jembatan WhatsApp dengan memori percakapan multi-turn terbatas per pengirim. |
| `scripts/clean-legacy-repo.sh` | Skrip pembersih untuk clone lokal repositori GitHub asli (menghapus 2 pasang PDF duplikat dan mengarsipkan 57 skrip eksperimental & pipeline JS lama). Jalankan `bash scripts/clean-legacy-repo.sh` untuk *dry-run*, atau tambahkan `--apply` untuk mengeksekusi. |

---

## Struktur Direktori Proyek

```text
.
├── server.ts                       # Backend Express: Hybrid RAG, SSE streaming, /ask WA bridge, & Vite middleware
├── data/
│   ├── chunks.jsonl                # 1.921 chunk publikasi BPS (11 kecamatan termasuk Kembayan 2026)
│   ├── retrieval_eval.json         # 15 kueri evaluasi asli dari repositori sumber
│   ├── normalization_report.json   # Laporan normalisasi ekstraksi PDF awal
│   └── embedding-cache.json        # Cache vektor gemini-embedding-2 (terbentuk otomatis saat dipakai)
├── scripts/
│   ├── extract-kembayan.ts         # Ekstraktor PDF Kecamatan Kembayan Dalam Angka 2026
│   ├── build-embeddings.ts         # Pre-indexer embedding massal (opsional, untuk API key berbayar)
│   ├── whatsapp-bridge.mjs         # Klien bridge WhatsApp multi-turn
│   └── clean-legacy-repo.sh        # Skrip pembersih clone repositori GitHub asli
├── src/
│   ├── App.tsx                     # Kerangka navigasi 4 modul (Chatbot, Audit, Benchmark, Eksplorasi)
│   ├── main.tsx & index.css        # Entry point React & Tailwind CSS v4
│   ├── rag/
│   │   ├── types.ts                # Definisi tipe TypeScript RAG, API, dan Benchmark
│   │   ├── engine.ts               # Mesin Hybrid BM25, enrichment 100%, stitching, RRF, & benchmark
│   │   ├── semanticReranker.ts     # Two-Stage Gemini Embedding reranker + persistent disk cache
│   │   ├── auditData.ts            # Data laporan audit & generator Markdown
│   │   └── engine.test.ts          # 16 unit & regression test otomatis (node:test)
│   └── components/
│       ├── ChatWorkspace.tsx       # UI Chat SSE streaming, riwayat multi-sesi localStorage, & inspektor sumber
│       ├── RichAnswerView.tsx      # Renderer Markdown aman (tanpa innerHTML) + normalisasi satuan
│       ├── MarkdownTableView.tsx   # Renderer tabel statistik BPS dengan alignment numerik tabular
│       ├── AuditDocumentationView.tsx
│       ├── BenchmarkView.tsx
│       └── DataExplorerView.tsx
├── AUDIT_DAN_DOKUMENTASI.md        # Laporan audit & dokumentasi perbaikan lengkap
├── .env.example                    # Contoh konfigurasi environment variable
└── package.json
```

---

## Cakupan & Batasan Data BPS

- **11 Kecamatan Terindeks**: Balai (edisi 2025), Entikong (2026), Jangkang (2026), Kapuas (2026), Kembayan (2026), Meliau (2026), Mukok (2026), Noyan (2026), Sekayam (2026), Tayan Hulu (2026), dan Toba (2026).
- **4 Kecamatan Belum Tersedia**: Beduai, Bonti, Parindu, dan Tayan Hilir — berkas PDF publikasinya belum tersedia pada repositori sumber. Jika ditanyakan, chatbot akan memberikan pemberitahuan secara transparan tanpa mengarang angka.
- **Tabel Bertanda `"..."`**: Sebanyak 261 tabel pada publikasi sumber BPS memang memuat tanda `"..."` (data belum tersedia saat publikasi dicetak). Sistem menandai tabel tersebut secara eksplisit di panel sumber dan menginstruksikan LLM agar tidak menebak angka.

---

## Pemecahan Masalah (Troubleshooting)

| Gejala | Penyebab & Solusi |
|---|---|
| `GEMINI_API_KEY belum terkonfigurasi di server` | Pastikan berkas `.env` sudah dibuat dan berisi `GEMINI_API_KEY` yang valid, lalu mulai ulang server. |
| Skor `Embedding` tidak muncul (otomatis kembali ke `BM25`) | Terjadi bila kuota *free tier* `gemini-embedding-2` (100 request/menit) tercapai sementara atau jaringan bermasalah. Ini perilaku *fallback* normal; tunggu ~1 menit atau pilih mode **Leksikal BM25 Cepat** di toolbar. |
| Port `3000` sudah digunakan (`EADDRINUSE`) | Hentikan proses lain di port 3000 atau jalankan dengan port berbeda, mis. `PORT=3001 npm run dev`. |
| Riwayat percakapan di browser ingin direset total | Hapus sesi melalui tombol **Riwayat** di toolbar chat, atau hapus kunci `kawan_sanggau_sessions_v1` pada `localStorage` browser. |
