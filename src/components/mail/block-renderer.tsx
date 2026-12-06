import { Copy, GripVertical, Trash2 } from 'lucide-react'
import type { MailBlock } from '@/lib/mail-blocks'
import { BLOCK_TYPE_LABELS, contrastColor } from '@/lib/mail-blocks'
import { TiptapEditor } from './tiptap-editor'

type Props = {
  block: MailBlock
  isSelected: boolean
  emailBackgroundColor?: string
  onSelect: () => void
  onDelete: () => void
  onDuplicate?: () => void
  onUpdate: (block: MailBlock) => void
  dragHandleProps?: Record<string, unknown>
}

export function BlockRenderer({ block, isSelected, emailBackgroundColor, onSelect, onDelete, onDuplicate, onUpdate, dragHandleProps }: Props) {
  const effectiveBg = block.backgroundColor || emailBackgroundColor || '#ffffff'
  return (
    <div
      className={`group relative border-2 transition-colors ${isSelected ? 'border-primary' : 'border-transparent hover:border-muted-foreground/20'}`}
      style={{ backgroundColor: block.backgroundColor }}
      onClick={(e) => { e.stopPropagation(); onSelect() }}
    >
      {/* Block type label */}
      <div className="absolute -top-5 left-2 text-[10px] text-muted-foreground/60 opacity-0 group-hover:opacity-100 transition-opacity">
        {BLOCK_TYPE_LABELS[block.type]}
      </div>

      {/* Actions — top-right corner */}
      <div className="absolute -right-1 -top-3 flex items-center gap-px rounded-md border bg-background shadow-sm opacity-0 group-hover:opacity-100 transition-opacity z-10">
        <button {...dragHandleProps} className="cursor-grab rounded-l-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors" type="button" title="Verschieben">
          <GripVertical className="h-3 w-3" />
        </button>
        <div className="w-px h-3.5 bg-border" />
        {onDuplicate && (
          <>
            <button onClick={(e) => { e.stopPropagation(); onDuplicate() }} className="p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors" type="button" title="Duplizieren">
              <Copy className="h-3 w-3" />
            </button>
            <div className="w-px h-3.5 bg-border" />
          </>
        )}
        <button onClick={(e) => { e.stopPropagation(); onDelete() }} className="rounded-r-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors" type="button" title="Löschen">
          <Trash2 className="h-3 w-3" />
        </button>
      </div>

      {/* Block content */}
      <div style={{ padding: `${block.paddingTop ?? 10}px ${block.paddingRight ?? 25}px ${block.paddingBottom ?? 10}px ${block.paddingLeft ?? 25}px` }}>
        {block.type === 'header' && <HeaderBlock block={block} isSelected={isSelected} onUpdate={onUpdate} effectiveBg={effectiveBg} />}
        {block.type === 'text' && <TextBlock block={block} onUpdate={onUpdate} isSelected={isSelected} effectiveBg={effectiveBg} />}
        {block.type === 'image' && <ImagePreview block={block} />}
        {block.type === 'button' && <ButtonPreview block={block} />}
        {block.type === 'divider' && <DividerPreview block={block} />}
        {block.type === 'spacer' && <SpacerPreview block={block} />}
        {block.type === 'footer' && <FooterBlock block={block} onUpdate={onUpdate} isSelected={isSelected} effectiveBg={effectiveBg} />}
      </div>
    </div>
  )
}

function HeaderBlock({ block, isSelected, onUpdate, effectiveBg }: { block: MailBlock & { type: 'header' }; isSelected: boolean; onUpdate: (b: MailBlock) => void; effectiveBg: string }) {
  const content = block.content || '<h1>Titel</h1>'
  const logoAlign = block.logoAlign ?? 'center'
  const logoPosition = block.logoPosition ?? 'above'
  const isSideBySide = logoPosition === 'left' || logoPosition === 'right'

  const logoMargin = isSideBySide
    ? '0'
    : logoAlign === 'center' ? '0 auto 8px' : logoAlign === 'right' ? '0 0 8px auto' : '0 auto 8px 0'

  const logoEl = block.logoSrc ? (
    <img
      src={block.logoSrc}
      alt="Logo"
      style={{
        width: block.logoWidth ?? 150,
        display: 'block',
        margin: logoMargin,
        flexShrink: 0,
      }}
    />
  ) : null

  const textEl = isSelected ? (
    <TiptapEditor
      content={content}
      onUpdate={(html) => onUpdate({ ...block, content: html })}
      placeholder="Titel eingeben…"
      effectiveBg={effectiveBg}
    />
  ) : (
    <div className="email-content" style={{ color: contrastColor(effectiveBg) }} dangerouslySetInnerHTML={{ __html: content }} />
  )

  if (isSideBySide && block.logoSrc) {
    return (
      <div className="flex items-center gap-4" style={{ flexDirection: logoPosition === 'right' ? 'row-reverse' : 'row' }}>
        {logoEl}
        <div className="flex-1 min-w-0">{textEl}</div>
      </div>
    )
  }

  return (
    <div>
      {logoEl}
      {textEl}
    </div>
  )
}

function TextBlock({ block, onUpdate, isSelected, effectiveBg }: { block: MailBlock & { type: 'text' }; onUpdate: (b: MailBlock) => void; isSelected: boolean; effectiveBg: string }) {
  if (!isSelected) {
    return <div className="email-content" dangerouslySetInnerHTML={{ __html: block.content }} />
  }

  return (
    <TiptapEditor
      content={block.content}
      onUpdate={(html) => onUpdate({ ...block, content: html })}
      placeholder="Text eingeben…"
      effectiveBg={effectiveBg}
    />
  )
}

function ImagePreview({ block }: { block: MailBlock & { type: 'image' } }) {
  if (!block.src) return <div className="flex h-24 items-center justify-center rounded border-2 border-dashed border-muted-foreground/30 text-sm text-muted-foreground">Bild auswählen…</div>
  return <img src={block.src} alt={block.alt} style={{ width: block.width ?? 600, maxWidth: '100%', display: 'block', margin: block.align === 'center' ? '0 auto' : block.align === 'right' ? '0 0 0 auto' : undefined }} />
}

function ButtonPreview({ block }: { block: MailBlock & { type: 'button' } }) {
  return (
    <div style={{ textAlign: block.align ?? 'center' }}>
      <span style={{
        display: 'inline-block', padding: '12px 24px', backgroundColor: block.buttonColor ?? '#000', color: block.textColor ?? '#fff',
        borderRadius: block.borderRadius ?? 4, fontFamily: block.fontFamily, fontSize: block.fontSize ?? 16, cursor: 'default',
      }}>
        {block.label}
      </span>
    </div>
  )
}

function DividerPreview({ block }: { block: MailBlock & { type: 'divider' } }) {
  return <hr style={{ border: 'none', borderTop: `${block.dividerWidth ?? 1}px ${block.dividerStyle ?? 'solid'} ${block.dividerColor ?? '#ccc'}` }} />
}

function SpacerPreview({ block }: { block: MailBlock & { type: 'spacer' } }) {
  return <div style={{ height: block.height ?? 30 }} />
}

function FooterBlock({ block, onUpdate, isSelected, effectiveBg }: { block: MailBlock & { type: 'footer' }; onUpdate: (b: MailBlock) => void; isSelected: boolean; effectiveBg: string }) {
  if (!isSelected) {
    return <div className="email-content" dangerouslySetInnerHTML={{ __html: block.content }} />
  }

  return (
    <TiptapEditor
      content={block.content}
      onUpdate={(html) => onUpdate({ ...block, content: html })}
      placeholder="Fußzeile eingeben…"
      effectiveBg={effectiveBg}
    />
  )
}
