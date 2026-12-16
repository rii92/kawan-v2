import 'dotenv/config';
import express, { type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import {
  BoundedCooldownMap,
  HybridBpsRagEngine,
  KAWAN_SANGGAU_SYSTEM_PROMPT,
  STATISTICAL_INTENT_PATTERN,
  getStaticReply,
  runRetrievalBenchmark,
  type OriginalEvalEntry,
} from './src/rag/engine';
import {
  EMBEDDING_DIM,
  EMBEDDING_MODEL,
  PersistentSemanticReranker,
} from './src/rag/semanticReranker';
import { generateAuditMarkdownReport } from './src/rag/auditData';
import type {
  ChatApiResponse,
  ChatTurn,
  ChunkContentType,
  RawBpsChunk,
  RetrievalMode,
  RetrievalResponse,
  SourceCitation,
} from './src/rag/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const GEMINI_MODEL = 'gemini-3.5-flash-lite';

const GENERAL_ADMIN_PROMPT =
  'Kamu adalah admin digital Kawan Sanggau, asisten ramah untuk layanan BPS Kabupaten Sanggau. ' +
  'Jawab dalam bahasa Indonesia yang jelas, ramah, dan ringkas (maksimal 50 kata). ' +
  'Jangan mengarang angka statistik, jadwal, atau kontak resmi yang tidak diketahui. ' +
  'Jika pengguna membutuhkan angka statistik, arahkan untuk menanyakan indikator dan nama kecamatan di Kabupaten Sanggau.';

function loadKnowledgeBase() {
  const chunksPath = path.resolve(__dirname, 'data/chunks.jsonl');
  const evalPath = path.resolve(__dirname, 'data/retrieval_eval.json');
  const rawLines = fs.readFileSync(chunksPath, 'utf-8').trim().split('\n');
  const chunks = rawLines.map((line) => JSON.parse(line) as RawBpsChunk);
  const originalEval = JSON.parse(fs.readFileSync(evalPath, 'utf-8')) as OriginalEvalEntry[];
  return {
    engine: new HybridBpsRagEngine(chunks),
    originalEval,
  };
}

const { engine, originalEval } = loadKnowledgeBase();
const semanticReranker = new PersistentSemanticReranker(
  path.resolve(__dirname, 'data/embedding-cache.json')
);
const cooldownLimiter = new BoundedCooldownMap(900, 2000);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function generateWithGemini(params: {
  input: string;
  systemInstruction: string;
}): Promise<{ text: string; model: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    const err = new Error(
      'GEMINI_API_KEY belum terkonfigurasi di lingkungan server. Periksa panel Settings > Secrets.'
    ) as Error & { code?: string; status?: number };
    err.code = 'config';
    err.status = 503;
    throw err;
  }

  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: params.input,
        system_instruction: params.systemInstruction,
        store: false,
      });
      const text = interaction.output_text?.trim();
      if (!text) {
        const emptyErr = new Error('Model tidak mengembalikan teks jawaban.') as Error & {
          code?: string;
          status?: number;
        };
        emptyErr.code = 'empty_response';
        emptyErr.status = 502;
        throw emptyErr;
      }
      return { text, model: GEMINI_MODEL };
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isRetryable = /429|503|502|timeout|ECONNRESET|temporarily/i.test(msg);
      if (!isRetryable || attempt >= 2) break;
      await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
    }
  }

  throw lastError;
}

function formatHistoryContext(history: ChatTurn[]): string {
  const recent = history.slice(-6);
  if (!recent.length) return '';
  const lines = recent.map(
    (turn) => `${turn.role === 'user' ? 'Pengguna' : 'Kawan Sanggau'}: ${turn.content.slice(0, 400)}`
  );
  return `RIWAYAT PERCAKAPAN SEBELUMNYA (untuk memahami konteks rujukan saja, jangan jadikan sumber angka baru):\n${lines.join('\n')}\n\n`;
}

function toSourceCitations(retrieval: RetrievalResponse): SourceCitation[] {
  return retrieval.results.map((item) => ({
    id: item.chunk.id,
    document: item.chunk.document,
    kecamatan: item.chunk.kecamatan,
    tahun: item.chunk.tahun,
    type: item.chunk.type,
    title: item.chunk.displayTitle,
    wasContinuationEnriched: item.chunk.wasContinuationEnriched,
    isDataPlaceholderOnly: item.chunk.isDataPlaceholderOnly,
    tableNumber: item.chunk.table_number,
    pages: item.stitchedPages,
    score: item.normalizedScore,
    lexicalScore: item.lexicalScore,
    semanticScore: item.semanticScore,
    stitchedPartsCount: item.stitchedPartsCount,
    matchedTerms: item.matchedTerms,
    excerpt: item.stitchedText.slice(0, 650),
    markdown: item.stitchedMarkdown,
  }));
}

function buildContextForLlm(sources: SourceCitation[], rawTexts: string[]): string {
  return sources
    .map((src, idx) => {
      const pageLabel = src.pages.length ? `Halaman ${src.pages.join(', ')}` : 'Halaman tidak diketahui';
      const stitchedNote =
        src.stitchedPartsCount > 1
          ? ` (Digabungkan utuh dari ${src.stitchedPartsCount} bagian tabel)`
          : '';
      const placeholderNote = src.isDataPlaceholderOnly
        ? '\nPERHATIAN: Seluruh kolom angka pada tabel sumber ini bertanda "..." (data belum tersedia di publikasi BPS).'
        : '';
      const bodyText =
        rawTexts[idx].length > 3600 ? `${rawTexts[idx].slice(0, 3600)}\n[...]` : rawTexts[idx];
      return (
        `[Sumber ${idx + 1}]\n` +
        `Dokumen: ${src.document}\n` +
        `Wilayah: Kecamatan ${src.kecamatan} (Publikasi ${src.tahun})\n` +
        `Judul: ${src.title}${stitchedNote}\n` +
        `Jenis: ${src.type} | ${pageLabel}${placeholderNote}\n` +
        `Isi:\n${bodyText}`
      );
    })
    .join('\n\n---\n\n');
}

function parseHistory(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (h: unknown): h is ChatTurn =>
        Boolean(h) &&
        typeof h === 'object' &&
        ((h as ChatTurn).role === 'user' || (h as ChatTurn).role === 'assistant') &&
        typeof (h as ChatTurn).content === 'string'
    )
    .slice(-8);
}

async function runTwoStageRetrieval(params: {
  question: string;
  history: ChatTurn[];
  topK: number;
  kecamatanFilter?: string;
  retrievalModePreference?: RetrievalMode;
}): Promise<RetrievalResponse> {
  const preferLexical = params.retrievalModePreference === 'lexical_bm25';
  const stage1TopK = preferLexical ? params.topK : Math.max(12, params.topK * 2);
  const stage1 = engine.retrieve(params.question, {
    topK: stage1TopK,
    history: params.history,
    kecamatanFilter: params.kecamatanFilter,
    preferLexicalOnly: preferLexical,
  });

  if (preferLexical || !stage1.inScope) {
    return {
      ...stage1,
      results: stage1.results.slice(0, params.topK),
    };
  }

  return semanticReranker.rerank(getGeminiClient(), stage1, params.topK);
}

function sendSseEvent(res: Response, event: string, payload: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const buildHealthPayload = () => {
    const stats = engine.getStats();
    return {
      status: 'ok',
      model: GEMINI_MODEL,
      embeddingModel: EMBEDDING_MODEL,
      embeddingDimension: EMBEDDING_DIM,
      embeddingCacheCount: semanticReranker.cachedCount,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      checks: {
        generation: {
          ok: Boolean(process.env.GEMINI_API_KEY?.trim()),
          model: GEMINI_MODEL,
        },
        retrieval: {
          ok: stats.totalChunks > 0,
          collection: 'hybrid_bps_sanggau_local',
          points: stats.totalChunks,
          vector_size: EMBEDDING_DIM,
          cached_embeddings: semanticReranker.cachedCount,
        },
      },
      dataset: {
        totalChunks: stats.totalChunks,
        indexedKecamatans: stats.indexedKecamatans,
        missingKecamatans: stats.missingKecamatans,
        continuationTablesTotal: stats.continuationTablesTotal,
        continuationTablesEnriched: stats.continuationTablesEnriched,
        multiPartChunks: stats.multiPartChunks,
        placeholderOnlyTables: stats.placeholderOnlyTables,
        byKecamatan: stats.byKecamatan,
      },
    };
  };

  // Endpoint health modern & legacy-compatible (/health untuk bot WhatsApp)
  app.get('/api/health', (_req, res) => res.json(buildHealthPayload()));
  app.get('/health', (_req, res) => res.json(buildHealthPayload()));

  app.get('/api/benchmark', (_req, res) => {
    const summary = runRetrievalBenchmark(engine, originalEval);
    res.json({
      ...summary,
      embeddingIndexReady: semanticReranker.cachedCount > 0 || Boolean(process.env.GEMINI_API_KEY?.trim()),
      embeddingCacheCount: semanticReranker.cachedCount,
    });
  });

  app.get('/api/chunks', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const kecamatan = typeof req.query.kecamatan === 'string' ? req.query.kecamatan : 'all';
    const rawType = typeof req.query.type === 'string' ? req.query.type : 'all';
    const type: ChunkContentType | 'all' =
      rawType === 'table' || rawType === 'narrative' || rawType === 'glossary' ? rawType : 'all';
    const onlyEnriched = req.query.onlyEnriched === 'true';
    const limit = Number.parseInt(String(req.query.limit ?? '30'), 10) || 30;
    const offset = Number.parseInt(String(req.query.offset ?? '0'), 10) || 0;

    const result = engine.browse({ q, kecamatan, type, onlyEnriched, limit, offset });
    res.json({
      ...result,
      stats: engine.getStats(),
    });
  });

  app.get('/api/audit-report', (_req, res) => {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.send(generateAuditMarkdownReport());
  });

  // =========================================================================
  // STREAMING SSE CHAT ENDPOINT (POST /api/chat/stream)
  // =========================================================================
  app.post('/api/chat/stream', async (req, res) => {
    const started = Date.now();
    const question = String(req.body?.question ?? '').trim();
    if (!question) {
      res.status(400).json({ ok: false, error: { code: 'empty_question', message: 'Pertanyaan kosong.' } });
      return;
    }

    const clientIp = req.ip || 'local';
    const cooldown = cooldownLimiter.checkAndTouch(clientIp);
    if (cooldown.limited) {
      res.status(429).json({
        ok: false,
        error: {
          code: 'rate_limit',
          message: `Terlalu cepat. Coba lagi dalam ${Math.ceil(cooldown.retryAfterMs / 1000)} detik.`,
        },
      });
      return;
    }

    const history = parseHistory(req.body?.history);
    const topK = Number.isInteger(req.body?.topK) ? Math.min(8, Math.max(1, req.body.topK)) : 5;
    const kecamatanFilter =
      typeof req.body?.kecamatanFilter === 'string' && req.body.kecamatanFilter !== 'all'
        ? req.body.kecamatanFilter
        : undefined;
    const retrievalModePreference: RetrievalMode =
      req.body?.retrievalMode === 'lexical_bm25' ? 'lexical_bm25' : 'hybrid_rrf';

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const finishInstant = (payload: ChatApiResponse) => {
      sendSseEvent(res, 'sources', {
        sources: payload.sources,
        pages: payload.pages,
        topScore: payload.topScore,
        retrievalMode: payload.retrievalMode,
        effectiveQuery: payload.effectiveQuery,
        detectedKecamatans: payload.detectedKecamatans,
        missingKecamatans: payload.missingKecamatans,
        mode: payload.mode,
      });
      sendSseEvent(res, 'delta', { text: payload.answer });
      sendSseEvent(res, 'done', payload);
      res.end();
    };

    // 1. Balasan statis instan
    const staticReply = getStaticReply(question, engine.indexedKecamatans);
    if (staticReply) {
      finishInstant({
        ok: true,
        question,
        effectiveQuery: question,
        retrievalMode: retrievalModePreference,
        answer: staticReply,
        mode: 'static',
        inScope: true,
        topScore: 1,
        detectedKecamatans: [],
        missingKecamatans: [],
        sources: [],
        pages: [],
        latencyMs: Date.now() - started,
      });
      return;
    }

    // 2. Two-Stage Hybrid Retrieval (BM25 + Gemini Embedding RRF)
    const retrieval = await runTwoStageRetrieval({
      question,
      history,
      topK,
      kecamatanFilter,
      retrievalModePreference,
    });
    const sources = toSourceCitations(retrieval);
    const allPages = Array.from(new Set(sources.flatMap((s) => s.pages))).sort((a, b) => a - b);

    // 3. Guard kecamatan belum terindeks
    if (retrieval.missingKecamatans.length > 0 && retrieval.indexedKecamatans.length === 0) {
      finishInstant({
        ok: true,
        question,
        effectiveQuery: retrieval.effectiveQuery,
        retrievalMode: retrieval.retrievalMode,
        answer:
          retrieval.warningMessage ??
          `Publikasi untuk Kecamatan ${retrieval.missingKecamatans.join(', ')} belum tersedia dalam basis pengetahuan.`,
        mode: 'missing_kecamatan',
        inScope: false,
        topScore: 0,
        detectedKecamatans: retrieval.detectedKecamatans,
        missingKecamatans: retrieval.missingKecamatans,
        sources: [],
        pages: [],
        latencyMs: Date.now() - started,
      });
      return;
    }

    // 4. Out-of-scope statistik vs umum
    if (!retrieval.inScope && STATISTICAL_INTENT_PATTERN.test(question)) {
      finishInstant({
        ok: true,
        question,
        effectiveQuery: retrieval.effectiveQuery,
        retrievalMode: retrieval.retrievalMode,
        answer:
          `Maaf, indikator atau data yang Anda tanyakan belum ditemukan secara spesifik dalam ${engine.indexedKecamatans.length} publikasi Kecamatan Dalam Angka yang terindeks. ` +
          `Coba sebutkan salah satu kecamatan yang tersedia (${engine.indexedKecamatans.join(', ')}) beserta indikator spesifiknya.`,
        mode: 'out_of_scope',
        inScope: false,
        topScore: retrieval.topScore,
        detectedKecamatans: retrieval.detectedKecamatans,
        missingKecamatans: retrieval.missingKecamatans,
        sources: [],
        pages: [],
        latencyMs: Date.now() - started,
      });
      return;
    }

    const mode: ChatApiResponse['mode'] = retrieval.inScope ? 'rag' : 'general';

    // Kirim sumber SEGERA sebelum LLM selesai agar inspektor tabel langsung tampil!
    sendSseEvent(res, 'sources', {
      sources,
      pages: allPages,
      topScore: retrieval.topScore,
      retrievalMode: retrieval.retrievalMode,
      effectiveQuery: retrieval.effectiveQuery,
      detectedKecamatans: retrieval.detectedKecamatans,
      missingKecamatans: retrieval.missingKecamatans,
      usedGlossaryFallback: retrieval.usedGlossaryFallback,
      mode,
    });

    const ai = getGeminiClient();
    if (!ai) {
      sendSseEvent(res, 'error', {
        code: 'config',
        message: 'GEMINI_API_KEY belum terkonfigurasi di server. Periksa panel Settings > Secrets.',
      });
      res.end();
      return;
    }

    const systemInstruction = retrieval.inScope ? KAWAN_SANGGAU_SYSTEM_PROMPT : GENERAL_ADMIN_PROMPT;
    const promptInput = retrieval.inScope
      ? `${formatHistoryContext(history)}` +
        `${retrieval.warningMessage ? `${retrieval.warningMessage}\n\n` : ''}` +
        `KONTEKS DOKUMEN BPS:\n${buildContextForLlm(
          sources,
          retrieval.results.map((r) => r.stitchedText)
        )}\n\n` +
        `PERTANYAAN PENGGUNA:\n${question}\n\n` +
        `Tulis jawaban akurat hanya berdasarkan KONTEKS DOKUMEN BPS di atas.`
      : question;

    try {
      const stream = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: promptInput,
        system_instruction: systemInstruction,
        stream: true,
        store: false,
      });

      let fullText = '';
      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          fullText += event.delta.text;
          sendSseEvent(res, 'delta', { text: event.delta.text });
        }
      }

      if (!fullText.trim()) {
        sendSseEvent(res, 'error', {
          code: 'empty_response',
          message: 'Model tidak menghasilkan teks jawaban.',
        });
        res.end();
        return;
      }

      if (retrieval.warningMessage && retrieval.inScope) {
        const suffix = `\n\nCatatan cakupan: ${retrieval.warningMessage}`;
        fullText += suffix;
        sendSseEvent(res, 'delta', { text: suffix });
      }

      sendSseEvent(res, 'done', {
        ok: true,
        question,
        effectiveQuery: retrieval.effectiveQuery,
        retrievalMode: retrieval.retrievalMode,
        answer: fullText.trim(),
        mode,
        inScope: retrieval.inScope,
        topScore: retrieval.topScore,
        detectedKecamatans: retrieval.detectedKecamatans,
        missingKecamatans: retrieval.missingKecamatans,
        usedGlossaryFallback: retrieval.usedGlossaryFallback,
        sources,
        pages: allPages,
        model: GEMINI_MODEL,
        latencyMs: Date.now() - started,
      } satisfies ChatApiResponse);
      res.end();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menghasilkan jawaban dari Gemini API.';
      sendSseEvent(res, 'error', { code: 'upstream_error', message });
      res.end();
    }
  });

  // =========================================================================
  // STANDARD JSON CHAT ENDPOINT (POST /api/chat) + LEGACY WA BRIDGE (/ask)
  // =========================================================================
  async function handleJsonChat(params: {
    question: string;
    history: ChatTurn[];
    topK: number;
    kecamatanFilter?: string;
    retrievalModePreference?: RetrievalMode;
  }): Promise<{ status: number; body: ChatApiResponse }> {
    const started = Date.now();
    const { question, history, topK, kecamatanFilter, retrievalModePreference } = params;

    if (!question) {
      return {
        status: 400,
        body: {
          ok: false,
          question: '',
          answer: '',
          mode: 'out_of_scope',
          inScope: false,
          topScore: 0,
          detectedKecamatans: [],
          missingKecamatans: [],
          sources: [],
          pages: [],
          latencyMs: Date.now() - started,
          error: { code: 'empty_question', message: 'Silakan tulis pertanyaan terlebih dahulu.' },
        },
      };
    }

    const staticReply = getStaticReply(question, engine.indexedKecamatans);
    if (staticReply) {
      return {
        status: 200,
        body: {
          ok: true,
          question,
          effectiveQuery: question,
          retrievalMode: retrievalModePreference ?? 'hybrid_rrf',
          answer: staticReply,
          mode: 'static',
          inScope: true,
          topScore: 1,
          detectedKecamatans: [],
          missingKecamatans: [],
          sources: [],
          pages: [],
          latencyMs: Date.now() - started,
        },
      };
    }

    const retrieval = await runTwoStageRetrieval({
      question,
      history,
      topK,
      kecamatanFilter,
      retrievalModePreference,
    });
    const sources = toSourceCitations(retrieval);
    const allPages = Array.from(new Set(sources.flatMap((s) => s.pages))).sort((a, b) => a - b);

    if (retrieval.missingKecamatans.length > 0 && retrieval.indexedKecamatans.length === 0) {
      return {
        status: 200,
        body: {
          ok: true,
          question,
          effectiveQuery: retrieval.effectiveQuery,
          retrievalMode: retrieval.retrievalMode,
          answer:
            retrieval.warningMessage ??
            `Publikasi untuk Kecamatan ${retrieval.missingKecamatans.join(', ')} belum tersedia.`,
          mode: 'missing_kecamatan',
          inScope: false,
          topScore: 0,
          detectedKecamatans: retrieval.detectedKecamatans,
          missingKecamatans: retrieval.missingKecamatans,
          sources: [],
          pages: [],
          latencyMs: Date.now() - started,
        },
      };
    }

    if (!retrieval.inScope) {
      if (STATISTICAL_INTENT_PATTERN.test(question)) {
        return {
          status: 200,
          body: {
            ok: true,
            question,
            effectiveQuery: retrieval.effectiveQuery,
            retrievalMode: retrieval.retrievalMode,
            answer:
              `Maaf, indikator atau data yang Anda tanyakan belum ditemukan secara spesifik dalam ${engine.indexedKecamatans.length} publikasi Kecamatan Dalam Angka yang terindeks.`,
            mode: 'out_of_scope',
            inScope: false,
            topScore: retrieval.topScore,
            detectedKecamatans: retrieval.detectedKecamatans,
            missingKecamatans: retrieval.missingKecamatans,
            sources: [],
            pages: [],
            latencyMs: Date.now() - started,
          },
        };
      }

      try {
        const gen = await generateWithGemini({
          input: question,
          systemInstruction: GENERAL_ADMIN_PROMPT,
        });
        return {
          status: 200,
          body: {
            ok: true,
            question,
            effectiveQuery: retrieval.effectiveQuery,
            retrievalMode: retrieval.retrievalMode,
            answer: gen.text,
            mode: 'general',
            inScope: false,
            topScore: retrieval.topScore,
            detectedKecamatans: retrieval.detectedKecamatans,
            missingKecamatans: retrieval.missingKecamatans,
            sources: [],
            pages: [],
            model: gen.model,
            latencyMs: Date.now() - started,
          },
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal menghubungi layanan Gemini.';
        const code = (err as { code?: string })?.code ?? 'upstream_error';
        const status = (err as { status?: number })?.status ?? 502;
        return {
          status,
          body: {
            ok: false,
            question,
            effectiveQuery: retrieval.effectiveQuery,
            retrievalMode: retrieval.retrievalMode,
            answer: '',
            mode: 'general',
            inScope: false,
            topScore: retrieval.topScore,
            detectedKecamatans: retrieval.detectedKecamatans,
            missingKecamatans: retrieval.missingKecamatans,
            sources: [],
            pages: [],
            latencyMs: Date.now() - started,
            error: { code, message },
          },
        };
      }
    }

    const contextText = buildContextForLlm(
      sources,
      retrieval.results.map((r) => r.stitchedText)
    );
    const promptInput =
      `${formatHistoryContext(history)}` +
      `${retrieval.warningMessage ? `${retrieval.warningMessage}\n\n` : ''}` +
      `KONTEKS DOKUMEN BPS:\n${contextText}\n\n` +
      `PERTANYAAN PENGGUNA:\n${question}\n\n` +
      `Tulis jawaban akurat hanya berdasarkan KONTEKS DOKUMEN BPS di atas.`;

    try {
      const gen = await generateWithGemini({
        input: promptInput,
        systemInstruction: KAWAN_SANGGAU_SYSTEM_PROMPT,
      });
      const finalAnswer = retrieval.warningMessage
        ? `${gen.text}\n\nCatatan cakupan: ${retrieval.warningMessage}`
        : gen.text;
      return {
        status: 200,
        body: {
          ok: true,
          question,
          effectiveQuery: retrieval.effectiveQuery,
          retrievalMode: retrieval.retrievalMode,
          answer: finalAnswer,
          mode: 'rag',
          inScope: true,
          topScore: retrieval.topScore,
          detectedKecamatans: retrieval.detectedKecamatans,
          missingKecamatans: retrieval.missingKecamatans,
          usedGlossaryFallback: retrieval.usedGlossaryFallback,
          sources,
          pages: allPages,
          model: gen.model,
          latencyMs: Date.now() - started,
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menghasilkan jawaban dari Gemini API.';
      const code = (err as { code?: string })?.code ?? 'upstream_error';
      const status = (err as { status?: number })?.status ?? 502;
      return {
        status,
        body: {
          ok: false,
          question,
          effectiveQuery: retrieval.effectiveQuery,
          retrievalMode: retrieval.retrievalMode,
          answer: '',
          mode: 'retrieval_fallback',
          inScope: true,
          topScore: retrieval.topScore,
          detectedKecamatans: retrieval.detectedKecamatans,
          missingKecamatans: retrieval.missingKecamatans,
          usedGlossaryFallback: retrieval.usedGlossaryFallback,
          sources,
          pages: allPages,
          latencyMs: Date.now() - started,
          error: { code, message },
        },
      };
    }
  }

  app.post('/api/chat', async (req, res) => {
    const clientIp = req.ip || 'local';
    const cooldown = cooldownLimiter.checkAndTouch(clientIp);
    if (cooldown.limited) {
      res.status(429).json({
        ok: false,
        error: {
          code: 'rate_limit',
          message: `Terlalu cepat. Coba lagi dalam ${Math.ceil(cooldown.retryAfterMs / 1000)} detik.`,
        },
      });
      return;
    }

    const out = await handleJsonChat({
      question: String(req.body?.question ?? '').trim(),
      history: parseHistory(req.body?.history),
      topK: Number.isInteger(req.body?.topK) ? Math.min(8, Math.max(1, req.body.topK)) : 5,
      kecamatanFilter:
        typeof req.body?.kecamatanFilter === 'string' && req.body.kecamatanFilter !== 'all'
          ? req.body.kecamatanFilter
          : undefined,
      retrievalModePreference:
        req.body?.retrievalMode === 'lexical_bm25' ? 'lexical_bm25' : 'hybrid_rrf',
    });
    res.status(out.status).json(out.body);
  });

  // Drop-in compatibility untuk src/python-rag.js (WhatsApp bot asli): POST /ask & POST /ask/general
  app.post('/ask', async (req, res) => {
    const out = await handleJsonChat({
      question: String(req.body?.question ?? '').trim(),
      history: parseHistory(req.body?.history),
      topK: Number.isInteger(req.body?.top_k) ? Math.min(8, Math.max(1, req.body.top_k)) : 5,
    });
    if (!out.body.ok) {
      res.status(out.status).json({ ok: false, question: out.body.question, error: out.body.error });
      return;
    }
    res.json({
      ok: true,
      question: out.body.question,
      answer: out.body.answer,
      in_scope: out.body.inScope,
      top_score: out.body.topScore,
      pages: out.body.pages,
      sources: out.body.sources.map((s) => ({
        document: s.document,
        title: s.title,
        type: s.type,
        score: s.score,
      })),
      model: out.body.model ?? GEMINI_MODEL,
      latency_ms: out.body.latencyMs,
    });
  });

  app.post('/ask/general', async (req, res) => {
    const started = Date.now();
    const question = String(req.body?.question ?? '').trim();
    if (!question) {
      res.status(400).json({ ok: false, error: { code: 'empty_question', message: 'Pertanyaan kosong.' } });
      return;
    }
    try {
      const gen = await generateWithGemini({
        input: question,
        systemInstruction: GENERAL_ADMIN_PROMPT,
      });
      res.json({
        ok: true,
        question,
        answer: gen.text,
        model: gen.model,
        latency_ms: Date.now() - started,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungi Gemini API.';
      res.status(502).json({ ok: false, error: { code: 'upstream_error', message } });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[Kawan Sanggau] Server aktif di http://0.0.0.0:${PORT} (${engine.chunks.length} chunk, ${engine.indexedKecamatans.length}/15 kecamatan, ${semanticReranker.cachedCount} vektor cache)`
    );
  });
}

startServer().catch((error) => {
  console.error('[FATAL] Gagal menjalankan server:', error);
  process.exit(1);
});
