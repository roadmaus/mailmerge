import type { ComponentProps, ReactNode } from 'react'
import { Document, Page, View, Text } from '@react-pdf/renderer'
import type { EnvelopeContact } from '@/lib/api'
import { ensureFontsForElements, getFontCapabilities } from '@/lib/font-loader'
import { LETTER_STYLE, resolveChipsInHtml } from '@/lib/letter-renderer'
import { MM, ensurePdfRuntime, renderPdfBlob } from '@/lib/template-pdf'

type PdfStyle = Exclude<ComponentProps<typeof View>['style'], undefined | unknown[]>

/** Character formatting in effect at a point of the letter, inherited down the HTML tree. */
type TextFormat = {
  fontFamily: string
  fontSize: number
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  color: string
}

const BASE_FORMAT: TextFormat = {
  fontFamily: LETTER_STYLE.fontFamily,
  fontSize: LETTER_STYLE.fontSizePt,
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  color: '#000000',
}

const BLOCK_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'pre', 'hr', 'div'])
const NBSP = ' '

/** German text set with the default (English) hyphenation patterns breaks words wrongly; never hyphenate. */
const noHyphenation = (word: string) => [word]

/** First family of a CSS font-family value, without quotes. */
function firstFamily(value: string): string {
  return value.split(',')[0].trim().replace(/^["']|["']$/g, '')
}

/** A CSS font size in pt, or null if it is not given in pt or px. */
function fontSizePt(value: string): number | null {
  const m = /^([\d.]+)(pt|px)$/.exec(value.trim())
  if (!m) return null
  const n = Number(m[1])
  if (!Number.isFinite(n) || n <= 0) return null
  return m[2] === 'px' ? n * 0.75 : n
}

/** The formatting inside `el`, given the formatting around it. */
function formatWithin(el: HTMLElement, outer: TextFormat): TextFormat {
  const tag = el.tagName.toLowerCase()
  const format = { ...outer }
  if (tag === 'strong' || tag === 'b' || tag === 'h1' || tag === 'h2' || tag === 'h3') format.bold = true
  if (tag === 'em' || tag === 'i') format.italic = true
  if (tag === 'u') format.underline = true
  if (tag === 's' || tag === 'del') format.strike = true
  if (tag === 'h1' || tag === 'h2' || tag === 'h3') format.fontSize = LETTER_STYLE.headingSizePt[tag]
  if (tag === 'code' || tag === 'pre') format.fontFamily = 'Courier'

  const { fontFamily, fontSize, color, textDecoration } = el.style
  if (fontFamily) format.fontFamily = firstFamily(fontFamily)
  if (fontSize) format.fontSize = fontSizePt(fontSize) ?? format.fontSize
  if (color) format.color = color
  if (textDecoration.includes('underline')) format.underline = true
  if (textDecoration.includes('line-through')) format.strike = true
  return format
}

/** react-pdf style for a format. Bold and italic are only requested where the font has that cut. */
function textStyle(format: TextFormat, missingFonts: Set<string>): PdfStyle {
  const fontFamily = missingFonts.has(format.fontFamily) ? 'Helvetica' : format.fontFamily
  const caps = getFontCapabilities(fontFamily)
  const bold = format.bold && (format.italic ? caps.boldItalic || caps.bold : caps.bold)
  const italic = format.italic && (bold ? caps.boldItalic : caps.italic)
  const decoration = [format.underline && 'underline', format.strike && 'line-through'].filter(Boolean).join(' ')
  return {
    fontFamily,
    fontSize: format.fontSize,
    fontWeight: bold ? 'bold' : 'normal',
    fontStyle: italic ? 'italic' : 'normal',
    color: format.color,
    textDecoration: (decoration || 'none') as 'underline' | 'line-through' | 'underline line-through' | 'none',
  }
}

function isBlock(node: ChildNode): node is HTMLElement {
  return node.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has((node as HTMLElement).tagName.toLowerCase())
}

/** Inline content (text, formatting spans, line breaks) as react-pdf text. */
function inlineContent(nodes: ChildNode[], format: TextFormat, missingFonts: Set<string>): ReactNode[] {
  return nodes.map((node, i) => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ''
    if (node.nodeType !== Node.ELEMENT_NODE) return null
    const el = node as HTMLElement
    if (el.tagName === 'BR') return '\n'
    const inner = formatWithin(el, format)
    return (
      <Text key={i} style={textStyle(inner, missingFonts)}>
        {inlineContent([...el.childNodes], inner, missingFonts)}
      </Text>
    )
  })
}

/** One line of flowing text: a paragraph, a heading, or loose inline content between blocks. */
function TextBlock({ nodes, format, textAlign, missingFonts }: {
  nodes: ChildNode[]
  format: TextFormat
  textAlign?: string
  missingFonts: Set<string>
}) {
  // As in HTML, a line break at the very end of a block adds no line of its own.
  const content = [...nodes]
  const last = content[content.length - 1]
  if (last && last.nodeType === Node.ELEMENT_NODE && (last as HTMLElement).tagName === 'BR') content.pop()
  const align = textAlign === 'center' || textAlign === 'right' || textAlign === 'justify' ? textAlign : 'left'
  return (
    <Text style={{ ...textStyle(format, missingFonts), textAlign: align }} hyphenationCallback={noHyphenation}>
      {content.length > 0 ? inlineContent(content, format, missingFonts) : NBSP}
    </Text>
  )
}

/** Block-level content: paragraphs, headings and lists, top to bottom. */
function blockContent(nodes: ChildNode[], format: TextFormat, missingFonts: Set<string>): ReactNode[] {
  const out: ReactNode[] = []
  let inlineRun: ChildNode[] = []
  const flushInline = () => {
    // White space between blocks is not content.
    if (inlineRun.some((n) => n.nodeType !== Node.TEXT_NODE || (n.textContent ?? '').trim() !== '')) {
      out.push(<TextBlock key={out.length} nodes={inlineRun} format={format} missingFonts={missingFonts} />)
    }
    inlineRun = []
  }

  for (const node of nodes) {
    if (!isBlock(node)) {
      inlineRun.push(node)
      continue
    }
    flushInline()
    const key = out.length
    const tag = node.tagName.toLowerCase()
    const inner = formatWithin(node, format)
    const children = [...node.childNodes]

    if (tag === 'ul' || tag === 'ol') {
      const indent = LETTER_STYLE.listIndentEm * inner.fontSize
      const start = Number(node.getAttribute('start')) || 1
      const items = children.filter((c): c is HTMLElement => c.nodeType === Node.ELEMENT_NODE && (c as HTMLElement).tagName === 'LI')
      out.push(
        <View key={key}>
          {items.map((li, i) => {
            const itemFormat = formatWithin(li, inner)
            return (
              <View key={i} style={{ flexDirection: 'row' }}>
                <Text style={{ ...textStyle(itemFormat, missingFonts), width: indent, paddingRight: itemFormat.fontSize * 0.4, textAlign: 'right' }}>
                  {tag === 'ul' ? '•' : `${start + i}.`}
                </Text>
                <View style={{ flex: 1 }}>{blockContent([...li.childNodes], itemFormat, missingFonts)}</View>
              </View>
            )
          })}
        </View>,
      )
    } else if (tag === 'hr') {
      out.push(<View key={key} style={{ borderTopWidth: 0.75, borderTopColor: '#000000', borderTopStyle: 'solid', marginVertical: inner.fontSize * 0.5 }} />)
    } else if (children.some(isBlock)) {
      out.push(<View key={key}>{blockContent(children, inner, missingFonts)}</View>)
    } else {
      out.push(<TextBlock key={key} nodes={children} format={inner} textAlign={node.style.textAlign} missingFonts={missingFonts} />)
    }
  }
  flushInline()
  return out
}

function parseBody(html: string): HTMLElement {
  return new DOMParser().parseFromString(html, 'text/html').body
}

/** Font families the template asks for, including the default one. */
function familiesIn(templateHtml: string): string[] {
  const families = new Set<string>([LETTER_STYLE.fontFamily])
  for (const el of parseBody(templateHtml).querySelectorAll<HTMLElement>('[style]')) {
    if (el.style.fontFamily) families.add(firstFamily(el.style.fontFamily))
  }
  return [...families]
}

/** One PDF with a letter per contact on DIN A4. A letter longer than one page continues on the next. */
export async function generateLetterPdf(templateHtml: string, contacts: EnvelopeContact[]): Promise<Blob> {
  await ensurePdfRuntime()
  const missingFonts = await ensureFontsForElements(familiesIn(templateHtml).map((fontFamily) => ({ fontFamily })))

  const doc = (
    <Document>
      {contacts.map((contact, i) => (
        <Page
          key={contact.id + '-' + i}
          size="A4"
          style={{
            paddingVertical: LETTER_STYLE.paddingVerticalMm * MM,
            paddingHorizontal: LETTER_STYLE.paddingHorizontalMm * MM,
            lineHeight: LETTER_STYLE.lineHeight,
            ...textStyle(BASE_FORMAT, missingFonts),
          }}
        >
          {blockContent([...parseBody(resolveChipsInHtml(templateHtml, contact)).childNodes], BASE_FORMAT, missingFonts)}
        </Page>
      ))}
    </Document>
  )
  return await renderPdfBlob(doc)
}
