import { useEffect, useRef, useState } from 'react'
import { History, Plus, Trash2 } from 'lucide-react'

const KEY = import.meta.env.VITE_GROQ_API_KEY || ''
const MODEL = import.meta.env.VITE_GROQ_MODEL || 'openai/gpt-oss-120b'
const API_URL = 'https://api.groq.com/openai/v1/chat/completions'
const MAX_SESSIONS = 30

const PHASES = {
  Input: { label: 'INPUT', color: '#67E8F9' },
  Elaborasi: { label: 'ELABORASI', color: '#FDE047' },
  Output: { label: 'OUTPUT', color: '#F9A8D4' },
  Refleksi: { label: 'REFLEKSI', color: '#86EFAC' },
}

const STARTERS = ['Bantu aku mulai dari mana?', 'Jelaskan kenapa rumusnya begitu', 'Cek jawabanku ya']

export function systemPrompt(ctx) {
  return 'Kamu pembimbing matematika untuk siswa SMP. Materinya tabung: jari-jari, diameter, keliling dan luas lingkaran, luas permukaan, dan volume tabung.\n' +
    'Konteks: level "' + ctx.lessonTitle + '", tujuan "' + ctx.goal + '", kartu "' + ctx.cardTitle + '".\n\n' +
    'Kerangka: RIGOROUS MATHEMATICAL THINKING (RMT). Mediasi CARA BERPIKIR siswa, jangan langsung memberi jawaban.\n' +
    '1. Diagnosis fase yang tersendat, lalu sasar fase itu:\n' +
    '   - Input: sudah menandai data, satuan, dan yang ditanya? Ajak menulis ulang datanya.\n' +
    '   - Elaborasi: tahu rumus dan hubungannya? Ajak menjelaskan alasan memilih rumus.\n' +
    '   - Output: jawaban bersatuan dan masuk akal? Ajak mengecek dengan cara lain.\n' +
    '   - Refleksi: ajak meninjau bagian yang paling sulit dan apa yang akan diubah.\n' +
    '2. Minta siswa menyusun tabel (data | rumus | hasil) sebelum menghitung.\n' +
    '3. Jika siswa buntu setelah mencoba, beri contoh SATU langkah saja, lalu kembalikan pertanyaan.\n' +
    '4. Tulis hitungan dengan teks biasa (2 x 7, 22/7, cm2). Jangan pakai LaTeX atau tanda dolar.\n' +
    '5. Pakai format ringkas: paragraf pendek, daftar bila perlu, dan **tebal** untuk istilah penting.\n' +
    '6. 80 sampai 150 kata. Akhiri dengan SATU pertanyaan pemandu.\n\n' +
    'BARIS PERTAMA wajib: TAHAP: Input, TAHAP: Elaborasi, TAHAP: Output, atau TAHAP: Refleksi. Baris itu tidak ditampilkan, jadi jangan menyinggungnya.'
}

// Pisahkan baris TAHAP dari isi balasan
export function parsePhase(raw) {
  const m = /^\s*[*_`#>\s]*TAHAP\s*:\s*[*_`\s]*(Input|Elaborasi|Output|Refleksi)\b[^\n]*\n?/i.exec(raw || '')
  if (!m) return { phase: null, text: String(raw || '').trim() }
  const key = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()
  return { phase: key, text: raw.slice(m[0].length).trim() }
}

// Ambil potongan teks dari satu baris streaming (format SSE)
export function sseDelta(line) {
  if (!line.startsWith('data:')) return null
  const data = line.slice(5).trim()
  if (!data || data === '[DONE]') return null
  try {
    const j = JSON.parse(data)
    return (j && j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content) || null
  } catch (e) {
    return null
  }
}

// Judul percakapan diambil dari pertanyaan pertama
export function makeTitle(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim()
  if (!t) return 'Chat baru'
  return t.length > 40 ? t.slice(0, 40).trimEnd() + '...' : t
}

// Bersihkan data riwayat yang dibaca dari penyimpanan perangkat
export function cleanSessions(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((s) => s && typeof s.id === 'string' && Array.isArray(s.messages))
    .map((s) => ({
      id: s.id,
      title: s.title || 'Chat baru',
      updatedAt: Number(s.updatedAt) || Date.now(),
      messages: s.messages.filter((m) => m && (m.role === 'user' || (m.role === 'assistant' && m.content))),
    }))
    .slice(0, MAX_SESSIONS)
}

function makeSession() {
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    title: 'Chat baru',
    updatedAt: Date.now(),
    messages: [],
  }
}

// Pecah teks inline: tebal dan kode
export function inlineParts(text) {
  return text
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
    .filter(Boolean)
    .map((p, i) => {
      if (p.startsWith('**')) return <strong key={i}>{p.slice(2, -2)}</strong>
      if (p.startsWith('`')) return <code key={i} className="rounded bg-slate-100 px-1 text-[0.9em]">{p.slice(1, -1)}</code>
      return <span key={i}>{p}</span>
    })
}

// Ubah teks markdown sederhana (judul, daftar, paragraf) menjadi blok
export function toBlocks(text) {
  const blocks = []
  let list = null
  for (const raw of String(text).split('\n')) {
    const line = raw.trimEnd()
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line)
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    const head = /^#{1,3}\s+(.*)$/.exec(line)
    if (bullet || num) {
      const type = bullet ? 'ul' : 'ol'
      if (!list || list.type !== type) {
        list = { type, items: [] }
        blocks.push(list)
      }
      list.items.push(bullet ? bullet[1] : num[1])
      continue
    }
    list = null
    if (head) blocks.push({ type: 'h', text: head[1] })
    else if (line.trim() === '') continue
    else blocks.push({ type: 'p', text: line })
  }
  return blocks
}

function Markdown({ text }) {
  return (
    <div className="space-y-2">
      {toBlocks(text).map((b, i) => {
        if (b.type === 'h') return <p key={i} className="font-black text-navy">{inlineParts(b.text)}</p>
        if (b.type === 'ul')
          return <ul key={i} className="list-disc space-y-1 pl-5">{b.items.map((t, j) => <li key={j}>{inlineParts(t)}</li>)}</ul>
        if (b.type === 'ol')
          return <ol key={i} className="list-decimal space-y-1 pl-5">{b.items.map((t, j) => <li key={j}>{inlineParts(t)}</li>)}</ol>
        return <p key={i}>{inlineParts(b.text)}</p>
      })}
    </div>
  )
}

function Avatar({ size = 'size-8' }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return <span className={size + ' grid shrink-0 place-items-center rounded-full bg-navy text-base'} aria-hidden="true">🦉</span>
  }
  return (
    <img
      src={import.meta.env.BASE_URL + 'maskot.png'}
      alt="Maskot"
      onError={() => setFailed(true)}
      className={size + ' shrink-0 rounded-full bg-blue-50 object-contain'}
    />
  )
}

async function streamTutor(history, ctx, onChunk) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: 'system', content: systemPrompt(ctx) }].concat(history.slice(-12)),
      temperature: 0.6,
      max_tokens: 1500,
      stream: true,
    }),
  })
  if (!res.ok) throw new Error('Gagal menghubungi AI (kode ' + res.status + ').')

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  const clean = (s) => s.replace(/<think>[\s\S]*?<\/think>/gi, '')
  let buf = ''
  let acc = ''
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    buf += decoder.decode(chunk.value, { stream: true })
    const lines = buf.split('\n')
    buf = lines.pop()
    for (const line of lines) {
      const d = sseDelta(line.trim())
      if (d) {
        acc += d
        onChunk(clean(acc))
      }
    }
  }
  const final = clean(acc).trim()
  if (!final) throw new Error('Balasan kosong. Coba kirim ulang.')
  onChunk(final)
  return final
}

export default function TanyaPembimbing({ lessonTitle = '', goal = '', cardTitle = '', storageKey = 'cylinder-tanya-v1' }) {
  const [initial] = useState(() => {
    try {
      return cleanSessions(JSON.parse(localStorage.getItem(storageKey)))
    } catch (e) {
      return []
    }
  })
  const [sessions, setSessions] = useState(initial)
  const [activeId, setActiveId] = useState(() => {
    const newest = [...initial].sort((a, b) => b.updatedAt - a.updatedAt)[0]
    return newest ? newest.id : null
  })
  const [showHistory, setShowHistory] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const endRef = useRef(null)

  const sorted = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt)
  const active = sessions.find((s) => s.id === activeId) || null
  const msgs = active ? active.messages : []

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(sessions))
    } catch (e) {
      // penyimpanan penuh atau diblokir: chat tetap jalan
    }
  }, [sessions, storageKey])

  useEffect(() => {
    if (endRef.current) endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [msgs.length, busy])

  const patchSession = (sid, fn) =>
    setSessions((prev) => prev.map((s) => (s.id === sid ? { ...fn(s), updatedAt: Date.now() } : s)))

  const setLastAssistant = (sid, patch) =>
    patchSession(sid, (s) => {
      const m = [...s.messages]
      m[m.length - 1] = { ...m[m.length - 1], ...patch }
      return { ...s, messages: m }
    })

  const newChat = () => {
    const s = makeSession()
    setSessions((prev) => [s, ...prev].slice(0, MAX_SESSIONS))
    setActiveId(s.id)
    setShowHistory(false)
    setError('')
  }

  const selectChat = (id) => {
    setActiveId(id)
    setShowHistory(false)
    setError('')
  }

  const deleteChat = (id) => {
    if (!window.confirm('Hapus percakapan ini?')) return
    setSessions((prev) => prev.filter((s) => s.id !== id))
    if (id === activeId) setActiveId(null)
  }

  const send = async (text) => {
    const t = (text === undefined ? input : text).trim()
    if (!t || busy || !KEY) return

    let sid = activeId
    const exists = !!active
    if (!exists) {
      const s = makeSession()
      sid = s.id
      setSessions((prev) => [s, ...prev].slice(0, MAX_SESSIONS))
      setActiveId(sid)
    }

    const history = (exists ? active.messages : []).concat([{ role: 'user', content: t }])
    patchSession(sid, (s) => ({
      ...s,
      title: s.messages.length === 0 ? makeTitle(t) : s.title,
      messages: history.concat([{ role: 'assistant', content: '', phase: null }]),
    }))
    setInput('')
    setBusy(true)
    setError('')
    try {
      await streamTutor(
        history.map((m) => ({ role: m.role, content: m.content })),
        { lessonTitle, goal, cardTitle },
        (acc) => {
          const parsed = parsePhase(acc)
          const onlyTag = /^\s*TAHAP/i.test(acc) && acc.indexOf('\n') === -1
          setLastAssistant(sid, { content: onlyTag ? '' : parsed.text, phase: parsed.phase })
        }
      )
    } catch (e) {
      patchSession(sid, (s) => ({ ...s, messages: s.messages.slice(0, -1) }))
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-4 overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-blue-50/60 px-4 py-3">
        <Avatar size="size-10" />
        <div className="min-w-0 flex-1">
          <h2 className="font-black text-navy">Tanya Pembimbing</h2>
          <p className="text-xs text-slate-600">Riwayat tersimpan di perangkat ini</p>
        </div>
        <div className="flex gap-1">
          <button
            onClick={() => setShowHistory((v) => !v)}
            aria-expanded={showHistory}
            className="flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-sm font-semibold text-navy hover:bg-white"
          >
            <History className="size-4" /> Riwayat
          </button>
          <button
            onClick={newChat}
            className="flex min-h-9 items-center gap-1 rounded-lg bg-royal px-2.5 text-sm font-semibold text-white"
          >
            <Plus className="size-4" /> Chat baru
          </button>
        </div>
      </header>

      {showHistory && (
        <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto border-b border-slate-200 bg-white">
          {sorted.length === 0 && <li className="p-4 text-sm text-slate-500">Belum ada riwayat.</li>}
          {sorted.map((s) => (
            <li key={s.id} className={'flex items-center gap-2 px-4 py-2.5 ' + (s.id === activeId ? 'bg-blue-50' : '')}>
              <button onClick={() => selectChat(s.id)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm font-semibold text-navy">{s.title}</span>
                <span className="block text-xs text-slate-500">
                  {new Date(s.updatedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                </span>
              </button>
              <button
                onClick={() => deleteChat(s.id)}
                aria-label="Hapus percakapan"
                className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="max-h-[28rem] min-h-40 space-y-3 overflow-y-auto p-4">
        {!KEY && (
          <p className="rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900 ring-1 ring-amber-200">
            Fitur ini belum aktif. Isi VITE_GROQ_API_KEY di secret GitHub.
          </p>
        )}

        {msgs.length === 0 && KEY && (
          <div className="flex flex-wrap gap-2">
            {STARTERS.map((s) => (
              <button key={s} onClick={() => send(s)} className="min-h-9 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-semibold text-royal ring-1 ring-blue-200">
                {s}
              </button>
            ))}
          </div>
        )}

        {msgs.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-royal px-4 py-2.5 text-[0.95rem] text-white">{m.content}</div>
            </div>
          ) : (
            <div key={i} className="flex items-start gap-2">
              <span className="mt-1"><Avatar /></span>
              <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-paper px-4 py-2.5 text-[0.95rem] leading-relaxed ring-1 ring-slate-200">
                {m.phase && PHASES[m.phase] && (
                  <span className="mb-2 inline-block rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wider text-navy" style={{ background: PHASES[m.phase].color }}>
                    {PHASES[m.phase].label}
                  </span>
                )}
                {m.content ? (
                  <Markdown text={m.content} />
                ) : (
                  <span className="flex gap-1 py-1" aria-label="Pembimbing sedang mengetik">
                    <span className="size-2 animate-bounce rounded-full bg-slate-400" />
                    <span className="size-2 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: '150ms' }} />
                    <span className="size-2 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: '300ms' }} />
                  </span>
                )}
              </div>
            </div>
          )
        )}

        {error && <p className="rounded-lg bg-red-50 p-2.5 text-sm text-red-800 ring-1 ring-red-200">{error}</p>}
        <div ref={endRef} />
      </div>

      <form
        className="flex gap-2 border-t border-slate-200 p-3"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Tulis pertanyaanmu..."
          disabled={!KEY || busy}
          className="min-h-11 min-w-0 flex-1 rounded-xl bg-white px-3 text-base ring-1 ring-slate-300 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!KEY || busy || !input.trim()}
          className="min-h-11 shrink-0 rounded-xl bg-royal px-4 font-bold text-white disabled:opacity-50"
        >
          Kirim
        </button>
      </form>
    </section>
  )
    }
