import { useEffect, useRef, useState } from 'react'
import { getMailTemplate } from '@/lib/api'
import type { MailBlock } from '@/lib/mail-blocks'
import { parseTemplateJson, type EmailStyles, DEFAULT_EMAIL_STYLES } from '@/lib/mail-blocks'

/** Renders a block's actual HTML content scaled down to thumbnail size */
function MiniBlock({ block }: { block: MailBlock }) {
  const bg = block.backgroundColor ?? 'transparent'
  const pl = block.paddingLeft ?? 25
  const pr = block.paddingRight ?? 25
  const pt = block.paddingTop ?? 10
  const pb = block.paddingBottom ?? 10

  switch (block.type) {
    case 'header':
    case 'text':
    case 'footer':
      return (
        <div style={{ backgroundColor: bg, padding: `${pt}px ${pr}px ${pb}px ${pl}px` }}>
          {block.type === 'header' && block.logoSrc && (
            <div className="mb-1 h-3 w-10 rounded-sm bg-muted-foreground/20" style={{ marginLeft: block.logoAlign === 'center' ? 'auto' : block.logoAlign === 'right' ? 'auto' : 0, marginRight: block.logoAlign === 'center' ? 'auto' : block.logoAlign === 'right' ? 0 : undefined }} />
          )}
          <div dangerouslySetInnerHTML={{ __html: block.content }} />
        </div>
      )
    case 'image':
      return (
        <div style={{ backgroundColor: bg, padding: `${pt}px ${pr}px ${pb}px ${pl}px` }}>
          {block.src ? (
            <img src={block.src} alt="" style={{ display: 'block', margin: block.align === 'center' ? '0 auto' : block.align === 'right' ? '0 0 0 auto' : 0, maxWidth: '100%' }} />
          ) : (
            <div style={{ height: 60, background: 'repeating-linear-gradient(135deg, transparent, transparent 4px, rgba(0,0,0,0.03) 4px, rgba(0,0,0,0.03) 8px)' }} className="rounded-sm bg-muted-foreground/5" />
          )}
        </div>
      )
    case 'button':
      return (
        <div style={{ backgroundColor: bg, padding: `${pt}px ${pr}px ${pb}px ${pl}px`, textAlign: block.align ?? 'center' }}>
          <span
            style={{
              display: 'inline-block',
              padding: '8px 20px',
              backgroundColor: block.buttonColor ?? '#333',
              color: block.textColor ?? '#fff',
              borderRadius: block.borderRadius ?? 0,
              fontFamily: block.fontFamily ?? 'Arial',
              fontSize: `${block.fontSize ?? 16}px`,
            }}
          >
            {block.label}
          </span>
        </div>
      )
    case 'divider':
      return (
        <div style={{ backgroundColor: bg, padding: `${pt}px ${pr}px ${pb}px ${pl}px` }}>
          <hr
            style={{
              border: 'none',
              borderTop: `${block.dividerWidth ?? 1}px ${block.dividerStyle ?? 'solid'} ${block.dividerColor ?? '#ccc'}`,
              margin: 0,
            }}
          />
        </div>
      )
    case 'spacer':
      return <div style={{ height: block.height ?? 30, backgroundColor: bg }} />
  }
}

const PREVIEW_MAX_H = 140 // max visible height in px

function PreviewContent({ blocks, styles }: { blocks: MailBlock[]; styles: EmailStyles }) {
  const contentWidth = styles.contentWidth ?? 600
  const wrapperRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.35)
  const [innerH, setInnerH] = useState(400)

  useEffect(() => {
    if (!wrapperRef.current || !innerRef.current) return
    const ro = new ResizeObserver(() => {
      const wrapperW = wrapperRef.current?.clientWidth ?? 200
      setScale(wrapperW / contentWidth)
      setInnerH(innerRef.current?.scrollHeight ?? 400)
    })
    ro.observe(wrapperRef.current)
    ro.observe(innerRef.current)
    return () => ro.disconnect()
  }, [blocks, contentWidth])

  if (blocks.length === 0) {
    return (
      <div className="flex h-20 items-center justify-center">
        <span className="text-[9px] text-muted-foreground/50">Leer</span>
      </div>
    )
  }
  return (
    <div ref={wrapperRef} className="relative w-full overflow-hidden" style={{ height: Math.min(PREVIEW_MAX_H, innerH * scale) }}>
      <div
        ref={innerRef}
        style={{
          width: contentWidth,
          transformOrigin: 'top left',
          transform: `scale(${scale})`,
          backgroundColor: styles.backgroundColor ?? '#ffffff',
        }}
      >
        {blocks.map(block => (
          <MiniBlock key={block.id} block={block} />
        ))}
      </div>
    </div>
  )
}

export function MailCardPreview({ templateId, blocks: blocksProp, styles: stylesProp }: { templateId?: string; blocks?: MailBlock[]; styles?: EmailStyles }) {
  const [fetched, setFetched] = useState<{ blocks: MailBlock[]; styles: EmailStyles } | null>(null)

  useEffect(() => {
    if (!templateId || blocksProp) return
    let cancelled = false
    getMailTemplate(templateId).then(tpl => {
      if (!cancelled) {
        try { setFetched(parseTemplateJson(tpl.templateJson)) }
        catch { setFetched({ blocks: [], styles: { ...DEFAULT_EMAIL_STYLES } }) }
      }
    }).catch(() => {})
    return () => { cancelled = true }
  }, [templateId, blocksProp])

  const blocks = blocksProp ?? fetched?.blocks ?? null
  const styles = stylesProp ?? fetched?.styles ?? DEFAULT_EMAIL_STYLES

  return (
    <div className="relative mx-auto w-full overflow-hidden rounded border border-border/50 [&_*]:rounded-none">
      {blocks === null ? (
        <div className="h-20 animate-pulse bg-muted/30" />
      ) : (
        <PreviewContent blocks={blocks} styles={styles} />
      )}
    </div>
  )
}
