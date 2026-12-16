import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  BoundedCooldownMap,
  HybridBpsRagEngine,
  KAWAN_SANGGAU_SYSTEM_PROMPT,
  computeRrfScore,
  contextualizeFollowUpQuery,
  cosineSimilarity,
  extractKecamatans,
  getStaticReply,
  runRetrievalBenchmark,
  type OriginalEvalEntry,
} from './engine';
import { normalizeInlineLatexUnits, parseMarkdownBlocks } from '../components/RichAnswerView';
import type { RawBpsChunk } from './types';

function loadRealDataset(): { chunks: RawBpsChunk[]; evalData: OriginalEvalEntry[] } {
  const chunksPath = path.resolve(process.cwd(), 'data/chunks.jsonl');
  const evalPath = path.resolve(process.cwd(), 'data/retrieval_eval.json');
  const chunks = fs
    .readFileSync(chunksPath, 'utf-8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as RawBpsChunk);
  const evalData = JSON.parse(fs.readFileSync(evalPath, 'utf-8')) as OriginalEvalEntry[];
  return { chunks, evalData };
}

const { chunks, evalData } = loadRealDataset();
const engine = new HybridBpsRagEngine(chunks);

test('dataset loads all 1,921 chunks (11 kecamatans incl. Kembayan 2026) and enriches 100% Lanjutan Tabel', () => {
  const stats = engine.getStats();
  assert.equal(stats.totalChunks, 1921);
  assert.equal(stats.indexedKecamatansCount, 11);
  assert.equal(stats.indexedKecamatans.includes('Kembayan'), true);
  assert.deepEqual(stats.missingKecamatans, ['Beduai', 'Bonti', 'Parindu', 'Tayan Hilir']);
  assert.equal(
    stats.continuationTablesEnriched,
    stats.continuationTablesTotal,
    `Expected 100% Lanjutan Tabel enrichment (${stats.continuationTablesTotal}), got ${stats.continuationTablesEnriched}`
  );
  assert.ok(stats.continuationTablesEnriched >= 164);
  assert.ok(stats.multiPartChunks >= 500);
});

test('12 previously un-enriched Lanjutan Tabel (Kapuas 4.2.4 & OCR typo 7,1.4) are now enriched', () => {
  const kapuas424 = engine.chunks.filter(
    (c) => c.kecamatan === 'Kapuas' && c.table_number === '4.2.4' && c.wasContinuationEnriched
  );
  assert.ok(kapuas424.length >= 11, `Expected >=11 enriched Kapuas 4.2.4 chunks, got ${kapuas424.length}`);
  assert.ok(/kesehatan/i.test(kapuas424[0].displayTitle));

  const kapuas714 = engine.chunks.find(
    (c) => c.kecamatan === 'Kapuas' && /^Lanjutan\s+Tabel\s+7,1\.4/i.test(c.title || '')
  );
  assert.ok(kapuas714, 'Expected Kapuas Lanjutan Tabel 7,1.4 chunk to exist');
  assert.equal(kapuas714.wasContinuationEnriched, true);
  assert.equal(kapuas714.table_number, '7.1.4');
  assert.ok(/Anggaran dan Pendapatan Belanja Desa/i.test(kapuas714.displayTitle));
});

test('newly extracted Kembayan 2026 PDF retrieves accurate tables and narratives', () => {
  const res = engine.retrieve('Berapa luas wilayah Kecamatan Kembayan menurut desa?');
  assert.equal(res.inScope, true);
  assert.ok(res.results.length > 0);
  assert.equal(res.results[0].chunk.kecamatan, 'Kembayan');
  assert.equal(res.results[0].chunk.tahun, 2026);
  assert.ok(/luas/i.test(res.results[0].chunk.displayTitle));
});

test('extractKecamatans detects multiple kecamatans including Kembayan and flags 4 unindexed ones', () => {
  const comparison = extractKecamatans('Bandingkan luas daerah Kecamatan Sekayam dan Kecamatan Kembayan');
  assert.deepEqual(comparison.all, ['Sekayam', 'Kembayan']);
  assert.deepEqual(comparison.indexed, ['Sekayam', 'Kembayan']);
  assert.deepEqual(comparison.missing, []);

  const multiWord = extractKecamatans('Perbandingan Kecamatan Tayan Hulu dengan Tayan Hilir dan Parindu');
  assert.deepEqual(multiWord.all, ['Tayan Hulu', 'Tayan Hilir', 'Parindu']);
  assert.deepEqual(multiWord.indexed, ['Tayan Hulu']);
  assert.deepEqual(multiWord.missing, ['Tayan Hilir', 'Parindu']);
});

test('multi-kecamatan retrieval returns balanced sources from both kecamatans', () => {
  const res = engine.retrieve('Bandingkan luas daerah Kecamatan Sekayam dan Kecamatan Entikong', { topK: 6 });
  assert.equal(res.inScope, true);
  const kecs = new Set(res.results.map((r) => r.chunk.kecamatan));
  assert.equal(kecs.has('Sekayam'), true);
  assert.equal(kecs.has('Entikong'), true);
});

test('unindexed kecamatan guard rejects transparently with list of 11 available kecamatans', () => {
  const res = engine.retrieve('Berapa jumlah penduduk Kecamatan Parindu tahun 2025?');
  assert.equal(res.inScope, false);
  assert.deepEqual(res.missingKecamatans, ['Parindu']);
  assert.ok(res.warningMessage && res.warningMessage.includes('Parindu'));
  assert.ok(res.warningMessage && res.warningMessage.includes('Kembayan'));
});

test('follow-up contextualizer inherits kecamatan and indicator from prior turn', () => {
  const history = [
    { role: 'user' as const, content: 'Berapa luas daerah Kecamatan Sekayam?' },
    { role: 'assistant' as const, content: 'Luas daerah Kecamatan Sekayam adalah...' },
  ];
  const followUp1 = contextualizeFollowUpQuery('Kalau desa yang paling luas?', history);
  assert.ok(followUp1.includes('Sekayam'), `Expected Sekayam in "${followUp1}"`);

  const followUp2 = contextualizeFollowUpQuery('Kalau Kecamatan Entikong?', history);
  assert.ok(followUp2.includes('Entikong') && /luas/i.test(followUp2), `Unexpected rewrite: "${followUp2}"`);
});

test('multi-part table stitching merges sibling parts of split tables', () => {
  const res = engine.retrieve('Berapa jumlah penduduk Kecamatan Entikong menurut desa?', { topK: 5 });
  assert.equal(res.inScope, true);
  const top = res.results[0];
  assert.ok(top);
  assert.equal(top.chunk.kecamatan, 'Entikong');
  assert.ok(top.stitchedPartsCount >= 1);
  if ((top.chunk.parts_total ?? 1) > 1) {
    assert.equal(top.stitchedPartsCount, top.chunk.parts_total);
  }
});

test('glossary fallback avoids zero-result trap when definition term is outside glossary chunks', () => {
  const res = engine.retrieve(
    'Apa penjelasan mengenai kepadatan penduduk dan rasio jenis kelamin di Kecamatan Sekayam?'
  );
  assert.equal(res.inScope, true);
  assert.ok(res.results.length > 0);
});

test('static reply dynamically lists 11 kecamatans incl. Kembayan and does not hijack "oke"', () => {
  const reply = getStaticReply('halo', engine.indexedKecamatans);
  assert.ok(reply);
  assert.ok(reply.includes('11 kecamatan'));
  assert.ok(reply.includes('Kembayan'));
  assert.equal(getStaticReply('oke', engine.indexedKecamatans), null);
  assert.ok(getStaticReply('terima kasih', engine.indexedKecamatans)?.includes('Kabupaten Sanggau'));
});

test('BoundedCooldownMap enforces cooldown and prevents unbounded memory growth', () => {
  const map = new BoundedCooldownMap(5000, 3);
  assert.equal(map.checkAndTouch('u1', 1000).limited, false);
  assert.equal(map.checkAndTouch('u1', 3000).limited, true);
  assert.equal(map.checkAndTouch('u1', 6500).limited, false);

  map.checkAndTouch('u2', 6600);
  map.checkAndTouch('u3', 6700);
  map.checkAndTouch('u4', 6800);
  assert.ok(map.size <= 3, `Expected bounded size <= 3, got ${map.size}`);
});

test('system prompt fixes stray double-quote syntax artifact from original rag.py', () => {
  assert.equal(KAWAN_SANGGAU_SYSTEM_PROMPT.includes('"KESESUAIAN WAKTU: ""'), false);
  assert.ok(KAWAN_SANGGAU_SYSTEM_PROMPT.includes('KESESUAIAN WAKTU'));
});

test('cosineSimilarity computes exact normalized similarity and handles zero vectors', () => {
  assert.ok(Math.abs(cosineSimilarity([1, 0, 0], [1, 0, 0]) - 1) < 1e-6);
  assert.ok(Math.abs(cosineSimilarity([1, 0, 0], [0, 1, 0]) - 0) < 1e-6);
  assert.ok(Math.abs(cosineSimilarity([3, 4], [6, 8]) - 1) < 1e-6);
  assert.equal(cosineSimilarity([0, 0], [1, 2]), 0);
});

test('computeRrfScore rewards candidates ranked high in both lexical and semantic streams', () => {
  const bothTop = computeRrfScore(1, 1);
  const lexOnly = computeRrfScore(1, null);
  const semOnly = computeRrfScore(null, 1);
  const lowerBoth = computeRrfScore(10, 10);
  assert.ok(bothTop > lexOnly);
  assert.ok(bothTop > semOnly);
  assert.ok(lexOnly > semOnly); // lexicalWeight (0.62) > semanticWeight (0.38)
  assert.ok(bothTop > lowerBoth);
});

test('parseMarkdownBlocks parses headings, paragraphs, lists, and pipe tables safely', () => {
  const md = [
    '## Ringkasan Kembayan',
    '',
    'Total luas wilayah **Kecamatan Kembayan** adalah `610,80` km2.',
    '',
    '- Desa Tanjung Merpati: 120 km2',
    '- Desa Kelompu: 85 km2',
    '',
    '| Desa | Luas |',
    '| --- | --- |',
    '| Kelompu | 85 |',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'ul');
  assert.equal(blocks[3].type, 'table');
  assert.equal(normalizeInlineLatexUnits('610,80 $\\text{km}^2$'), '610,80 km²');
});

test('topic-accurate benchmark achieves 15/15 Hit@1 and passes all 7 regression edge cases', () => {
  const summary = runRetrievalBenchmark(engine, evalData);
  assert.equal(summary.totalOriginalCases, 15);
  assert.equal(summary.originalClaimedHit1Count, 15);
  assert.ok(
    summary.originalTrueTopicHit1Count < summary.originalClaimedHit1Count,
    `Expected original true topic Hit@1 < 15, got ${summary.originalTrueTopicHit1Count}`
  );
  assert.equal(
    summary.upgradedOriginalHit1Count,
    15,
    `Expected upgraded Hit@1 = 15/15, got ${summary.upgradedOriginalHit1Count}/15`
  );
  assert.equal(
    summary.upgradedOriginalHit3Count,
    15,
    `Expected upgraded Hit@3 = 15/15, got ${summary.upgradedOriginalHit3Count}/15`
  );
  assert.equal(summary.totalEdgeCases, 7);
  assert.equal(summary.edgeCasesPassedCount, 7);
});
