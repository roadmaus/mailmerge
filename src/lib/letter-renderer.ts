import type { EnvelopeContact } from '@/lib/api'
import { LETTER_FORMAT } from '@/lib/letter-formats'
import { NAME_KEY_PATTERN, formalSalutation, memberNumbers, resolveNameRun } from '@/lib/placeholders'

function resolveField(field: string, contact: EnvelopeContact): string {
  const today = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const map: Record<string, string> = {
    organisation: contact.organisation ?? '',
    strasse: contact.strasse ?? '',
    plz: contact.plz ?? '',
    ort: contact.ort ?? '',
    mitgliedsnummer: memberNumbers(contact),
    eintrittsdatum: contact.eintrittsdatum ?? '',
    vereinsname: 'Mail Merge',
    datum_heute: today,
    plz_ort: [contact.plz, contact.ort].filter(Boolean).join(' '),
    anrede_formell: formalSalutation(contact),
  }
  return (map[field] ?? field).replace(/  +/g, ' ').trim()
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const NAME_CHIP = `<span[^>]*data-placeholder="(?:${NAME_KEY_PATTERN})"[^>]*>[^<]*<\\/span>`
/** Name chips standing next to each other form one name, so a couple reads "Anna Müller und Jörg Schmidt". */
const NAME_CHIP_RUN = new RegExp(`${NAME_CHIP}(?:(?:\\s|&nbsp;)*${NAME_CHIP})*`, 'g')

/** Replace all <span data-placeholder="field"> chips with resolved text */
export function resolveChipsInHtml(html: string, contact: EnvelopeContact): string {
  return html
    .replace(NAME_CHIP_RUN, (run) => {
      const keys = [...run.matchAll(/data-placeholder="([^"]*)"/g)].map((m) => m[1])
      return escapeHtml(resolveNameRun(keys, contact))
    })
    .replace(
      /<span[^>]*data-placeholder="([^"]*)"[^>]*>[^<]*<\/span>/g,
      (_match, field: string) => escapeHtml(resolveField(field, contact)),
    )
}

/** Render full print document with one letter per contact */
export function renderLetterToHtml(
  templateHtml: string,
  contacts: EnvelopeContact[],
): string {
  const w = LETTER_FORMAT.width
  const h = LETTER_FORMAT.height

  const pages = contacts.map((contact) => {
    const resolved = resolveChipsInHtml(templateHtml, contact)
    return `<div class="letter">${resolved}</div>`
  }).join('\n')

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Briefe drucken</title>
<style>
  @page { size: ${w}mm ${h}mm; margin: 0; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { margin: 0; padding: 0; }
  .letter {
    width: ${w}mm;
    min-height: ${h}mm;
    padding: 20mm 25mm;
    overflow: hidden;
    page-break-after: always;
    position: relative;
    font-family: Arial, sans-serif;
    font-size: 11pt;
    line-height: 1.5;
  }
  .letter:last-child { page-break-after: auto; }
  .letter p { margin: 0 0 0.1em 0; }
  .letter ul, .letter ol { margin: 0 0 0.5em 1.5em; }
  .letter h1 { font-size: 18pt; margin: 0 0 0.3em 0; }
  .letter h2 { font-size: 14pt; margin: 0 0 0.3em 0; }
  .letter h3 { font-size: 12pt; margin: 0 0 0.3em 0; }
  .placeholder-chip { /* hide chip styling in print */ }
  @media screen {
    body { background: #e5e5e5; display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 20px; }
    .letter { background: white; box-shadow: 0 2px 8px rgba(0,0,0,0.15); }
  }
</style>
</head>
<body>${pages}</body>
</html>`
}

/** Single letter preview for the print dialog */
export function renderSingleLetterPreviewHtml(
  templateHtml: string,
  contact: EnvelopeContact,
): string {
  const resolved = resolveChipsInHtml(templateHtml, contact)
  return `<div style="width:${LETTER_FORMAT.width}mm;min-height:${LETTER_FORMAT.height}mm;padding:20mm 25mm;background:white;font-family:Arial,sans-serif;font-size:11pt;line-height:1.5">${resolved}</div>`
}
