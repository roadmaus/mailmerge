import { Font } from '@react-pdf/renderer'
import { getFontDataVariant } from '@/lib/api'

// Only these three families (+ their bold/italic variants) are built into react-pdf.
// Everything else — including Arial, Georgia, Verdana — must be registered with font data.
const REACT_PDF_BUILTINS = new Set(['Helvetica', 'Times-Roman', 'Courier'])

export type FontCapabilities = { bold: boolean; italic: boolean; boldItalic: boolean }

const loaded = new Map<string, string>()   // family → data URI (normal variant)
const loading = new Map<string, Promise<string | null>>()  // family → in-flight promise
const failed = new Set<string>()
const capabilities = new Map<string, FontCapabilities>()

const VARIANTS: { weight: string; style: string; fontWeight?: number; fontStyle?: 'normal' | 'italic'; cssWeight?: string; cssStyle?: string }[] = [
  { weight: 'normal', style: 'normal' },
  { weight: 'bold', style: 'normal', fontWeight: 700, cssWeight: 'bold' },
  { weight: 'normal', style: 'italic', fontStyle: 'italic', cssStyle: 'italic' },
  { weight: 'bold', style: 'italic', fontWeight: 700, fontStyle: 'italic', cssWeight: 'bold', cssStyle: 'italic' },
]

async function loadVariant(family: string, weight: string, style: string): Promise<string | null> {
  try {
    const data = await getFontDataVariant(family, weight, style)
    const buffer = new Uint8Array(data)
    let binary = ''
    for (let i = 0; i < buffer.length; i += 8192) {
      binary += String.fromCharCode(...buffer.subarray(i, i + 8192))
    }
    return `data:font/truetype;base64,${btoa(binary)}`
  } catch {
    return null
  }
}

/** Ensure a font is loaded for both CSS (@font-face) and react-pdf. Returns the data URI or null. */
export function ensureFont(family: string): Promise<string | null> {
  if (REACT_PDF_BUILTINS.has(family) || loaded.has(family)) return Promise.resolve(loaded.get(family) ?? null)
  if (failed.has(family)) return Promise.resolve(null)
  if (loading.has(family)) return loading.get(family)!

  const promise = (async () => {
    try {
      // Load all variants in parallel
      const results = await Promise.all(
        VARIANTS.map(async (v) => ({ ...v, dataUri: await loadVariant(family, v.weight, v.style) }))
      )

      const normalUri = results[0].dataUri
      if (!normalUri) {
        failed.add(family)
        return null
      }

      // Inject @font-face for each variant (canvas / HTML preview rendering)
      for (const v of results) {
        if (!v.dataUri) continue
        const style = document.createElement('style')
        style.textContent = `@font-face { font-family: '${CSS.escape(family)}'; src: url('${v.dataUri}'); font-weight: ${v.cssWeight ?? 'normal'}; font-style: ${v.cssStyle ?? 'normal'}; }`
        document.head.appendChild(style)
      }

      // Register with react-pdf — use fonts array for all available variants
      const fonts = results
        .filter((v) => v.dataUri != null)
        .map((v) => ({
          src: v.dataUri!,
          ...(v.fontWeight ? { fontWeight: v.fontWeight } : {}),
          ...(v.fontStyle ? { fontStyle: v.fontStyle as 'italic' } : {}),
        }))

      Font.register({ family, fonts })

      capabilities.set(family, {
        bold: results[1].dataUri != null,
        italic: results[2].dataUri != null,
        boldItalic: results[3].dataUri != null,
      })

      loaded.set(family, normalUri)
      return normalUri
    } catch (e) {
      console.warn(`[font-loader] Could not load font "${family}":`, e)
      failed.add(family)
      return null
    } finally {
      loading.delete(family)
    }
  })()

  loading.set(family, promise)
  return promise
}

/** Check if a font is already loaded (synchronous). */
export function isFontLoaded(family: string): boolean {
  return REACT_PDF_BUILTINS.has(family) || loaded.has(family)
}

/** Get available font capabilities (bold/italic). Builtins support all. */
export function getFontCapabilities(family: string): FontCapabilities {
  if (REACT_PDF_BUILTINS.has(family)) return { bold: true, italic: true, boldItalic: true }
  return capabilities.get(family) ?? { bold: true, italic: true, boldItalic: true }
}

/** Ensure all fonts used by elements are loaded. Returns families that failed. */
export async function ensureFontsForElements(elements: { fontFamily?: string }[]): Promise<Set<string>> {
  const families = new Set(
    elements.map(el => el.fontFamily).filter((f): f is string => !!f && !REACT_PDF_BUILTINS.has(f))
  )
  const results = await Promise.all(
    [...families].map(async (f) => [f, await ensureFont(f)] as const)
  )
  return new Set(results.filter(([, r]) => r === null).map(([f]) => f))
}
