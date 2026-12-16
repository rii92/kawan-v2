/**
 * Bridge kompatibel untuk repositori WhatsApp Bot (whatsapp-web.js) Kawan Sanggau.
 *
 * Cara pakai dari repositori asli:
 *   1. Jalankan server Express ini (npm run dev / npm start) pada port 3000.
 *   2. Pada .env bot WhatsApp, atur:
 *        PYTHON_API_URL=http://127.0.0.1:3000
 *   3. Server ini sudah menyediakan endpoint legacy-compatible:
 *        - GET  /health
 *        - POST /ask
 *        - POST /ask/general
 *      sehingga src/bot.js & src/python-rag.js dapat langsung terhubung tanpa
 *      memerlukan Docker Qdrant, NVIDIA NIM, maupun FastAPI Python terpisah.
 *
 * Atau gunakan modul ini langsung sebagai klien ringan dengan memori sesi per pengirim:
 */

const DEFAULT_API_URL = (process.env.KAWAN_SANGGAU_API_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const sessionHistories = new Map();
const MAX_HISTORY_TURNS = 6;
const MAX_SESSIONS = 500;

export async function forwardWhatsAppMessage(senderId, question) {
  const history = sessionHistories.get(senderId) ?? [];
  const res = await fetch(`${DEFAULT_API_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history, topK: 5 }),
  });

  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data?.error?.message || `HTTP ${res.status}`);
  }

  // Simpan memori multi-turn per nomor WA secara terbatas (bebas memory leak)
  if (sessionHistories.size >= MAX_SESSIONS && !sessionHistories.has(senderId)) {
    const oldestKey = sessionHistories.keys().next().value;
    if (oldestKey !== undefined) sessionHistories.delete(oldestKey);
  }
  const updated = [
    ...history,
    { role: 'user', content: question },
    { role: 'assistant', content: data.answer },
  ].slice(-MAX_HISTORY_TURNS);
  sessionHistories.set(senderId, updated);

  const uniqueDocs = [...new Set((data.sources ?? []).map((s) => s.document))];
  const pageText = data.pages?.length ? `, hlm. ${data.pages.join(', ')}` : '';
  const citation = uniqueDocs.length ? `\n\n_Sumber: ${uniqueDocs.join('; ')}${pageText}_` : '';
  return `${data.answer}${citation}`;
}
