import type { EnvelopeContact } from '@/lib/api'

type Person = {
  anrede?: string | null
  titel?: string | null
  vorname?: string | null
  nachname?: string | null
}

/** Placeholder keys that name the addressee. `name_komplett` stands for the four parts in order. */
const NAME_PARTS = ['anrede', 'titel', 'vorname', 'nachname'] as const
type NamePart = (typeof NAME_PARTS)[number]
export const NAME_KEY_PATTERN = 'anrede|titel|vorname|nachname|name_komplett'

function joinParts(person: Person, parts: NamePart[]): string {
  return parts.map((p) => (person[p] ?? '').trim()).filter(Boolean).join(' ')
}

/**
 * Resolve name placeholders that stand next to each other (e.g. anrede, vorname, nachname) as one name.
 * For a couple sharing one piece of mail both people are named: "Anna Müller und Jörg Schmidt",
 * or "Anna und Jörg Müller" when the name ends with a surname both share.
 */
export function resolveNameRun(keys: string[], contact: EnvelopeContact): string {
  const parts = keys.flatMap((k) => (k === 'name_komplett' ? [...NAME_PARTS] : [k as NamePart]))
  const first = joinParts(contact, parts)
  const partner = contact.partner
  if (!partner) return first
  const second = joinParts(partner, parts)
  if (!first || !second) return first || second

  const surname = (contact.nachname ?? '').trim()
  const sharedSurname = surname !== '' && surname.toLowerCase() === (partner.nachname ?? '').trim().toLowerCase()
  if (sharedSurname && parts[parts.length - 1] === 'nachname' && parts.indexOf('nachname') === parts.length - 1) {
    const rest = parts.slice(0, -1)
    const a = joinParts(contact, rest)
    const b = joinParts(partner, rest)
    if (!a && !b) return surname
    if (a && b) return `${a} und ${b} ${surname}`
  }
  return `${first} und ${second}`
}

function formalGreeting(person: Person): string | null {
  const nachname = (person.nachname ?? '').trim()
  if (person.anrede === 'Frau') return `Sehr geehrte Frau ${nachname}`.trim()
  if (person.anrede === 'Herr') return `Sehr geehrter Herr ${nachname}`.trim()
  return null
}

/** "Sehr geehrte Frau X", for a couple "Sehr geehrte Frau X, sehr geehrter Herr Y". */
export function formalSalutation(contact: EnvelopeContact): string {
  const fallback = 'Sehr geehrte Damen und Herren'
  const first = formalGreeting(contact)
  if (!contact.partner) return first ?? fallback
  const second = formalGreeting(contact.partner)
  if (!first || !second) return fallback
  return `${first}, ${second.charAt(0).toLowerCase()}${second.slice(1)}`
}

/** The member number, for a couple both numbers ("12 / 13"). */
export function memberNumbers(contact: EnvelopeContact): string {
  const own = (contact.mitgliedsnummer ?? '').trim()
  const other = (contact.partner?.mitgliedsnummer ?? '').trim()
  return [own, other].filter((n, i, all) => n && all.indexOf(n) === i).join(' / ')
}

/** Note for print dialogs: how many of the pieces of mail go to a couple, or null if none. */
export function coupleNote(contacts: EnvelopeContact[]): string | null {
  const couples = contacts.filter((c) => c.partner).length
  if (couples === 0) return null
  return couples === 1 ? '1 Paar erhält gemeinsame Post' : `${couples} Paare erhalten gemeinsame Post`
}

const NAME_RUN = new RegExp(`\\{\\{(?:${NAME_KEY_PATTERN})\\}\\}(?:[ \\t]+\\{\\{(?:${NAME_KEY_PATTERN})\\}\\})*`, 'g')

/**
 * Resolve a placeholder string (e.g. "{{anrede}} {{titel}} {{nachname}}") against a contact.
 * Supports compound fields and collapses the whitespace left by empty tokens.
 * Shared by the envelope/label HTML preview renderers and the PDF generators.
 */
export function resolvePlaceholder(field: string, contact: EnvelopeContact): string {
  const today = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const map: Record<string, string> = {
    '{{organisation}}': contact.organisation ?? '',
    '{{strasse}}': contact.strasse ?? '',
    '{{plz}}': contact.plz ?? '',
    '{{ort}}': contact.ort ?? '',
    '{{mitgliedsnummer}}': memberNumbers(contact),
    '{{eintrittsdatum}}': contact.eintrittsdatum ?? '',
    '{{vereinsname}}': 'Mail Merge',
    '{{datum_heute}}': today,
    '{{plz_ort}}': [contact.plz, contact.ort].filter(Boolean).join(' '),
  }
  return field
    .replace(NAME_RUN, (run) => resolveNameRun([...run.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]), contact))
    .replace(/\{\{[^}]+\}\}/g, (token) => map[token] ?? token)
    .replace(/  +/g, ' ')
    .trim()
}
