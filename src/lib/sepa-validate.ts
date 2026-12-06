// Validation and normalisation helpers for SEPA data (IBAN, dates, amounts, bank days).

export function normalizeIban(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase()
}

/** ISO 13616 mod-97 checksum check. Accepts spaces and lowercase. */
export function isValidIban(raw: string): boolean {
  const iban = normalizeIban(raw)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  if (iban.startsWith('DE') && iban.length !== 22) return false
  const rearranged = iban.slice(4) + iban.slice(0, 4)
  let remainder = 0
  for (const ch of rearranged) {
    const digits = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch
    for (const d of digits) remainder = (remainder * 10 + Number(d)) % 97
  }
  return remainder === 1
}

// ── Mandate reference ──

const MANDATE_REFERENCE_PATTERN = /^[A-Za-z0-9+?/\-:().,']{1,35}$/

/** SEPA allows at most 35 characters from a restricted set; we also reject spaces. */
export function isValidMandateReference(raw: string): boolean {
  return MANDATE_REFERENCE_PATTERN.test(raw.trim())
}

/** Banks compare mandate references case-insensitively, so duplicates are detected on this key. */
export function mandateReferenceKey(raw: string): string {
  return raw.trim().toUpperCase()
}

/**
 * Proposes a reference built from the member number: `M` + number (padded to 6 digits) + `-001`.
 * The counter is raised until the reference is not in `taken` (keys from `mandateReferenceKey`).
 * Returns null without a usable member number.
 */
export function suggestMandateReference(mitgliedsnummer: string, taken: { has(key: string): boolean }): string | null {
  const nr = mitgliedsnummer.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  if (!nr) return null
  const base = `M${/^\d+$/.test(nr) ? nr.padStart(6, '0') : nr}`
  if (base.length > 31) return null
  for (let i = 1; i <= 999; i++) {
    const ref = `${base}-${String(i).padStart(3, '0')}`
    if (!taken.has(ref)) return ref
  }
  return null
}

function toIso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function dateToIso(d: Date): string {
  return toIso(d.getFullYear(), d.getMonth() + 1, d.getDate())
}

export function isoToDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/**
 * Accepts `YYYY-MM-DD` (optionally followed by a time) or German `T.M.JJJJ`
 * and returns `YYYY-MM-DD`, or null if the value is not a real calendar date.
 */
export function normalizeDate(raw: string): string | null {
  const s = raw.trim()
  let y: number, m: number, d: number
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(s)
  const de = /^(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})$/.exec(s)
  if (iso) { y = +iso[1]; m = +iso[2]; d = +iso[3] }
  else if (de) { y = +de[3]; m = +de[2]; d = +de[1] }
  else return null
  const date = new Date(y, m - 1, d)
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null
  return toIso(y, m, d)
}

/** Parses "60", "60,00", "1.234,56", "60.5", "60 €". Returns null unless it is a positive amount with at most 2 decimals. */
export function parseAmount(raw: string): number | null {
  let s = raw.replace(/€|EUR/gi, '').replace(/\s+/g, '')
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  const n = Number(s)
  return n > 0 ? n : null
}

// ── Bank days (TARGET calendar) ──

function easterSunday(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

/** True on days the TARGET system settles: Mon–Fri except its six fixed holidays. */
export function isBankDay(date: Date): boolean {
  const dow = date.getDay()
  if (dow === 0 || dow === 6) return false
  const m = date.getMonth() + 1
  const d = date.getDate()
  if ((m === 1 && d === 1) || (m === 5 && d === 1) || (m === 12 && (d === 25 || d === 26))) return false
  const easter = easterSunday(date.getFullYear())
  const goodFriday = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() - 2)
  const easterMonday = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() + 1)
  const iso = dateToIso(date)
  return iso !== dateToIso(goodFriday) && iso !== dateToIso(easterMonday)
}

function nextBankDayOnOrAfter(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  while (!isBankDay(d)) d.setDate(d.getDate() + 1)
  return d
}

/** Earliest collection date: the next bank day after today (SEPA CORE needs one bank day lead time). */
export function earliestCollectionDate(today = new Date()): Date {
  return nextBankDayOnOrAfter(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1))
}

export function isSelectableCollectionDate(date: Date, today = new Date()): boolean {
  return isBankDay(date) && date >= earliestCollectionDate(today)
}

/** First bank day of next month, but never earlier than the earliest possible date. */
export function defaultCollectionDate(today = new Date()): string {
  const firstOfNext = nextBankDayOnOrAfter(new Date(today.getFullYear(), today.getMonth() + 1, 1))
  const earliest = earliestCollectionDate(today)
  return dateToIso(firstOfNext < earliest ? earliest : firstOfNext)
}
