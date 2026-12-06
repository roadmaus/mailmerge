import { useState, useRef, useEffect } from 'react'
import { AlignCenter, AlignLeft, AlignRight, Copy, Trash2, MousePointerClick, GripVertical, Type, SlidersHorizontal, X, Plus, Layers, GripHorizontal, ChevronLeft, Minus, ChevronsUpDown, Check, Bold, Italic } from 'lucide-react'
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { FONT_FAMILIES } from '@/lib/envelope-formats'
import { getFontCapabilities } from '@/lib/font-loader'
import type { PlaceholderField, FrankierwelleVariant } from '@/lib/envelope-formats'
import type { TemplateElement } from '@/lib/api'
import { uiDe } from '@/lib/i18n_de'
import { cn } from '@/lib/utils'

type Props = {
  element: TemplateElement | null
  elements: TemplateElement[]
  systemFonts: string[]
  placeholderFields: PlaceholderField[]
  frankierwelleVariants?: FrankierwelleVariant[]
  onChange: (updates: Partial<TemplateElement>) => void
  onDelete: () => void
  onDuplicate: () => void
  onRemoveFromGroup: (elementId: string) => void
  onRemoveTokenFromElement: (elementId: string, token: string) => void
  onAddToGroup: (field: string) => void
  onReorderGroup: (orderedIds: string[]) => void
  onUpdateSingle: (elementId: string, updates: Partial<TemplateElement>) => void
}

const PANEL_CLASS = 'w-80 shrink-0 border-l border-border bg-background overflow-y-auto text-sm'

function fieldLabel(field: string, placeholderFields: PlaceholderField[]): string {
  const pf = placeholderFields.find((f) => f.field === field)
  return pf?.label ?? field.replace(/\{\{|\}\}/g, '')
}

function extractTokens(field: string | undefined): string[] {
  if (!field) return []
  return field.match(/\{\{[^}]+\}\}/g) ?? []
}

function memberLabel(member: TemplateElement, placeholderFields: PlaceholderField[]): string {
  if (member.type === 'text' || member.type === 'return_address') return member.textContent || 'Text'
  const tokens = extractTokens(member.placeholderField)
  return tokens.map((t) => fieldLabel(t, placeholderFields)).join(' + ')
}

function FontPicker({ value, fonts, onChange }: { value: string; fonts: string[]; onChange: (font: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} className="h-8 w-full justify-between text-xs font-normal px-3">
          <span className="truncate" style={{ fontFamily: value }}>{value}</span>
          <ChevronsUpDown className="h-3 w-3 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command>
          <CommandInput placeholder="Schriftart suchen…" className="h-8 text-xs" />
          <CommandList className="max-h-52">
            <CommandEmpty className="py-3 text-xs">Keine Schriftart gefunden.</CommandEmpty>
            <CommandGroup>
              {fonts.map((f) => (
                <CommandItem key={f} value={f} onSelect={() => { onChange(f); setOpen(false) }} className="text-xs">
                  <Check className={cn('mr-1.5 h-3 w-3', value === f ? 'opacity-100' : 'opacity-0')} />
                  <span style={{ fontFamily: f }}>{f}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

function FontSizeStepper({ value, onChange }: { value: number; onChange: (size: number) => void }) {
  const [localValue, setLocalValue] = useState(String(value))
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { setLocalValue(String(value)) }, [value])
  const commit = () => {
    const n = parseFloat(localValue)
    if (!isNaN(n) && n >= 4 && n <= 72) onChange(Math.round(n * 10) / 10)
    else setLocalValue(String(value))
  }
  const step = (delta: number) => onChange(Math.max(4, Math.min(72, value + delta)))
  return (
    <div className="flex items-center h-8 rounded-md border border-input overflow-hidden">
      <button className="h-full px-2 flex items-center justify-center hover:bg-accent transition-colors border-r border-input" onClick={() => step(-1)}>
        <Minus className="h-3 w-3" />
      </button>
      <input ref={inputRef} className="h-full w-12 text-center text-xs bg-transparent outline-none tabular-nums" value={localValue}
        onChange={(e) => setLocalValue(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { commit(); inputRef.current?.blur() } }} />
      <button className="h-full px-2 flex items-center justify-center hover:bg-accent transition-colors border-l border-input" onClick={() => step(1)}>
        <Plus className="h-3 w-3" />
      </button>
    </div>
  )
}

function LineWidthStepper({ value, onChange }: { value: number; onChange: (size: number) => void }) {
  const [localValue, setLocalValue] = useState(String(value))
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { setLocalValue(String(value)) }, [value])
  const commit = () => {
    const n = parseFloat(localValue)
    if (!isNaN(n) && n >= 0.25 && n <= 10) onChange(Math.round(n * 100) / 100)
    else setLocalValue(String(value))
  }
  const step = (delta: number) => onChange(Math.max(0.25, Math.min(10, Math.round((value + delta) * 100) / 100)))
  return (
    <div className="flex items-center h-8 rounded-md border border-input overflow-hidden">
      <button className="h-full px-2 flex items-center justify-center hover:bg-accent transition-colors border-r border-input" onClick={() => step(-0.25)}>
        <Minus className="h-3 w-3" />
      </button>
      <input ref={inputRef} className="h-full w-14 text-center text-xs bg-transparent outline-none tabular-nums" value={localValue}
        onChange={(e) => setLocalValue(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { commit(); inputRef.current?.blur() } }} />
      <button className="h-full px-2 flex items-center justify-center hover:bg-accent transition-colors border-l border-input" onClick={() => step(0.25)}>
        <Plus className="h-3 w-3" />
      </button>
    </div>
  )
}

function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return (
    <label className="h-8 w-full rounded-md border border-input flex items-center gap-2 px-2 hover:bg-accent/50 transition-colors cursor-pointer relative">
      <span className="h-4 w-4 rounded-sm border border-border shrink-0" style={{ backgroundColor: value }} />
      <span className="text-xs font-mono uppercase">{value}</span>
      <input type="color" value={value} className="absolute inset-0 opacity-0 cursor-pointer" onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <Label className="text-[10px] text-muted-foreground">{children}</Label>
}

function TextProperties({ element, fonts, onChange, label }: { element: TemplateElement; fonts: string[]; onChange: (u: Partial<TemplateElement>) => void; label?: string }) {
  const t = uiDe.umschlaege
  const caps = getFontCapabilities(element.fontFamily ?? 'Arial')
  return (
    <>
      {label && <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground pt-1">{label}</h4>}
      <div className="space-y-1.5">
        <SectionLabel>{t.schriftart}</SectionLabel>
        <FontPicker value={element.fontFamily ?? 'Arial'} fonts={fonts} onChange={(v) => {
          const newCaps = getFontCapabilities(v)
          const updates: Partial<TemplateElement> = { fontFamily: v }
          if (!newCaps.bold && element.fontWeight === 'bold') updates.fontWeight = 'normal'
          if (!newCaps.italic && element.fontStyle === 'italic') updates.fontStyle = 'normal'
          onChange(updates)
        }} />
      </div>
      <div className="space-y-1.5">
        <SectionLabel>{t.schriftgroesse}</SectionLabel>
        <div className="flex items-center gap-1.5">
          <FontSizeStepper value={element.fontSize ?? 10} onChange={(v) => onChange({ fontSize: v })} />
          <span className="text-[10px] text-muted-foreground">pt</span>
          <div className="flex ml-auto">
            <Button size="sm" variant={element.fontWeight === 'bold' ? 'default' : 'outline'} className="h-8 w-8 p-0 rounded-r-none" disabled={!caps.bold} onClick={() => onChange({ fontWeight: element.fontWeight === 'bold' ? 'normal' : 'bold' })}>
              <Bold className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant={element.fontStyle === 'italic' ? 'default' : 'outline'} className="h-8 w-8 p-0 rounded-l-none border-l-0" disabled={!caps.italic} onClick={() => onChange({ fontStyle: element.fontStyle === 'italic' ? 'normal' : 'italic' })}>
              <Italic className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <SectionLabel>{t.farbe}</SectionLabel>
          <ColorPicker value={element.color ?? '#000000'} onChange={(v) => onChange({ color: v })} />
        </div>
        <div className="space-y-1.5">
          <SectionLabel>{t.ausrichtung}</SectionLabel>
          <div className="flex h-8">
            {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([a, Icon], i) => (
              <Button key={a} size="sm" variant={element.textAlign === a ? 'default' : 'outline'}
                className={cn('flex-1 h-8 p-0', i === 0 && 'rounded-r-none', i === 1 && 'rounded-none border-x-0', i === 2 && 'rounded-l-none')}
                onClick={() => onChange({ textAlign: a })}>
                <Icon className="h-3.5 w-3.5" />
              </Button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}

function SortableLine({ member, totalLines, placeholderFields, onRemoveToken, onRemoveLine, onSelect }: {
  member: TemplateElement; totalLines: number; placeholderFields: PlaceholderField[]
  onRemoveToken: (elementId: string, token: string) => void; onRemoveLine: (id: string) => void; onSelect: (id: string) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: member.id })
  const style = { transform: CSS.Transform.toString(transform), transition }
  const tokens = member.type === 'placeholder' ? extractTokens(member.placeholderField) : []
  const isCompound = tokens.length > 1

  return (
    <div ref={setNodeRef} style={style} className={`rounded-md border border-border bg-muted/50 text-xs transition-all ${isDragging ? 'opacity-40 z-50' : ''}`}>
      <div className="flex items-center gap-1 px-2 py-1">
        <button className="cursor-grab active:cursor-grabbing shrink-0 touch-none" {...attributes} {...listeners}>
          <GripHorizontal className="h-3 w-3 text-muted-foreground" />
        </button>
        {!isCompound && (
          <>
            <span className="flex-1 truncate cursor-pointer" onClick={() => onSelect(member.id)}>{memberLabel(member, placeholderFields)}</span>
            {totalLines > 2 && (
              <button className="hover:bg-destructive/20 rounded p-0.5 shrink-0" onClick={() => onRemoveLine(member.id)}>
                <X className="h-3 w-3" />
              </button>
            )}
          </>
        )}
        {isCompound && (
          <div className="flex-1 flex flex-wrap gap-1">
            {tokens.map((token) => (
              <span key={token} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-background border border-border">
                <span className="cursor-pointer" onClick={() => onSelect(member.id)}>{fieldLabel(token, placeholderFields)}</span>
                <button className="hover:bg-destructive/20 rounded p-0.5" onClick={() => onRemoveToken(member.id, token)}>
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function DraggableLineList({ members, placeholderFields, onRemoveToken, onRemoveLine, onReorder, onSelect }: {
  members: TemplateElement[]; placeholderFields: PlaceholderField[]
  onRemoveToken: (elementId: string, token: string) => void; onRemoveLine: (id: string) => void
  onReorder: (orderedIds: string[]) => void; onSelect: (id: string) => void
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const ids = members.map((m) => m.id)
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = ids.indexOf(active.id as string)
    const newIndex = ids.indexOf(over.id as string)
    onReorder(arrayMove(ids, oldIndex, newIndex))
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-1">
          {members.map((member) => (
            <SortableLine key={member.id} member={member} totalLines={members.length} placeholderFields={placeholderFields}
              onRemoveToken={onRemoveToken} onRemoveLine={onRemoveLine} onSelect={onSelect} />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  )
}

function EditorTutorial() {
  return (
    <div className="flex flex-col items-center justify-center h-full text-center px-4 py-8 space-y-6 text-muted-foreground">
      <h3 className="text-xs font-semibold uppercase tracking-wide">Kurzanleitung</h3>
      <div className="space-y-5 text-xs">
        <div className="flex flex-col items-center gap-1.5">
          <Type className="h-5 w-5" />
          <p className="font-medium text-foreground">Elemente hinzufügen</p>
          <p>Wähle links in der Werkzeugleiste Elemente aus oder nutze Smartblöcke für vorgefertigte Layouts.</p>
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <GripVertical className="h-5 w-5" />
          <p className="font-medium text-foreground">Positionieren</p>
          <p>Elemente per Drag & Drop platzieren und an den Ecken skalieren.</p>
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <MousePointerClick className="h-5 w-5" />
          <p className="font-medium text-foreground">Auswählen</p>
          <p>Klicke auf ein Element, um es auszuwählen. Hier erscheinen dann die Eigenschaften.</p>
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <SlidersHorizontal className="h-5 w-5" />
          <p className="font-medium text-foreground">Anpassen</p>
          <p>Schriftart, Größe, Farbe und Ausrichtung des ausgewählten Elements bearbeiten.</p>
        </div>
      </div>
      <div className="text-[10px] text-muted-foreground/60 space-y-1 pt-2">
        <p><kbd className="px-1 py-0.5 bg-muted rounded text-[10px]">⌘Z</kbd> Rückgängig</p>
        <p><kbd className="px-1 py-0.5 bg-muted rounded text-[10px]">Entf</kbd> Element löschen</p>
      </div>
    </div>
  )
}

function ActionButtons({ onDuplicate, onDelete }: { onDuplicate: () => void; onDelete: () => void }) {
  const t = uiDe.umschlaege
  return (
    <div className="flex gap-1.5 pt-3 border-t border-border">
      <Button variant="outline" size="sm" className="flex-1 gap-1.5" onClick={onDuplicate}>
        <Copy className="h-3.5 w-3.5" />
        {t.duplizieren}
      </Button>
      <Button variant="destructive" size="sm" className="flex-1 gap-1.5" onClick={onDelete}>
        <Trash2 className="h-3.5 w-3.5" />
        {t.entfernen}
      </Button>
    </div>
  )
}

export function EditorPropertiesPanel({ element, elements, systemFonts, placeholderFields, frankierwelleVariants, onChange, onDelete, onDuplicate, onRemoveFromGroup, onRemoveTokenFromElement, onAddToGroup, onReorderGroup, onUpdateSingle }: Props) {
  const t = uiDe.umschlaege
  const [addFieldOpen, setAddFieldOpen] = useState(false)
  const [editingPillId, setEditingPillId] = useState<string | null>(null)

  if (!element) {
    return <div className={PANEL_CLASS}><EditorTutorial /></div>
  }

  const fonts = systemFonts.length > 0 ? systemFonts : [...FONT_FAMILIES]
  const isImage = element.type === 'image' || element.type === 'frankierwelle'
  const isLine = element.type === 'line'
  const isText = !isImage && !isLine

  const groupMembers = element.groupId
    ? elements.filter((e) => e.groupId === element.groupId).sort((a, b) => a.y - b.y)
    : null
  const isGroup = groupMembers !== null && groupMembers.length > 1

  if (isGroup) {
    const editingMember = editingPillId ? groupMembers!.find((m) => m.id === editingPillId) : null
    const usedTokens = new Set(groupMembers!.flatMap((e) => extractTokens(e.placeholderField)))
    const availableFields = placeholderFields.filter((f) => !usedTokens.has(f.field))

    if (editingMember) {
      return (
        <div className={cn(PANEL_CLASS, 'p-4 space-y-4')}>
          <button className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors" onClick={() => setEditingPillId(null)}>
            <ChevronLeft className="h-3 w-3" />
            Zurück zum Smartblock
          </button>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{memberLabel(editingMember, placeholderFields)}</h3>
          {editingMember.type === 'placeholder' && (() => {
            const tokens = extractTokens(editingMember.placeholderField)
            const memberUsedTokens = new Set(tokens)
            const addableFields = placeholderFields.filter((f) => !usedTokens.has(f.field) || memberUsedTokens.has(f.field))
            return (
              <div className="space-y-2">
                <SectionLabel>{t.platzhalterFeld}</SectionLabel>
                {tokens.length <= 1 ? (
                  <Select value={tokens[0] ?? ''} onValueChange={(v) => onUpdateSingle(editingMember.id, { placeholderField: v })}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {placeholderFields.map((f) => (
                        <SelectItem key={f.field} value={f.field}>{f.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1">
                      {tokens.map((token) => (
                        <span key={token} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-muted border border-border text-xs">
                          {fieldLabel(token, placeholderFields)}
                          <button className="hover:bg-destructive/20 rounded p-0.5" onClick={() => onRemoveTokenFromElement(editingMember.id, token)}>
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                    {addableFields.filter((f) => !memberUsedTokens.has(f.field)).length > 0 && (
                      <Select value="" onValueChange={(v) => onUpdateSingle(editingMember.id, { placeholderField: editingMember.placeholderField + ' ' + v })}>
                        <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Feld hinzufügen…" /></SelectTrigger>
                        <SelectContent>
                          {addableFields.filter((f) => !memberUsedTokens.has(f.field)).map((f) => (
                            <SelectItem key={f.field} value={f.field}>{f.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                )}
              </div>
            )
          })()}
          <TextProperties element={editingMember} fonts={fonts} onChange={(updates) => onUpdateSingle(editingMember.id, updates)} />
        </div>
      )
    }

    return (
      <div className={cn(PANEL_CLASS, 'p-4 space-y-4')}>
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Smartblock</h3>
          <span className="text-[10px] text-muted-foreground ml-auto">{groupMembers!.length} Felder</span>
        </div>
        <div className="space-y-2">
          <SectionLabel>Felder (Drag & Drop oder klicken)</SectionLabel>
          <DraggableLineList members={groupMembers!} placeholderFields={placeholderFields}
            onRemoveToken={onRemoveTokenFromElement} onRemoveLine={onRemoveFromGroup}
            onReorder={onReorderGroup} onSelect={setEditingPillId} />
          {availableFields.length > 0 && (
            <Popover open={addFieldOpen} onOpenChange={setAddFieldOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="w-full h-7 text-xs gap-1">
                  <Plus className="h-3 w-3" />
                  Feld hinzufügen
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-56 p-1" align="start">
                <div className="max-h-48 overflow-y-auto">
                  {availableFields.map((f) => (
                    <button key={f.field} className="w-full text-left px-2 py-1.5 text-xs rounded hover:bg-accent"
                      onClick={() => { onAddToGroup(f.field); setAddFieldOpen(false) }}>
                      {f.label}
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          )}
        </div>
        <TextProperties element={element} fonts={fonts} onChange={onChange} label="Alle Felder" />
        <ActionButtons onDuplicate={onDuplicate} onDelete={onDelete} />
      </div>
    )
  }

  return (
    <div className={cn(PANEL_CLASS, 'p-4 space-y-4')}>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t.elementEigenschaften}</h3>
      {element.type === 'frankierwelle' && frankierwelleVariants && (
        <div className="space-y-1.5">
          <SectionLabel>{t.frankierwelleVariante}</SectionLabel>
          <Select value={element.frankierwelleVariant ?? ''} onValueChange={(v) => onChange({ frankierwelleVariant: v })}>
            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {frankierwelleVariants.map((v) => (
                <SelectItem key={v.id} value={v.id}>{v.standalone ? v.name : `${v.name} ${t.frankierwelleUngueltig}`}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {frankierwelleVariants.find((v) => v.id === element.frankierwelleVariant)?.standalone === false && (
            <p className="text-xs text-amber-600 dark:text-amber-500">{t.frankierwelleHinweis}</p>
          )}
        </div>
      )}
      {isLine && (
        <>
          <div className="space-y-1.5">
            <SectionLabel>{t.linienrichtung}</SectionLabel>
            <div className="flex h-8">
              {(['horizontal', 'vertical'] as const).map((d, i) => (
                <Button key={d} size="sm" variant={(element.lineDirection ?? 'horizontal') === d ? 'default' : 'outline'}
                  className={cn('flex-1 h-8 text-[10px]', i === 0 ? 'rounded-r-none' : 'rounded-l-none border-l-0')}
                  onClick={() => onChange({ lineDirection: d })}>
                  {{ horizontal: t.horizontal, vertical: t.vertikal }[d]}
                </Button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <SectionLabel>{t.farbe}</SectionLabel>
            <ColorPicker value={element.lineColor ?? '#000000'} onChange={(v) => onChange({ lineColor: v })} />
          </div>
          <div className="space-y-1.5">
            <SectionLabel>{t.linienstaerke} (pt)</SectionLabel>
            <LineWidthStepper value={element.lineWidth ?? 1} onChange={(v) => onChange({ lineWidth: v })} />
          </div>
        </>
      )}
      {isText && (
        <>
          {element.type === 'placeholder' && (
            <div className="space-y-1.5">
              <SectionLabel>{t.platzhalterFeld}</SectionLabel>
              <Select value={element.placeholderField ?? ''} onValueChange={(v) => onChange({ placeholderField: v })}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {placeholderFields.map((f) => (
                    <SelectItem key={f.field} value={f.field}>{f.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {(element.type === 'text' || element.type === 'return_address') && (
            <div className="space-y-1.5">
              <SectionLabel>{t.textInhalt}</SectionLabel>
              <Input value={element.textContent ?? ''} className="h-8 text-xs" onChange={(e) => onChange({ textContent: e.target.value })} />
            </div>
          )}
          <TextProperties element={element} fonts={fonts} onChange={onChange} />
        </>
      )}
      <ActionButtons onDuplicate={onDuplicate} onDelete={onDelete} />
    </div>
  )
}
