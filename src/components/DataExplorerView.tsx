import { useEffect, useState } from 'react';
import { Search, Table2, FileText, BookOpen, X } from 'lucide-react';
import type { ChunkContentType, EnrichedBpsChunk } from '../rag/types';
import { ALL_SANGGAU_KECAMATANS } from '../rag/engine';
import { MarkdownTableView } from './MarkdownTableView';

interface ChunksApiResponse {
  total: number;
  items: EnrichedBpsChunk[];
  stats: {
    totalChunks: number;
    indexedKecamatans: string[];
    missingKecamatans: string[];
    continuationTablesEnriched: number;
    multiPartChunks: number;
    placeholderOnlyTables: number;
    byKecamatan: Array<{
      kecamatan: string;
      tahun: number;
      document: string;
      total: number;
      tables: number;
      narratives: number;
      glossaries: number;
    }>;
  };
}

export function DataExplorerView() {
  const [query, setQuery] = useState('');
  const [kecamatan, setKecamatan] = useState('all');
  const [contentType, setContentType] = useState<ChunkContentType | 'all'>('all');
  const [onlyEnriched, setOnlyEnriched] = useState(false);
  const [data, setData] = useState<ChunksApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedChunk, setSelectedChunk] = useState<EnrichedBpsChunk | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          q: query,
          kecamatan,
          type: contentType,
          onlyEnriched: String(onlyEnriched),
          limit: '40',
        });
        const res = await fetch(`/api/chunks?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as ChunksApiResponse;
        setData(json);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          console.error(err);
        }
      } finally {
        setLoading(false);
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, kecamatan, contentType, onlyEnriched]);

  const byKecMap = new Map(
    (data?.stats.byKecamatan ?? []).map((entry) => [entry.kecamatan, entry])
  );

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      {/* Header */}
      <div className="space-y-2 pb-6 border-b border-slate-200">
        <p className="text-xs font-medium text-teal-800 tabular-nums">
          Korpus Diperluas · data/chunks.jsonl ·{' '}
          {(data?.stats.totalChunks ?? 1921).toLocaleString('id-ID')} Chunk BPS (termasuk Kembayan
          2026)
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
          Eksplorasi Basis Pengetahuan BPS Kabupaten Sanggau
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
          Telusuri seluruh tabel, narasi, dan glosarium yang telah dinormalisasi beserta ekstraksi
          baru Kecamatan Kembayan 2026 serta 100% (
          {data?.stats.continuationTablesEnriched ?? 164}) tabel lanjutan yang judul induknya telah
          diperkaya.
        </p>
      </div>

      {/* Matriks Cakupan 15 Kecamatan */}
      <section aria-label="Cakupan 15 kecamatan Kabupaten Sanggau" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 tabular-nums">
            Cakupan Wilayah Kabupaten Sanggau ({data?.stats.indexedKecamatans.length ?? 11} Terindeks
            · {data?.stats.missingKecamatans.length ?? 4} Belum Tersedia)
          </h2>
          <p className="text-xs text-slate-500">
            Klik kecamatan terindeks untuk menyaring daftar chunk di bawah
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {ALL_SANGGAU_KECAMATANS.map((kec) => {
            const info = byKecMap.get(kec);
            const isAvailable = Boolean(info);
            const isSelected = kecamatan === kec;

            return (
              <button
                key={kec}
                type="button"
                disabled={!isAvailable}
                onClick={() => setKecamatan(isSelected ? 'all' : kec)}
                className={`text-left p-3 rounded-md border transition-colors ${
                  !isAvailable
                    ? 'bg-slate-50 border-slate-200/70 text-slate-400 cursor-not-allowed'
                    : isSelected
                      ? 'bg-teal-50/60 border-teal-700 text-slate-900'
                      : 'bg-white border-slate-200 hover:border-teal-600 text-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold truncate">{kec}</span>
                  <span className="font-mono text-[11px] tabular-nums">
                    {info ? info.tahun : '—'}
                  </span>
                </div>
                <p className="text-[11px] mt-1 tabular-nums text-slate-500">
                  {info ? `${info.total} chunk · ${info.tables} tabel` : 'Belum terindeks'}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Bar Filter & Pencarian */}
      <section aria-label="Filter chunk data BPS" className="space-y-3">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <label htmlFor="explorer-search" className="sr-only">
              Cari judul tabel, nomor tabel, atau isi chunk BPS
            </label>
            <input
              id="explorer-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari judul tabel, nomor (mis. 3.1.1), indikator, atau nama desa..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:border-teal-700"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Filter jenis konten"
              className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200"
            >
              {(
                [
                  { value: 'all', label: 'Semua' },
                  { value: 'table', label: 'Tabel' },
                  { value: 'narrative', label: 'Narasi' },
                  { value: 'glossary', label: 'Glosarium' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setContentType(opt.value)}
                  aria-pressed={contentType === opt.value}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    contentType === opt.value
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer whitespace-nowrap select-none">
              <input
                type="checkbox"
                checked={onlyEnriched}
                onChange={(e) => setOnlyEnriched(e.target.checked)}
                className="rounded border-slate-300 text-teal-800"
              />
              Lanjutan Tabel Diperkaya ({data?.stats.continuationTablesEnriched ?? 164} · 100%)
            </label>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
          <span>
            {loading
              ? 'Memuat data...'
              : `Menampilkan ${data?.items.length ?? 0} dari ${data?.total ?? 0} chunk cocok`}
          </span>
          {kecamatan !== 'all' && (
            <button
              type="button"
              onClick={() => setKecamatan('all')}
              className="text-teal-800 font-medium hover:underline"
            >
              Hapus filter Kecamatan {kecamatan}
            </button>
          )}
        </div>
      </section>

      {/* Tabel Hasil + Panel Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div
          className={`${
            selectedChunk ? 'lg:col-span-6' : 'lg:col-span-12'
          } border border-slate-200 rounded-lg bg-white overflow-hidden`}
        >
          {!loading && (data?.items.length ?? 0) === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800">Tidak ada chunk yang cocok</p>
              <p className="text-xs text-slate-500">
                Coba ubah kata kunci pencarian atau reset filter jenis konten dan wilayah.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {(data?.items ?? []).map((chunk) => {
                const isSelected = selectedChunk?.id === chunk.id;
                return (
                  <button
                    key={chunk.id}
                    type="button"
                    onClick={() => setSelectedChunk(chunk)}
                    className={`w-full text-left px-4 py-3.5 hover:bg-slate-50 transition-colors flex items-start justify-between gap-3 ${
                      isSelected ? 'bg-teal-50/40' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1 text-slate-700 font-sans font-medium">
                          {chunk.type === 'table' ? (
                            <Table2 className="w-3.5 h-3.5 text-teal-800" aria-hidden="true" />
                          ) : chunk.type === 'glossary' ? (
                            <BookOpen className="w-3.5 h-3.5 text-teal-800" aria-hidden="true" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                          )}
                          {chunk.kecamatan} ({chunk.tahun})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Hlm. {chunk.page_start ?? '-'}</span>
                        {chunk.table_number && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Tabel {chunk.table_number}</span>
                          </>
                        )}
                        {(chunk.parts_total ?? 1) > 1 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              Bagian {chunk.part}/{chunk.parts_total}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-sm font-medium text-slate-900 leading-snug">
                        {chunk.displayTitle}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 text-[11px]">
                        {chunk.wasContinuationEnriched && (
                          <span className="text-teal-800 font-medium">
                            Diperkaya dari &ldquo;{chunk.title}&rdquo;
                          </span>
                        )}
                        {chunk.isDataPlaceholderOnly && (
                          <span className="text-amber-700">Sel nilai bertanda &ldquo;...&rdquo;</span>
                        )}
                      </div>
                    </div>
                    <span className="text-xs text-teal-800 font-medium shrink-0 mt-1">
                      Periksa
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {selectedChunk && (
          <aside
            aria-label="Detail chunk BPS terpilih"
            className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4 lg:sticky lg:top-4"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="space-y-1 min-w-0">
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {selectedChunk.document} · Hlm. {selectedChunk.page_start ?? '-'}
                  {selectedChunk.parts_total && selectedChunk.parts_total > 1
                    ? ` · Bagian ${selectedChunk.part}/${selectedChunk.parts_total}`
                    : ''}
                </p>
                <h3 className="text-base font-semibold text-slate-900 leading-snug">
                  {selectedChunk.displayTitle}
                </h3>
                {selectedChunk.wasContinuationEnriched && (
                  <p className="text-xs text-teal-800">
                    Judul asli di repositori: &ldquo;{selectedChunk.title}&rdquo; (telah diwarisi
                    judul tabel induknya)
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedChunk(null)}
                aria-label="Tutup panel detail"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {selectedChunk.markdown ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-600">Tabel BPS Terstruktur</p>
                <MarkdownTableView markdown={selectedChunk.markdown} />
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-600">Teks Chunk</p>
                <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap bg-slate-50 border border-slate-200 rounded-md p-3.5">
                  {selectedChunk.text}
                </p>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
