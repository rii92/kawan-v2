import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { enrichChunks } from '../src/rag/engine';
import type { RawBpsChunk } from '../src/rag/types';

const MODEL = 'gemini-embedding-2';
const DIM = 256;
const BATCH_SIZE = 64;

const CHUNKS_PATH = path.resolve(process.cwd(), 'data/chunks.jsonl');
const META_PATH = path.resolve(process.cwd(), 'data/embeddings.meta.json');
const BIN_PATH = path.resolve(process.cwd(), 'data/embeddings.f32');

function l2Normalize(vec: number[]): Float32Array {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq) || 1;
  const out = new Float32Array(vec.length);
  for (let i = 0; i < vec.length; i++) out[i] = vec[i] / norm;
  return out;
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum tersedia di lingkungan untuk membangun indeks embedding.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const rawChunks = fs
    .readFileSync(CHUNKS_PATH, 'utf-8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as RawBpsChunk);

  const chunks = enrichChunks(rawChunks);
  console.log(`Membangun vektor ${MODEL} (dim=${DIM}) untuk ${chunks.length} chunk...`);

  const ids: string[] = [];
  const allVectors = new Float32Array(chunks.length * DIM);
  const started = Date.now();

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const contents = batch.map((c) => {
      const cols = c.columns?.length ? `Kolom: ${c.columns.join(', ')}\n` : '';
      const snippet = c.text.slice(0, 900);
      const docText = `${c.document} | Kecamatan ${c.kecamatan} (${c.tahun}) | ${c.type}\nJudul: ${c.displayTitle}\n${cols}${snippet}`;
      return { parts: [{ text: docText }] };
    });

    let embeddings: Array<{ values?: number[] }> | undefined;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await ai.models.embedContent({
          model: MODEL,
          contents,
          config: { outputDimensionality: DIM },
        });
        embeddings = res.embeddings;
        break;
      } catch (err) {
        if (attempt === 3) throw err;
        await new Promise((r) => setTimeout(r, 1200 * attempt));
      }
    }

    if (!embeddings || embeddings.length !== batch.length) {
      throw new Error(
        `Jumlah embedding tidak cocok pada batch ${i}: dapat ${embeddings?.length}, harap ${batch.length}`
      );
    }

    for (let j = 0; j < batch.length; j++) {
      const vals = embeddings[j].values;
      if (!vals || vals.length !== DIM) {
        throw new Error(`Dimensi embedding tidak valid untuk chunk ${batch[j].id}`);
      }
      const normVec = l2Normalize(vals);
      allVectors.set(normVec, (i + j) * DIM);
      ids.push(batch[j].id);
    }

    const done = Math.min(chunks.length, i + BATCH_SIZE);
    if (done % 320 === 0 || done === chunks.length) {
      console.log(`  Progres: ${done}/${chunks.length} chunk (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    }
  }

  fs.writeFileSync(
    META_PATH,
    JSON.stringify({ model: MODEL, dimension: DIM, count: ids.length, generatedAt: new Date().toISOString(), ids }),
    'utf-8'
  );
  fs.writeFileSync(BIN_PATH, Buffer.from(allVectors.buffer));

  console.log(
    `Selesai! ${ids.length} vektor disimpan ke data/embeddings.f32 (${(allVectors.byteLength / 1024 / 1024).toFixed(2)} MB) dalam ${((Date.now() - started) / 1000).toFixed(1)} detik.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
