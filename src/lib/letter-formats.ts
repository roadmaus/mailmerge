import { PLACEHOLDER_FIELDS, PLACEHOLDER_FIELD_GROUPS, FONT_FAMILIES } from '@/lib/envelope-formats'
import { getAppSettings } from '@/lib/settings'

// Re-export shared constants
export { PLACEHOLDER_FIELDS, PLACEHOLDER_FIELD_GROUPS, FONT_FAMILIES }

export const LETTER_FORMAT = {
  id: 'a4',
  name: 'DIN A4',
  width: 210,
  height: 297,
}

/** Fold marks of DIN 5008 form B, in mm from the top edge. */
export const LETTER_FOLD_MARKS = [
  { y: 105, label: 'Falzmarke 1' },
  { y: 210, label: 'Falzmarke 2' },
]

/** Address field of DIN 5008 form B in mm: what shows through the window of a DIN lang envelope. */
export const LETTER_ADDRESS_WINDOW = { x: 20, y: 45, width: 85, height: 45 }

/** Field key → German label for placeholder chips */
export const PLACEHOLDER_CHIP_FIELDS: { key: string; label: string; group: string }[] = [
  { key: 'anrede', label: 'Anrede', group: 'Name' },
  { key: 'titel', label: 'Titel', group: 'Name' },
  { key: 'vorname', label: 'Vorname', group: 'Name' },
  { key: 'nachname', label: 'Nachname', group: 'Name' },
  { key: 'name_komplett', label: 'Voller Name', group: 'Name' },
  { key: 'anrede_formell', label: 'Formelle Anrede', group: 'Name' },
  { key: 'strasse', label: 'Straße + Nr.', group: 'Adresse' },
  { key: 'plz', label: 'PLZ', group: 'Adresse' },
  { key: 'ort', label: 'Ort', group: 'Adresse' },
  { key: 'plz_ort', label: 'PLZ + Ort', group: 'Adresse' },
  { key: 'organisation', label: 'Organisation', group: 'Organisation' },
  { key: 'vereinsname', label: 'Vereinsname', group: 'Organisation' },
  { key: 'mitgliedsnummer', label: 'Mitgliedsnummer', group: 'Sonstiges' },
  { key: 'eintrittsdatum', label: 'Eintrittsdatum', group: 'Sonstiges' },
  { key: 'datum_heute', label: 'Heutiges Datum', group: 'Sonstiges' },
]

/** Grouped for the toolbar dropdown */
export const PLACEHOLDER_CHIP_GROUPS = [
  { label: 'Name', fields: PLACEHOLDER_CHIP_FIELDS.filter((f) => f.group === 'Name') },
  { label: 'Adresse', fields: PLACEHOLDER_CHIP_FIELDS.filter((f) => f.group === 'Adresse') },
  { label: 'Organisation', fields: PLACEHOLDER_CHIP_FIELDS.filter((f) => f.group === 'Organisation') },
  { label: 'Sonstiges', fields: PLACEHOLDER_CHIP_FIELDS.filter((f) => f.group === 'Sonstiges') },
]

/** Map for PlaceholderChip extension options */
export const PLACEHOLDER_CHIP_LABELS: Record<string, string> = Object.fromEntries(
  PLACEHOLDER_CHIP_FIELDS.map((f) => [f.key, f.label])
)

function chip(field: string): string {
  const label = PLACEHOLDER_CHIP_LABELS[field] ?? field
  return `<span data-placeholder="${field}" class="placeholder-chip" contenteditable="false">${label}</span>`
}

/** Generate a DIN 5008 compliant default letter template as Tiptap HTML */
export function getDefaultLetterHtml(): string {
  const sender = getAppSettings().sender
  const senderLine = [sender.name, sender.strasse, [sender.plz, sender.ort].filter(Boolean).join(' ')].filter(Boolean).join(' \u00B7 ') || 'Vereinsname \u00B7 Straße Nr. \u00B7 PLZ Ort'

  // Five blank lines bring the sender line and the address into the envelope window (LETTER_ADDRESS_WINDOW).
  return `${'<p>&nbsp;</p>\n'.repeat(5)}<p><span style="font-size: 7pt"><u>${senderLine}</u></span></p>
<p>&nbsp;</p>
<p>${chip('anrede')} ${chip('titel')} ${chip('vorname')} ${chip('nachname')}</p>
<p>${chip('organisation')}</p>
<p>${chip('strasse')}</p>
<p>${chip('plz_ort')}</p>
<p style="text-align:right">${chip('datum_heute')}</p>
<p>&nbsp;</p>
<p><strong>Betreff</strong></p>
<p>&nbsp;</p>
<p>${chip('anrede_formell')},</p>
<p>&nbsp;</p>
<p>&nbsp;</p>
<p>&nbsp;</p>
<p>Mit freundlichen Grüßen</p>`
}
