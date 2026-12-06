import type { EmailStyles, MailBlock } from './mail-blocks'

export type TemplatePreset = {
  id: string
  name: string
  description: string
  blocks: MailBlock[]
  styles?: EmailStyles
}

function id() { return crypto.randomUUID() }

// Typography: Georgia for editorial headings, Helvetica Neue stack for body
const serif = 'Georgia, \'Times New Roman\', serif'
const sans = '\'Helvetica Neue\', Helvetica, Arial, sans-serif'

// Palette: warm charcoals and stone tones for a gallery feel
const ink = '#1c1917'        // stone-900 — primary text
const stone = '#78716c'      // stone-500 — secondary/muted
const stoneLight = '#d6d3d1' // stone-300 — dividers, subtle lines
const warm = '#fafaf9'       // stone-50 — light background

export const TEMPLATE_PRESETS: TemplatePreset[] = [
  {
    id: 'blank',
    name: 'Leere Vorlage',
    description: 'Beginnen Sie mit einer leeren Vorlage.',
    blocks: [],
  },

  // ─── Exhibition Invitation ─────────────────────────────────────────
  // Editorial gallery aesthetic: bold serif title, full-bleed image, generous whitespace
  {
    id: 'exhibition',
    name: 'Ausstellungseinladung',
    description: 'Elegante Einladung mit Bild — ideal für Vernissagen und Ausstellungen.',
    styles: { backgroundColor: warm, contentWidth: 600 },
    blocks: [
      {
        id: id(), type: 'header',
        content: `<p style="font-family:${sans};font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:${stone};margin:0;">Kunstverein e.V.</p>`,
        paddingTop: 32, paddingBottom: 24, paddingLeft: 32, paddingRight: 32,
        logoSrc: '', logoWidth: 150,
      },
      {
        id: id(), type: 'image',
        src: '', alt: 'Ausstellungsansicht', width: 600, align: 'center',
        paddingTop: 0, paddingBottom: 0, paddingLeft: 0, paddingRight: 0,
      },
      {
        id: id(), type: 'text',
        content: `<p style="font-family:${sans};font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:${stone};margin:0 0 12px;">Einladung zur Vernissage</p><h2 style="font-family:${serif};font-size:28px;font-weight:normal;font-style:italic;color:${ink};margin:0 0 16px;line-height:1.3;">Titel der Ausstellung</h2><p style="font-family:${sans};font-size:15px;color:${ink};line-height:1.7;margin:0 0 20px;">Wir laden Sie herzlich zur Eröffnung unserer neuen Ausstellung ein. Erleben Sie Arbeiten, die an der Schnittstelle von Tradition und Gegenwart entstehen.</p><p style="font-family:${sans};font-size:14px;color:${ink};line-height:1.8;margin:0;"><strong>Vernissage</strong>&ensp;Freitag, XX. Monat 2026, 19 Uhr<br/><strong>Laufzeit</strong>&ensp;XX. Monat – XX. Monat 2026<br/><strong>Geöffnet</strong>&ensp;Di–So, 11–18 Uhr</p>`,
        paddingTop: 28, paddingBottom: 8, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'button',
        label: 'Zur Ausstellung', href: '#',
        buttonColor: ink, textColor: '#ffffff',
        borderRadius: 0, fontFamily: sans, fontSize: 13,
        align: 'left',
        paddingTop: 20, paddingBottom: 32, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'divider',
        dividerColor: stoneLight, dividerWidth: 1, dividerStyle: 'solid',
        paddingTop: 0, paddingBottom: 0, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'footer',
        content: `<p style="font-family:${sans};font-size:11px;color:${stone};text-align:left;margin:0;">Kunstverein e.V.&ensp;·&ensp;Musterstraße 42&ensp;·&ensp;76131 Karlsruhe</p>`,
        paddingTop: 20, paddingBottom: 28, paddingLeft: 32, paddingRight: 32,
      },
    ],
  },

  // ─── Event Announcement ────────────────────────────────────────────
  // Clean, structured layout with a dark accent header band
  {
    id: 'event',
    name: 'Veranstaltungsankündigung',
    description: 'Klare Struktur für Workshops, Führungen oder Events.',
    styles: { backgroundColor: warm, contentWidth: 600 },
    blocks: [
      {
        id: id(), type: 'header',
        content: `<p style="font-family:${sans};font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:${stone};margin:0 0 8px;">Kunstverein e.V.</p><h1 style="font-family:${serif};font-size:26px;font-weight:normal;color:${ink};margin:0;">Veranstaltung</h1>`,
        paddingTop: 32, paddingBottom: 28, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'text',
        content: `<h2 style="font-family:${serif};font-size:22px;font-weight:normal;color:${ink};margin:0 0 14px;">Titel der Veranstaltung</h2><p style="font-family:${sans};font-size:15px;color:${ink};line-height:1.7;margin:0 0 20px;">Wir freuen uns, Sie zu unserer nächsten Veranstaltung einzuladen. Erfahren Sie mehr über das Programm und melden Sie sich an.</p><table cellpadding="0" cellspacing="0" border="0" style="font-family:${sans};font-size:14px;color:${ink};line-height:1.8;"><tr><td style="padding-right:16px;font-weight:600;vertical-align:top;">Wann</td><td>Datum und Uhrzeit</td></tr><tr><td style="padding-right:16px;font-weight:600;vertical-align:top;">Wo</td><td>Kunstverein e.V., Musterstraße 42</td></tr><tr><td style="padding-right:16px;font-weight:600;vertical-align:top;">Eintritt</td><td>Frei für Mitglieder</td></tr></table>`,
        paddingTop: 28, paddingBottom: 8, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'image',
        src: '', alt: 'Veranstaltungsbild', width: 600, align: 'center',
        paddingTop: 16, paddingBottom: 0, paddingLeft: 0, paddingRight: 0,
      },
      {
        id: id(), type: 'button',
        label: 'Jetzt anmelden', href: '#',
        buttonColor: ink, textColor: '#ffffff',
        borderRadius: 0, fontFamily: sans, fontSize: 13,
        align: 'center',
        paddingTop: 24, paddingBottom: 32, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'divider',
        dividerColor: stoneLight, dividerWidth: 1, dividerStyle: 'solid',
        paddingTop: 0, paddingBottom: 0, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'footer',
        content: `<p style="font-family:${sans};font-size:11px;color:${stone};text-align:center;margin:0;">Kunstverein e.V.&ensp;·&ensp;Musterstraße 42&ensp;·&ensp;76131 Karlsruhe</p>`,
        paddingTop: 20, paddingBottom: 28, paddingLeft: 32, paddingRight: 32,
      },
    ],
  },

  // ─── Monthly Newsletter ────────────────────────────────────────────
  // Magazine-style with numbered sections and editorial rhythm
  {
    id: 'newsletter',
    name: 'Monatlicher Newsletter',
    description: 'Magazin-Stil mit klaren Abschnitten für regelmäßige Updates.',
    styles: { backgroundColor: warm, contentWidth: 600 },
    blocks: [
      {
        id: id(), type: 'header',
        content: `<table cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td><p style="font-family:${sans};font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:${stone};margin:0;">Kunstverein e.V.</p></td><td style="text-align:right;"><p style="font-family:${sans};font-size:11px;color:${stone};margin:0;">Monat 2026</p></td></tr></table><h1 style="font-family:${serif};font-size:34px;font-weight:normal;color:${ink};margin:16px 0 0;line-height:1.1;">Newsletter</h1>`,

        paddingTop: 28, paddingBottom: 24, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'text',
        content: `<p style="font-family:${sans};font-size:15px;color:${ink};line-height:1.7;margin:0;">Liebe Mitglieder und Kunstinteressierte,<br/><br/>herzlich willkommen zu unserem monatlichen Newsletter. Hier finden Sie die neuesten Nachrichten aus dem Kunstverein.</p>`,

        paddingTop: 0, paddingBottom: 24, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'image',
        src: '', alt: 'Titelbild', width: 600, align: 'center',
        paddingTop: 0, paddingBottom: 0, paddingLeft: 0, paddingRight: 0,
      },
      {
        id: id(), type: 'text',
        content: `<p style="font-family:${sans};font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:${stone};margin:0 0 8px;">01 — Ausstellung</p><h3 style="font-family:${serif};font-size:20px;font-weight:normal;color:${ink};margin:0 0 10px;">Aktuelle Ausstellung</h3><p style="font-family:${sans};font-size:15px;color:${ink};line-height:1.7;margin:0;">Beschreibung der aktuellen Ausstellung und was die Besucher erwartet.</p>`,

        paddingTop: 28, paddingBottom: 20, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'divider',
        dividerColor: stoneLight, dividerWidth: 1, dividerStyle: 'solid',

        paddingTop: 0, paddingBottom: 0, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'text',
        content: `<p style="font-family:${sans};font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:${stone};margin:0 0 8px;">02 — Programm</p><h3 style="font-family:${serif};font-size:20px;font-weight:normal;color:${ink};margin:0 0 10px;">Kommende Veranstaltungen</h3><p style="font-family:${sans};font-size:15px;color:${ink};line-height:1.7;margin:0;">Übersicht der nächsten Veranstaltungen, Workshops und Führungen.</p>`,

        paddingTop: 20, paddingBottom: 20, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'divider',
        dividerColor: stoneLight, dividerWidth: 1, dividerStyle: 'solid',

        paddingTop: 0, paddingBottom: 0, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'text',
        content: `<p style="font-family:${sans};font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:${stone};margin:0 0 8px;">03 — Vereinsleben</p><h3 style="font-family:${serif};font-size:20px;font-weight:normal;color:${ink};margin:0 0 10px;">Aus dem Verein</h3><p style="font-family:${sans};font-size:15px;color:${ink};line-height:1.7;margin:0;">Neuigkeiten aus dem Vereinsleben, neue Mitglieder und Ankündigungen.</p>`,

        paddingTop: 20, paddingBottom: 24, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'button',
        label: 'Alle Veranstaltungen', href: '#',
        buttonColor: ink, textColor: '#ffffff',
        borderRadius: 0, fontFamily: sans, fontSize: 13,
        align: 'center',

        paddingTop: 4, paddingBottom: 32, paddingLeft: 32, paddingRight: 32,
      },
      {
        id: id(), type: 'footer',
        content: `<p style="font-family:${sans};font-size:11px;color:${stone};text-align:center;margin:0;">Kunstverein e.V.&ensp;·&ensp;Musterstraße 42&ensp;·&ensp;76131 Karlsruhe</p>`,

        paddingTop: 20, paddingBottom: 24, paddingLeft: 32, paddingRight: 32,
      },
    ],
  },

  // ─── Member Letter ─────────────────────────────────────────────────
  // Intimate, literary feel — like a personal note on fine paper
  {
    id: 'member-letter',
    name: 'Mitglieder-Rundbrief',
    description: 'Persönlicher, ruhiger Brief — wie eine Nachricht auf Büttenpapier.',
    styles: { backgroundColor: warm, contentWidth: 560 },
    blocks: [
      {
        id: id(), type: 'header',
        content: `<p style="font-family:${sans};font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:${stone};margin:0;">Kunstverein e.V.</p>`,
        paddingTop: 36, paddingBottom: 8, paddingLeft: 36, paddingRight: 36,
      },
      {
        id: id(), type: 'divider',
        dividerColor: stoneLight, dividerWidth: 1, dividerStyle: 'solid',
        paddingTop: 0, paddingBottom: 0, paddingLeft: 36, paddingRight: 36,
      },
      {
        id: id(), type: 'text',
        content: `<p style="font-family:${serif};font-size:16px;color:${ink};line-height:1.85;margin:0 0 16px;">Liebe Mitglieder,</p><p style="font-family:${serif};font-size:16px;color:${ink};line-height:1.85;margin:0;">wir möchten Sie über aktuelle Entwicklungen im Verein informieren. Das vergangene Quartal war geprägt von spannenden Ausstellungen und lebendigem Austausch.</p>`,
        paddingTop: 28, paddingBottom: 8, paddingLeft: 36, paddingRight: 36,
      },
      {
        id: id(), type: 'text',
        content: `<p style="font-family:${serif};font-size:16px;color:${ink};line-height:1.85;margin:0;">Inhalt des Rundbriefs…</p>`,
        paddingTop: 8, paddingBottom: 8, paddingLeft: 36, paddingRight: 36,
      },
      {
        id: id(), type: 'text',
        content: `<p style="font-family:${serif};font-size:16px;color:${ink};line-height:1.85;margin:0;">Mit herzlichen Grüßen,<br/><em>Ihr Kunstverein-Vorstand</em></p>`,
        paddingTop: 8, paddingBottom: 32, paddingLeft: 36, paddingRight: 36,
      },
      {
        id: id(), type: 'divider',
        dividerColor: stoneLight, dividerWidth: 1, dividerStyle: 'solid',
        paddingTop: 0, paddingBottom: 0, paddingLeft: 36, paddingRight: 36,
      },
      {
        id: id(), type: 'footer',
        content: `<p style="font-family:${sans};font-size:11px;color:${stone};text-align:left;margin:0;">Kunstverein e.V.&ensp;·&ensp;Musterstraße 42&ensp;·&ensp;76131 Karlsruhe</p>`,
        paddingTop: 20, paddingBottom: 32, paddingLeft: 36, paddingRight: 36,
      },
    ],
  },
]

/** Returns a deep copy of the preset blocks and styles with fresh UUIDs */
export function getPresetBlocks(presetId: string): { blocks: MailBlock[]; styles?: EmailStyles } {
  const preset = TEMPLATE_PRESETS.find((p) => p.id === presetId)
  if (!preset) return { blocks: [] }
  return {
    blocks: preset.blocks.map((b) => ({ ...b, id: crypto.randomUUID() })),
    styles: preset.styles,
  }
}
