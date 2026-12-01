import { useState } from 'react'
import { MessageCircle, Send } from 'lucide-react'
import { aiReady, askTutor } from '../lib/ai.js'
import { RMT_PHASES, parsePhase } from '../lib/rmt.js'

const STARTERS = ['Bantu aku mulai dari mana?', 'Jelaskan kenapa rumusnya begitu', 'Cek jawabanku ya']

export default function TanyaPembimbing({ lessonTitle, goal, cardTitle }) {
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
      const { phase, text } = parsePhase(raw)
      setMsgs((prev) => [...prev, { role: 'assistant', content: text, phase }])
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-4 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5" aria-label="Tanya Pembimbing">
      <h2 className="flex items-center gap-2 text-lg font-black text-navy"><MessageCircle className="size-5 text-royal" /> Tanya Pembimbing</h2>
      <p className="mt-1 text-sm text-slate-600">Pembimbing membantu lewat pertanyaan, bukan langsung memberi jawaban.</p>

      {!aiReady && (
        <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900 ring-1 ring-amber-200">Fitur ini belum aktif. Isi VITE_GROQ_API_KEY di frontend/.env.</p>
      )}

      {msgs.length === 0 && aiReady && (
        <div className="mt-3 flex flex-wrap gap-2">
          {STARTERS.map((s) => (
            <button key={s} onClick={() => send(s)} className="min-h-9 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-semibold text-royal ring-1 ring-blue-200 hover:bg-blue-100">{s}</button>
          ))}
        </div>
      )}

      {msgs.length > 0 && (
        <ul className="mt-3 max-h-96 space-y-2 overflow-y-auto">
          {msgs.map((m, i) => (
            <li key={i} className={`rounded-xl p-3 text-[0.95rem] leading-relaxed ${m.role === 'user' ? 'ml-8 bg-royal text-white' : 'mr-8 bg-paper ring-1 ring-slate-200'}`}>
              {m.role === 'assistant' && m.phase && RMT_PHASES[m.phase] && (
                <span className="mb-1 inline-block rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wider text-navy" style={{ background: RMT_PHASES[m.phase].color }}>
                  {RMT_PHASES[m.phase].label}
                </span>
              )}
              <p className="whitespace-pre-wrap">{m.content}</p>
            </li>
          ))}
          {busy && <li className="mr-8 rounded-xl bg-paper p-3 text-sm text-slate-500 ring-1 ring-slate-200">Pembimbing sedang berpikir…</li>}
        </ul>
      )}

      {error && <p className="mt-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-800 ring-1 ring-red-200">{error}</p>}

      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); send() }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Tulis pertanyaanmu…"
          disabled={!aiReady || busy}
          aria-label="Pertanyaan untuk pembimbing"
          className="min-h-11 flex-1 rounded-xl bg-white px-3 text-base ring-1 ring-slate-300 focus:ring-2 focus:ring-royal disabled:opacity-60"
        />
        <button type="submit" disabled={!aiReady || busy || !input.trim()} className="flex min-h-11 items-center gap-1 rounded-xl bg-royal px-4 font-bold text-white disabled:opacity-50">
          <Send className="size-4" /> Kirim
        </button>
      </form>
    </section>
  )
}
