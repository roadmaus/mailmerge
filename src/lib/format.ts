import type { Contact, PartnerInfo } from '@/lib/api'

/** What a contact form shows about a contact picked as partner (Paarmitgliedschaft). */
export function partnerInfoFromContact(c: Contact): PartnerInfo {
  const name = [c.vorname, c.nachname].map((p) => p?.trim()).filter(Boolean).join(' ') || c.organisation?.trim() || ''
  return {
    id: c.id,
    name,
    strasse: c.strasse,
    plz: c.plz,
    ort: c.ort,
    pays: [c.iban, c.mandatsreferenz, c.individuellerBeitrag].some((v) => !!v?.trim()),
  }
}

/** Compares two postal addresses the way the print run does: spelling of "Straße" and punctuation do not matter. */
export function sameAddress(
  a: { strasse?: string | null; plz?: string | null; ort?: string | null },
  b: { strasse?: string | null; plz?: string | null; ort?: string | null },
) {
  const key = (v?: string | null) =>
    (v ?? '').toLowerCase().replace(/ß/g, 'ss').replace(/strasse/g, 'str').replace(/[^a-z0-9äöü]/g, '')
  return key(a.strasse) === key(b.strasse) && key(a.plz) === key(b.plz) && key(a.ort) === key(b.ort)
}

export function formatFullName(input: {
  anrede?: string | null
  titel?: string | null
  vorname?: string | null
  nachname?: string | null
  organisation?: string | null
}) {
  const personName = [input.anrede, input.titel, input.vorname, input.nachname]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (personName) {
    return personName
  }
  return [input.organisation].filter(Boolean).join(' ').trim()
}

export function formatFullAddress(input: {
  strasse?: string | null
  plz?: string | null
  ort?: string | null
}) {
  const line1 = [input.strasse].filter(Boolean).join(' ').trim()
  const line2 = [input.plz, input.ort].filter(Boolean).join(' ').trim()
  return [line1, line2].filter(Boolean).join('\n')
}
