/** Check if a src string is an SVG (data URI or URL ending in .svg) */
export function isSvgSrc(src: string): boolean {
  if (!src) return false
  if (src.startsWith('data:image/svg+xml')) return true
  try {
    const url = new URL(src, 'https://dummy')
    return url.pathname.endsWith('.svg')
  } catch {
    return false
  }
}

/** Extract raw SVG markup from a data URI */
function svgFromDataUri(dataUri: string): string | null {
  if (dataUri.startsWith('data:image/svg+xml;base64,')) {
    return atob(dataUri.slice('data:image/svg+xml;base64,'.length))
  }
  if (dataUri.startsWith('data:image/svg+xml,')) {
    return decodeURIComponent(dataUri.slice('data:image/svg+xml,'.length))
  }
  if (dataUri.startsWith('data:image/svg+xml;utf8,')) {
    return decodeURIComponent(dataUri.slice('data:image/svg+xml;utf8,'.length))
  }
  return null
}

/** Convert raw SVG markup to a data URI */
function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`
}

/**
 * Recolor an SVG to a single target color.
 *
 * Strategy: remove all fill/stroke from child elements (so they inherit),
 * then set fill on the root <svg> to the target color. This makes the entire
 * SVG one color, which is the expected behavior for logo recoloring.
 *
 * Preserves fill="none" and stroke="none" (used for structure, not color).
 */
function recolorSvgMarkup(svg: string, color: string): string {
  const parser = new DOMParser()
  const doc = parser.parseFromString(svg, 'image/svg+xml')
  const root = doc.documentElement

  // Remove <style> blocks that could override our colors
  for (const styleEl of root.querySelectorAll('style')) {
    styleEl.remove()
  }

  // Walk all elements and strip fill/stroke (except none/transparent)
  const walk = (el: Element) => {
    const fill = el.getAttribute('fill')
    if (fill && fill !== 'none' && fill !== 'transparent') {
      el.removeAttribute('fill')
    }

    const stroke = el.getAttribute('stroke')
    if (stroke && stroke !== 'none' && stroke !== 'transparent') {
      el.removeAttribute('stroke')
    }

    // Clean inline styles
    const style = el.getAttribute('style')
    if (style) {
      const cleaned = style
        .replace(/fill\s*:\s*(?!none|transparent)[^;]+;?/gi, '')
        .replace(/stroke\s*:\s*(?!none|transparent)[^;]+;?/gi, '')
        .trim()
      if (cleaned) {
        el.setAttribute('style', cleaned)
      } else {
        el.removeAttribute('style')
      }
    }

    for (const child of el.children) {
      walk(child)
    }
  }

  walk(root)

  // Set the target color on the root — this cascades to all children
  root.setAttribute('fill', color)

  return new XMLSerializer().serializeToString(root)
}

/**
 * Get the original SVG content from a source.
 * For data URIs: extracts inline.
 * For URLs: fetches the content.
 */
export async function getSvgContent(src: string): Promise<string | null> {
  if (src.startsWith('data:image/svg+xml')) {
    return svgFromDataUri(src)
  }

  try {
    const resp = await fetch(src)
    if (!resp.ok) return null
    const text = await resp.text()
    if (text.includes('<svg')) return text
    return null
  } catch {
    return null
  }
}

/**
 * Recolor an SVG source and return a new data URI.
 * `originalSvg` is the raw SVG markup (not a data URI).
 */
export function recolorSvg(originalSvg: string, color: string): string {
  const recolored = recolorSvgMarkup(originalSvg, color)
  return svgToDataUri(recolored)
}
