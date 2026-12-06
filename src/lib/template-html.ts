import type { TemplateElement, EnvelopeContact } from '@/lib/api'
import { PLACEHOLDER_FIELDS, FRANKIERWELLE_VARIANTS } from '@/lib/envelope-formats'
import { resolvePlaceholder } from '@/lib/placeholders'

/**
 * Render a single template element to an absolutely-positioned HTML string (mm units).
 * When `contact` is null, placeholders fall back to their example text — used for previews.
 * Shared by the envelope/label sheet renderers and the template card previews.
 */
export function renderElement(el: TemplateElement, contact: EnvelopeContact | null): string {
  const style = [
    `position:absolute`,
    `left:${el.x}mm`,
    `top:${el.y}mm`,
    `width:${el.width}mm`,
    `min-height:${el.height}mm`,
    `font-family:${el.fontFamily ?? 'Arial'},sans-serif`,
    `font-size:${el.fontSize ?? 10}pt`,
    `font-weight:${el.fontWeight ?? 'normal'}`,
    `font-style:${el.fontStyle ?? 'normal'}`,
    `color:${el.color ?? '#000000'}`,
    `text-align:${el.textAlign ?? 'left'}`,
    `line-height:1.3`,
    `overflow:hidden`,
    `white-space:pre-wrap`,
    `word-break:break-word`,
  ].join(';')

  if (el.type === 'line') {
    const dir = el.lineDirection ?? 'horizontal'
    const color = el.lineColor ?? '#000000'
    const w = el.lineWidth ?? 1
    const borderStyle = dir === 'vertical'
      ? `border-left:${w}pt solid ${color}`
      : `border-top:${w}pt solid ${color}`
    return `<div style="${style};${borderStyle}"></div>`
  }

  // Images need a definite box height: with only min-height the img's height:100% collapses
  // to auto and the picture sticks to the top instead of being centred as in the PDF.
  const boxHeight = `height:${el.height}mm`

  if (el.type === 'image' && el.imageSrc) {
    return `<div style="${style};${boxHeight}"><img src="${el.imageSrc}" style="width:100%;height:100%;object-fit:contain" /></div>`
  }

  if (el.type === 'frankierwelle') {
    const variant = FRANKIERWELLE_VARIANTS.find(v => v.id === el.frankierwelleVariant)
    if (variant) {
      return `<div style="${style};${boxHeight}"><img src="${variant.imgPath}" style="width:100%;height:100%;object-fit:contain" /></div>`
    }
    return ''
  }

  let text = ''
  if (el.type === 'placeholder' && contact) {
    text = resolvePlaceholder(el.placeholderField ?? '', contact)
  } else if (el.type === 'placeholder') {
    text = PLACEHOLDER_FIELDS.find(f => f.field === el.placeholderField)?.example ?? el.placeholderField ?? ''
  } else {
    text = el.textContent ?? ''
  }

  // Escape HTML
  text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  return `<div style="${style}">${text}</div>`
}

/** Render all elements of one document face (envelope / label cell) to a joined HTML string. */
export function renderElements(elements: TemplateElement[], contact: EnvelopeContact | null): string {
  return elements.map(el => renderElement(el, contact)).join('\n')
}
