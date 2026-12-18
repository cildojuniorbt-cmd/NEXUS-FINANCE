// Utilidades de datas e relatórios do NEXUS FINANCE (funções puras).

/** Data de hoje no fuso do aparelho ('AAAA-MM-DD'). Evita que depois das 21h (UTC−3) o app já ache que é amanhã. */
export function todayLocal(now: Date = new Date()): string {
  const y = now.getFullYear(), m = String(now.getMonth() + 1).padStart(2, '0'), d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

/** Últimos N meses no formato 'AAAA-MM', do mais recente para o mais antigo. */
export function lastMonths(n: number, today: string = todayLocal()): string[] {
  const [y, m] = today.split('-').map(Number)
  const out: string[] = []
  for (let i = 0; i < n; i++) out.push(new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7))
  return out
}

/** CSV no padrão brasileiro (separador ';' e vírgula decimal), com BOM para o Excel abrir os acentos certo. */
export function toCSV(header: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return ''
    const s = typeof v === 'number' ? v.toFixed(2).replace('.', ',') : String(v)
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  return '﻿' + [header, ...rows].map(r => r.map(cell).join(';')).join('\r\n')
}

/** Status salvo no banco a partir do saldo calculado. */
export function statusFrom(outstanding: number, paid: number): 'open' | 'partial' | 'paid' {
  if (outstanding <= 0.004) return 'paid'
  return paid > 0 ? 'partial' : 'open'
}
