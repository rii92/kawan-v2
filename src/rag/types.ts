export type ChunkContentType = 'table' | 'narrative' | 'glossary';
export type RetrievalMode = 'hybrid_rrf' | 'lexical_bm25';

export interface RawBpsChunk {
  id: string;
  chunk_key: string;
  type: ChunkContentType;
  document: string;
  page_start: number | null;
  page_end: number | null;
  table_id?: number;
  table_number?: string;
  title?: string;
  caption?: string;
  columns?: string[];
  row_count?: number;
  part?: number;
  parts_total?: number;
  text: string;
  markdown?: string;
  char_count: number;
  document_id: string;
  source: string;
  kecamatan: string;
  tahun: number;
  kabupaten: string;
  document_type: string;
}

export interface EnrichedBpsChunk extends RawBpsChunk {
  displayTitle: string;
  wasContinuationEnriched: boolean;
  enrichmentSource?: 'same_document' | 'cross_document_template';
  isDataPlaceholderOnly: boolean;
}

export interface VectorIndexData {
  model: string;
  dimension: number;
  ids: string[];
  vectors: Float32Array;
}

export interface RetrievedChunkResult {
  chunk: EnrichedBpsChunk;
  score: number;
  normalizedScore: number;
  lexicalScore: number;
  semanticScore?: number;
  rrfScore?: number;
  matchedTerms: string[];
  stitchedPartsCount: number;
  stitchedText: string;
  stitchedMarkdown?: string;
  stitchedPages: number[];
}

export interface RetrievalResponse {
  query: string;
  effectiveQuery: string;
  retrievalMode: RetrievalMode;
  detectedKecamatans: string[];
  indexedKecamatans: string[];
  missingKecamatans: string[];
  isDefinitionIntent: boolean;
  usedGlossaryFallback: boolean;
  results: RetrievedChunkResult[];
  inScope: boolean;
  topScore: number;
  warningMessage?: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface SourceCitation {
  id: string;
  document: string;
  kecamatan: string;
  tahun: number;
  type: ChunkContentType;
  title: string;
  wasContinuationEnriched: boolean;
  isDataPlaceholderOnly: boolean;
  tableNumber?: string;
  pages: number[];
  score: number;
  lexicalScore: number;
  semanticScore?: number;
  stitchedPartsCount: number;
  matchedTerms: string[];
  excerpt: string;
  markdown?: string;
}

export interface ChatApiResponse {
  ok: boolean;
  question: string;
  effectiveQuery?: string;
  retrievalMode?: RetrievalMode;
  answer: string;
  mode: 'rag' | 'static' | 'general' | 'missing_kecamatan' | 'out_of_scope' | 'retrieval_fallback';
  inScope: boolean;
  topScore: number;
  detectedKecamatans: string[];
  missingKecamatans: string[];
  usedGlossaryFallback?: boolean;
  sources: SourceCitation[];
  pages: number[];
  model?: string;
  latencyMs: number;
  error?: {
    code: string;
    message: string;
  };
}

export interface BenchmarkCaseResult {
  id: number;
  category: 'original_eval' | 'regression_edge';
  question: string;
  targetKecamatans: string[];
  expectedTopicLabel: string;
  originalReportedHit1?: boolean;
  originalTrueTopicHit1?: boolean;
  originalTop1Title?: string;
  originalTop1Type?: string;
  originalTop1Score?: number;
  upgradedHit1: boolean;
  upgradedHit3: boolean;
  upgradedTopScore: number;
  upgradedTop: Array<{
    score: number;
    lexicalScore: number;
    semanticScore?: number;
    kecamatan: string;
    type: ChunkContentType;
    pages: number[];
    title: string;
    wasContinuationEnriched: boolean;
    stitchedPartsCount: number;
  }>;
  edgeCheckPassed?: boolean;
  edgeCheckNote?: string;
}

export interface BenchmarkSummaryResponse {
  ranAt: string;
  retrievalMode: RetrievalMode;
  embeddingIndexReady: boolean;
  totalOriginalCases: number;
  originalClaimedHit1Count: number;
  originalTrueTopicHit1Count: number;
  upgradedOriginalHit1Count: number;
  upgradedOriginalHit3Count: number;
  totalEdgeCases: number;
  edgeCasesPassedCount: number;
  datasetStats: {
    totalChunks: number;
    indexedKecamatans: number;
    totalKecamatansInSanggau: number;
    continuationTablesTotal: number;
    continuationTablesEnriched: number;
    multiPartChunks: number;
    placeholderOnlyTables: number;
  };
  cases: BenchmarkCaseResult[];
}
