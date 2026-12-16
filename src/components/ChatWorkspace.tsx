import { useState, useRef, useEffect, type FormEvent, type KeyboardEvent } from 'react';
import {
  Send,
  Plus,
  BookOpen,
  Table2,
  AlertCircle,
  ChevronRight,
  Layers,
  FileText,
  History,
  Trash2,
  Download,
} from 'lucide-react';
import type {
  ChatApiResponse,
  ChatTurn,
  RetrievalMode,
  SourceCitation,
} from '../rag/types';
import { MarkdownTableView } from './MarkdownTableView';
import { RichAnswerView } from './RichAnswerView';

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  response?: ChatApiResponse;
  errorText?: string;
  isStreaming?: boolean;
  timestamp: string;
}

interface ChatSessionRecord {
  id: string;
  title: string;
  updatedAt: string;
  kecamatanFilter: string;
  retrievalMode: RetrievalMode;
  messages: ChatMessageItem[];
}

interface ChatWorkspaceProps {
  indexedKecamatans: string[];
  missingKecamatans: string[];
  totalChunks: number;
  onNavigateToAudit: () => void;
}

const STORAGE_KEY = 'kawan_sanggau_sessions_v1';
const MAX_SAVED_SESSIONS = 20;

const STARTER_PROMPTS = [
  {
    label: 'Data Baru: Kecamatan Kembayan 2026',
    prompt: 'Berapa luas wilayah dan jumlah desa di Kecamatan Kembayan?',
    note: 'Ekstraksi baru PDF ke-13 (148 chunk)',
  },
  {
    label: 'Produksi Karet Jangkang',
    prompt: 'Berapa produksi karet di Kecamatan Jangkang tahun 2025?',
    note: 'Tabel Perkebunan · Multi-part disatukan',
  },
  {
    label: 'Perbandingan Multi-Kecamatan',
    prompt: 'Bandingkan luas daerah Kecamatan Sekayam dan Kecamatan Entikong',
    note: 'Retrieval seimbang 2 kecamatan sekaligus',
  },
  {
    label: 'Glosarium Luas Panen',
    prompt: 'Apa definisi luas panen dalam glosarium Kecamatan Kapuas?',
    note: 'Soft-boost glosarium + fallback otomatis',
  },
  {
    label: 'Uji Wilayah Belum Terindeks',
    prompt: 'Berapa jumlah penduduk Kecamatan Parindu tahun 2025?',
    note: 'Guard 4 kecamatan tanpa PDF sumber',
  },
  {
    label: 'Fasilitas Kesehatan Mukok',
    prompt: 'Berapa banyak fasilitas kesehatan di Kecamatan Mukok?',
    note: 'Hibrida BM25 + Gemini Embedding RRF',
  },
];

function formatModeLabel(mode: ChatApiResponse['mode']): string {
  switch (mode) {
    case 'rag':
      return 'RAG Terverifikasi BPS';
    case 'static':
      return 'Balasan Statis Cepat';
    case 'general':
      return 'Jawaban Umum Admin';
    case 'missing_kecamatan':
      return 'Cakupan Wilayah Belum Tersedia';
    case 'out_of_scope':
      return 'Di Luar Cakupan Dokumen';
    case 'retrieval_fallback':
      return 'Sumber Ditemukan (API Generasi Gagal)';
  }
}

function formatRetrievalModeLabel(mode?: RetrievalMode): string {
  return mode === 'hybrid_rrf' ? 'Hibrida RRF' : 'Leksikal BM25';
}

function createEmptySession(): ChatSessionRecord {
  return {
    id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'Percakapan Baru',
    updatedAt: new Date().toISOString(),
    kecamatanFilter: 'all',
    retrievalMode: 'hybrid_rrf',
    messages: [],
  };
}

function loadSavedSessions(): ChatSessionRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s): s is ChatSessionRecord =>
          Boolean(s) &&
          typeof s === 'object' &&
          typeof (s as ChatSessionRecord).id === 'string' &&
          Array.isArray((s as ChatSessionRecord).messages)
      )
      .map((s) => ({
        ...s,
        messages: s.messages.map((m) => ({ ...m, isStreaming: false })),
      }))
      .slice(0, MAX_SAVED_SESSIONS);
  } catch {
    return [];
  }
}

function saveSessionsToStorage(sessions: ChatSessionRecord[]) {
  try {
    // Simpan hanya sesi yang sudah berisi pesan agar daftar riwayat tetap bersih
    const nonEmpty = sessions
      .filter((s) => s.messages.length > 0)
      .slice(0, MAX_SAVED_SESSIONS)
      .map((s) => ({
        ...s,
        messages: s.messages.map((m) => ({ ...m, isStreaming: false })),
      }));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nonEmpty));
  } catch {
    // Abaikan jika kuota localStorage penuh
  }
}

export function ChatWorkspace({
  indexedKecamatans,
  missingKecamatans,
  totalChunks,
  onNavigateToAudit,
}: ChatWorkspaceProps) {
  const [sessions, setSessions] = useState<ChatSessionRecord[]>(() => {
    const saved = loadSavedSessions();
    if (saved.length > 0) return saved;
    return [createEmptySession()];
  });
  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    const saved = loadSavedSessions();
    return saved.length > 0 ? saved[0].id : '';
  });
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? sessions[0];
  const messages = activeSession?.messages ?? [];
  const kecamatanFilter = activeSession?.kecamatanFilter ?? 'all';
  const retrievalMode: RetrievalMode = activeSession?.retrievalMode ?? 'hybrid_rrf';

  // Sinkronkan activeSessionId bila kosong saat pertama kali mount
  useEffect(() => {
    if (!activeSessionId && sessions[0]) {
      setActiveSessionId(sessions[0].id);
    }
  }, [activeSessionId, sessions]);

  // Persistensi otomatis ke localStorage setiap kali sessions berubah
  useEffect(() => {
    saveSessionsToStorage(sessions);
  }, [sessions]);

  const activeMessage =
    messages.find((m) => m.id === selectedMessageId && m.role === 'assistant') ??
    [...messages].reverse().find((m) => m.role === 'assistant') ??
    null;

  const activeSources: SourceCitation[] = activeMessage?.response?.sources ?? [];

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, messages[messages.length - 1]?.content, isLoading]);

  useEffect(() => {
    if (activeSources.length > 0) {
      setExpandedSourceId(activeSources[0].id);
    } else {
      setExpandedSourceId(null);
    }
  }, [activeMessage?.id, activeSources.length]);

  function updateSession(
    sessionId: string,
    updater: (session: ChatSessionRecord) => ChatSessionRecord
  ) {
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? updater(s) : s))
    );
  }

  function setKecamatanFilter(nextKec: string) {
    if (!activeSession) return;
    updateSession(activeSession.id, (s) => ({ ...s, kecamatanFilter: nextKec }));
  }

  function setRetrievalMode(nextMode: RetrievalMode) {
    if (!activeSession) return;
    updateSession(activeSession.id, (s) => ({ ...s, retrievalMode: nextMode }));
  }

  function handleNewSession() {
    if (isLoading) return;
    if (activeSession && activeSession.messages.length === 0) {
      setHistoryOpen(false);
      return;
    }
    const fresh = createEmptySession();
    setSessions((prev) => [fresh, ...prev].slice(0, MAX_SAVED_SESSIONS));
    setActiveSessionId(fresh.id);
    setSelectedMessageId(null);
    setExpandedSourceId(null);
    setInput('');
    setHistoryOpen(false);
  }

  function handleSelectSession(sessionId: string) {
    if (isLoading) return;
    setActiveSessionId(sessionId);
    setSelectedMessageId(null);
    setHistoryOpen(false);
  }

  function handleDeleteSession(sessionId: string) {
    if (isLoading) return;
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== sessionId);
      if (remaining.length === 0) {
        const fresh = createEmptySession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (sessionId === activeSessionId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
    setSelectedMessageId(null);
  }

  function handleExportSessionMarkdown() {
    if (!activeSession || activeSession.messages.length === 0) return;
    const lines: string[] = [
      `# Transkrip Kawan Sanggau — ${activeSession.title}`,
      `Tanggal: ${new Date(activeSession.updatedAt).toLocaleString('id-ID')}`,
      '',
    ];
    for (const msg of activeSession.messages) {
      lines.push(`## ${msg.role === 'user' ? 'Pengguna' : 'Kawan Sanggau'} (${msg.timestamp})`);
      lines.push('');
      lines.push(msg.errorText ? `[Error] ${msg.errorText}` : msg.content);
      if (msg.response && msg.response.sources.length > 0) {
        const docs = Array.from(new Set(msg.response.sources.map((s) => s.document))).join('; ');
        lines.push('');
        lines.push(`> Sumber: ${docs}${msg.response.pages.length ? ` · Hlm. ${msg.response.pages.join(', ')}` : ''}`);
      }
      lines.push('');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kawan-sanggau-${activeSession.id}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function sendQuestion(rawQuestion: string) {
    const question = rawQuestion.trim();
    if (!question || isLoading || !activeSession) return;

    const targetSessionId = activeSession.id;
    const nowTime = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userMsg: ChatMessageItem = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: nowTime,
    };
    const replyId = `a-${Date.now() + 1}`;
    const placeholderAssistant: ChatMessageItem = {
      id: replyId,
      role: 'assistant',
      content: '',
      isStreaming: true,
      timestamp: nowTime,
    };

    const history: ChatTurn[] = activeSession.messages
      .filter((m) => !m.errorText && m.content.trim().length > 0)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    updateSession(targetSessionId, (s) => ({
      ...s,
      title:
        s.messages.length === 0
          ? question.slice(0, 56) + (question.length > 56 ? '…' : '')
          : s.title,
      updatedAt: new Date().toISOString(),
      messages: [...s.messages, userMsg, placeholderAssistant],
    }));

    setSelectedMessageId(replyId);
    setInput('');
    setIsLoading(true);

    const updateAssistantMsg = (
      updater: (msg: ChatMessageItem) => ChatMessageItem
    ) => {
      updateSession(targetSessionId, (s) => ({
        ...s,
        updatedAt: new Date().toISOString(),
        messages: s.messages.map((m) => (m.id === replyId ? updater(m) : m)),
      }));
    };

    try {
      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          history,
          topK: 5,
          kecamatanFilter,
          retrievalMode,
        }),
      });

      if (!res.ok || !res.body) {
        const errPayload = await res.json().catch(() => null);
        const errMsg =
          (errPayload as { error?: { message?: string } } | null)?.error?.message ||
          `Permintaan gagal (HTTP ${res.status}).`;
        updateAssistantMsg((m) => ({
          ...m,
          isStreaming: false,
          errorText: errMsg,
        }));
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let streamCompleted = false;

      const processEventBlock = (block: string) => {
        const lines = block.split('\n');
        let eventType = 'message';
        const dataLines: string[] = [];
        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventType = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
        if (dataLines.length === 0) return;

        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
        } catch {
          return;
        }

        if (eventType === 'sources') {
          const sources = (parsed.sources as SourceCitation[]) ?? [];
          const partialResponse: ChatApiResponse = {
            ok: true,
            question,
            effectiveQuery: parsed.effectiveQuery as string | undefined,
            retrievalMode: (parsed.retrievalMode as RetrievalMode) ?? retrievalMode,
            answer: '',
            mode: (parsed.mode as ChatApiResponse['mode']) ?? 'rag',
            inScope: sources.length > 0,
            topScore: Number(parsed.topScore ?? 0),
            detectedKecamatans: (parsed.detectedKecamatans as string[]) ?? [],
            missingKecamatans: (parsed.missingKecamatans as string[]) ?? [],
            usedGlossaryFallback: Boolean(parsed.usedGlossaryFallback),
            sources,
            pages: (parsed.pages as number[]) ?? [],
            latencyMs: 0,
          };
          updateAssistantMsg((m) => ({
            ...m,
            response: partialResponse,
          }));
          if (sources.length > 0) {
            setExpandedSourceId(sources[0].id);
          }
        } else if (eventType === 'delta') {
          const deltaText = String(parsed.text ?? '');
          if (deltaText) {
            updateAssistantMsg((m) => ({
              ...m,
              content: m.content + deltaText,
            }));
          }
        } else if (eventType === 'done') {
          streamCompleted = true;
          const finalPayload = parsed as unknown as ChatApiResponse;
          updateAssistantMsg((m) => ({
            ...m,
            content: finalPayload.answer || m.content,
            response: finalPayload,
            isStreaming: false,
            timestamp: new Date().toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          }));
        } else if (eventType === 'error') {
          streamCompleted = true;
          const errMessage = String(
            parsed.message ?? 'Gagal menghasilkan jawaban dari Gemini API.'
          );
          updateAssistantMsg((m) => ({
            ...m,
            isStreaming: false,
            errorText: errMessage,
          }));
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const block = buffer.slice(0, boundary).trim();
          buffer = buffer.slice(boundary + 2);
          if (block) processEventBlock(block);
          boundary = buffer.indexOf('\n\n');
        }
      }

      if (buffer.trim()) {
        processEventBlock(buffer.trim());
      }

      if (!streamCompleted) {
        updateAssistantMsg((m) => ({ ...m, isStreaming: false }));
      }
    } catch (error) {
      updateAssistantMsg((m) => ({
        ...m,
        isStreaming: false,
        errorText:
          error instanceof Error
            ? `Koneksi ke server gagal: ${error.message}`
            : 'Koneksi ke server terputus.',
      }));
    } finally {
      setIsLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(input);
    }
  }

  const savedSessionCount = sessions.filter((s) => s.messages.length > 0).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 lg:h-[calc(100vh-57px)] min-h-[600px]">
      {/* Kolom Utama: Area Percakapan */}
      <section
        aria-label="Percakapan Kawan Sanggau"
        className="lg:col-span-7 xl:col-span-8 flex flex-col bg-slate-50 border-b lg:border-b-0 lg:border-r border-slate-200 min-h-[540px] lg:min-h-0"
      >
        {/* Toolbar konteks percakapan + mode retrieval + riwayat sesi */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-3 bg-white border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="flex items-center gap-2">
              <label
                htmlFor="chat-kecamatan-filter"
                className="text-xs font-medium text-slate-600 whitespace-nowrap"
              >
                Wilayah
              </label>
              <select
                id="chat-kecamatan-filter"
                value={kecamatanFilter}
                onChange={(e) => setKecamatanFilter(e.target.value)}
                className="text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 focus:border-teal-700"
              >
                <option value="all">Otomatis ({indexedKecamatans.length} Kec.)</option>
                {indexedKecamatans.map((kec) => (
                  <option key={kec} value={kec}>
                    Kec. {kec}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="chat-retrieval-mode"
                className="text-xs font-medium text-slate-600 whitespace-nowrap"
              >
                Pencarian
              </label>
              <select
                id="chat-retrieval-mode"
                value={retrievalMode}
                onChange={(e) => setRetrievalMode(e.target.value as RetrievalMode)}
                className="text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 focus:border-teal-700"
              >
                <option value="hybrid_rrf">Hibrida RRF (BM25 + Embedding)</option>
                <option value="lexical_bm25">Leksikal BM25 Cepat</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHistoryOpen((prev) => !prev)}
              aria-expanded={historyOpen}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 ${
                historyOpen
                  ? 'bg-teal-50 text-teal-900 border-teal-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              Riwayat ({savedSessionCount})
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleExportSessionMarkdown}
                title="Unduh transkrip sesi (.md)"
                aria-label="Unduh transkrip percakapan"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Ekspor</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleNewSession}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Sesi Baru
            </button>
          </div>
        </div>

        {/* Panel Riwayat Sesi Tersimpan (localStorage) */}
        {historyOpen && (
          <div
            aria-label="Riwayat sesi percakapan tersimpan"
            className="bg-slate-50 border-b border-slate-200 px-5 py-3 space-y-2 max-h-56 overflow-y-auto"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-semibold text-slate-700">
                Sesi Tersimpan di Browser (otomatis bertahan saat muat ulang)
              </span>
              <span className="font-mono tabular-nums">{savedSessionCount} sesi</span>
            </div>
            {sessions.every((s) => s.messages.length === 0) ? (
              <p className="text-xs text-slate-500 py-1">
                Belum ada riwayat percakapan. Kirim pertanyaan pertama untuk menyimpan sesi secara
                otomatis.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-md bg-white overflow-hidden">
                {sessions
                  .filter((s) => s.messages.length > 0 || s.id === activeSession?.id)
                  .map((sess) => {
                    const isCurrent = sess.id === activeSession?.id;
                    const qCount = sess.messages.filter((m) => m.role === 'user').length;
                    return (
                      <div
                        key={sess.id}
                        className={`flex items-center justify-between gap-3 px-3 py-2 text-xs ${
                          isCurrent ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectSession(sess.id)}
                          className="flex-1 text-left min-w-0"
                        >
                          <p
                            className={`truncate ${
                              isCurrent
                                ? 'font-semibold text-teal-900'
                                : 'font-medium text-slate-800'
                            }`}
                          >
                            {sess.title}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {qCount} pertanyaan ·{' '}
                            {new Date(sess.updatedAt).toLocaleString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSession(sess.id)}
                          aria-label={`Hapus sesi ${sess.title}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded transition-colors shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* Daftar Pesan / Layar Awal */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
          {messages.length === 0 ? (
            <div className="max-w-3xl mx-auto pt-3 space-y-8">
              <div className="space-y-2.5">
                <p className="text-xs font-medium text-teal-800 tabular-nums">
                  BPS Kabupaten Sanggau · {totalChunks.toLocaleString('id-ID')} Chunk Terindeks ·
                  Hibrida BM25 + Gemini Embedding RRF · Streaming SSE
                </p>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                  Tanyakan Data Statistik Kecamatan di Kabupaten Sanggau
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
                  Mencakup ekstraksi baru Kecamatan Kembayan 2026 (11/15 kecamatan), 100% pengayaan
                  judul tabel lanjutan, penyatuan otomatis tabel multi-bagian, reranking semantik
                  Gemini Embedding, streaming jawaban real-time, dan riwayat sesi tersimpan.
                </p>
                <p className="text-xs text-slate-500">
                  Tersedia {indexedKecamatans.length} kecamatan ({indexedKecamatans.join(', ')}).
                  Belum tersedia (PDF tidak ada di repositori): {missingKecamatans.join(', ')}.{' '}
                  <button
                    type="button"
                    onClick={onNavigateToAudit}
                    className="text-teal-800 font-medium underline underline-offset-2 hover:text-teal-950"
                  >
                    Lihat laporan audit lengkap
                  </button>
                </p>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-500 mb-3">
                  Contoh Pertanyaan Terkurasi
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => void sendQuestion(item.prompt)}
                      className="text-left p-4 bg-white border border-slate-200 rounded-lg hover:border-teal-700 hover:bg-teal-50/20 transition-colors group"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-sm font-semibold text-slate-900 group-hover:text-teal-900">
                          {item.label}
                        </span>
                        <ChevronRight
                          className="w-4 h-4 text-slate-400 group-hover:text-teal-700 shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2 mb-2">{item.prompt}</p>
                      <span className="text-[11px] text-slate-500">{item.note}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-5">
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] bg-teal-900 text-white rounded-lg px-4 py-3">
                        <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                        <p className="text-[11px] text-teal-200 mt-1.5 text-right tabular-nums">
                          Anda · {msg.timestamp}
                        </p>
                      </div>
                    </div>
                  );
                }

                const isSelected = activeMessage?.id === msg.id;
                const resp = msg.response;
                const sourceCount = resp?.sources.length ?? 0;

                return (
                  <article
                    key={msg.id}
                    className={`bg-white border rounded-lg p-5 transition-colors ${
                      isSelected ? 'border-teal-700' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-900">Kawan Sanggau</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {msg.isStreaming && !msg.content
                            ? 'Mengambil konteks & menyusun jawaban...'
                            : resp
                              ? formatModeLabel(resp.mode)
                              : 'Respons'}
                        </span>
                        {resp?.retrievalMode && resp.sources.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-teal-800 font-medium">
                              {formatRetrievalModeLabel(resp.retrievalMode)}
                            </span>
                          </>
                        )}
                        {resp && resp.topScore > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              Skor {resp.topScore.toFixed(2)}
                            </span>
                          </>
                        )}
                        {resp && resp.latencyMs > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{resp.latencyMs} ms</span>
                          </>
                        )}
                      </div>

                      {sourceCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedMessageId(msg.id)}
                          className={`text-xs font-medium whitespace-nowrap transition-colors ${
                            isSelected
                              ? 'text-teal-800 underline underline-offset-2'
                              : 'text-slate-600 hover:text-teal-800'
                          }`}
                        >
                          Lihat {sourceCount} Sumber BPS
                        </button>
                      )}
                    </div>

                    {msg.errorText ? (
                      <div
                        role="alert"
                        className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-900"
                      >
                        <AlertCircle
                          className="w-4 h-4 text-red-700 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="space-y-1">
                          <p className="font-semibold">Generasi jawaban gagal</p>
                          <p className="text-red-800">{msg.errorText}</p>
                          {sourceCount > 0 && (
                            <p className="text-slate-700 pt-1">
                              Tabel dan potongan dokumen BPS hasil retrieval tetap dapat Anda periksa
                              di panel kanan.
                            </p>
                          )}
                        </div>
                      </div>
                    ) : msg.isStreaming && !msg.content ? (
                      <div aria-live="polite" className="space-y-2.5 py-1">
                        <div className="h-3.5 w-44 bg-slate-200 rounded animate-pulse" />
                        <div className="h-3 w-full bg-slate-100 rounded animate-pulse" />
                        <div className="h-3 w-4/5 bg-slate-100 rounded animate-pulse" />
                      </div>
                    ) : (
                      <RichAnswerView content={msg.content} isStreaming={Boolean(msg.isStreaming)} />
                    )}

                    {resp && (resp.sources.length > 0 || resp.effectiveQuery !== resp.question) && (
                      <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {resp.sources.length > 0 && (
                            <span>
                              Sumber:{' '}
                              {Array.from(new Set(resp.sources.map((s) => s.document))).join('; ')}
                              {resp.pages.length > 0 ? ` · Hlm. ${resp.pages.join(', ')}` : ''}
                            </span>
                          )}
                        </div>
                        {resp.effectiveQuery && resp.effectiveQuery !== resp.question && (
                          <span className="font-mono text-[11px] text-teal-800">
                            Kueri terkontekstualisasi: &ldquo;{resp.effectiveQuery}&rdquo;
                          </span>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Form Input Pertanyaan */}
        <form onSubmit={handleSubmit} className="p-4 bg-white border-t border-slate-200">
          <div className="max-w-3xl mx-auto flex items-end gap-3">
            <div className="flex-1">
              <label htmlFor="chat-question-input" className="sr-only">
                Tulis pertanyaan statistik Kabupaten Sanggau
              </label>
              <textarea
                id="chat-question-input"
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Tanyakan data Kembayan, Jangkang, Kapuas, sekolah, kesehatan, perkebunan, atau bandingkan dua kecamatan..."
                disabled={isLoading}
                className="w-full resize-none rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 disabled:bg-slate-50"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              aria-label="Kirim pertanyaan"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 h-[44px] rounded-md bg-teal-800 text-white text-sm font-medium hover:bg-teal-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              Kirim
            </button>
          </div>
        </form>
      </section>

      {/* Kolom Kanan: Inspektor Sumber & Tabel BPS */}
      <aside
        aria-label="Inspektor Sumber dan Tabel BPS"
        className="lg:col-span-5 xl:col-span-4 bg-white flex flex-col min-h-0"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Sumber &amp; Tabel BPS</h2>
            <p className="text-xs text-slate-500">
              {activeSources.length > 0
                ? `${activeSources.length} konteks teratas · ${formatRetrievalModeLabel(
                    activeMessage?.response?.retrievalMode
                  )}`
                : 'Bukti publikasi dan tabel asli tampil seketika saat streaming'}
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeSources.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <div className="w-10 h-10 rounded-md bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                <BookOpen className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1 max-w-xs mx-auto">
                <p className="text-sm font-medium text-slate-800">Belum ada sumber terpilih</p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Ajukan pertanyaan statistik untuk memeriksa potongan publikasi, skor BM25 dan
                  cosine similarity embedding, nomor halaman, serta tabel Markdown utuh.
                </p>
              </div>
            </div>
          ) : (
            activeSources.map((src, idx) => {
              const isExpanded = expandedSourceId === src.id;
              return (
                <div
                  key={src.id}
                  className="border border-slate-200 rounded-md bg-white overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedSourceId(isExpanded ? null : src.id)}
                    aria-expanded={isExpanded}
                    className="w-full text-left p-3.5 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          #{idx + 1} · {src.kecamatan} ({src.tahun}) ·{' '}
                          {src.type === 'table'
                            ? 'Tabel'
                            : src.type === 'glossary'
                              ? 'Glosarium'
                              : 'Narasi'}{' '}
                          · Hlm. {src.pages.join(', ') || '-'}
                        </p>
                        <p className="text-sm font-semibold text-slate-900 leading-snug">
                          {src.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-600 font-mono tabular-nums">
                          <span>BM25 {src.lexicalScore.toFixed(1)}</span>
                          {src.semanticScore !== undefined && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-teal-800">
                                Embedding {src.semanticScore.toFixed(3)}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>Skor {src.score.toFixed(2)}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-600">
                          {src.stitchedPartsCount > 1 && (
                            <span className="inline-flex items-center gap-1 text-teal-800 font-medium">
                              <Layers className="w-3 h-3" aria-hidden="true" />
                              {src.stitchedPartsCount} bagian tabel disatukan
                            </span>
                          )}
                          {src.wasContinuationEnriched && (
                            <span className="text-teal-800">Judul induk diperkaya</span>
                          )}
                          {src.isDataPlaceholderOnly && (
                            <span className="text-amber-800 font-medium">
                              Sel angka bernilai &ldquo;...&rdquo; di sumber BPS
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-xs text-slate-500 shrink-0 mt-0.5">
                        {isExpanded ? 'Tutup' : 'Buka'}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="px-3.5 pb-4 pt-2 border-t border-slate-100 space-y-3 bg-slate-50/50">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
                        <span>{src.document}</span>
                        {src.matchedTerms.length > 0 && (
                          <span className="font-mono">
                            Cocok: {src.matchedTerms.slice(0, 5).join(', ')}
                          </span>
                        )}
                      </div>

                      {src.markdown ? (
                        <div className="space-y-1.5">
                          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                            <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Pratinjau Tabel BPS
                          </p>
                          <MarkdownTableView markdown={src.markdown} compact />
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            Kutipan Teks Dokumen
                          </p>
                          <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap bg-white border border-slate-200 rounded-md p-3">
                            {src.excerpt}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
