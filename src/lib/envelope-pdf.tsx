import { Document, Page, View } from '@react-pdf/renderer'
import type { TemplateElement, EnvelopeContact } from '@/lib/api'
import type { EnvelopeFormat } from '@/lib/envelope-formats'
import { MM, ElementView, prepareElementsForPdf, renderPdfBlob } from '@/lib/template-pdf'

/**
 * How the envelope layout sits on the page.
 * - 0: page = envelope as designed (landscape), for viewing/saving.
 * - 90 / 270: page in feed orientation (short edge first) with the layout rotated
 *   clockwise by that angle. 90 puts the envelope's top edge on the right of the page,
 *   270 on the left; which one a printer needs depends on how it feeds envelopes.
 */
export type EnvelopeRotation = 0 | 90 | 270

function EnvelopePdfDocument({
  elements,
  format,
  contacts,
  resolvedImages,
  rotation,
}: {
  elements: TemplateElement[]
  format: EnvelopeFormat
  contacts: EnvelopeContact[]
  resolvedImages: Map<string, string>
  rotation: EnvelopeRotation
}) {
  const w = format.width * MM
  const h = format.height * MM
  return (
    <Document>
      {contacts.map((contact, i) => {
        const content = elements.map(el => (
          <ElementView key={el.id} el={el} contact={contact} resolvedImages={resolvedImages} />
        ))
        const key = contact.id + '-' + i
        if (rotation === 0) {
          return (
            <Page key={key} size={{ width: w, height: h }} style={{ position: 'relative' }}>
              {content}
            </Page>
          )
        }
        // Rotating the w×h layout box about its centre yields an h×w box; position it so
        // that centre coincides with the centre of the h×w page.
        return (
          <Page key={key} size={{ width: h, height: w }} style={{ position: 'relative' }}>
            <View style={{
              position: 'absolute',
              left: (h - w) / 2,
              top: (w - h) / 2,
              width: w,
              height: h,
              transform: `rotate(${rotation}deg)`,
            }}>
              {content}
            </View>
          </Page>
        )
      })}
    </Document>
  )
}

export async function generateEnvelopePdf(
  inputElements: TemplateElement[],
  format: EnvelopeFormat,
  contacts: EnvelopeContact[],
  rotation: EnvelopeRotation = 0,
): Promise<Blob> {
  const { elements, resolvedImages } = await prepareElementsForPdf(inputElements)
  const doc = <EnvelopePdfDocument elements={elements} format={format} contacts={contacts} resolvedImages={resolvedImages} rotation={rotation} />
  return await renderPdfBlob(doc)
}
