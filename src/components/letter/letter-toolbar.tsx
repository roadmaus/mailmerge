import { useState, useRef, useEffect } from 'react'
import type { Editor } from '@tiptap/react'
import {
  Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight,
  CaseSensitive, List, ListOrdered, ChevronDown,
} from 'lucide-react'
import { PLACEHOLDER_CHIP_GROUPS } from '@/lib/letter-formats'
import { getFontCapabilities } from '@/lib/font-loader'

type Props = {
  editor: Editor
  systemFonts: string[]
}

const DEFAULT_FONTS = [
  'Arial', 'Helvetica', 'Verdana', 'Georgia', 'Times New Roman', 'Courier New',
]

const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32]

function ToolbarButton({ active, disabled, onClick, children, title }: {
  active?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode; title?: string
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`rounded p-1.5 transition-colors ${disabled ? 'opacity-30 cursor-not-allowed' : active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
    >
      {children}
    </button>
  )
}

export function LetterToolbar({ editor, systemFonts }: Props) {
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const currentFont = editor.getAttributes('textStyle').fontFamily ?? 'Arial'
  const caps = getFontCapabilities(currentFont)

  const fonts = systemFonts.length > 0
    ? [...new Set([...DEFAULT_FONTS, ...systemFonts])].sort()
    : DEFAULT_FONTS

  useEffect(() => {
    if (!dropdownOpen) return
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [dropdownOpen])

  const insertChip = (field: string) => {
    editor.chain().focus().insertPlaceholderChip(field).run()
    setDropdownOpen(false)
  }

  return (
    <div className="flex items-center gap-0.5 border-b border-border bg-muted/30 px-2 py-1 flex-wrap">
      {/* Font family */}
      <select
        value={editor.getAttributes('textStyle').fontFamily ?? 'Arial'}
        onChange={(e) => editor.chain().focus().setFontFamily(e.target.value).run()}
        className="h-7 w-32 rounded border bg-background px-1 text-xs truncate"
      >
        {fonts.map((f) => (
          <option key={f} value={f}>{f}</option>
        ))}
      </select>

      {/* Font size */}
      <select
        value={editor.getAttributes('textStyle').fontSize || '11pt'}
        onChange={(e) => editor.chain().focus().setFontSize(e.target.value).run()}
        className="h-7 w-14 rounded border bg-background px-1 text-xs"
        title="Schriftgröße"
      >
        {FONT_SIZES.map((s) => (
          <option key={s} value={`${s}pt`}>{s}</option>
        ))}
      </select>

      <div className="mx-1 h-4 w-px bg-border" />

      <ToolbarButton active={editor.isActive('bold')} disabled={!caps.bold} onClick={() => editor.chain().focus().toggleBold().run()} title="Fett">
        <Bold className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton active={editor.isActive('italic')} disabled={!caps.italic} onClick={() => editor.chain().focus().toggleItalic().run()} title="Kursiv">
        <Italic className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()} title="Unterstrichen">
        <Underline className="h-3.5 w-3.5" />
      </ToolbarButton>

      <div className="mx-1 h-4 w-px bg-border" />

      {/* Color */}
      <label className="relative cursor-pointer" title="Textfarbe">
        <input
          type="color"
          value={editor.getAttributes('textStyle').color ?? '#000000'}
          onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
        <div className="flex h-7 w-7 items-center justify-center rounded hover:bg-muted">
          <CaseSensitive className="h-3.5 w-3.5" />
        </div>
      </label>

      <div className="mx-1 h-4 w-px bg-border" />

      <ToolbarButton active={editor.isActive({ textAlign: 'left' })} onClick={() => editor.chain().focus().setTextAlign('left').run()} title="Links">
        <AlignLeft className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton active={editor.isActive({ textAlign: 'center' })} onClick={() => editor.chain().focus().setTextAlign('center').run()} title="Zentriert">
        <AlignCenter className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton active={editor.isActive({ textAlign: 'right' })} onClick={() => editor.chain().focus().setTextAlign('right').run()} title="Rechts">
        <AlignRight className="h-3.5 w-3.5" />
      </ToolbarButton>

      <div className="mx-1 h-4 w-px bg-border" />

      <ToolbarButton active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()} title="Aufzählung">
        <List className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()} title="Nummerierung">
        <ListOrdered className="h-3.5 w-3.5" />
      </ToolbarButton>

      <div className="mx-1 h-4 w-px bg-border" />

      {/* Placeholder chip dropdown */}
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setDropdownOpen((v) => !v)}
          className="flex items-center gap-1 rounded px-2 py-1 text-xs hover:bg-muted"
        >
          Platzhalter
          <ChevronDown className="h-3 w-3" />
        </button>
        {dropdownOpen && (
          <div className="absolute left-0 top-full z-50 mt-1 w-52 rounded-md border bg-popover p-1 shadow-md">
            {PLACEHOLDER_CHIP_GROUPS.map((group) => (
              <div key={group.label}>
                <div className="px-2 py-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                  {group.label}
                </div>
                {group.fields.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className="w-full rounded px-2 py-1 text-left text-sm hover:bg-accent"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertChip(f.key)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
