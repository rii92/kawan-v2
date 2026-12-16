import { useEffect, useState } from 'react';
import { Play, ChevronDown, ChevronRight, CheckCircle2, XCircle } from 'lucide-react';
import type { BenchmarkSummaryResponse } from '../rag/types';

type BenchFilter = 'all' | 'original_eval' | 'regression_edge' | 'orig_miss';

export function BenchmarkView() {
  const [data, setData] = useState<BenchmarkSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<BenchFilter>('all');
  const [expandedId, setExpandedId] = useState<number | null>(2);

  async function runBenchmark() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/benchmark');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as BenchmarkSummaryResponse;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menjalankan benchmark retrieval.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void runBenchmark();
  }, []);

  const filteredCases = (data?.cases ?? []).filter((item) => {
    if (filter === 'original_eval') return item.category === 'original_eval';
    if (filter === 'regression_edge') return item.category === 'regression_edge';
    if (filter === 'orig_miss')
      return item.category === 'original_eval' && item.originalTrueTopicHit1 === false;
    return true;
  });

  const origTruePct = data
    ? ((data.originalTrueTopicHit1Count / data.totalOriginalCases) * 100).toFixed(1)
    : '0.0';
  const upgradedHit1Pct = data
    ? ((data.upgradedOriginalHit1Count / data.totalOriginalCases) * 100).toFixed(1)
    : '0.0';
  const upgradedHit3Pct = data
    ? ((data.upgradedOriginalHit3Count / data.totalOriginalCases) * 100).toFixed(1)
    : '0.0';

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="space-y-2 max-w-3xl">
          <p className="text-xs font-medium text-teal-800 tabular-nums">
            Pengujian Langsung · {data?.totalOriginalCases ?? 15} Kueri retrieval_eval.json +{' '}
            {data?.totalEdgeCases ?? 7} Uji Regresi Edge-Case
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Uji &amp; Benchmark Akurasi Retrieval
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Menjalankan evaluasi langsung di server atas{' '}
            {(data?.datasetStats.totalChunks ?? 1921).toLocaleString('id-ID')} chunk BPS Kabupaten
            Sanggau ({data?.datasetStats.indexedKecamatans ?? 11}/15 kecamatan, termasuk Kembayan
            2026) dengan rubrik kebenaran topik ketat.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void runBenchmark()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-teal-800 rounded-md hover:bg-teal-900 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          {loading ? 'Menjalankan...' : 'Jalankan Benchmark'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
        >
          Gagal memuat hasil benchmark: {error}
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : (
        data && (
          <>
            {/* Metrik Perbandingan */}
            <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
              <div className="p-5 space-y-1">
                <p className="text-xs text-slate-500">Klaim Asli (Cek Kecamatan)</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-slate-500">
                  {data.originalClaimedHit1Count}/{data.totalOriginalCases}
                </p>
                <p className="text-xs text-slate-500">100,0% (menyesatkan karena hard-filter)</p>
              </div>
              <div className="p-5 space-y-1">
                <p className="text-xs text-slate-500">Akurasi Topik Riil Asli (Top-1)</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-red-700">
                  {data.originalTrueTopicHit1Count}/{data.totalOriginalCases}
                </p>
                <p className="text-xs text-slate-600 tabular-nums">
                  {origTruePct}% · {data.totalOriginalCases - data.originalTrueTopicHit1Count} kueri
                  salah tabel di Top-1
                </p>
              </div>
              <div className="p-5 space-y-1">
                <p className="text-xs text-slate-500">Hybrid RAG Baru (Top-1 / Top-3)</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-teal-800">
                  {data.upgradedOriginalHit1Count}/{data.totalOriginalCases}{' '}
                  <span className="text-sm font-normal text-slate-500">
                    ({data.upgradedOriginalHit3Count}/{data.totalOriginalCases} Top-3)
                  </span>
                </p>
                <p className="text-xs text-slate-600 tabular-nums">
                  {upgradedHit1Pct}% Top-1 · {upgradedHit3Pct}% Top-3
                </p>
              </div>
              <div className="p-5 space-y-1">
                <p className="text-xs text-slate-500">Uji Regresi Edge-Case</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-teal-800">
                  {data.edgeCasesPassedCount}/{data.totalEdgeCases}
                </p>
                <p className="text-xs text-slate-600">
                  Multi-kecamatan, Kembayan 2026, Kapuas 4.2.4, guard &amp; glosarium
                </p>
              </div>
            </div>

            {/* Filter */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Filter kasus benchmark"
                className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200"
              >
                {[
                  { value: 'all' as const, label: `Semua (${data.cases.length})` },
                  { value: 'original_eval' as const, label: `${data.totalOriginalCases} Kueri Asli` },
                  {
                    value: 'orig_miss' as const,
                    label: `Salah di Versi Asli (${data.totalOriginalCases - data.originalTrueTopicHit1Count})`,
                  },
                  {
                    value: 'regression_edge' as const,
                    label: `${data.totalEdgeCases} Uji Regresi`,
                  },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFilter(opt.value)}
                    aria-pressed={filter === opt.value}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      filter === opt.value
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {data.datasetStats.continuationTablesEnriched}/{data.datasetStats.continuationTablesTotal}{' '}
                tabel lanjutan · {data.embeddingIndexReady ? 'Reranker Embedding Siap' : 'BM25 Only'} ·{' '}
                {new Date(data.ranAt).toLocaleTimeString('id-ID')}
              </p>
            </div>

            {/* Tabel Kasus Uji */}
            <div className="border border-slate-200 rounded-lg bg-white overflow-hidden divide-y divide-slate-200">
              {filteredCases.map((item) => {
                const isOpen = expandedId === item.id;
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : item.id)}
                      aria-expanded={isOpen}
                      className="w-full text-left px-4 py-3.5 hover:bg-slate-50 transition-colors grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                    >
                      <div className="md:col-span-6 flex items-start gap-2.5 min-w-0">
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 leading-snug">
                            <span className="font-mono text-xs text-slate-400 mr-2 tabular-nums">
                              #{String(item.id).padStart(2, '0')}
                            </span>
                            {item.question}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Target: {item.expectedTopicLabel}
                          </p>
                        </div>
                      </div>

                      <div className="md:col-span-3 text-xs">
                        {item.category === 'original_eval' ? (
                          <div className="flex items-center gap-1.5">
                            {item.originalTrueTopicHit1 ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-red-700 shrink-0" aria-hidden="true" />
                            )}
                            <span
                              className={
                                item.originalTrueTopicHit1
                                  ? 'text-slate-700'
                                  : 'text-red-700 font-medium'
                              }
                            >
                              Asli: {item.originalTrueTopicHit1 ? 'Top-1 Benar' : 'Top-1 Salah Topik'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-500">Tidak diuji di versi asli</span>
                        )}
                      </div>

                      <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-3 text-xs">
                        <div className="flex items-center gap-1.5">
                          {item.upgradedHit1 ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-red-700 shrink-0" aria-hidden="true" />
                          )}
                          <span
                            className={
                              item.upgradedHit1
                                ? 'text-teal-800 font-semibold'
                                : 'text-red-700 font-semibold'
                            }
                          >
                            Baru: {item.upgradedHit1 ? 'Lolos Top-1' : 'Perlu Cek'}
                          </span>
                        </div>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {item.upgradedTopScore.toFixed(2)}
                        </span>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 space-y-4 text-xs">
                        {item.category === 'original_eval' && item.originalTop1Title && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="bg-white border border-slate-200 rounded-md p-3.5 space-y-1">
                              <p className="font-semibold text-slate-700">
                                Top-1 Repositori Asli (Skor{' '}
                                <span className="font-mono tabular-nums">
                                  {item.originalTop1Score?.toFixed(3)}
                                </span>
                                )
                              </p>
                              <p className="text-slate-900">{item.originalTop1Title}</p>
                              <p className="text-slate-500">
                                Jenis: {item.originalTop1Type} · Klaim eval asli:{' '}
                                {item.originalReportedHit1 ? 'hit1=true' : 'hit1=false'} · Audit
                                topik riil:{' '}
                                <span
                                  className={
                                    item.originalTrueTopicHit1
                                      ? 'text-teal-800 font-medium'
                                      : 'text-red-700 font-medium'
                                  }
                                >
                                  {item.originalTrueTopicHit1 ? 'Benar' : 'Keliru'}
                                </span>
                              </p>
                            </div>
                            <div className="bg-white border border-teal-200 rounded-md p-3.5 space-y-1">
                              <p className="font-semibold text-teal-900">
                                Top-1 Hybrid Engine Baru (Skor{' '}
                                <span className="font-mono tabular-nums">
                                  {item.upgradedTop[0]?.score.toFixed(2) ?? '0.00'}
                                </span>
                                )
                              </p>
                              <p className="text-slate-900">
                                {item.upgradedTop[0]?.title ?? 'Tidak ada hasil'}
                              </p>
                              <p className="text-slate-600">
                                {item.upgradedTop[0]
                                  ? `${item.upgradedTop[0].kecamatan} · ${item.upgradedTop[0].type} · Hlm. ${item.upgradedTop[0].pages.join(', ') || '-'}${
                                      item.upgradedTop[0].stitchedPartsCount > 1
                                        ? ` · ${item.upgradedTop[0].stitchedPartsCount} bagian disatukan`
                                        : ''
                                    }`
                                  : '-'}
                              </p>
                            </div>
                          </div>
                        )}

                        {item.edgeCheckNote && (
                          <p className="text-slate-800 bg-white border border-slate-200 rounded-md p-3">
                            <span className="font-semibold text-teal-800">Catatan Uji Regresi:</span>{' '}
                            {item.edgeCheckNote}
                          </p>
                        )}

                        {item.upgradedTop.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="font-semibold text-slate-600">
                              Top-3 Hasil Hybrid Engine:
                            </p>
                            <ol className="space-y-1.5">
                              {item.upgradedTop.map((t, i) => (
                                <li
                                  key={`${item.id}-${i}`}
                                  className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-3 py-2"
                                >
                                  <span className="text-slate-900">
                                    <span className="font-mono text-slate-400 mr-2">#{i + 1}</span>
                                    {t.title}
                                  </span>
                                  <span className="font-mono text-slate-500 tabular-nums">
                                    {t.kecamatan} · {t.type} · Hlm. {t.pages.join(', ') || '-'} ·{' '}
                                    {t.score.toFixed(2)}
                                  </span>
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )
      )}
    </div>
  );
}
