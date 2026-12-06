import { useState, useEffect, useCallback, useRef } from 'react'
import { Heading, Type, ImageIcon, MousePointer2, Minus, ArrowUpDown, AlignEndHorizontal } from 'lucide-react'
import type { MailBlockType } from '@/lib/mail-blocks'
import { BLOCK_TYPE_LABELS } from '@/lib/mail-blocks'

const SLASH_ITEMS: { type: MailBlockType; icon: React.ReactNode }[] = [
  { type: 'text', icon: <Type className="h-4 w-4" /> },
  { type: 'header', icon: <Heading className="h-4 w-4" /> },
  { type: 'image', icon: <ImageIcon className="h-4 w-4" /> },
  { type: 'button', icon: <MousePointer2 className="h-4 w-4" /> },
  { type: 'divider', icon: <Minus className="h-4 w-4" /> },
  { type: 'spacer', icon: <ArrowUpDown className="h-4 w-4" /> },
  { type: 'footer', icon: <AlignEndHorizontal className="h-4 w-4" /> },
]

type Props = {
  query: string
  position: { top: number; left: number }
  onInsert: (type: MailBlockType) => void
  onClose: () => void
}

export function SlashCommandMenu({ query, position, onInsert, onClose }: Props) {
  const [selectedIndex, setSelectedIndex] = useState(0)
  const menuRef = useRef<HTMLDivElement>(null)

  const filtered = SLASH_ITEMS.filter((item) =>
    BLOCK_TYPE_LABELS[item.type].toLowerCase().includes(query.toLowerCase()) ||
    item.type.includes(query.toLowerCase())
  )

  // Reset the highlighted item whenever the query changes (render-phase, no effect).
  const [prevQuery, setPrevQuery] = useState(query)
  if (query !== prevQuery) {
    setPrevQuery(query)
    setSelectedIndex(0)
  }

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((i) => (i + 1) % filtered.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((i) => (i - 1 + filtered.length) % filtered.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (filtered[selectedIndex]) onInsert(filtered[selectedIndex].type)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }, [filtered, selectedIndex, onInsert, onClose])

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [handleKeyDown])

  if (filtered.length === 0) return null

  return (
    <div
      ref={menuRef}
      className="fixed z-50 w-52 rounded-lg border bg-popover p-1 shadow-lg"
      style={{ top: position.top, left: position.left }}
    >
      {filtered.map((item, i) => (
        <button
          key={item.type}
          type="button"
          className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
            i === selectedIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-muted'
          }`}
          onClick={() => onInsert(item.type)}
          onMouseEnter={() => setSelectedIndex(i)}
        >
          {item.icon}
          {BLOCK_TYPE_LABELS[item.type]}
        </button>
      ))}
    </div>
  )
}
