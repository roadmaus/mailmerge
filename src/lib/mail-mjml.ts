import type { MailBlock } from './mail-blocks'
import { contrastColor } from './mail-blocks'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function pad(block: MailBlock): string {
  const t = block.paddingTop ?? 10
  const r = block.paddingRight ?? 25
  const b = block.paddingBottom ?? 10
  const l = block.paddingLeft ?? 25
  return `${t}px ${r}px ${b}px ${l}px`
}

function sectionAttrs(block: MailBlock): string {
  const attrs: string[] = [`padding="${pad(block)}"`]
  if (block.backgroundColor) attrs.push(`background-color="${block.backgroundColor}"`)
  return attrs.join(' ')
}

function textColor(block: MailBlock, globalBg: string): string {
  return contrastColor(block.backgroundColor || globalBg)
}

function blockToMjml(block: MailBlock, globalBg: string): string {
  switch (block.type) {
    case 'header': {
      const logoAlign = block.logoAlign ?? 'center'
      const logoPosition = block.logoPosition ?? 'above'
      const logoImg = block.logoSrc
        ? `<mj-image src="${esc(block.logoSrc)}" width="${block.logoWidth ?? 150}px" alt="Logo" align="${logoAlign}" />`
        : ''
      const textMjml = `<mj-text color="${textColor(block, globalBg)}">${block.content}</mj-text>`

      if ((logoPosition === 'left' || logoPosition === 'right') && block.logoSrc) {
        const logoCol = `<mj-column width="30%">${logoImg}</mj-column>`
        const textCol = `<mj-column width="70%">${textMjml}</mj-column>`
        const cols = logoPosition === 'left' ? `${logoCol}${textCol}` : `${textCol}${logoCol}`
        return `<mj-section ${sectionAttrs(block)}>${cols}</mj-section>`
      }

      return `<mj-section ${sectionAttrs(block)}><mj-column>${logoImg}${textMjml}</mj-column></mj-section>`
    }
    case 'text':
      return `<mj-section ${sectionAttrs(block)}><mj-column><mj-text color="${textColor(block, globalBg)}">${block.content}</mj-text></mj-column></mj-section>`
    case 'image':
      return `<mj-section ${sectionAttrs(block)}><mj-column><mj-image src="${esc(block.src)}" alt="${esc(block.alt ?? '')}" width="${block.width ?? 600}px" align="${block.align ?? 'center'}"${block.href ? ` href="${esc(block.href)}"` : ''} /></mj-column></mj-section>`
    case 'button':
      return `<mj-section ${sectionAttrs(block)}><mj-column><mj-button font-family="${esc(block.fontFamily ?? 'Arial')}" font-size="${block.fontSize ?? 16}px" background-color="${block.buttonColor ?? '#333333'}" color="${block.textColor ?? '#ffffff'}" border-radius="${block.borderRadius ?? 4}px" href="${esc(block.href)}" align="${block.align ?? 'center'}">${esc(block.label)}</mj-button></mj-column></mj-section>`
    case 'divider':
      return `<mj-section ${sectionAttrs(block)}><mj-column><mj-divider border-color="${block.dividerColor ?? '#cccccc'}" border-width="${block.dividerWidth ?? 1}px" border-style="${block.dividerStyle ?? 'solid'}" /></mj-column></mj-section>`
    case 'spacer':
      return `<mj-section padding="0"><mj-column><mj-spacer height="${block.height ?? 30}px" /></mj-column></mj-section>`
    case 'footer':
      return `<mj-section ${sectionAttrs(block)}><mj-column><mj-text color="${textColor(block, globalBg)}">${block.content}</mj-text></mj-column></mj-section>`
  }
}

const UNSUBSCRIBE_FOOTER = `<mj-section padding="10px 25px">
  <mj-column>
    <mj-divider border-color="#cccccc" border-width="1px" padding="0 0 10px 0" />
    <mj-text font-size="11px" color="#999999" align="center">
      Sie erhalten diese E-Mail als Mitglied oder Interessent unseres Vereins.<br/>
      <a href="mailto:{{from_email}}?subject=Newsletter%20abmelden%20(Ref%20{{contact_ref}})&body=Ich%20m%C3%B6chte%20mich%20vom%20Newsletter%20abmelden." style="color:#999999;text-decoration:underline;">Vom Newsletter abmelden</a>
    </mj-text>
  </mj-column>
</mj-section>`

export function blocksToMjml(blocks: MailBlock[], globalBgColor = '#ffffff'): string {
  const sections = blocks.map((b) => blockToMjml(b, globalBgColor)).join('\n')
  return `<mjml>
  <mj-head>
    <mj-raw><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"></mj-raw>
    <mj-attributes>
      <mj-all font-family="Arial, sans-serif" />
    </mj-attributes>
    <mj-style>
      :root { color-scheme: light only; supported-color-schemes: light only; }
    </mj-style>
  </mj-head>
  <mj-body width="600px" background-color="${globalBgColor}">
    ${sections}
    ${UNSUBSCRIBE_FOOTER}
  </mj-body>
</mjml>`
}

const IMAGE_DATA_URI = /data:image\/[^"]*/g
/** Widest an embedded image is sent: the 600px mail width at double density. */
const MAX_IMAGE_WIDTH = 1200

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Bild konnte nicht gelesen werden'))
    img.src = src
  })
}

/** Returns the image as it should be sent, or null when it can go out unchanged. */
async function prepareImage(dataUri: string): Promise<string | null> {
  const isSvg = dataUri.startsWith('data:image/svg+xml')
  const img = await loadImage(dataUri)
  const naturalWidth = img.naturalWidth || 300
  const naturalHeight = img.naturalHeight || 150
  if (!isSvg && naturalWidth <= MAX_IMAGE_WIDTH) return null

  const canvas = document.createElement('canvas')
  canvas.width = MAX_IMAGE_WIDTH
  canvas.height = Math.max(1, Math.round((MAX_IMAGE_WIDTH * naturalHeight) / naturalWidth))
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  // Photos stay JPEG; everything else becomes PNG, which keeps transparency.
  return dataUri.startsWith('data:image/jpeg') ? canvas.toDataURL('image/jpeg', 0.88) : canvas.toDataURL('image/png')
}

/**
 * Gets the embedded images ready for sending; the backend then attaches them
 * to the mail. SVGs (e.g. a recoloured logo) become PNGs, because mail clients
 * such as Gmail and Outlook do not display SVG. Images far larger than a mail
 * can show are scaled down, so every recipient is not sent megabytes that
 * some providers reject or refuse to display. An image that cannot be
 * processed is left as it is.
 */
export async function prepareEmbeddedImages(mjml: string): Promise<string> {
  const uris = [...new Set(mjml.match(IMAGE_DATA_URI) ?? [])]
  let result = mjml
  for (const uri of uris) {
    try {
      // In the markup `&` is escaped; the browser needs the original URI.
      const prepared = await prepareImage(uri.replace(/&amp;/g, '&'))
      if (prepared) result = result.split(uri).join(prepared)
    } catch { /* keep the image as it is */ }
  }
  return result
}
