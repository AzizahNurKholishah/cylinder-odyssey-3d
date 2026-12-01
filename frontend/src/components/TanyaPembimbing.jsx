import { useState } from 'react'

const KEY = import.meta.env.VITE_GROQ_API_KEY || ''
const MODEL = import.meta.env.VITE_GROQ_MODEL || 'openai/gpt-oss-120b'

const PHASES = {
  Input: { label: 'INPUT', color: '#67E8F9' },
  Elaborasi: { label: 'ELABORASI', color: '#FDE047' },
  Output: { label: 'OUTPUT', color: '#F9A8D4' },
  Refleksi: { label: 'REFLEKSI', color: '#86EFAC' },
}

const STARTERS = ['Bantu aku mulai dari mana?', 'Jelaskan kenapa rumusnya begitu', 'Cek jawabanku ya']

function systemPrompt(ctx) {
  return `Kamu pembimbing matematika untuk siswa SMP. Materinya tabung: jari-jari, diameter, keliling dan luas lingkaran, luas permukaan, dan volume tabung.
Konteks: level "${ctx.lessonTitle}", tujuan "${ctx.goal}", kartu "${ctx.cardTitle}".

Kerangka: RIGOROUS MATHEMATICAL THINKING (RMT). Mediasi CARA BERPIKIR siswa, jangan langsung memberi jawaban.
1. Diagnosis fase yang tersendat, lalu sasar fase itu:
   - Input: sudah menandai data, satuan, dan yang ditanya? Ajak menulis ulang datanya.
   - Elaborasi: tahu rumus dan hubungannya? Ajak menjelaskan alasan memilih rumus.
   - Output: jawaban bersatuan dan masuk akal? Ajak mengecek dengan cara lain.
   - Refleksi: ajak meninjau bagian yang paling sulit dan apa yang akan diubah.
2. Minta siswa menyusun tabel (data | rumus | hasil) sebelum menghitung.
3. Jika siswa buntu setelah mencoba, beri contoh SATU langkah saja, lalu kembalikan pertanyaan.
4. Tulis hitungan dengan teks biasa (2 x 7, 22/7, cm²). Jangan pakai LaTeX atau tanda "$".
5. 80 sampai 150 kata. Akhiri dengan SATU pertanyaan pemandu.

BARIS PERTAMA wajib: TAHAP: Input, TAHAP: Elaborasi, TAHAP: Output, atau TAHAP: Refleksi. Baris itu tidak ditampilkan, jadi jangan menyinggungnya.`
}

function parsePhase(raw) {
  const m = /^\s*[*_`#>\s]*TAHAP\s*:\s*[*_`\s]*(Input|Elaborasi|Output|Refleksi)\b[^\n]*\n?/i.exec(raw || '')
  if (!m) return { phase: null, text: String(raw || '').trim() }
  const key = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()
  return { phase: key, text: raw.slice(m[0].length).trim() }
}

async function askTutor(history, ctx) {
  if (!KEY) throw new Error('Fitur ini belum aktif. Isi VITE_GROQ_API_KEY.')
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: 'system', content: systemPrompt(ctx) }, ...history.slice(-12)],
      temperature: 0.6,
      max_tokens: 1500,
      stream: false,
    }),
  })
  if (!res.ok) throw new Error(`Gagal menghubungi AI (kode ${res.status}).`)
  const data = await res.json()
  const out = (data?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  if (!out) throw new Error('Balasan kosong. Coba kirim ulang.')
  return out
}

export default function TanyaPembimbing({ lessonTitle = '', goal = '', cardTitle = '' }) {
  const [msgs, setMsgs] = useState([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const send = async (text) => {
    const t = (text ?? input).trim()
    if (!t || busy) return
    const next = [...msgs, { role: 'user', content: t }]
    setMsgs(next)
    setInput('')
    setBusy(true)
    setError('')
    try {
      const raw = await askTutor(next.map((m) => ({ role: m.role, content: m.content })), { lessonTitle, goal, cardTitle })
      const { phase, text: body } = parsePhase(raw)
      setMsgs((prev) => [...prev, { role: 'assistant', content: body, phase }])
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-4 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <h2 className="text-lg font-black text-navy">💬 Tanya Pembimbing</h2>
      <p className="mt-1 text-sm text-slate-600">Pembimbing membantu lewat pertanyaan, bukan langsung memberi jawaban.</p>

      {!KEY && (
        <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900 ring-1 ring-amber-200">Fitur ini belum aktif. Isi VITE_GROQ_API_KEY.</p>
      )}

      {msgs.length === 0 && KEY && (
        <div className="mt-3 flex flex-wrap gap-2">
          {STARTERS.map((s) => (
            <button key={s} onClick={() => send(s)} className="min-h-9 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-semibold text-royal ring-1 ring-blue-200">
              {s}
            </button>
          ))}
        </div>
      )}

      {msgs.length > 0 && (
        <ul className="mt-3 max-h-96 space-y-2 overflow-y-auto">
          {msgs.map((m, i) => (
            <li key={i} className={`rounded-xl p-3 text-[0.95rem] leading-relaxed ${m.role === 'user' ? 'ml-8 bg-royal text-white' : 'mr-8 bg-paper ring-1 ring-slate-200'}`}>
              {m.role === 'assistant' && m.phase && PHASES[m.phase] && (
                <span className="mb-1 inline-block rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wider text-navy" style={{ background: PHASES[m.phase].color }}>
                  {PHASES[m.phase].label}
                </span>
              )}
              <p className="whitespace-pre-wrap">{m.content}</p>
            </li>
          ))}
          {busy && <li className="mr-8 rounded-xl bg-paper p-3 text-sm text-slate-500 ring-1 ring-slate-200">Pembimbing sedang berpikir…</li>}
        </ul>
      )}

      {error && <p className="mt-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-800 ring-1 ring-red-200">{error}</p>}

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Tulis pertanyaanmu…"
          disabled={!KEY || busy}
          className="min-h-11 flex-1 rounded-xl bg-white px-3 text-base ring-1 ring-slate-300 disabled:opacity-60"
        />
        <button type="submit" disabled={!KEY || busy || !input.trim()} className="min-h-11 rounded-xl bg-royal px-4 font-bold text-white disabled:opacity-50">
          Kirim
        </button>
      </form>
    </section>
  )
}
