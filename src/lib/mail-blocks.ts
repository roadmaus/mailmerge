export type MailBlockType = 'header' | 'text' | 'image' | 'button' | 'divider' | 'spacer' | 'footer'

export type MailBlock = {
  id: string
  type: MailBlockType
  backgroundColor?: string
  paddingTop?: number
  paddingBottom?: number
  paddingLeft?: number
  paddingRight?: number
} & (
  | HeaderBlockData
  | TextBlockData
  | ImageBlockData
  | ButtonBlockData
  | DividerBlockData
  | SpacerBlockData
  | FooterBlockData
)

type HeaderBlockData = {
  type: 'header'
  content: string
  logoSrc?: string
  logoWidth?: number
  logoAlign?: 'left' | 'center' | 'right'
  logoPosition?: 'above' | 'left' | 'right'
  /** Original SVG source before recoloring (data URI or fetched content) */
  logoSvgOriginal?: string
  /** Color applied to SVG fills/strokes */
  logoColor?: string
}

type TextBlockData = {
  type: 'text'
  content: string
}

type ImageBlockData = {
  type: 'image'
  src: string
  alt?: string
  width?: number
  align?: 'left' | 'center' | 'right'
  href?: string
}

type ButtonBlockData = {
  type: 'button'
  label: string
  href: string
  buttonColor?: string
  textColor?: string
  borderRadius?: number
  fontFamily?: string
  fontSize?: number
  align?: 'left' | 'center' | 'right'
}

type DividerBlockData = {
  type: 'divider'
  dividerColor?: string
  dividerWidth?: number
  dividerStyle?: 'solid' | 'dashed' | 'dotted'
}

type SpacerBlockData = {
  type: 'spacer'
  height?: number
}

export type FooterStyle = 'minimal' | 'centered' | 'with-divider' | 'bold-brand'

type FooterBlockData = {
  type: 'footer'
  content: string
  footerStyle?: FooterStyle
}

export type EmailStyles = {
  backgroundColor?: string
  contentWidth?: number
}

export const DEFAULT_EMAIL_STYLES: EmailStyles = {
  backgroundColor: '#ffffff',
  contentWidth: 600,
}

/** Parse templateJson — supports both legacy bare array and new { blocks, styles } format */
export function parseTemplateJson(json: string): { blocks: MailBlock[]; styles: EmailStyles } {
  const parsed = JSON.parse(json)
  if (Array.isArray(parsed)) {
    return { blocks: parsed, styles: { ...DEFAULT_EMAIL_STYLES } }
  }
  return { blocks: parsed.blocks ?? [], styles: { ...DEFAULT_EMAIL_STYLES, ...parsed.styles } }
}

export function stringifyTemplateJson(blocks: MailBlock[], styles: EmailStyles): string {
  return JSON.stringify({ blocks, styles })
}

export const BLOCK_TYPE_LABELS: Record<MailBlockType, string> = {
  header: 'Kopfzeile',
  text: 'Text',
  image: 'Bild',
  button: 'Button',
  divider: 'Trennlinie',
  spacer: 'Abstand',
  footer: 'Fußzeile',
}

import { getAppSettings } from '@/lib/settings'
import { recolorSvg } from '@/lib/svg-recolor'

/** Relative luminance of a hex color (0 = black, 1 = white) */
function luminance(hex: string): number {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16) / 255
  const g = parseInt(h.slice(2, 4), 16) / 255
  const b = parseInt(h.slice(4, 6), 16) / 255
  const toLinear = (c: number) => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

/** Returns a readable text color for the given background */
export function contrastColor(bgHex: string): string {
  return luminance(bgHex) > 0.4 ? '#000000' : '#ffffff'
}

/** Returns a muted/secondary text color for the given background */
function contrastMuted(bgHex: string): string {
  return luminance(bgHex) > 0.4 ? '#666666' : '#aaaaaa'
}

export function generateFooterContent(style: FooterStyle, bgColor: string): string {
  const s = getAppSettings().sender
  const name = s.name || 'Vereinsname e.V.'
  const strasse = s.strasse || 'Musterstraße 42'
  const plzOrt = [s.plz || '76131', s.ort || 'Karlsruhe'].filter(Boolean).join(' ')
  const color = contrastColor(bgColor)
  const muted = contrastMuted(bgColor)

  switch (style) {
    case 'minimal':
      return `<p style="font-family:Arial;font-size:12px;color:${muted};text-align:center;">${name} • ${strasse} • ${plzOrt}</p>`
    case 'centered':
      return `<p style="font-family:Arial;font-size:13px;color:${color};text-align:center;margin:0;">${name}</p><p style="font-family:Arial;font-size:12px;color:${muted};text-align:center;margin:4px 0 0;">${strasse} • ${plzOrt}</p>`
    case 'with-divider':
      return `<hr style="border:none;border-top:1px solid ${muted};margin:0 0 12px;" /><p style="font-family:Arial;font-size:13px;color:${color};text-align:center;margin:0;">${name}</p><p style="font-family:Arial;font-size:12px;color:${muted};text-align:center;margin:4px 0 0;">${strasse} • ${plzOrt}</p>`
    case 'bold-brand':
      return `<p style="font-family:Arial;font-size:16px;font-weight:bold;color:${color};text-align:center;margin:0 0 4px;">${name}</p><p style="font-family:Arial;font-size:12px;color:${muted};text-align:center;margin:0;">${strasse} • ${plzOrt}</p>`
  }
}

/**
 * Replace inline color styles in HTML content to match a new background.
 * Swaps black↔white text colors based on contrast needs.
 */
/** Parse a CSS color (hex or rgb()) to [r,g,b] 0-255, or null */
function parseColor(raw: string): [number, number, number] | null {
  const s = raw.trim()
  if (s.startsWith('#')) {
    const h = normalizeHex(s).replace('#', '')
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
  }
  const m = s.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/)
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])]
  return null
}

function luminanceRgb(r: number, g: number, b: number): number {
  const toLinear = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

function recolorHtml(html: string, bgHex: string): string {
  const textColor = contrastColor(bgHex)
  // Match color: followed by hex OR rgb()
  return html.replace(/(?<![a-zA-Z-])color\s*:\s*(#[0-9a-fA-F]{3,8}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\))/g, (_match, oldColor: string) => {
    const parsed = parseColor(oldColor)
    if (!parsed) return `color:${oldColor}`
    const oldLum = luminanceRgb(...parsed)
    if (oldLum < 0.3 || oldLum > 0.7) {
      return `color:${textColor}`
    }
    // Mid-range colors (user-chosen accent colors) — leave them
    return `color:${oldColor}`
  })
}

/** Normalize 3-char hex to 6-char */
function normalizeHex(hex: string): string {
  const h = hex.replace('#', '')
  if (h.length === 3) return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`
  return `#${h.slice(0, 6)}`
}

/**
 * Update all blocks' content colors to match a new background color.
 * Recolors inline HTML text, SVG logos, buttons, dividers, and footers.
 */
export function recolorBlocksForBackground(blocks: MailBlock[], bgHex: string): MailBlock[] {
  const textColor = contrastColor(bgHex)
  const mutedColor = contrastMuted(bgHex)
  const btnTextColor = textColor === '#000000' ? '#ffffff' : '#000000'

  return blocks.map((block) => {
    // Skip blocks with their own background — they manage their own contrast
    if (block.backgroundColor) return block

    switch (block.type) {
      case 'header': {
        const updated: typeof block = { ...block, content: recolorHtml(block.content, bgHex) }
        // Auto-recolor SVG logo
        if (updated.logoSvgOriginal) {
          updated.logoColor = textColor
          updated.logoSrc = recolorSvg(updated.logoSvgOriginal, textColor)
        }
        return updated
      }
      case 'text':
        return { ...block, content: recolorHtml(block.content, bgHex) }
      case 'footer':
        if (block.footerStyle) {
          return { ...block, content: generateFooterContent(block.footerStyle, bgHex) }
        }
        return { ...block, content: recolorHtml(block.content, bgHex) }
      case 'button':
        return { ...block, buttonColor: textColor, textColor: btnTextColor }
      case 'divider':
        return { ...block, dividerColor: mutedColor }
      default:
        return block
    }
  })
}

export function createDefaultBlock(type: MailBlockType, id: string, bgColor = '#ffffff'): MailBlock {
  const base = { id, paddingTop: 10, paddingBottom: 10, paddingLeft: 25, paddingRight: 25 }
  const textColor = contrastColor(bgColor)
  const mutedColor = contrastMuted(bgColor)
  const btnColor = textColor
  const btnTextColor = textColor === '#000000' ? '#ffffff' : '#000000'
  switch (type) {
    case 'header':
      return { ...base, type: 'header', content: `<h1 style="font-family:Arial;font-size:28px;color:${textColor};">Newsletter</h1>` }
    case 'text':
      return { ...base, type: 'text', content: `<p style="font-family:Arial;font-size:16px;color:${textColor};line-height:1.5;">Ihr Text hier…</p>` }
    case 'image':
      return { ...base, type: 'image', src: '', alt: '', width: 600, align: 'center' }
    case 'button':
      return { ...base, type: 'button', label: 'Mehr erfahren', href: '#', buttonColor: btnColor, textColor: btnTextColor, borderRadius: 4, fontFamily: 'Arial', fontSize: 16, align: 'center' }
    case 'divider':
      return { ...base, type: 'divider', dividerColor: mutedColor, dividerWidth: 1, dividerStyle: 'solid', paddingTop: 15, paddingBottom: 15 }
    case 'spacer':
      return { ...base, type: 'spacer', height: 30, paddingTop: 0, paddingBottom: 0, paddingLeft: 0, paddingRight: 0 }
    case 'footer':
      return { ...base, type: 'footer', footerStyle: 'minimal', content: generateFooterContent('minimal', bgColor) }
  }
}
