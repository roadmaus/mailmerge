import type { DocumentFormat, DocumentSmartBlock } from '@/lib/editor-types'

/**
 * An Avery-style sheet-label format: an A4 sheet pre-cut into a regular grid of identical labels.
 * All measurements in mm. Geometry values follow the gLabels/Avery ISO template database.
 *
 * NOTE: print one test sheet onto real Avery stock before relying on the margins/pitch — printer
 * feed tolerance is ~0.5mm. A global calibration offset is a planned fast-follow.
 */
export type LabelFormat = {
  id: string
  name: string
  description: string
  pageWidth: number
  pageHeight: number
  labelWidth: number
  labelHeight: number
  cols: number
  rows: number
  marginLeft: number
  marginTop: number
  pitchX: number
  pitchY: number
}

const A4 = { pageWidth: 210, pageHeight: 297 }

export const LABEL_FORMATS: LabelFormat[] = [
  {
    id: 'avery_l7163',
    name: 'Avery L7163 / 3475',
    description: 'Adress-Etiketten 99,1 × 38,1 mm — 14 pro Bogen (DIN-lang)',
    ...A4,
    labelWidth: 99.1,
    labelHeight: 38.1,
    cols: 2,
    rows: 7,
    marginLeft: 3.35,
    marginTop: 15.15,
    pitchX: 103.0,
    pitchY: 38.1,
  },
  {
    id: 'avery_l7165',
    name: 'Avery L7165',
    description: 'Versand-Etiketten 99,1 × 67,7 mm — 8 pro Bogen',
    ...A4,
    labelWidth: 99.1,
    labelHeight: 67.7,
    cols: 2,
    rows: 4,
    marginLeft: 4.67,
    marginTop: 13.0,
    pitchX: 101.6,
    pitchY: 67.7,
  },
]

export function getLabelFormat(id: string): LabelFormat | undefined {
  return LABEL_FORMATS.find((f) => f.id === id)
}

/** Whether a template `formatId` refers to a label sheet (vs. an envelope format). */
export function isLabelFormat(id: string): boolean {
  return LABEL_FORMATS.some((f) => f.id === id)
}

export function cellsPerSheet(format: LabelFormat): number {
  return format.cols * format.rows
}

/** Top-left corner (mm) of the label at `indexOnSheet` (0-based, left-to-right, top-to-bottom). */
export function cellRect(format: LabelFormat, indexOnSheet: number): { x: number; y: number } {
  const col = indexOnSheet % format.cols
  const row = Math.floor(indexOnSheet / format.cols)
  return {
    x: format.marginLeft + col * format.pitchX,
    y: format.marginTop + row * format.pitchY,
  }
}

/** Represent a single label cell as a DocumentFormat so the generic editor canvas can render it. */
export function cellAsDocumentFormat(format: LabelFormat): DocumentFormat {
  return {
    id: format.id,
    name: format.name,
    width: format.labelWidth,
    height: format.labelHeight,
    description: format.description,
  }
}

/** Smart blocks available in the label editor (positioned relative to a single cell). */
export const LABEL_SMART_BLOCKS: DocumentSmartBlock[] = [
  {
    id: 'empfaenger_adresse',
    name: 'Empfänger-Adresse',
    description: 'Name, Organisation, Straße, PLZ + Ort',
    icon: 'MapPin',
    createElements: (format) => {
      const lineH = 5
      const lines = 4
      const margin = 4
      const startY = Math.max(2, (format.height - lines * lineH) / 2)
      const base = {
        type: 'placeholder' as const,
        x: margin,
        width: format.width - margin * 2,
        height: lineH,
        fontFamily: 'Arial',
        fontSize: 10,
        fontWeight: 'normal' as const,
        fontStyle: 'normal' as const,
        color: '#000000',
        textAlign: 'left' as const,
      }
      return [
        { ...base, y: startY, placeholderField: '{{anrede}} {{titel}} {{vorname}} {{nachname}}' },
        { ...base, y: startY + lineH, placeholderField: '{{organisation}}' },
        { ...base, y: startY + lineH * 2, placeholderField: '{{strasse}}' },
        { ...base, y: startY + lineH * 3, placeholderField: '{{plz_ort}}' },
      ]
    },
  },
  {
    id: 'anrede_name',
    name: 'Anrede + Name',
    description: 'Formelle Anrede mit Name',
    icon: 'User',
    createElements: (format) => {
      const lineH = 6
      const margin = 4
      const startY = Math.max(2, (format.height - lineH * 2) / 2)
      const base = {
        type: 'placeholder' as const,
        x: margin,
        width: format.width - margin * 2,
        height: lineH,
        fontFamily: 'Arial',
        fontSize: 11,
        fontWeight: 'normal' as const,
        fontStyle: 'normal' as const,
        color: '#000000',
        textAlign: 'left' as const,
      }
      return [
        { ...base, y: startY, placeholderField: '{{anrede}}' },
        { ...base, y: startY + lineH, placeholderField: '{{name_komplett}}' },
      ]
    },
  },
]
