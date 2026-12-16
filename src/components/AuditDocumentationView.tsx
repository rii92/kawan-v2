import { useState } from 'react';
import { Download, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';
import {
  AUDIT_STRENGTHS,
  AUDIT_WEAKNESSES,
  BEFORE_AFTER_COMPARISON,
  REPO_METADATA,
  generateAuditMarkdownReport,
  type AuditCategory,
  type AuditSeverity,
} from '../rag/auditData';

const CATEGORY_OPTIONS: Array<{ value: AuditCategory | 'all'; label: string }> = [
  { value: 'all', label: 'Semua Kategori' },
  { value: 'retrieval', label: 'Retrieval & RAG' },
  { value: 'data', label: 'Data & Korpus' },
  { value: 'arsitektur', label: 'Arsitektur' },
  { value: 'bot', label: 'Bot & UX' },
  { value: 'testing', label: 'Uji & Evaluasi' },
];

function severityStyle(severity: AuditSeverity): { label: string; className: string } {
  switch (severity) {
    case 'kritis':
      return { label: 'Prioritas Kritis', className: 'text-red-700 font-semibold' };
    case 'tinggi':
      return { label: 'Prioritas Tinggi', className: 'text-amber-700 font-semibold' };
    case 'sedang':
      return { label: 'Prioritas Sedang', className: 'text-slate-700 font-semibold' };
  }
}

function categoryLabel(cat: AuditCategory): string {
  switch (cat) {
    case 'retrieval':
      return 'Retrieval & RAG';
    case 'data':
      return 'Data & Korpus';
    case 'arsitektur':
      return 'Arsitektur';
    case 'bot':
      return 'Bot & UX';
    case 'testing':
      return 'Uji & Evaluasi';
  }
}

export function AuditDocumentationView() {
  const [categoryFilter, setCategoryFilter] = useState<AuditCategory | 'all'>('all');

  const filteredStrengths =
    categoryFilter === 'all'
      ? AUDIT_STRENGTHS
      : AUDIT_STRENGTHS.filter((item) => item.category === categoryFilter);

  const filteredWeaknesses =
    categoryFilter === 'all'
      ? AUDIT_WEAKNESSES
      : AUDIT_WEAKNESSES.filter((item) => item.category === categoryFilter);

  function handleDownloadReport() {
    const markdown = generateAuditMarkdownReport();
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'AUDIT_DAN_DOKUMENTASI_KAWAN_SANGGAU.md';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-10">
      {/* Header Laporan */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="space-y-2 max-w-3xl">
          <p className="text-xs font-medium text-teal-800">
            Dokumentasi Teknis · Hasil Kloning &amp; Pengujian Repositori GitHub
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Audit Kelebihan, Kekurangan &amp; Penyempurnaan Kawan Sanggau
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Analisis menyeluruh terhadap{' '}
            <span className="font-mono text-xs text-slate-800">{REPO_METADATA.repoUrl}</span>{' '}
            mencakup {REPO_METADATA.totalFilesInRepo} berkas, perluasan korpus menjadi{' '}
            {REPO_METADATA.totalChunks.toLocaleString('id-ID')} chunk (11/15 kecamatan termasuk
            Kembayan 2026), verifikasi sintaks JS/Python, pengujian ulang data evaluasi, serta
            penyempurnaan menyeluruh yang sudah diterapkan.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadReport}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-teal-800 rounded-md hover:bg-teal-900 transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Unduh Laporan (.md)
        </button>
      </div>

      {/* Ringkasan Angka Audit */}
      <section aria-label="Ringkasan temuan audit">
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-5 space-y-1">
            <p className="text-xs text-slate-500">Berkas &amp; Sintaks</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {REPO_METADATA.totalFilesInRepo}
            </p>
            <p className="text-xs text-slate-600">
              12 JS + 57 Python valid · 16 unit test baru aktif
            </p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs text-slate-500">Korpus Data BPS (Diperluas)</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-teal-800">
              {REPO_METADATA.totalChunks.toLocaleString('id-ID')}
            </p>
            <p className="text-xs text-slate-600">
              11/15 kecamatan (+148 Kembayan) · {REPO_METADATA.continuationTablesEnriched}/
              {REPO_METADATA.continuationTableChunks} tabel lanjutan
            </p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs text-slate-500">Kelebihan Utama</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-teal-800">
              {AUDIT_STRENGTHS.length}
            </p>
            <p className="text-xs text-slate-600">
              Normalisasi bersih, prompt anti-halusinasi, error terstruktur
            </p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs text-slate-500">Kekurangan Disempurnakan</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-red-700">
              {AUDIT_WEAKNESSES.length}
            </p>
            <p className="text-xs text-slate-600">
              3 kritis, 4 tinggi, 2 sedang — seluruhnya ditangani
            </p>
          </div>
        </div>
      </section>

      {/* Hasil Cek Cepat Otomatis */}
      <section aria-label="Hasil pemeriksaan otomatis repositori" className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">
          01. Hasil Cek &amp; Pengujian Awal Repositori Asli
        </h2>
        <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                <th className="px-4 py-3">Pemeriksaan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Bukti Terukur</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
              <tr>
                <td className="px-4 py-3 font-medium text-slate-900">Cek Sintaks Node.js</td>
                <td className="px-4 py-3 font-medium text-teal-800">Lolos</td>
                <td className="px-4 py-3 font-mono">{REPO_METADATA.jsSyntaxChecksPassed}</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-slate-900">Cek Sintaks Python</td>
                <td className="px-4 py-3 font-medium text-teal-800">Lolos</td>
                <td className="px-4 py-3 font-mono">{REPO_METADATA.pySyntaxChecksPassed}</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-slate-900">Suite Unit Test (npm test)</td>
                <td className="px-4 py-3 font-medium text-red-700">Gagal</td>
                <td className="px-4 py-3">{REPO_METADATA.originalNodeTestResult}</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-slate-900">Integritas PDF (knowledge/)</td>
                <td className="px-4 py-3 font-medium text-teal-800">Disempurnakan</td>
                <td className="px-4 py-3">
                  PDF ke-13 (<span className="font-mono">Kembayan 2026</span>) telah diekstrak (+148
                  chunk → 11/15 kecamatan); skrip pembersih 2 pasang duplikat MD5 tersedia di{' '}
                  <span className="font-mono">scripts/clean-legacy-repo.sh</span>
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-slate-900">Kualitas Chunk Tabel</td>
                <td className="px-4 py-3 font-medium text-teal-800">100% Diperkaya</td>
                <td className="px-4 py-3 font-mono tabular-nums">
                  {REPO_METADATA.continuationTablesEnriched}/{REPO_METADATA.continuationTableChunks}{' '}
                  Lanjutan Tabel diperkaya (termasuk Kapuas 4.2.4 &amp; 7,1.4) ·{' '}
                  {REPO_METADATA.multiPartTableChunks} multi-part disatukan ·{' '}
                  {REPO_METADATA.placeholderOnlyTables} tabel &ldquo;...&rdquo; ditandai
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-slate-900">Validitas retrieval_eval.json</td>
                <td className="px-4 py-3 font-medium text-teal-800">15/15 + 7/7 Lolos</td>
                <td className="px-4 py-3">
                  Versi asli hanya 9/15 (60,0%) tepat topik di Top-1; mesin hibrida baru mencapai
                  15/15 (100%) Top-1 dan 7/7 uji regresi
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Filter Kategori Interaktif */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div
          role="group"
          aria-label="Filter kategori temuan audit"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200"
        >
          {CATEGORY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setCategoryFilter(opt.value)}
              aria-pressed={categoryFilter === opt.value}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === opt.value
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500 tabular-nums">
          Menampilkan {filteredStrengths.length} kelebihan · {filteredWeaknesses.length} kekurangan
        </p>
      </div>

      {/* Kelebihan */}
      <section aria-label="Kelebihan repositori asli" className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">
          02. Kelebihan Repositori Asli ({filteredStrengths.length})
        </h2>
        {filteredStrengths.length === 0 ? (
          <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-lg p-5">
            Tidak ada catatan kelebihan pada kategori ini. Pilih &ldquo;Semua Kategori&rdquo; untuk
            melihat seluruh daftar.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredStrengths.map((item) => (
              <article
                key={item.id}
                className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5"
              >
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                  <span className="font-medium text-teal-800">{categoryLabel(item.category)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[11px] truncate">{item.evidence}</span>
                </div>
                <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{item.summary}</p>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Kekurangan & Perbaikan */}
      <section aria-label="Kekurangan dan penyempurnaan" className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">
          03. Kekurangan, Bug &amp; Penyempurnaan ({filteredWeaknesses.length})
        </h2>
        {filteredWeaknesses.length === 0 ? (
          <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-lg p-5">
            Tidak ada temuan kekurangan pada kategori ini.
          </p>
        ) : (
          <div className="space-y-4">
            {filteredWeaknesses.map((item, idx) => {
              const sev = severityStyle(item.severity);
              return (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          item.severity === 'kritis'
                            ? 'text-red-700'
                            : item.severity === 'tinggi'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                        }`}
                        aria-hidden="true"
                      />
                      <span className={sev.className}>{sev.label}</span>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-600">{categoryLabel(item.category)}</span>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">{item.location}</span>
                    </div>
                    <span className="text-xs font-mono text-slate-400 tabular-nums">
                      #{String(idx + 1).padStart(2, '0')}
                    </span>
                  </div>

                  <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1 text-sm">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-slate-500">Temuan Masalah</p>
                      <p className="text-slate-700 leading-relaxed">{item.problem}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-slate-500">Dampak ke Pengguna</p>
                      <p className="text-slate-700 leading-relaxed">{item.impact}</p>
                    </div>
                    <div className="space-y-1 bg-slate-50 border border-slate-200/80 rounded-md p-3.5">
                      <p className="text-xs font-semibold text-teal-800 inline-flex items-center gap-1">
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        Penyempurnaan Diterapkan
                      </p>
                      <p className="text-slate-800 leading-relaxed">{item.fixImplemented}</p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Tabel Sebelum vs Sesudah */}
      <section aria-label="Perbandingan sebelum dan sesudah penyempurnaan" className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">
          04. Matriks Perbandingan Sebelum vs Sesudah
        </h2>
        <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                <th className="px-4 py-3 w-1/5">Aspek</th>
                <th className="px-4 py-3 w-2/5">Sebelum (Repositori Asli)</th>
                <th className="px-4 py-3 w-2/5">Sesudah (Versi Disempurnakan)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs leading-relaxed">
              {BEFORE_AFTER_COMPARISON.map((row) => (
                <tr key={row.aspect}>
                  <td className="px-4 py-3.5 font-semibold text-slate-900 align-top">
                    {row.aspect}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600 align-top">{row.before}</td>
                  <td className="px-4 py-3.5 text-slate-900 align-top bg-teal-50/30">
                    {row.after}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
