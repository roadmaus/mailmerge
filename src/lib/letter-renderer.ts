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

const INLINE_TAG = '<\\/?(?:strong|b|em|i|u|s|span)(?:\\s[^>]*)?>'
/** A paragraph left with no text at all, only (possibly) inline formatting tags. */
const EMPTIED_PARAGRAPH = new RegExp(`<p(?:\\s[^>]*)?>(?:\\s|${INLINE_TAG})*<\\/p>\\n?`, 'g')

/**
 * Replace all <span data-placeholder="field"> chips with resolved text.
 *
 * A line that only held placeholders and comes out empty (no organisation, say) is dropped,
 * so the address block closes up. Blank lines typed into the template are kept.
 */
export function resolveChipsInHtml(html: string, contact: EnvelopeContact): string {
  return html
    // Tiptap writes a blank line as <p></p>; mark it so it survives the clean-up below.
    .replace(EMPTIED_PARAGRAPH, (p) => p.replace(/<\/p>/, '<br></p>'))
    .replace(NAME_CHIP_RUN, (run) => {
      const keys = [...run.matchAll(/data-placeholder="([^"]*)"/g)].map((m) => m[1])
      return escapeHtml(resolveNameRun(keys, contact))
    })
    .replace(
      /<span[^>]*data-placeholder="([^"]*)"[^>]*>[^<]*<\/span>/g,
      (_match, field: string) => escapeHtml(resolveField(field, contact)),
    )
    .replace(EMPTIED_PARAGRAPH, '')
}

/**
 * Page geometry and typography of a letter, shared by the editor, the print preview and
 * the PDF (`letter-pdf.tsx`). The editor's counterpart of the CSS below is
 * `.letter-body-tiptap` in globals.css; keep the three in step.
 */
export const LETTER_STYLE = {
  paddingVerticalMm: 20,
  paddingHorizontalMm: 25,
  fontFamily: 'Arial',
  fontSizePt: 11,
  lineHeight: 1.5,
  headingSizePt: { h1: 18, h2: 14, h3: 12 },
  listIndentEm: 1.5,
} as const

const LETTER_PREVIEW_CSS = `
.letter-page {
  box-sizing: border-box;
  width: ${LETTER_FORMAT.width}mm;
  height: ${LETTER_FORMAT.height}mm;
  padding: ${LETTER_STYLE.paddingVerticalMm}mm ${LETTER_STYLE.paddingHorizontalMm}mm;
  overflow: hidden;
  background: white;
  color: black;
  font-family: ${LETTER_STYLE.fontFamily}, sans-serif;
  font-size: ${LETTER_STYLE.fontSizePt}pt;
  line-height: ${LETTER_STYLE.lineHeight};
}
.letter-page :is(p, h1, h2, h3, ul, ol) { margin: 0; padding: 0; }
.letter-page p:empty::before { content: "\\00a0"; }
.letter-page :is(ul, ol) { margin-left: ${LETTER_STYLE.listIndentEm}em; }
.letter-page ul { list-style: disc; }
.letter-page ol { list-style: decimal; }
.letter-page :is(h1, h2, h3) { font-weight: bold; }
.letter-page h1 { font-size: ${LETTER_STYLE.headingSizePt.h1}pt; }
.letter-page h2 { font-size: ${LETTER_STYLE.headingSizePt.h2}pt; }
.letter-page h3 { font-size: ${LETTER_STYLE.headingSizePt.h3}pt; }
`

/** Letter HTML laid out on its (first) page at full size. Placeholder chips are left as they are. */
export function renderLetterPageHtml(html: string): string {
  return `<style>${LETTER_PREVIEW_CSS}</style><div class="letter-page">${html}</div>`
}

/** One recipient's letter (its first page) at full size, for the print dialog's preview. */
export function renderSingleLetterPreviewHtml(
  templateHtml: string,
  contact: EnvelopeContact,
): string {
  return renderLetterPageHtml(resolveChipsInHtml(templateHtml, contact))
}
