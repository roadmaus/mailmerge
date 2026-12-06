import { Document, Page, View } from '@react-pdf/renderer'
import type { TemplateElement, EnvelopeContact } from '@/lib/api'
import { type LabelFormat, cellsPerSheet, cellRect } from '@/lib/label-formats'
import { MM, ElementView, prepareElementsForPdf, renderPdfBlob } from '@/lib/template-pdf'

export type LabelPrintOptions = {
  /** Number of leading label cells to leave blank (for printing onto a partially-used sheet). */
  startCell?: number
  /** Printer-drift correction applied to every cell, in mm. */
  offsetX?: number
  offsetY?: number
}

/** Distribute contacts across A4 sheets, each entry being one printed cell at a global slot. */
function buildSlots(contacts: EnvelopeContact[], perSheet: number, startCell: number) {
  const pages: Array<Array<{ contact: EnvelopeContact; cellOnSheet: number; key: string }>> = []
  contacts.forEach((contact, i) => {
    const slot = startCell + i
    const pageIndex = Math.floor(slot / perSheet)
    const cellOnSheet = slot % perSheet
    if (!pages[pageIndex]) pages[pageIndex] = []
    pages[pageIndex].push({ contact, cellOnSheet, key: `${contact.id}-${i}` })
  })
  return pages
}

function LabelPdfDocument({
  elements,
  format,
  contacts,
  resolvedImages,
  startCell,
  offsetX,
  offsetY,
}: {
  elements: TemplateElement[]
  format: LabelFormat
  contacts: EnvelopeContact[]
  resolvedImages: Map<string, string>
  startCell: number
  offsetX: number
  offsetY: number
}) {
  const perSheet = cellsPerSheet(format)
  const pages = buildSlots(contacts, perSheet, startCell)

  return (
    <Document>
      {pages.map((cells, pageIndex) => (
        <Page
          key={pageIndex}
          size={{ width: format.pageWidth * MM, height: format.pageHeight * MM }}
          style={{ position: 'relative' }}
        >
          {cells.map(({ contact, cellOnSheet, key }) => {
            const { x, y } = cellRect(format, cellOnSheet)
            return (
              <View
                key={key}
                style={{
                  position: 'absolute',
                  left: (x + offsetX) * MM,
                  top: (y + offsetY) * MM,
                  width: format.labelWidth * MM,
                  height: format.labelHeight * MM,
                  overflow: 'hidden',
                }}
              >
                {elements.map((el) => (
                  <ElementView key={el.id} el={el} contact={contact} resolvedImages={resolvedImages} />
                ))}
              </View>
            )
          })}
        </Page>
      ))}
    </Document>
  )
}

export async function generateLabelPdf(
  inputElements: TemplateElement[],
  format: LabelFormat,
  contacts: EnvelopeContact[],
  options: LabelPrintOptions = {},
): Promise<Blob> {
  const startCell = Math.max(0, options.startCell ?? 0)
  const { elements, resolvedImages } = await prepareElementsForPdf(inputElements)
  const doc = (
    <LabelPdfDocument
      elements={elements}
      format={format}
      contacts={contacts}
      resolvedImages={resolvedImages}
      startCell={startCell}
      offsetX={options.offsetX ?? 0}
      offsetY={options.offsetY ?? 0}
    />
  )
  return await renderPdfBlob(doc)
}
