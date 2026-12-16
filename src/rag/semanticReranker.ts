import fs from 'node:fs';
import path from 'node:path';
import type { GoogleGenAI } from '@google/genai';
import { computeRrfScore, cosineSimilarity } from './engine';
import type { RetrievalResponse, RetrievedChunkResult } from './types';

export const EMBEDDING_MODEL = 'gemini-embedding-2';
export const EMBEDDING_DIM = 256;

interface EmbeddingCacheFile {
  model: string;
  dimension: number;
  vectors: Record<string, number[]>;
}

function l2NormalizeArray(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) sumSq += vec[i] * vec[i];
  const norm = Math.sqrt(sumSq) || 1;
  return vec.map((v) => Math.round((v / norm) * 1e6) / 1e6);
}

export class PersistentSemanticReranker {
  private readonly cachePath: string;
  private readonly cache = new Map<string, number[]>();
  private dirty = false;

  constructor(cachePath = path.resolve(process.cwd(), 'data/embedding-cache.json')) {
    this.cachePath = cachePath;
    this.loadCache();
  }

  private loadCache() {
    try {
      if (!fs.existsSync(this.cachePath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.cachePath, 'utf-8')) as EmbeddingCacheFile;
      if (parsed.model !== EMBEDDING_MODEL || parsed.dimension !== EMBEDDING_DIM || !parsed.vectors) {
        return;
      }
      for (const [id, vec] of Object.entries(parsed.vectors)) {
        if (Array.isArray(vec) && vec.length === EMBEDDING_DIM) {
          this.cache.set(id, vec);
        }
      }
    } catch {
      // Abaikan cache rusak; akan dibangun ulang secara bertahap
    }
  }

  private saveCache() {
    if (!this.dirty) return;
    try {
      const obj: EmbeddingCacheFile = {
        model: EMBEDDING_MODEL,
        dimension: EMBEDDING_DIM,
        vectors: Object.fromEntries(this.cache.entries()),
      };
      fs.writeFileSync(this.cachePath, JSON.stringify(obj), 'utf-8');
      this.dirty = false;
    } catch {
      // Non-fatal
    }
  }

  get cachedCount(): number {
    return this.cache.size;
  }

  private formatChunkForEmbedding(item: RetrievedChunkResult): string {
    const c = item.chunk;
    const cols = c.columns?.length ? `Kolom: ${c.columns.join(', ')}\n` : '';
    return `${c.document} | Kecamatan ${c.kecamatan} (${c.tahun}) | ${c.type}\nJudul: ${c.displayTitle}\n${cols}${item.stitchedText.slice(0, 750)}`;
  }

  async rerank(
    ai: GoogleGenAI | null,
    stage1: RetrievalResponse,
    topK: number
  ): Promise<RetrievalResponse> {
    if (!ai || !stage1.inScope || stage1.results.length === 0) {
      return {
        ...stage1,
        results: stage1.results.slice(0, topK),
      };
    }

    const candidates = stage1.results.slice(0, 12);
    const uncached = candidates.filter((item) => !this.cache.has(item.chunk.id));

    try {
      const contents: Array<{ parts: Array<{ text: string }> }> = [
        { parts: [{ text: stage1.effectiveQuery }] },
        ...uncached.map((item) => ({ parts: [{ text: this.formatChunkForEmbedding(item) }] })),
      ];

      const res = await ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents,
        config: { outputDimensionality: EMBEDDING_DIM },
      });

      const embeddings = res.embeddings ?? [];
      if (embeddings.length !== contents.length || !embeddings[0]?.values) {
        return {
          ...stage1,
          results: stage1.results.slice(0, topK),
        };
      }

      const queryVec = l2NormalizeArray(embeddings[0].values);

      for (let i = 0; i < uncached.length; i++) {
        const vals = embeddings[i + 1]?.values;
        if (vals && vals.length === EMBEDDING_DIM) {
          this.cache.set(uncached[i].chunk.id, l2NormalizeArray(vals));
          this.dirty = true;
        }
      }
      this.saveCache();

      // Hitung cosine similarity semantik setiap kandidat
      const scoredWithSem = candidates.map((item, lexIdx) => {
        const vec = this.cache.get(item.chunk.id);
        const sem = vec ? Math.max(0, cosineSimilarity(queryVec, vec)) : 0;
        return { item, lexRank: lexIdx + 1, sem };
      });

      // Urutkan salinan berdasarkan semantic score untuk mendapatkan semanticRank
      const bySem = [...scoredWithSem].sort((a, b) => b.sem - a.sem);
      const semRankMap = new Map<string, number>();
      bySem.forEach((entry, idx) => semRankMap.set(entry.item.chunk.id, idx + 1));

      // Gabungkan BM25 Rank + Semantic Embedding Rank dengan Reciprocal Rank Fusion (RRF)
      const fused: RetrievedChunkResult[] = scoredWithSem
        .map(({ item, lexRank, sem }) => {
          const semRank = semRankMap.get(item.chunk.id) ?? candidates.length;
          const rrf = computeRrfScore(lexRank, semRank, {
            k: 35,
            lexicalWeight: 0.62,
            semanticWeight: 0.38,
          });
          const lexNorm = Math.min(0.99, 1 - Math.exp(-item.lexicalScore / 12));
          const combinedNorm = Math.min(
            0.99,
            Math.round((0.55 * lexNorm + 0.45 * sem) * 1000) / 1000
          );

          return {
            ...item,
            score: Math.round(rrf * 1000) / 10,
            normalizedScore: combinedNorm,
            semanticScore: Math.round(sem * 1000) / 1000,
            rrfScore: Math.round(rrf * 10000) / 10000,
          };
        })
        .sort((a, b) => (b.rrfScore ?? 0) - (a.rrfScore ?? 0));

      const topResults = fused.slice(0, topK);

      return {
        ...stage1,
        retrievalMode: 'hybrid_rrf',
        results: topResults,
        topScore: topResults[0]?.normalizedScore ?? stage1.topScore,
      };
    } catch {
      // Fallback mulus ke BM25 jika quota 429 atau jaringan embedding sementara gagal
      return {
        ...stage1,
        retrievalMode: 'lexical_bm25',
        results: stage1.results.slice(0, topK),
      };
    }
  }
}
