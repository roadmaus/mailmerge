import { useEffect, useRef, useState } from 'react'
import { getLetterTemplate } from '@/lib/api'
import { uiDe } from '@/lib/i18n_de'
import { LETTER_FORMAT, getDefaultLetterHtml } from '@/lib/letter-formats'
import { renderLetterPageHtml } from '@/lib/letter-renderer'

/** CSS pixels per millimetre (96 dpi), the size the page HTML is laid out at. */
const PX_PER_MM = 96 / 25.4

/** How much of the page the card shows, from the top, in mm: letterhead, address, subject, first lines. */
const VISIBLE_HEIGHT_MM = 150

/** Scaled thumbnail of the upper part of a stored letter template. Placeholders show as chips. */
export function LetterCardPreview({ templateId }: { templateId: string }) {
  const [html, setHtml] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)

  useEffect(() => {
    let cancelled = false
    getLetterTemplate(templateId)
      // A template that was never edited is still empty and shows the default letter in the editor.
      .then((tpl) => { if (!cancelled) setHtml(tpl.templateHtml || getDefaultLetterHtml()) })
      .catch(() => { if (!cancelled) setHtml('') })
    return () => { cancelled = true }
  }, [templateId])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const update = () => setScale(container.clientWidth / (LETTER_FORMAT.width * PX_PER_MM))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={containerRef}
      className="relative w-full overflow-hidden rounded border border-border/50 bg-white"
      style={{ aspectRatio: `${LETTER_FORMAT.width}/${VISIBLE_HEIGHT_MM}` }}
    >
      {html === null ? (
        <div className="absolute inset-0 animate-pulse bg-muted/30" />
      ) : html === '' ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-[9px] text-muted-foreground/50">{uiDe.briefe.leer}</span>
        </div>
      ) : (
        <>
          <div
            className="pointer-events-none absolute left-0 top-0"
            style={{ transform: `scale(${scale})`, transformOrigin: 'top left', visibility: scale > 0 ? 'visible' : 'hidden' }}
            dangerouslySetInnerHTML={{ __html: renderLetterPageHtml(html) }}
          />
          {/* The page goes on below the card. */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white to-transparent" />
        </>
      )}
    </div>
  )
}
