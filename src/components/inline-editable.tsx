import { useEffect, useRef, useState } from 'react'
import { Check, Pencil, X } from 'lucide-react'
import { cn } from '@/lib/utils'

type InlineEditableProps = {
  value: string
  onSave: (value: string) => void
  placeholder?: string
  className?: string
}

export function InlineEditable({ value, onSave, placeholder = 'Klicke zum Bearbeiten', className }: InlineEditableProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setDraft(value)
  }, [value])

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [isEditing])

  const commit = () => {
    const trimmed = draft.trim()
    if (trimmed && trimmed !== value) {
      onSave(trimmed)
    } else {
      setDraft(value)
    }
    setIsEditing(false)
  }

  const cancel = () => {
    setDraft(value)
    setIsEditing(false)
  }

  if (!isEditing) {
    return (
      <button
        className={cn('group inline-flex items-center gap-1.5 text-left', className)}
        onClick={() => setIsEditing(true)}
        type="button"
      >
        <span className={cn(!value && 'text-muted-foreground')}>{value || placeholder}</span>
        <Pencil className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
      </button>
    )
  }

  return (
    <div className={cn('inline-flex items-center gap-1', className)}>
      <input
        className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') cancel()
        }}
        onChange={(e) => setDraft(e.target.value)}
        ref={inputRef}
        value={draft}
      />
      <button className="rounded-md p-1 text-muted-foreground hover:text-foreground" onClick={commit} type="button">
        <Check className="h-3.5 w-3.5" />
      </button>
      <button className="rounded-md p-1 text-muted-foreground hover:text-foreground" onClick={cancel} type="button">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
