import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { RawBpsChunk } from '../src/rag/types';

interface TextItem {
  x: number;
  y: number;
  w: number;
  str: string;
}

interface TextLine {
  y: number;
  items: TextItem[];
  text: string;
}

const PDF_PATH = '/tmp/kawan-sanggau/knowledge/pdf_fb3162fe2909075075e06e4b (1).pdf';
const CHUNKS_PATH = path.resolve(process.cwd(), 'data/chunks.jsonl');
const DOC_ID = 'pdf_fb3162fe2909075075e06e4b';
const DOCUMENT_NAME = 'Kecamatan Kembayan Dalam Angka 2026';
const KECAMATAN = 'Kembayan';
const TAHUN = 2026;

function makeId(seed: string): string {
  const hash = crypto.createHash('sha1').update(seed).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
}

function cleanNoiseText(text: string): string {
  return text
    .replace(/https?:\/\/sanggaukab\.bps\.go\.id/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isFooterOrRunningHeader(line: TextLine): boolean {
  const t = line.text.trim();
  if (!t) return true;
  if (/^https?:\/\/sanggaukab\.bps\.go\.id$/i.test(t)) return true;
  if (/^\d+\s+KECAMATAN\s+KEMBAYAN\s+DALAM\s+ANGKA\s+2026$/i.test(t)) return true;
  if (/^KECAMATAN\s+KEMBAYAN\s+DALAM\s+ANGKA\s+2026\s+\d+$/i.test(t)) return true;
  if (/^[IVXLCDM]+\s*$/.test(t)) return true;
  if (/^\d{1,3}\s*$/.test(t) && (line.y < 60 || line.y > 540)) return true;
  return false;
}

function groupIntoLines(items: TextItem[]): TextLine[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: TextLine[] = [];

  for (const item of sorted) {
    const existing = lines.find((l) => Math.abs(l.y - item.y) <= 3.5);
    if (existing) {
      existing.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item], text: '' });
    }
  }

  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    // Gabungkan item yang berdekatan secara horizontal (spasi kecil di kata)
    let text = '';
    for (let i = 0; i < line.items.length; i++) {
      const cur = line.items[i];
      if (i > 0) {
        const prev = line.items[i - 1];
        const gap = cur.x - (prev.x + prev.w);
        text += gap > 1.8 ? ' ' : '';
      }
      text += cur.str;
    }
    line.text = cleanNoiseText(text);
  }

  return lines.filter((l) => l.text.length > 0 && !isFooterOrRunningHeader(l));
}

function parseTableFromLines(
  lines: TextLine[],
  pageNum: number,
  tableId: number
): RawBpsChunk[] | null {
  const titleIdx = lines.findIndex((l) =>
    /^(Tabel|Lanjutan\s+Tabel)\s+\d+(?:[.,]\d+)+/i.test(l.text)
  );
  if (titleIdx === -1) return null;

  // Cari baris indeks kolom "(1) (2) (3)..."
  const colIndexRowIdx = lines.findIndex(
    (l, idx) =>
      idx > titleIdx &&
      idx <= titleIdx + 12 &&
      /\(1\)/.test(l.text) &&
      /\(2\)/.test(l.text)
  );

  if (colIndexRowIdx === -1) return null;

  // Ekstrak nomor tabel & judul lengkap
  const firstTitleLine = lines[titleIdx].text;
  const numMatch = firstTitleLine.match(/^(?:Lanjutan\s+)?Tabel\s+(\d+(?:[.,]\d+)+)/i);
  const tableNumber = numMatch ? numMatch[1].replace(/,/g, '.') : undefined;

  // Gabungkan baris judul sampai sebelum header kolom
  const titleLines: string[] = [firstTitleLine];
  let headerStartIdx = titleIdx + 1;
  for (let i = titleIdx + 1; i < colIndexRowIdx; i++) {
    const l = lines[i];
    // Baris lanjutan judul tabel biasanya sejajar di kolom x ~100..130 atau berlanjut kalimat
    if (
      l.items.length <= 2 &&
      l.items[0].x >= 95 &&
      l.items[0].x <= 135 &&
      !/^(Kode Wilayah|Desa\/Kelurahan|Jenis|Kelompok)/i.test(l.text)
    ) {
      titleLines.push(l.text);
      headerStartIdx = i + 1;
    } else {
      break;
    }
  }
  const fullTitle = titleLines.join(' ').replace(/\s+/g, ' ').trim();

  // Tentukan pusat X setiap kolom dari baris "(1) (2) (3)..."
  const colCenters: number[] = [];
  const colRow = lines[colIndexRowIdx];
  for (const item of colRow.items) {
    if (/^\(\d+\)$/.test(item.str.trim())) {
      colCenters.push(item.x + item.w / 2);
    }
  }
  if (colCenters.length < 2) return null;

  const findColIndex = (xCenter: number): number => {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < colCenters.length; i++) {
      const dist = Math.abs(xCenter - colCenters[i]);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  // Susun nama kolom dari baris header (headerStartIdx .. colIndexRowIdx - 1)
  const colHeaderParts: string[][] = colCenters.map(() => []);
  for (let i = headerStartIdx; i < colIndexRowIdx; i++) {
    for (const item of lines[i].items) {
      const text = item.str.trim();
      if (!text) continue;
      const colIdx = findColIndex(item.x + item.w / 2);
      colHeaderParts[colIdx].push(text);
    }
  }
  const columns = colHeaderParts.map((parts, idx) =>
    parts.join(' ').replace(/\s+/g, ' ').trim() || `Kolom ${idx + 1}`
  );

  // Kumpulkan baris data setelah baris "(1) (2)..." sampai Catatan/Sumber
  const dataRows: string[][] = [];
  const notes: string[] = [];

  for (let i = colIndexRowIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^(Catatan|Sumber|Source|Note)\s*:/i.test(line.text)) {
      notes.push(line.text);
      continue;
    }
    if (notes.length > 0) {
      notes.push(line.text);
      continue;
    }
    // Abaikan sub-label tunggal seperti "Desa" atau "Kelurahan" tanpa nilai kolom lain
    if (line.items.length === 1 && /^(Desa|Kelurahan)$/i.test(line.text)) {
      continue;
    }

    const rowCells = colCenters.map(() => '');
    for (const item of line.items) {
      const s = item.str.trim();
      if (!s) continue;
      const cIdx = findColIndex(item.x + item.w / 2);
      rowCells[cIdx] = rowCells[cIdx] ? `${rowCells[cIdx]} ${s}` : s;
    }

    const nonEmptyCount = rowCells.filter(Boolean).length;
    if (nonEmptyCount >= 2) {
      dataRows.push(rowCells);
    }
  }

  if (dataRows.length === 0) return null;

  // Pecah menjadi maksimal 12 baris per part agar setara dengan chunks.jsonl asli
  const ROWS_PER_PART = 12;
  const partsTotal = Math.max(1, Math.ceil(dataRows.length / ROWS_PER_PART));
  const chunks: RawBpsChunk[] = [];

  for (let partIdx = 0; partIdx < partsTotal; partIdx++) {
    const slice = dataRows.slice(partIdx * ROWS_PER_PART, (partIdx + 1) * ROWS_PER_PART);
    const partNum = partIdx + 1;

    const textRows = slice.map((row) =>
      columns.map((col, idx) => `${col}: ${row[idx] || '-'}`).join('; ')
    );

    const mdHeader = `| ${columns.join(' | ')} |`;
    const mdSep = `|${columns.map(() => '---').join('|')}|`;
    const mdBody = slice.map((row) => `| ${row.map((c) => c || '-').join(' | ')} |`).join('\n');
    const markdown = `${mdHeader}\n${mdSep}\n${mdBody}`;

    const text = [
      `Dokumen: ${DOCUMENT_NAME}`,
      `Kecamatan: ${KECAMATAN}`,
      `Tahun: ${TAHUN}`,
      `Halaman: ${pageNum}`,
      fullTitle,
      `Kolom: ${columns.join('; ')}`,
      'Catatan: -/0 berarti nol/tidak ada; ... berarti data belum tersedia; kosong berarti sel tidak terisi.',
      ...(notes.length ? [notes.join(' ')] : []),
      ...(partsTotal > 1 ? [`Bagian ${partNum} dari ${partsTotal}`] : []),
      ...textRows,
    ].join('\n');

    const chunkKey = `${DOC_ID}:table:${tableId}:${partNum}`;
    chunks.push({
      id: makeId(chunkKey),
      chunk_key: chunkKey,
      type: 'table',
      document: DOCUMENT_NAME,
      page_start: pageNum,
      page_end: pageNum,
      table_id: tableId,
      table_number: tableNumber,
      title: fullTitle,
      caption: fullTitle,
      columns,
      row_count: slice.length,
      part: partNum,
      parts_total: partsTotal,
      text,
      markdown,
      char_count: text.length,
      document_id: DOC_ID,
      source: `${DOC_ID}.pdf`,
      kecamatan: KECAMATAN,
      tahun: TAHUN,
      kabupaten: 'Sanggau',
      document_type: 'Kecamatan Dalam Angka',
    });
  }

  return chunks;
}

async function main() {
  if (!fs.existsSync(PDF_PATH)) {
    throw new Error(`PDF Kembayan tidak ditemukan di ${PDF_PATH}`);
  }

  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(fs.readFileSync(PDF_PATH));
  const doc = await pdfjs.getDocument({ data, verbosity: 0 }).promise;

  const extracted: RawBpsChunk[] = [];
  let tableIdCounter = 1;

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items: TextItem[] = [];

    for (const rawItem of tc.items) {
      if (!('str' in rawItem) || !rawItem.str || !rawItem.str.trim()) continue;
      items.push({
        x: rawItem.transform[4],
        y: rawItem.transform[5],
        w: rawItem.width || 0,
        str: rawItem.str,
      });
    }

    const lines = groupIntoLines(items);
    if (lines.length === 0) continue;

    // 1. Coba parse sebagai tabel terstruktur BPS
    const tableChunks = parseTableFromLines(lines, p, tableIdCounter);
    if (tableChunks && tableChunks.length > 0) {
      extracted.push(...tableChunks);
      tableIdCounter++;
      continue;
    }

    // 2. Lewati halaman gambar/daftar isi/sampul kosong yang terlalu pendek
    const joined = lines.map((l) => l.text).join('\n').trim();
    if (joined.length < 140) continue;
    if (/^(DAFTAR ISI|DAFTAR TABEL|DAFTAR GAMBAR|TIM PENYUSUN|PETA WILAYAH)/i.test(lines[0].text)) {
      continue;
    }
    if (/^Gambar\s+\d+/i.test(lines[0].text) && joined.length < 300) {
      continue;
    }

    // 3. Klasifikasi glossary vs narrative
    const isGlossary =
      /PENJELASAN\s+(UMUM|TEKNIS)|TANDA-TANDA|GLOSARIUM|ISTILAH/i.test(joined.slice(0, 260));
    const title = lines[0].text.slice(0, 120);
    const type = isGlossary ? 'glossary' : 'narrative';
    const text = `Dokumen: ${DOCUMENT_NAME}\n${title}\n${joined}`;
    const chunkKey = `${DOC_ID}:${type}:${p}:1`;

    extracted.push({
      id: makeId(chunkKey),
      chunk_key: chunkKey,
      type,
      document: DOCUMENT_NAME,
      page_start: p,
      page_end: p,
      title,
      part: 1,
      parts_total: 1,
      text,
      char_count: text.length,
      document_id: DOC_ID,
      source: `${DOC_ID}.pdf`,
      kecamatan: KECAMATAN,
      tahun: TAHUN,
      kabupaten: 'Sanggau',
      document_type: 'Kecamatan Dalam Angka',
    });
  }

  // Muat chunks.jsonl eksisting, buang entri DOC_ID lama jika ada (idempoten), lalu gabungkan
  const existingLines = fs
    .readFileSync(CHUNKS_PATH, 'utf-8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as RawBpsChunk)
    .filter((c) => c.document_id !== DOC_ID);

  const merged = [...existingLines, ...extracted];
  fs.writeFileSync(
    CHUNKS_PATH,
    merged.map((c) => JSON.stringify(c)).join('\n') + '\n',
    'utf-8'
  );

  const summary = {
    previousChunks: existingLines.length,
    kembayanAdded: extracted.length,
    kembayanTables: extracted.filter((c) => c.type === 'table').length,
    kembayanNarratives: extracted.filter((c) => c.type === 'narrative').length,
    kembayanGlossaries: extracted.filter((c) => c.type === 'glossary').length,
    newTotalChunks: merged.length,
  };
  console.log('Extraction complete:', JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
