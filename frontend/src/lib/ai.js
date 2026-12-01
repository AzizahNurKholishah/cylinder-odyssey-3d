// Klien AI Groq (kompatibel OpenAI). Atur lewat frontend/.env:
//   VITE_GROQ_API_KEY   kunci API Groq (buat yang baru di console.groq.com)
//   VITE_GROQ_MODEL     model percakapan, mis. openai/gpt-oss-120b
// PENTING: variabel VITE_* ikut tertanam di hasil build (web & APK), jadi bisa dibaca siapa pun
// yang memiliki aplikasinya. Pakai key khusus aplikasi ini dan batas pemakaian di console Groq.
import { buildSystemPrompt } from './rmt.js'

const KEY = import.meta.env.VITE_GROQ_API_KEY || ''
const MODEL = import.meta.env.VITE_GROQ_MODEL || 'openai/gpt-oss-120b'
const BASE = 'https://api.groq.com/openai/v1'
const IS_OSS = /gpt-oss/i.test(MODEL)
const MAX_TURNS = 12
const TIMEOUT_MS = 60000

export const aiReady = !!KEY

function explain(status, detail) {
  if (status === 401) return 'Kunci API ditolak (401). Periksa VITE_GROQ_API_KEY.'
  if (status === 404) return 'Model tidak ditemukan (404). Periksa VITE_GROQ_MODEL.' + (detail ? ` ${detail}` : '')
  if (status === 429) return 'Batas pemakaian tercapai (429). Tunggu sebentar lalu coba lagi.'
  if (status >= 500) return 'Server AI sedang bermasalah. Coba lagi nanti.'
  return `Permintaan gagal (kode ${status}).` + (detail ? ` ${detail}` : '')
}

function textOf(data) {
  const m = data && data.choices && data.choices[0] && data.choices[0].message
  let out = m && m.content
  if (typeof out !== 'string') return ''
  return out.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<think>[\s\S]*$/i, '').trim()
}

// history: [{ role: 'user' | 'assistant', content }]; ctx: { lessonTitle, goal, cardTitle }
export async function askTutor(history, ctx = {}) {
  if (!aiReady) throw new Error('Kunci API belum diisi. Isi VITE_GROQ_API_KEY di frontend/.env lalu jalankan ulang (npm run dev).')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(`${BASE}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'system', content: buildSystemPrompt(ctx) }, ...history.slice(-MAX_TURNS)],
        temperature: 0.6,
        max_tokens: 1500,
        stream: false,
        ...(IS_OSS ? { reasoning_effort: 'medium' } : {}),
      }),
      signal: ctrl.signal,
    })
    if (!res.ok) {
      let detail = ''
      try { const j = await res.json(); detail = (j && j.error && j.error.message) || '' } catch { /* abaikan */ }
      throw new Error(explain(res.status, String(detail).slice(0, 200)))
    }
    const out = textOf(await res.json())
    if (!out) throw new Error('Balasan kosong. Coba kirim ulang.')
    return out
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('Terlalu lama menunggu AI. Coba lagi.')
    if (e instanceof TypeError) throw new Error('Tidak bisa terhubung ke AI. Periksa internet.')
    throw e
  } finally {
    clearTimeout(timer)
  }
}
