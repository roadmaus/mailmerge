import { useState, useRef } from 'react'
import { AlignLeft, CalendarDays, CornerLeftUp, Hash, Image, MapPin, Minus, Stamp, Type, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { DocumentSmartBlock } from '@/lib/editor-types'
import type { PlaceholderField, FrankierwelleVariant } from '@/lib/envelope-formats'
import { uiDe } from '@/lib/i18n_de'
import { cn } from '@/lib/utils'

const SMART_BLOCK_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  MapPin, CornerLeftUp, User, CalendarDays, Type, AlignLeft, Minus,
}

type Props = {
  smartBlocks: DocumentSmartBlock[]
  placeholderFields: PlaceholderField[]
  placeholderFieldGroups: readonly { label: string; fields: readonly string[] }[]
  frankierwelleVariants?: FrankierwelleVariant[]
  showFrankierwelle?: boolean
  showLineElement?: boolean
  showImageElement?: boolean
  onAddSmartBlock: (blockId: string) => void
  onAddText: () => void
  onAddPlaceholder: (field: string) => void
  onAddImage: (dataUri: string) => void
  onAddFrankierwelle?: (variantId: string) => void
  onAddLine: () => void
}

function SectionHeader({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70 px-1">
      {children}
    </h3>
  )
}

export function EditorElementToolbar({ smartBlocks, placeholderFields, placeholderFieldGroups, frankierwelleVariants, showFrankierwelle = false, showLineElement = true, showImageElement = true, onAddSmartBlock, onAddText, onAddPlaceholder, onAddImage, onAddFrankierwelle, onAddLine }: Props) {
  const t = uiDe.umschlaege
  const fileRef = useRef<HTMLInputElement>(null)
  const [selectedVariant, setSelectedVariant] = useState(frankierwelleVariants?.[0]?.id ?? '')
  const [placeholderOpen, setPlaceholderOpen] = useState(false)

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') onAddImage(reader.result)
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const handleDragStart = (e: React.DragEvent, type: string, field?: string) => {
    e.dataTransfer.setData('element-type', type)
    if (field) e.dataTransfer.setData('placeholder-field', field)
    e.dataTransfer.effectAllowed = 'copy'
  }

  return (
    <div className="w-80 shrink-0 border-r border-border bg-background p-3 space-y-5 overflow-y-auto">
      {/* Smart Blocks */}
      <div className="space-y-2">
        <SectionHeader>{t.schnellbausteine}</SectionHeader>
        <div className="space-y-1.5">
          {smartBlocks.map((block) => {
            const Icon = SMART_BLOCK_ICONS[block.icon] ?? MapPin
            return (
              <button
                key={block.id}
                className="group w-full rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5 text-left transition-all hover:bg-accent hover:border-accent-foreground/20 hover:shadow-sm active:scale-[0.98]"
                onClick={() => onAddSmartBlock(block.id)}
              >
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 rounded-md bg-background border border-border/60 p-1 shadow-xs group-hover:border-accent-foreground/20 transition-colors">
                    <Icon className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium leading-tight">{block.name}</div>
                    <div className="text-[10px] text-muted-foreground leading-tight mt-0.5">{block.description}</div>
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Single Elements */}
      <div className="space-y-2">
        <SectionHeader>{t.einzelelemente}</SectionHeader>
        <div className="grid grid-cols-4 gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                className="h-9 rounded-md border border-border/60 bg-muted/30 flex items-center justify-center hover:bg-accent hover:border-accent-foreground/20 transition-all active:scale-95"
                draggable
                onDragStart={(e) => handleDragStart(e, 'text')}
                onClick={onAddText}
              >
                <Type className="h-4 w-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs">{t.text}</TooltipContent>
          </Tooltip>

          <Popover open={placeholderOpen} onOpenChange={setPlaceholderOpen}>
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <button
                    className={cn(
                      'h-9 rounded-md border border-border/60 bg-muted/30 flex items-center justify-center hover:bg-accent hover:border-accent-foreground/20 transition-all active:scale-95',
                      placeholderOpen && 'bg-accent border-accent-foreground/20',
                    )}
                  >
                    <Hash className="h-4 w-4" />
                  </button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">{t.platzhalter}</TooltipContent>
            </Tooltip>
            <PopoverContent side="right" align="start" className="w-56 p-1.5">
              {placeholderFieldGroups.map((group) => (
                <div key={group.label}>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground px-2 pt-2 pb-1">{group.label}</div>
                  {group.fields.map((fieldId) => {
                    const f = placeholderFields.find((p) => p.field === fieldId)
                    if (!f) return null
                    return (
                      <button
                        key={f.field}
                        className="w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent transition-colors flex items-baseline gap-1.5"
                        draggable
                        onDragStart={(e) => handleDragStart(e, 'placeholder', f.field)}
                        onClick={() => { onAddPlaceholder(f.field); setPlaceholderOpen(false) }}
                      >
                        <span className="font-medium">{f.label}</span>
                        <span className="text-muted-foreground text-[10px]">{f.example}</span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </PopoverContent>
          </Popover>

          {showImageElement && (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    className="h-9 rounded-md border border-border/60 bg-muted/30 flex items-center justify-center hover:bg-accent hover:border-accent-foreground/20 transition-all active:scale-95"
                    onClick={() => fileRef.current?.click()}
                  >
                    <Image className="h-4 w-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs">{t.bild}</TooltipContent>
              </Tooltip>
              <input ref={fileRef} type="file" accept="image/png,image/svg+xml,image/jpeg" className="hidden" onChange={handleImageFile} />
            </>
          )}

          {showLineElement && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  className="h-9 rounded-md border border-border/60 bg-muted/30 flex items-center justify-center hover:bg-accent hover:border-accent-foreground/20 transition-all active:scale-95"
                  onClick={onAddLine}
                >
                  <Minus className="h-4 w-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">{t.linie}</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>

      {/* Frankierwelle — only for envelopes */}
      {showFrankierwelle && frankierwelleVariants && onAddFrankierwelle && (
        <div className="space-y-2">
          <SectionHeader>{t.frankierwelle}</SectionHeader>
          <div className="flex gap-1.5">
            <Select value={selectedVariant} onValueChange={setSelectedVariant}>
              <SelectTrigger className="h-8 text-xs flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {frankierwelleVariants.map((v) => (
                  <SelectItem key={v.id} value={v.id} className="text-xs">{v.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-8 p-0 shrink-0"
                  onClick={() => onAddFrankierwelle(selectedVariant)}
                >
                  <Stamp className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">{t.frankierwelleHinzufuegen}</TooltipContent>
            </Tooltip>
          </div>
        </div>
      )}
    </div>
  )
}
