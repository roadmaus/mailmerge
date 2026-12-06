import { View, Text, Image, type DocumentProps } from '@react-pdf/renderer'
import type { TemplateElement, EnvelopeContact } from '@/lib/api'
import { FRANKIERWELLE_VARIANTS } from '@/lib/envelope-formats'
import { resolvePlaceholder } from '@/lib/placeholders'
import { ensureFontsForElements } from '@/lib/font-loader'

// mm to pt conversion (1mm = 2.83465pt)
export const MM = 2.83465

/** Fetch a URL-based image and return as a data URI (no canvas, preserves original quality). */
async function fetchAsDataUri(url: string): Promise<string> {
  const resp = await fetch(url)
  if (!resp.ok) throw new Error(`Failed to fetch image: ${resp.status} ${url.slice(0, 80)}`)
  const blob = await resp.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('FileReader failed'))
    reader.readAsDataURL(blob)
  })
}

/** Rasterize an SVG data URI to a high-res PNG data URI via canvas for react-pdf. */
function rasterizeSvgDataUri(src: string, targetWidthMm: number, targetHeightMm: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new window.Image()
    img.onload = () => {
      // 300 DPI: mm * 11.81 px/mm
      const DPI_SCALE = 11.81
      const canvasW = Math.round(targetWidthMm * DPI_SCALE)
      const canvasH = Math.round(targetHeightMm * DPI_SCALE)
      const canvas = document.createElement('canvas')
      canvas.width = canvasW
      canvas.height = canvasH
      const ctx = canvas.getContext('2d')!
      // Preserve aspect ratio (object-contain): fit SVG inside canvas, centered
      const srcW = img.naturalWidth || canvasW
      const srcH = img.naturalHeight || canvasH
      const scale = Math.min(canvasW / srcW, canvasH / srcH)
      const drawW = srcW * scale
      const drawH = srcH * scale
      const offsetX = (canvasW - drawW) / 2
      const offsetY = (canvasH - drawH) / 2
      ctx.drawImage(img, offsetX, offsetY, drawW, drawH)
      resolve(canvas.toDataURL('image/png'))
    }
    img.onerror = () => reject(new Error(`Failed to load SVG image`))
    img.src = src
  })
}

/** Convert an image source to a data URI suitable for react-pdf. */
async function toReactPdfImage(src: string, targetWidthMm: number, targetHeightMm: number): Promise<string> {
  // SVG data URIs need canvas rasterization (react-pdf can't render SVG in <Image>)
  if (src.startsWith('data:image/svg')) {
    return rasterizeSvgDataUri(src, targetWidthMm, targetHeightMm)
  }
  // Already a non-SVG data URI (PNG/JPG) — use directly
  if (src.startsWith('data:')) {
    return src
  }
  // URL path (e.g. /frankierwelle/dialogpost_nat.jpg) — fetch as data URI
  const url = src.startsWith('/') && !src.startsWith('//')
    ? new URL(src, window.location.origin).href
    : src
  return fetchAsDataUri(url)
}

/** Pre-resolve all images in the template to PNG data URIs for react-pdf compatibility. */
async function resolveAllImages(elements: TemplateElement[]): Promise<Map<string, string>> {
  const resolved = new Map<string, string>()
  const tasks: Array<{ key: string; src: string; w: number; h: number }> = []

  for (const el of elements) {
    if (el.type === 'image' && el.imageSrc && !resolved.has(el.imageSrc)) {
      tasks.push({ key: el.imageSrc, src: el.imageSrc, w: el.width, h: el.height })
      resolved.set(el.imageSrc, '') // placeholder
    }
    if (el.type === 'frankierwelle') {
      const variant = FRANKIERWELLE_VARIANTS.find(v => v.id === el.frankierwelleVariant)
      if (variant && !resolved.has(variant.imgPath)) {
        tasks.push({ key: variant.imgPath, src: variant.imgPath, w: el.width, h: el.height })
        resolved.set(variant.imgPath, '')
      }
    }
  }

  await Promise.all(tasks.map(async ({ key, src, w, h }) => {
    try {
      const png = await toReactPdfImage(src, w, h)
      resolved.set(key, png)
    } catch (e) {
      console.warn('[template-pdf] Could not convert image:', e)
      resolved.delete(key)
    }
  }))

  return resolved
}

/** Polyfill Buffer, which @react-pdf/renderer needs in the browser. */
export async function ensurePdfRuntime(): Promise<void> {
  const globalWithBuffer = globalThis as typeof globalThis & { Buffer?: unknown }
  if (typeof globalWithBuffer.Buffer === 'undefined') {
    const { Buffer } = await import('buffer/')
    globalWithBuffer.Buffer = Buffer
  }
}

/**
 * Prepare a template's elements for PDF rendering:
 * - polyfill Buffer (required by @react-pdf/renderer in the browser)
 * - register custom fonts, substituting Helvetica for any that fail to load
 * - pre-resolve all images (SVG/relative paths) to PNG data URIs
 */
export async function prepareElementsForPdf(
  inputElements: TemplateElement[],
): Promise<{ elements: TemplateElement[]; resolvedImages: Map<string, string> }> {
  let elements = [...inputElements]
  await ensurePdfRuntime()

  // Ensure all custom fonts are registered (cached — no-op if already loaded)
  const failedFonts = await ensureFontsForElements(elements)
  if (failedFonts.size > 0) {
    elements = elements.map(el =>
      el.fontFamily && failedFonts.has(el.fontFamily) ? { ...el, fontFamily: 'Helvetica' } : el
    )
  }

  const resolvedImages = await resolveAllImages(elements)
  return { elements, resolvedImages }
}

/** Render a react-pdf Document element to a Blob. */
export async function renderPdfBlob(doc: React.ReactElement<DocumentProps>): Promise<Blob> {
  const { pdf } = await import('@react-pdf/renderer')
  return await pdf(doc).toBlob()
}

/** Render a single positioned template element (text / placeholder / image / line / frankierwelle). */
export function ElementView({ el, contact, resolvedImages }: { el: TemplateElement; contact: EnvelopeContact; resolvedImages: Map<string, string> }) {
  const baseStyle = {
    position: 'absolute' as const,
    left: el.x * MM,
    top: el.y * MM,
    width: el.width * MM,
    minHeight: el.height * MM,
  }

  if (el.type === 'image' && el.imageSrc) {
    const src = resolvedImages.get(el.imageSrc)
    if (!src) return null
    return (
      <View style={baseStyle}>
        <Image src={src} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
      </View>
    )
  }

  if (el.type === 'frankierwelle') {
    const variant = FRANKIERWELLE_VARIANTS.find(v => v.id === el.frankierwelleVariant)
    if (!variant) return null
    const src = resolvedImages.get(variant.imgPath)
    if (!src) return null
    return (
      <View style={baseStyle}>
        <Image src={src} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
      </View>
    )
  }

  if (el.type === 'line') {
    const dir = el.lineDirection ?? 'horizontal'
    const color = el.lineColor ?? '#000000'
    const w = (el.lineWidth ?? 1)
    return (
      <View style={{
        ...baseStyle,
        ...(dir === 'vertical'
          ? { borderLeftWidth: w, borderLeftColor: color, borderLeftStyle: 'solid' as const }
          : { borderTopWidth: w, borderTopColor: color, borderTopStyle: 'solid' as const }
        ),
      }} />
    )
  }

  let text = ''
  if (el.type === 'placeholder') {
    text = resolvePlaceholder(el.placeholderField ?? '', contact)
  } else {
    text = el.textContent ?? ''
  }

  if (!text) return null

  return (
    <View style={baseStyle}>
      <Text style={{
        fontFamily: el.fontFamily ?? 'Helvetica',
        fontSize: (el.fontSize ?? 10),
        fontWeight: el.fontWeight === 'bold' ? 'bold' : 'normal',
        fontStyle: el.fontStyle === 'italic' ? 'italic' : 'normal',
        color: el.color ?? '#000000',
        textAlign: el.textAlign ?? 'left',
        lineHeight: 1.3,
      }}>
        {text}
      </Text>
    </View>
  )
}
