import { getAppSettings } from '@/lib/settings'
import type { DocumentFormat } from '@/lib/editor-types'
import type { TemplateElement as ApiTemplateElement } from '@/lib/api'

export type EnvelopeFormat = {
  id: string
  name: string
  width: number
  height: number
  description: string
  category: 'standard' | 'compact' | 'large'
}

export const ENVELOPE_FORMATS: EnvelopeFormat[] = [
  { id: 'din_lang', name: 'DIN Lang (DL)', width: 220, height: 110, description: 'Standard-Geschäftsbrief (A4 gedrittelt)', category: 'standard' },
  { id: 'din_c6c5', name: 'DIN C6/C5 (DL+)', width: 229, height: 114, description: 'Geschäftsbrief, maschinenfreundlich', category: 'standard' },
  { id: 'din_c6', name: 'DIN C6', width: 162, height: 114, description: 'Einladungen, Grußkarten (A6)', category: 'compact' },
  { id: 'din_c7', name: 'DIN C7', width: 114, height: 81, description: 'Visitenkarten', category: 'compact' },
  { id: 'din_b6', name: 'DIN B6', width: 176, height: 125, description: 'Einladungen, Grußkarten', category: 'compact' },
  { id: 'din_c5', name: 'DIN C5', width: 229, height: 162, description: 'A5 / A4 gefaltet', category: 'large' },
  { id: 'din_b5', name: 'DIN B5', width: 250, height: 176, description: 'Größere Einladungen', category: 'large' },
  { id: 'din_c4', name: 'DIN C4', width: 324, height: 229, description: 'A4 ungefaltet (Versandtasche)', category: 'large' },
]

export type PostalZone = {
  id: string
  name: string
  description: string
  fromRight?: number
  fromTop?: number
  fromBottom?: number
  fromLeft?: number
  width: number
  height: number
  color: string
  restrictionLevel: 'forbidden' | 'restricted' | 'free'
}

export const POSTAL_ZONES: PostalZone[] = [
  {
    id: 'frankierzone',
    name: 'Frankierzone',
    description: 'Bereich für Frankierung. Beim Frankierservice druckt die Post hier den Matrixcode — frei lassen.',
    fromRight: 0, fromTop: 0,
    width: 74, height: 40,
    color: 'rgba(255, 0, 0, 0.12)',
    restrictionLevel: 'restricted',
  },
  {
    id: 'codierzone',
    name: 'Codierzone',
    description: 'Deutsche Post Strichcode. MUSS frei bleiben.',
    fromRight: 0, fromBottom: 0,
    width: 140, height: 15,
    color: 'rgba(255, 165, 0, 0.12)',
    restrictionLevel: 'forbidden',
  },
  {
    id: 'lesezone',
    name: 'Lesezone / Anschriftzone',
    description: 'Empfänger-Anschrift. Wird maschinell gescannt.',
    fromRight: 15, fromTop: 40,
    width: -1,
    height: -1,
    color: 'rgba(0, 0, 255, 0.06)',
    restrictionLevel: 'restricted',
  },
  {
    id: 'absenderzone',
    name: 'Absenderzone',
    description: 'Platz für Absender, Logo, Gestaltung. Frei gestaltbar.',
    fromLeft: 0, fromTop: 0,
    width: -1,
    height: 40,
    color: 'rgba(0, 255, 0, 0.06)',
    restrictionLevel: 'free',
  },
]

export function getZoneRect(zone: PostalZone, envelope: DocumentFormat) {
  let x = 0, y = 0, w = zone.width, h = zone.height

  if (zone.fromLeft !== undefined) x = zone.fromLeft
  if (zone.fromRight !== undefined) x = envelope.width - zone.fromRight - (w > 0 ? w : 0)
  if (zone.fromTop !== undefined) y = zone.fromTop
  if (zone.fromBottom !== undefined) y = envelope.height - zone.fromBottom - (h > 0 ? h : 0)

  if (zone.id === 'lesezone') {
    x = 15
    y = 40
    w = envelope.width - 15 - 15
    h = envelope.height - 40 - 15
  } else if (zone.id === 'absenderzone') {
    w = envelope.width - 74
  }

  return { x, y, width: w, height: h }
}

export type PlaceholderField = {
  field: string
  label: string
  example: string
}

export const PLACEHOLDER_FIELDS: PlaceholderField[] = [
  { field: '{{anrede}}', label: 'Anrede', example: 'Herr' },
  { field: '{{titel}}', label: 'Titel', example: 'Dr.' },
  { field: '{{vorname}}', label: 'Vorname', example: 'Max' },
  { field: '{{nachname}}', label: 'Nachname', example: 'Mustermann' },
  { field: '{{name_komplett}}', label: 'Voller Name', example: 'Herr Dr. Max Mustermann' },
  { field: '{{strasse}}', label: 'Straße + Nr.', example: 'Musterstraße 42' },
  { field: '{{plz}}', label: 'PLZ', example: '76131' },
  { field: '{{ort}}', label: 'Ort', example: 'Karlsruhe' },
  { field: '{{plz_ort}}', label: 'PLZ + Ort', example: '76131 Karlsruhe' },
  { field: '{{organisation}}', label: 'Organisation', example: 'Kunstverein e.V.' },
  { field: '{{mitgliedsnummer}}', label: 'Mitgliedsnummer', example: 'KV-2024-042' },
  { field: '{{eintrittsdatum}}', label: 'Eintrittsdatum', example: '01.01.2020' },
  { field: '{{vereinsname}}', label: 'Vereinsname', example: 'Mail Merge' },
  { field: '{{datum_heute}}', label: 'Heutiges Datum', example: '13.02.2026' },
]

export type FrankierwelleVariant = {
  id: string
  name: string
  product: string
  national: boolean
  imgPath: string
  /**
   * Whether the wave still counts as franking on its own. Since 01.01.2026 Deutsche Post
   * accepts Dialogpost and Postwurfspezial only with a DataMatrix code; with the
   * Frankierservice the Post prints that code into the Frankierzone, which must stay empty.
   */
  standalone: boolean
}

export const FRANKIERWELLE_VARIANTS: FrankierwelleVariant[] = [
  { id: 'dialogpost_nat', name: 'Dialogpost National', product: 'DIALOGPOST', national: true, imgPath: '/frankierwelle/dialogpost_nat.jpg', standalone: false },
  { id: 'dialogpost_int', name: 'Dialogpost International', product: 'DIALOGPOST', national: false, imgPath: '/frankierwelle/dialogpost_int.jpg', standalone: false },
  { id: 'postwurfsendung_nat', name: 'Postwurfspezial National', product: 'POSTWURF', national: true, imgPath: '/frankierwelle/postwurfsendung_nat.jpg', standalone: false },
  { id: 'postaktuell_nat', name: 'Postaktuell National', product: 'POSTAKTUELL', national: true, imgPath: '/frankierwelle/postaktuell_nat.jpg', standalone: true },
  { id: 'pressepost_nat', name: 'Pressepost National', product: 'PRESSEPOST', national: true, imgPath: '/frankierwelle/pressepost_nat.jpg', standalone: true },
  { id: 'priority_int', name: 'Priority International', product: 'PRIORITY', national: false, imgPath: '/frankierwelle/priority_int.jpg', standalone: true },
]

/** Variants that can still be added to a template as franking. */
export const FRANKIERWELLE_VARIANTS_ADDABLE = FRANKIERWELLE_VARIANTS.filter((v) => v.standalone)

export type SmartBlock = {
  id: string
  name: string
  description: string
  icon: string
  createElements: (format: DocumentFormat) => Omit<ApiTemplateElement, 'id'>[]
}

export const SMART_BLOCKS: SmartBlock[] = [
  {
    id: 'empfaenger_adresse',
    name: 'Empfänger-Adresse',
    description: 'Name, Organisation, Adresse',
    icon: 'MapPin',
    createElements: (format) => {
      const zone = getZoneRect(POSTAL_ZONES.find((z) => z.id === 'lesezone')!, format)
      const x = zone.x + zone.width / 2
      const w = Math.min(85, zone.width / 2 - 5)
      const y = zone.y + 10
      const h = 6
      const base = { type: 'placeholder' as const, x, width: w, height: h, fontFamily: 'Arial', fontSize: 11, fontWeight: 'normal' as const, fontStyle: 'normal' as const, color: '#000000', textAlign: 'right' as const }
      return [
        { ...base, y, placeholderField: '{{anrede}} {{titel}} {{vorname}} {{nachname}}' },
        { ...base, y: y + h, placeholderField: '{{organisation}}' },
        { ...base, y: y + h * 2, placeholderField: '{{strasse}}' },
        { ...base, y: y + h * 3, placeholderField: '{{plz_ort}}' },
      ]
    },
  },
  {
    id: 'absender',
    name: 'Absender',
    description: 'Absender-Adressblock',
    icon: 'CornerLeftUp',
    createElements: () => {
      const sender = getAppSettings().sender
      const h = 4
      const base = { type: 'text' as const, x: 5, width: 80, height: h, fontFamily: 'Arial', fontSize: 7, fontWeight: 'normal' as const, fontStyle: 'normal' as const, color: '#000000', textAlign: 'left' as const }
      return [
        { ...base, y: 5, textContent: sender.name || 'Vereinsname' },
        { ...base, y: 5 + h, textContent: sender.strasse || 'Straße + Nr.' },
        { ...base, y: 5 + h * 2, textContent: [sender.plz, sender.ort].filter(Boolean).join(' ') || 'PLZ Ort' },
      ]
    },
  },
  {
    id: 'absender_einzeilig',
    name: 'Absender (einzeilig)',
    description: 'Einzeilige Absenderzeile mit Trennzeichen',
    icon: 'Minus',
    createElements: () => {
      const sender = getAppSettings().sender
      const parts = [sender.name, sender.strasse, [sender.plz, sender.ort].filter(Boolean).join(' ')].filter(Boolean)
      const line = parts.length > 0 ? parts.join(' \u2022 ') : 'Vereinsname \u2022 Straße Nr. \u2022 PLZ Ort'
      return [
        { type: 'text' as const, x: 5, y: 5, width: 120, height: 4, fontFamily: 'Arial', fontSize: 7, fontWeight: 'normal' as const, fontStyle: 'normal' as const, color: '#000000', textAlign: 'left' as const, textContent: line },
      ]
    },
  },
  {
    id: 'anrede_name',
    name: 'Anrede + Name',
    description: 'Formelle Anrede mit Name',
    icon: 'User',
    createElements: (format) => {
      const zone = getZoneRect(POSTAL_ZONES.find((z) => z.id === 'lesezone')!, format)
      const x = zone.x + zone.width / 2
      const w = Math.min(85, zone.width / 2 - 5)
      const y = zone.y + 10
      return [
        { type: 'placeholder' as const, x, y, width: w, height: 6, fontFamily: 'Arial', fontSize: 11, fontWeight: 'normal' as const, fontStyle: 'normal' as const, color: '#000000', textAlign: 'right' as const, placeholderField: '{{anrede}}' },
        { type: 'placeholder' as const, x, y: y + 6, width: w, height: 6, fontFamily: 'Arial', fontSize: 11, fontWeight: 'normal' as const, fontStyle: 'normal' as const, color: '#000000', textAlign: 'right' as const, placeholderField: '{{name_komplett}}' },
      ]
    },
  },
]

export const PLACEHOLDER_FIELD_GROUPS = [
  { label: 'Name', fields: ['{{anrede}}', '{{titel}}', '{{vorname}}', '{{nachname}}', '{{name_komplett}}'] },
  { label: 'Adresse', fields: ['{{strasse}}', '{{plz}}', '{{ort}}', '{{plz_ort}}'] },
  { label: 'Organisation', fields: ['{{organisation}}', '{{vereinsname}}'] },
  { label: 'Sonstiges', fields: ['{{mitgliedsnummer}}', '{{eintrittsdatum}}', '{{datum_heute}}'] },
] as const

export const FONT_FAMILIES = [
  'Arial',
  'Helvetica',
  'Times New Roman',
  'Courier',
  'Georgia',
  'Verdana',
] as const
