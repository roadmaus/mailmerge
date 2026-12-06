import { useEffect, useRef, useState } from 'react'
import { getEnvelopeTemplate, type TemplateElement } from '@/lib/api'
import { renderElements } from '@/lib/template-html'

/**
 * Scaled thumbnail of a stored template (envelope face or single label cell).
 * Placeholders render with their example text. Reused by envelope + label template cards.
 */
export function TemplateCardPreview({ templateId, width, height }: { templateId: string; width: number; height: number }) {
  const [elements, setElements] = useState<TemplateElement[] | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [cssScale, setCssScale] = useState(0)

  useEffect(() => {
    let cancelled = false
    getEnvelopeTemplate(templateId).then(tpl => {
      if (!cancelled) {
        try { setElements(JSON.parse(tpl.templateJson)) }
        catch { setElements([]) }
      }
    }).catch(() => {})
    return () => { cancelled = true }
  }, [templateId])

  // mm to px at 96dpi: 1mm ≈ 3.7795px
  const mmToPx = 3.7795
  const fullW = width * mmToPx
  const fullH = height * mmToPx
  const aspectRatio = width / height

  // Measure container width to compute scale
  useEffect(() => {
    if (!containerRef.current) return
    const obs = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width
      setCssScale(w / fullW)
    })
    obs.observe(containerRef.current)
    return () => obs.disconnect()
  }, [fullW])

  const previewHeight = cssScale > 0 ? fullH * cssScale : undefined

  return (
    <div
      ref={containerRef}
      className="relative w-full overflow-hidden rounded border border-border/50 bg-white"
      style={{ height: previewHeight }}
    >
      {elements === null ? (
        <div className="absolute inset-0 animate-pulse bg-muted/30" style={{ aspectRatio }} />
      ) : elements.length === 0 ? (
        <div className="absolute inset-0 flex items-center justify-center" style={{ aspectRatio }}>
          <span className="text-[9px] text-muted-foreground/50">Leer</span>
        </div>
      ) : cssScale > 0 ? (
        <div
          className="origin-top-left [&_*]:rounded-none"
          style={{ transform: `scale(${cssScale})`, width: fullW, height: fullH }}
          dangerouslySetInnerHTML={{ __html: `<div style="position:relative;width:${width}mm;height:${height}mm;overflow:hidden">${renderElements(elements, null)}</div>` }}
        />
      ) : null}
    </div>
  )
}
