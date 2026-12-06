import { useCallback } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { BLOCK_TYPE_LABELS, generateFooterContent } from '@/lib/mail-blocks'
import type { MailBlock, FooterStyle } from '@/lib/mail-blocks'
import { isSvgSrc, getSvgContent, recolorSvg } from '@/lib/svg-recolor'

type Props = {
  block: MailBlock
  onUpdate: (block: MailBlock) => void
  emailBackgroundColor?: string
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  )
}

const COLOR_PRESETS = ['#ffffff', '#f4f4f4', '#000000', '#333333', '#666666', '#e74c3c', '#2980b9', '#27ae60', '#f39c12', '#8e44ad']

function ColorPresets({ value, onChange }: { value?: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1 mt-1">
      {COLOR_PRESETS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={`h-5 w-5 rounded-sm border transition-transform hover:scale-110 ${value === c ? 'ring-2 ring-primary ring-offset-1' : ''}`}
          style={{ backgroundColor: c }}
          title={c}
        />
      ))}
    </div>
  )
}

export function BlockPropertiesPanel({ block, onUpdate, emailBackgroundColor }: Props) {
  const set = <K extends keyof MailBlock>(key: K, value: MailBlock[K]) =>
    onUpdate({ ...block, [key]: value } as MailBlock)

  return (
    <div className="space-y-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {BLOCK_TYPE_LABELS[block.type]}
      </h3>

      {/* Common padding */}
      <details className="group" open>
        <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Abstände</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Field label="Oben">
            <Input type="number" value={block.paddingTop ?? 10} onChange={(e) => set('paddingTop', Number(e.target.value))} className="h-8" />
          </Field>
          <Field label="Unten">
            <Input type="number" value={block.paddingBottom ?? 10} onChange={(e) => set('paddingBottom', Number(e.target.value))} className="h-8" />
          </Field>
          <Field label="Links">
            <Input type="number" value={block.paddingLeft ?? 25} onChange={(e) => set('paddingLeft', Number(e.target.value))} className="h-8" />
          </Field>
          <Field label="Rechts">
            <Input type="number" value={block.paddingRight ?? 25} onChange={(e) => set('paddingRight', Number(e.target.value))} className="h-8" />
          </Field>
        </div>
      </details>

      <Field label="Hintergrundfarbe">
        <div className="flex gap-2">
          <input type="color" value={block.backgroundColor ?? '#ffffff'} onChange={(e) => set('backgroundColor', e.target.value)} className="h-8 w-8 cursor-pointer rounded border" />
          <Input value={block.backgroundColor ?? ''} onChange={(e) => set('backgroundColor', e.target.value)} className="h-8" placeholder="transparent" />
        </div>
        <ColorPresets value={block.backgroundColor} onChange={(c) => set('backgroundColor', c)} />
      </Field>

      {/* Type-specific properties */}
      {block.type === 'header' && <HeaderProps block={block} onUpdate={onUpdate} />}
      {block.type === 'text' && <TextProps />}
      {block.type === 'image' && <ImageProps block={block} onUpdate={onUpdate} />}
      {block.type === 'button' && <ButtonProps block={block} onUpdate={onUpdate} />}
      {block.type === 'divider' && <DividerProps block={block} onUpdate={onUpdate} />}
      {block.type === 'spacer' && <SpacerProps block={block} onUpdate={onUpdate} />}
      {block.type === 'footer' && <FooterProps block={block} onUpdate={onUpdate} emailBackgroundColor={emailBackgroundColor} />}
    </div>
  )
}

function HeaderProps({ block, onUpdate }: { block: MailBlock & { type: 'header' }; onUpdate: (b: MailBlock) => void }) {
  const isSvg = isSvgSrc(block.logoSrc ?? '') || !!block.logoSvgOriginal

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async () => {
      const dataUri = reader.result as string
      if (isSvgSrc(dataUri)) {
        const svgContent = await getSvgContent(dataUri)
        onUpdate({ ...block, logoSrc: dataUri, logoSvgOriginal: svgContent ?? undefined, logoColor: undefined })
      } else {
        onUpdate({ ...block, logoSrc: dataUri, logoSvgOriginal: undefined, logoColor: undefined })
      }
    }
    reader.readAsDataURL(file)
  }

  const handleUrlChange = useCallback(async (url: string) => {
    if (isSvgSrc(url)) {
      const svgContent = await getSvgContent(url)
      onUpdate({ ...block, logoSrc: url, logoSvgOriginal: svgContent ?? undefined, logoColor: undefined })
    } else {
      onUpdate({ ...block, logoSrc: url, logoSvgOriginal: undefined, logoColor: undefined })
    }
  }, [block, onUpdate])

  const handleColorChange = (color: string) => {
    if (!block.logoSvgOriginal) return
    const recolored = recolorSvg(block.logoSvgOriginal, color)
    onUpdate({ ...block, logoColor: color, logoSrc: recolored })
  }

  const handleColorReset = () => {
    if (!block.logoSvgOriginal) return
    // Restore original by re-encoding
    const dataUri = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(block.logoSvgOriginal)))}`
    onUpdate({ ...block, logoColor: undefined, logoSrc: dataUri })
  }

  return (
    <>
      <p className="text-xs text-muted-foreground">Titel direkt im Block bearbeiten. Formatierung über die schwebende Toolbar.</p>
      <Field label="Logo">
        <input type="file" accept="image/*,.svg" onChange={handleLogoFile} className="text-xs" />
      </Field>
      <Field label="Oder Logo-URL">
        <Input
          value={block.logoSvgOriginal ? '' : (block.logoSrc ?? '')}
          onChange={(e) => handleUrlChange(e.target.value)}
          className="h-8"
          placeholder="https://…"
        />
      </Field>
      <Field label="Logo-Breite (px)">
        <Input type="number" value={block.logoWidth ?? 150} onChange={(e) => onUpdate({ ...block, logoWidth: Number(e.target.value) })} className="h-8" />
      </Field>
      {isSvg && (
        <Field label="Logo-Farbe (SVG)">
          <div className="flex gap-2">
            <input
              type="color"
              value={block.logoColor ?? '#000000'}
              onChange={(e) => handleColorChange(e.target.value)}
              className="h-8 w-8 cursor-pointer rounded border"
            />
            <Input
              value={block.logoColor ?? ''}
              onChange={(e) => { if (e.target.value) handleColorChange(e.target.value) }}
              className="h-8"
              placeholder="Original"
            />
          </div>
          {block.logoColor && (
            <Button variant="ghost" size="sm" className="mt-1 h-6 text-[10px]" onClick={handleColorReset}>
              Originalfarbe wiederherstellen
            </Button>
          )}
        </Field>
      )}
      <Field label="Logo-Position">
        <Select value={block.logoPosition ?? 'above'} onValueChange={(v) => onUpdate({ ...block, logoPosition: v as 'above' | 'left' | 'right' })}>
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="above">Über dem Text</SelectItem>
            <SelectItem value="left">Links neben Text</SelectItem>
            <SelectItem value="right">Rechts neben Text</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field label="Logo-Ausrichtung">
        <Select value={block.logoAlign ?? 'center'} onValueChange={(v) => onUpdate({ ...block, logoAlign: v as 'left' | 'center' | 'right' })}>
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="left">Links</SelectItem>
            <SelectItem value="center">Zentriert</SelectItem>
            <SelectItem value="right">Rechts</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </>
  )
}

function TextProps() {
  return <p className="text-xs text-muted-foreground">Text direkt im Block bearbeiten. Formatierung über die schwebende Toolbar.</p>
}

function ImageProps({ block, onUpdate }: { block: MailBlock & { type: 'image' }; onUpdate: (b: MailBlock) => void }) {
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => onUpdate({ ...block, src: reader.result as string })
    reader.readAsDataURL(file)
  }

  return (
    <>
      <Field label="Bild">
        <input type="file" accept="image/*" onChange={handleFileChange} className="text-xs" />
      </Field>
      <Field label="Oder URL">
        <Input value={block.src} onChange={(e) => onUpdate({ ...block, src: e.target.value })} className="h-8" placeholder="https://…" />
      </Field>
      <Field label="Alt-Text">
        <Input value={block.alt ?? ''} onChange={(e) => onUpdate({ ...block, alt: e.target.value })} className="h-8" />
      </Field>
      <Field label="Breite (px)">
        <Input type="number" value={block.width ?? 600} onChange={(e) => onUpdate({ ...block, width: Number(e.target.value) })} className="h-8" />
      </Field>
      <Field label="Ausrichtung">
        <Select value={block.align ?? 'center'} onValueChange={(v) => onUpdate({ ...block, align: v as 'left' | 'center' | 'right' })}>
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="left">Links</SelectItem>
            <SelectItem value="center">Zentriert</SelectItem>
            <SelectItem value="right">Rechts</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </>
  )
}

function ButtonProps({ block, onUpdate }: { block: MailBlock & { type: 'button' }; onUpdate: (b: MailBlock) => void }) {
  return (
    <>
      <Field label="Beschriftung">
        <Input value={block.label} onChange={(e) => onUpdate({ ...block, label: e.target.value })} className="h-8" />
      </Field>
      <Field label="Link (URL)">
        <Input value={block.href} onChange={(e) => onUpdate({ ...block, href: e.target.value })} className="h-8" />
      </Field>
      <Field label="Button-Farbe">
        <div className="flex gap-2">
          <input type="color" value={block.buttonColor ?? '#000000'} onChange={(e) => onUpdate({ ...block, buttonColor: e.target.value })} className="h-8 w-8 cursor-pointer rounded border" />
          <Input value={block.buttonColor ?? '#000000'} onChange={(e) => onUpdate({ ...block, buttonColor: e.target.value })} className="h-8" />
        </div>
      </Field>
      <Field label="Textfarbe">
        <div className="flex gap-2">
          <input type="color" value={block.textColor ?? '#ffffff'} onChange={(e) => onUpdate({ ...block, textColor: e.target.value })} className="h-8 w-8 cursor-pointer rounded border" />
          <Input value={block.textColor ?? '#ffffff'} onChange={(e) => onUpdate({ ...block, textColor: e.target.value })} className="h-8" />
        </div>
      </Field>
      <Field label="Eckenradius">
        <Input type="number" value={block.borderRadius ?? 4} onChange={(e) => onUpdate({ ...block, borderRadius: Number(e.target.value) })} className="h-8" />
      </Field>
    </>
  )
}

function DividerProps({ block, onUpdate }: { block: MailBlock & { type: 'divider' }; onUpdate: (b: MailBlock) => void }) {
  return (
    <>
      <Field label="Farbe">
        <div className="flex gap-2">
          <input type="color" value={block.dividerColor ?? '#cccccc'} onChange={(e) => onUpdate({ ...block, dividerColor: e.target.value })} className="h-8 w-8 cursor-pointer rounded border" />
          <Input value={block.dividerColor ?? '#cccccc'} onChange={(e) => onUpdate({ ...block, dividerColor: e.target.value })} className="h-8" />
        </div>
      </Field>
      <Field label="Stärke (px)">
        <Input type="number" value={block.dividerWidth ?? 1} onChange={(e) => onUpdate({ ...block, dividerWidth: Number(e.target.value) })} className="h-8" />
      </Field>
      <Field label="Stil">
        <Select value={block.dividerStyle ?? 'solid'} onValueChange={(v) => onUpdate({ ...block, dividerStyle: v as 'solid' | 'dashed' | 'dotted' })}>
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="solid">Durchgezogen</SelectItem>
            <SelectItem value="dashed">Gestrichelt</SelectItem>
            <SelectItem value="dotted">Gepunktet</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </>
  )
}

function SpacerProps({ block, onUpdate }: { block: MailBlock & { type: 'spacer' }; onUpdate: (b: MailBlock) => void }) {
  return (
    <Field label={`Höhe: ${block.height ?? 30}px`}>
      <Slider value={[block.height ?? 30]} min={5} max={100} step={5} onValueChange={([v]) => onUpdate({ ...block, height: v })} />
    </Field>
  )
}

function FooterProps({ block, onUpdate, emailBackgroundColor }: { block: MailBlock & { type: 'footer' }; onUpdate: (b: MailBlock) => void; emailBackgroundColor?: string }) {
  const handleStyleChange = (style: FooterStyle) => {
    const bgColor = block.backgroundColor || emailBackgroundColor || '#ffffff'
    onUpdate({ ...block, footerStyle: style, content: generateFooterContent(style, bgColor) })
  }

  return (
    <>
      <Field label="Stil">
        <Select value={block.footerStyle ?? 'minimal'} onValueChange={(v) => handleStyleChange(v as FooterStyle)}>
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="minimal">Einzeilig</SelectItem>
            <SelectItem value="centered">Zentriert</SelectItem>
            <SelectItem value="with-divider">Mit Trennlinie</SelectItem>
            <SelectItem value="bold-brand">Marke betont</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <p className="text-xs text-muted-foreground">Fußzeile direkt im Block bearbeiten. Formatierung über die schwebende Toolbar.</p>
    </>
  )
}
