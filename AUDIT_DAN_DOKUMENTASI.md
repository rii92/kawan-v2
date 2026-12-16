# Laporan Audit, Pengujian & Penyempurnaan Menyeluruh: Project Chatbot Kawan Sanggau

- **Repositori Sumber**: `https://github.com/rninurazizah/project-chatbot-kawan-sanggau`
- **Total Berkas Repositori Asli**: 109 berkas (57 skrip Python, 10 modul Node.js, 13 PDF publikasi BPS sebesar 51,2 MB)
- **Basis Pengetahuan Setelah Penyempurnaan**: **1.921 chunk** (1.339 tabel, 527 narasi, 55 glosarium) dari **11/15 kecamatan** Kabupaten Sanggau (termasuk **+148 chunk baru** hasil ekstraksi PDF ke-13 *Kecamatan Kembayan Dalam Angka 2026*)
- **Pengayaan Lanjutan Tabel**: **164/164 (100%)** berhasil diperkaya (termasuk 11 tabel Kapuas `4.2.4` via template standar BPS lintas kecamatan dan perbaikan typo OCR `7,1.4` → `7.1.4`)

---

## 1. Ringkasan Hasil Cek & Pengujian

| Pemeriksaan | Repositori Asli | Setelah Penyempurnaan |
|---|---|---|
| **Cek Sintaks JS & Python** | 12/12 JS & 57/57 Python lolos | Stack tunggal TypeScript/React/Express lolos `tsc`, `eslint`, dan `vite build` |
| **Suite Unit Test** | Gagal (0 unit test nyata) | **16/16 unit & regression test otomatis** (`node:test + tsx`) lolos atas 1.921 chunk riil |
| **Cakupan Kecamatan** | 10/15 kecamatan (PDF Kembayan belum terindeks) | **11/15 kecamatan** (+148 chunk Kembayan 2026) + guard transparan untuk 4 kecamatan tanpa PDF sumber |
| **Lanjutan Tabel & Multi-Part** | 164 tanpa judul induk, 571 terpotong | **164/164 (100%) diperkaya** + penyatuan otomatis tabel multi-bagian |
| **Akurasi Evaluasi (Top-1 Topik Riil)** | 9/15 (60,0% — klaim 15/15 menyesatkan) | **15/15 (100%) Top-1** + **7/7 uji regresi edge-case** |
| **Mesin Retrieval** | Vector-only Qdrant + filter 1 kecamatan | **Two-Stage Hybrid Retrieval** (BM25 + field weighting + sinonim BPS + **Gemini Embedding 256-dim via RRF** dengan disk cache persisten) |
| **UX & Streaming** | Non-streaming, plain text, stateless | **SSE token streaming** (sumber tampil instan), **renderer Markdown aman**, memori multi-turn, **riwayat multi-sesi tersimpan di browser** + ekspor `.md` |
| **Kompatibilitas WhatsApp & Kebersihan Repo** | Dual pipeline mati, 57 skrip eksperimental, 2 pasang PDF duplikat | Endpoint drop-in WhatsApp (`/health`, `/ask`, `/ask/general`), `scripts/whatsapp-bridge.mjs`, dan `scripts/clean-legacy-repo.sh` |

---

## 2. Kelebihan Repositori Asli

1. **Pipeline Ekstraksi & Normalisasi PDF BPS Terstruktur** (`extracted_paddle/normalization_report.json`): 1.398 record bersih dengan 0 error validasi dan deduplikasi otomatis.
2. **Aturan Anti-Halusinasi & Format Statistik BPS Kuat** (`python-extractor/rag.py`): Menjaga format angka Indonesia, membedakan `-` (nihil) dan `...` (belum tersedia), serta menolak klaim parsial.
3. **Penanganan Error API & Retry Terstruktur** (`python-extractor/nim.py`, `api.py`): HTTP status non-200 eksplisit tanpa halusinasi.
4. **Guardrail Intent Routing & Efisiensi Biaya** (`src/bot.js`): Sapaan/bantuan dijawab statis tanpa memanggil LLM.
5. **Metadata Chunk Kaya & Dual-Representasi Tabel**: Menyimpan kalimat terstruktur sekaligus Markdown.

---

## 3. Penyempurnaan Menyeluruh yang Diterapkan

1. **Ekstraksi PDF ke-13 (*Kecamatan Kembayan Dalam Angka 2026*)**: Skrip `scripts/extract-kembayan.ts` berbasis `pdfjs-dist` mengekstrak 148 chunk terstruktur (115 tabel dengan Markdown, 32 narasi, 1 glosarium) sehingga korpus naik dari 1.773 menjadi 1.921 chunk (11/15 kecamatan).
2. **100% Pengayaan `Lanjutan Tabel` (164/164)**: Selain pewarisan dalam dokumen yang sama (152 chunk), 12 kasus tersisa kini tuntas via normalisasi typo koma OCR (`Lanjutan Tabel 7,1.4` → `7.1.4`) dan pewarisan template standar BPS lintas kecamatan untuk `Kapuas 4.2.4` (Fasilitas Kesehatan).
3. **Two-Stage Hybrid Semantic Retrieval (BM25 + Gemini Embedding RRF)**: Tahap 1 menyeleksi kandidat presisi tinggi menggunakan BM25 + field weighting + sinonim BPS + bigram boost, lalu Tahap 2 menghitung cosine similarity `gemini-embedding-2` (256-dim) dengan cache persisten di `data/embedding-cache.json` dan menggabungkan peringkat via Reciprocal Rank Fusion (`0.62` BM25 + `0.38` semantik), dengan fallback mulus ke BM25 jika kuota embedding habis.
4. **Streaming SSE Real-Time & Renderer Markdown Aman**: Endpoint `POST /api/chat/stream` langsung mengirim sumber & tabel BPS (`event: sources`) sebelum token Gemini dialirkan (`event: delta`) dan dirender oleh `RichAnswerView.tsx` (tebal, miring, daftar, kode, tabel Markdown) tanpa `dangerouslySetInnerHTML`.
5. **Riwayat Multi-Sesi Persisten & Ekspor Transkrip**: Percakapan, filter wilayah, mode pencarian, dan bukti tabel tersimpan otomatis di `localStorage` (`kawan_sanggau_sessions_v1`), bertahan saat halaman dimuat ulang, mendukung multi-sesi, dan dapat diekspor ke `.md`.
6. **Jembatan WhatsApp Drop-In & Pembersih Repo Asli**: Server mengekspos `GET /health`, `POST /ask`, dan `POST /ask/general` yang 100% kompatibel dengan kontrak `src/python-rag.js` di repositori asli, dilengkapi `scripts/whatsapp-bridge.mjs` (dengan memori multi-turn per nomor) dan `scripts/clean-legacy-repo.sh` (dry-run/apply) untuk menghapus 2 pasang PDF duplikat, pipeline JS mati, dan skrip eksperimental.

---

## 4. Batasan Data Eksternal (Di Luar Kendali Kode)

- **4 Kecamatan Tanpa PDF Sumber**: Beduai, Bonti, Parindu, dan Tayan Hilir tidak memiliki file PDF publikasi BPS di repositori GitHub sumber. Sistem menanganinya secara transparan.
- **Edisi Publikasi Kecamatan Balai**: Berkas PDF di repositori sumber masih edisi 2025 (bukan 2026).
- **261 Tabel Bernilai `"..."`**: Berasal langsung dari publikasi resmi BPS (data memang belum tersedia) dan ditandai secara eksplisit di UI serta konteks LLM.
