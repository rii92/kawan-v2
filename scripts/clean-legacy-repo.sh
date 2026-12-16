#!/usr/bin/env bash
# Skrip pembersihan repositori asli project-chatbot-kawan-sanggau:
# 1. Menghapus 2 file PDF duplikat identik (hemat ~6,5 MB)
# 2. Memindahkan skrip eksperimental Python ke folder archive/experimental/
# 3. Memindahkan pipeline JS mati (LangChain lama) ke archive/legacy-js/
#
# Jalankan di direktori clone lokal repositori GitHub Anda (mode dry-run secara default).
# Tambahkan flag --apply untuk benar-benar menjalankan perubahan.

set -euo pipefail

APPLY="${1:-}"
run_cmd() {
  if [[ "$APPLY" == "--apply" ]]; then
    eval "$1"
  else
    echo "[DRY-RUN] $1"
  fi
}

echo "=== 1. Hapus 2 PDF Duplikat Identik (MD5 sama) ==="
run_cmd 'rm -f "knowledge/pdf_eac4bae2662f0239cfc5da77 (1).pdf"'
run_cmd 'rm -f "knowledge/pdf_f1073f5cb6ce8865f2e58357 (1).pdf"'

echo "=== 2. Pisahkan Pipeline JS Lama yang Sudah Tidak Dipakai ==="
run_cmd 'mkdir -p archive/legacy-js'
for f in src/rag.js src/gemini-ai.js src/embedder.js src/extractor.js src/chunking.js src/ingest.js debug-qdrant.mjs debug-qdrant-batch.mjs; do
  run_cmd "mv -n \"$f\" archive/legacy-js/ 2>/dev/null || true"
done

echo "=== 3. Pisahkan Skrip Eksperimental Python dari Kode Produksi ==="
run_cmd 'mkdir -p archive/experimental-py'
for f in python-extractor/*.py; do
  base="$(basename "$f")"
  case "$base" in
    api.py|rag.py|retriever.py|nim.py|embedder.py|pipeline.py|batch_paddle.py|normalisasi_v2.py)
      echo "[KEEP PROD] $f"
      ;;
    *)
      run_cmd "mv -n \"$f\" archive/experimental-py/ 2>/dev/null || true"
      ;;
  esac
done

echo "Selesai. Gunakan '--apply' untuk mengeksekusi perubahan pada clone Git lokal Anda."
