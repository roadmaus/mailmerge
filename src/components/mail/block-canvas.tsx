import { useEffect, useRef, useState } from 'react'
import { Plus, Mail, Heading, Type, ImageIcon, MousePointer2, Minus, ArrowUpDown, AlignEndHorizontal } from 'lucide-react'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { BlockRenderer } from './block-renderer'
import type { MailBlock, MailBlockType } from '@/lib/mail-blocks'
import { BLOCK_TYPE_LABELS, contrastColor } from '@/lib/mail-blocks'

type Props = {
  blocks: MailBlock[]
  selectedId: string | null
  emailBackgroundColor?: string
  onSelect: (id: string | null) => void
  onDelete: (id: string) => void
  onUpdate: (block: MailBlock) => void
  onReorder: (activeId: string, overId: string) => void
  onDuplicate?: (id: string) => void
  onAddBlock?: () => void
  onInsertBlock?: (type: MailBlockType, afterIndex: number) => void
}

export function BlockCanvas({ blocks, selectedId, emailBackgroundColor, onSelect, onDelete, onUpdate, onReorder, onDuplicate, onAddBlock, onInsertBlock }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (over && active.id !== over.id) {
      onReorder(active.id as string, over.id as string)
    }
  }

  return (
    <div className="flex flex-1 items-start justify-center overflow-auto bg-muted/30 p-8" onClick={() => onSelect(null)}>
      <div className="w-[600px] min-h-[400px] shadow-lg rounded-sm" style={{ backgroundColor: emailBackgroundColor ?? '#ffffff', color: contrastColor(emailBackgroundColor ?? '#ffffff') }}>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
            {blocks.map((block, index) => (
              <div key={block.id}>
                {/* Insertion button before first block */}
                {index === 0 && onInsertBlock && (
                  <InsertionLine onInsert={(type) => onInsertBlock(type, -1)} />
                )}
                <SortableBlock
                  block={block}
                  isSelected={selectedId === block.id}
                  emailBackgroundColor={emailBackgroundColor}
                  onSelect={() => onSelect(block.id)}
                  onDelete={() => onDelete(block.id)}
                  onDuplicate={onDuplicate ? () => onDuplicate(block.id) : undefined}
                  onUpdate={onUpdate}
                />
                {/* Insertion button after each block */}
                {onInsertBlock && (
                  <InsertionLine onInsert={(type) => onInsertBlock(type, index)} />
                )}
              </div>
            ))}
          </SortableContext>
        </DndContext>
        {blocks.length === 0 && (
          <div
            className="flex h-64 flex-col cursor-pointer items-center justify-center gap-3 text-muted-foreground hover:bg-muted/20 transition-colors"
            onClick={(e) => { e.stopPropagation(); onAddBlock?.() }}
          >
            <Mail className="h-10 w-10 text-muted-foreground/30" />
            <span className="text-sm">Klicken um ersten Textblock hinzuzufügen…</span>
          </div>
        )}
      </div>
    </div>
  )
}

const BLOCK_ICONS: Record<MailBlockType, React.ReactNode> = {
  header: <Heading className="h-3.5 w-3.5" />,
  text: <Type className="h-3.5 w-3.5" />,
  image: <ImageIcon className="h-3.5 w-3.5" />,
  button: <MousePointer2 className="h-3.5 w-3.5" />,
  divider: <Minus className="h-3.5 w-3.5" />,
  spacer: <ArrowUpDown className="h-3.5 w-3.5" />,
  footer: <AlignEndHorizontal className="h-3.5 w-3.5" />,
}

const ALL_BLOCK_TYPES: MailBlockType[] = ['header', 'text', 'image', 'button', 'divider', 'spacer', 'footer']

function InsertionLine({ onInsert }: { onInsert: (type: MailBlockType) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  return (
    <div ref={ref} className="group/insert relative flex h-3 items-center justify-center">
      <div className="absolute inset-x-4 h-px bg-transparent group-hover/insert:bg-primary/30 transition-colors" />
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }}
        className={`relative z-10 flex h-5 w-5 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition-opacity hover:bg-primary hover:text-primary-foreground ${open ? 'opacity-100 bg-primary text-primary-foreground' : 'opacity-0 group-hover/insert:opacity-100'}`}
        title="Block einfügen"
      >
        <Plus className="h-3 w-3" />
      </button>
      {open && (
        <div
          className="absolute z-20 top-full mt-1 flex items-center gap-0.5 rounded-lg border bg-background px-1 py-1 shadow-lg animate-in fade-in zoom-in-95 duration-100"
          onClick={(e) => e.stopPropagation()}
        >
          {ALL_BLOCK_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => { onInsert(type); setOpen(false) }}
              className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground transition-colors whitespace-nowrap"
              title={BLOCK_TYPE_LABELS[type]}
            >
              {BLOCK_ICONS[type]}
              {BLOCK_TYPE_LABELS[type]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function SortableBlock({ block, isSelected, emailBackgroundColor, onSelect, onDelete, onDuplicate, onUpdate }: {
  block: MailBlock
  isSelected: boolean
  emailBackgroundColor?: string
  onSelect: () => void
  onDelete: () => void
  onDuplicate?: () => void
  onUpdate: (block: MailBlock) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: block.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes}>
      <BlockRenderer
        block={block}
        isSelected={isSelected}
        emailBackgroundColor={emailBackgroundColor}
        onSelect={onSelect}
        onDelete={onDelete}
        onDuplicate={onDuplicate}
        onUpdate={onUpdate}
        dragHandleProps={listeners}
      />
    </div>
  )
}
