import { useEffect, useState } from 'react';
import {
  MessageSquareText,
  ClipboardCheck,
  BarChart3,
  Database,
  Menu,
  X,
} from 'lucide-react';
import { ChatWorkspace } from './components/ChatWorkspace';
import { AuditDocumentationView } from './components/AuditDocumentationView';
import { BenchmarkView } from './components/BenchmarkView';
import { DataExplorerView } from './components/DataExplorerView';

type ActiveView = 'chat' | 'audit' | 'benchmark' | 'explorer';

interface HealthInfo {
  status: string;
  model: string;
  embeddingModel?: string;
  embeddingCacheCount?: number;
  geminiConfigured: boolean;
  dataset: {
    totalChunks: number;
    indexedKecamatans: string[];
    missingKecamatans: string[];
    continuationTablesTotal?: number;
    continuationTablesEnriched: number;
  };
}

const NAV_ITEMS: Array<{
  id: ActiveView;
  label: string;
  breadcrumb: string;
  icon: typeof MessageSquareText;
}> = [
  {
    id: 'chat',
    label: 'Chatbot Statistik',
    breadcrumb: 'Kawan Sanggau / Chatbot Statistik',
    icon: MessageSquareText,
  },
  {
    id: 'audit',
    label: 'Audit & Dokumentasi',
    breadcrumb: 'Kawan Sanggau / Audit & Dokumentasi',
    icon: ClipboardCheck,
  },
  {
    id: 'benchmark',
    label: 'Uji & Benchmark',
    breadcrumb: 'Kawan Sanggau / Uji & Benchmark Retrieval',
    icon: BarChart3,
  },
  {
    id: 'explorer',
    label: 'Eksplorasi Data',
    breadcrumb: 'Kawan Sanggau / Eksplorasi Data BPS',
    icon: Database,
  },
];

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('chat');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [health, setHealth] = useState<HealthInfo | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((json: HealthInfo | null) => {
        if (json) setHealth(json);
      })
      .catch(() => {});
  }, []);

  const currentNav = NAV_ITEMS.find((item) => item.id === activeView) ?? NAV_ITEMS[0];
  const indexedKecamatans = health?.dataset.indexedKecamatans ?? [
    'Balai',
    'Entikong',
    'Jangkang',
    'Kapuas',
    'Kembayan',
    'Meliau',
    'Mukok',
    'Noyan',
    'Sekayam',
    'Tayan Hulu',
    'Toba',
  ];
  const missingKecamatans = health?.dataset.missingKecamatans ?? [
    'Beduai',
    'Bonti',
    'Parindu',
    'Tayan Hilir',
  ];
  const totalChunks = health?.dataset.totalChunks ?? 1921;
  const contTotal = health?.dataset.continuationTablesTotal ?? 185;
  const contEnriched = health?.dataset.continuationTablesEnriched ?? 185;

  function selectView(view: ActiveView) {
    setActiveView(view);
    setMobileNavOpen(false);
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Sidebar Desktop */}
      <aside
        aria-label="Navigasi utama"
        className="hidden md:flex md:flex-col w-64 shrink-0 bg-white border-r border-slate-200"
      >
        <div className="h-[57px] px-5 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={() => selectView('chat')}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Kawan Sanggau
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-teal-800' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-1.5 text-xs text-slate-500">
          <p className="font-semibold text-slate-800">BPS Kabupaten Sanggau</p>
          <p className="tabular-nums">
            {totalChunks.toLocaleString('id-ID')} chunk · {indexedKecamatans.length}/15 kecamatan
          </p>
          <p className="tabular-nums">
            {contEnriched}/{contTotal} tabel lanjutan diperkaya
          </p>
        </div>
      </aside>

      {/* Drawer Navigasi Mobile */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Menu navigasi mobile"
            className="relative z-50 w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col"
          >
            <div className="h-[57px] px-4 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-bold text-slate-900">Kawan Sanggau</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Tutup menu navigasi"
                className="p-2 text-slate-600 hover:text-slate-900 rounded-md"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectView(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                      active
                        ? 'bg-teal-50 text-teal-900'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Area Konten Utama */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-[57px] bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka menu navigasi"
              className="md:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <p className="text-sm font-medium text-slate-700 truncate">{currentNav.breadcrumb}</p>
          </div>

          <div className="flex items-center shrink-0">
            {activeView !== 'benchmark' ? (
              <button
                type="button"
                onClick={() => selectView('benchmark')}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-teal-800 rounded-md hover:bg-teal-900 transition-colors whitespace-nowrap shrink-0"
              >
                Buka Benchmark
              </button>
            ) : (
              <button
                type="button"
                onClick={() => selectView('chat')}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-teal-800 rounded-md hover:bg-teal-900 transition-colors whitespace-nowrap shrink-0"
              >
                Kembali ke Chatbot
              </button>
            )}
          </div>
        </header>

        {/* Viewport Aktif */}
        <main className="flex-1 min-h-0">
          {activeView === 'chat' && (
            <ChatWorkspace
              indexedKecamatans={indexedKecamatans}
              missingKecamatans={missingKecamatans}
              totalChunks={totalChunks}
              onNavigateToAudit={() => selectView('audit')}
            />
          )}
          {activeView === 'audit' && <AuditDocumentationView />}
          {activeView === 'benchmark' && <BenchmarkView />}
          {activeView === 'explorer' && <DataExplorerView />}
        </main>
      </div>
    </div>
  );
}
