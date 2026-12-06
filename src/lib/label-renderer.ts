import type { TemplateElement, EnvelopeContact } from '@/lib/api'
import { type LabelFormat, cellsPerSheet, cellRect } from '@/lib/label-formats'
import { renderElements } from '@/lib/template-html'

/**
 * Render the first A4 sheet of a label run to an HTML string for on-screen preview.
 * Cells are drawn with a faint dashed outline so the user can see the grid alignment.
 * Leading `startCell` cells are left blank.
 */
export function renderLabelSheetPreviewHtml(
  elements: TemplateElement[],
  format: LabelFormat,
  contacts: EnvelopeContact[],
  options: { startCell?: number } = {},
): string {
  const startCell = Math.max(0, options.startCell ?? 0)
  const perSheet = cellsPerSheet(format)

  const cells: string[] = []
  for (let cellOnSheet = 0; cellOnSheet < perSheet; cellOnSheet++) {
    const contactIndex = cellOnSheet - startCell
    const contact: EnvelopeContact | null = contactIndex >= 0 ? contacts[contactIndex] ?? null : null
    const { x, y } = cellRect(format, cellOnSheet)
    const inner = contact ? renderElements(elements, contact) : ''
    cells.push(
      `<div style="position:absolute;left:${x}mm;top:${y}mm;width:${format.labelWidth}mm;height:${format.labelHeight}mm;overflow:hidden;border:0.2mm dashed rgba(0,0,0,0.18);box-sizing:border-box">${inner}</div>`,
    )
  }

  return `<div style="position:relative;width:${format.pageWidth}mm;height:${format.pageHeight}mm;overflow:hidden;background:white">${cells.join('\n')}</div>`
}
