import { describe, expect, it } from 'vitest'
import { buildSystemPrompt, parsePhase } from './rmt.js'

describe('Tanya Pembimbing (RMT)', () => {
  it('memisahkan label tahap dari isi balasan', () => {
    const r = parsePhase('TAHAP: Elaborasi\nCoba tulis rumus keliling dulu.')
    expect(r.phase).toBe('Elaborasi')
    expect(r.text).toBe('Coba tulis rumus keliling dulu.')
  })
  it('tanpa label, isi tetap utuh', () => {
    const r = parsePhase('Halo, ayo mulai.')
    expect(r.phase).toBeNull()
    expect(r.text).toBe('Halo, ayo mulai.')
  })
  it('prompt memuat kerangka RMT dan konteks kartu', () => {
    const p = buildSystemPrompt({ lessonTitle: 'Lembah Lingkaran', goal: 'Hitung luas', cardTitle: 'Keliling' })
    expect(p).toContain('RIGOROUS MATHEMATICAL THINKING')
    expect(p).toContain('Lembah Lingkaran')
    expect(p).toContain('TAHAP: Input')
  })
})
