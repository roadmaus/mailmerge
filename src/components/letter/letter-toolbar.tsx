import { useState, useRef, useEffect } from 'react'
import { useEditorState, type Editor } from '@tiptap/react'
import {
  Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight,
  Braces, List, ListOrdered, ChevronDown, Redo2, Undo2,
} from 'lucide-react'
import { uiDe } from '@/lib/i18n_de'
import { PLACEHOLDER_CHIP_GROUPS } from '@/lib/letter-formats'
import { LETTER_STYLE } from '@/lib/letter-renderer'
import { getFontCapabilities } from '@/lib/font-loader'
import { cn } from '@/lib/utils'

type Props = {
  editor: Editor
  systemFonts: string[]
}

type BlockStyle = 'p' | 'h1' | 'h2' | 'h3'

const DEFAULT_FONTS = [
  'Arial', 'Helvetica', 'Verdana', 'Georgia', 'Times New Roman', 'Courier New',
]

const FONT_SIZES = [7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32]

const selectClass = 'h-7 rounded border bg-background px-1 text-xs'

function ToolbarButton({ active, disabled, onClick, children, title }: {
  active?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode; title: string
}) {
  return (
    <button
      type="button"
      // Keep the selection in the letter: the button must not take the focus.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={cn(
        'rounded p-1.5 transition-colors',
        disabled ? 'cursor-not-allowed opacity-30' : active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
      )}
    >
      {children}
    </button>
  )
}

function Divider() {
  return <div className="mx-1 h-4 w-px bg-border" />
}

export function LetterToolbar({ editor, systemFonts }: Props) {
  const t = uiDe.briefe
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  // The editor does not re-render React on its own; read what the toolbar shows on every change.
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const textStyle = e.getAttributes('textStyle')
      const block: BlockStyle = ([1, 2, 3] as const).map((level) => (e.isActive('heading', { level }) ? `h${level}` as const : null)).find(Boolean) ?? 'p'
      return {
        block,
        fontFamily: (textStyle.fontFamily as string | undefined) ?? LETTER_STYLE.fontFamily,
        fontSize: (textStyle.fontSize as string | undefined) ?? `${block === 'p' ? LETTER_STYLE.fontSizePt : LETTER_STYLE.headingSizePt[block]}pt`,
        color: (textStyle.color as string | undefined) ?? '#000000',
        bold: e.isActive('bold'),
        italic: e.isActive('italic'),
        underline: e.isActive('underline'),
        align: e.isActive({ textAlign: 'center' }) ? 'center' : e.isActive({ textAlign: 'right' }) ? 'right' : 'left',
        bulletList: e.isActive('bulletList'),
        orderedList: e.isActive('orderedList'),
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
      }
    },
  })
  const caps = getFontCapabilities(state.fontFamily)

  const fonts = [...new Set([...DEFAULT_FONTS, ...systemFonts, state.fontFamily])].sort()
  const sizeValue = parseFloat(state.fontSize)
  const sizes = FONT_SIZES.includes(sizeValue) || !Number.isFinite(sizeValue) ? FONT_SIZES : [...FONT_SIZES, sizeValue].sort((a, b) => a - b)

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

  const setBlock = (block: BlockStyle) => {
    const chain = editor.chain().focus()
    if (block === 'p') chain.setParagraph().run()
    else chain.setHeading({ level: Number(block[1]) as 1 | 2 | 3 }).run()
  }

  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/30 px-2 py-1">
      <ToolbarButton disabled={!state.canUndo} onClick={() => editor.chain().focus().undo().run()} title={uiDe.umschlaege.rueckgaengig}>
        <Undo2 className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton disabled={!state.canRedo} onClick={() => editor.chain().focus().redo().run()} title={uiDe.umschlaege.wiederherstellen}>
        <Redo2 className="h-3.5 w-3.5" />
      </ToolbarButton>

      <Divider />

      <select
        value={state.block}
        onChange={(e) => setBlock(e.target.value as BlockStyle)}
        className={cn(selectClass, 'w-28')}
        title={t.absatzformat}
        aria-label={t.absatzformat}
      >
        <option value="p">{t.absatzText}</option>
        <option value="h1">{t.ueberschrift} 1</option>
        <option value="h2">{t.ueberschrift} 2</option>
        <option value="h3">{t.ueberschrift} 3</option>
      </select>

      <select
        value={state.fontFamily}
        onChange={(e) => editor.chain().focus().setFontFamily(e.target.value).run()}
        className={cn(selectClass, 'w-32 truncate')}
        title="Schriftart"
        aria-label="Schriftart"
      >
        {fonts.map((f) => (
          <option key={f} value={f}>{f}</option>
        ))}
      </select>

      <select
        value={`${sizeValue}pt`}
        onChange={(e) => editor.chain().focus().setFontSize(e.target.value).run()}
        className={cn(selectClass, 'w-14')}
        title="Schriftgröße"
        aria-label="Schriftgröße"
      >
        {sizes.map((s) => (
          <option key={s} value={`${s}pt`}>{s}</option>
        ))}
      </select>

      <Divider />

      <ToolbarButton active={state.bold} disabled={!caps.bold} onClick={() => editor.chain().focus().toggleBold().run()} title="Fett">
        <Bold className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton active={state.italic} disabled={!caps.italic} onClick={() => editor.chain().focus().toggleItalic().run()} title="Kursiv">
        <Italic className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton active={state.underline} onClick={() => editor.chain().focus().toggleUnderline().run()} title="Unterstrichen">
        <Underline className="h-3.5 w-3.5" />
      </ToolbarButton>

      {/* Colour: the bar under the letter shows the colour at the cursor. */}
      <label className="relative cursor-pointer" title="Textfarbe">
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(state.color) ? state.color : '#000000'}
          onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          aria-label="Textfarbe"
        />
        <div className="flex h-7 w-7 flex-col items-center justify-center rounded hover:bg-muted">
          <span className="text-xs font-semibold leading-none">A</span>
          <span className="mt-0.5 h-[3px] w-3.5 rounded-sm border border-black/10" style={{ backgroundColor: state.color }} />
        </div>
      </label>

      <Divider />

      <ToolbarButton active={state.align === 'left'} onClick={() => editor.chain().focus().setTextAlign('left').run()} title="Linksbündig">
        <AlignLeft className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton active={state.align === 'center'} onClick={() => editor.chain().focus().setTextAlign('center').run()} title="Zentriert">
        <AlignCenter className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton active={state.align === 'right'} onClick={() => editor.chain().focus().setTextAlign('right').run()} title="Rechtsbündig">
        <AlignRight className="h-3.5 w-3.5" />
      </ToolbarButton>

      <Divider />

      <ToolbarButton active={state.bulletList} onClick={() => editor.chain().focus().toggleBulletList().run()} title="Aufzählung">
        <List className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton active={state.orderedList} onClick={() => editor.chain().focus().toggleOrderedList().run()} title="Nummerierung">
        <ListOrdered className="h-3.5 w-3.5" />
      </ToolbarButton>

      <Divider />

      {/* Placeholder chip dropdown */}
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setDropdownOpen((v) => !v)}
          aria-expanded={dropdownOpen}
          className="flex h-7 items-center gap-1.5 rounded border bg-background px-2 text-xs font-medium hover:bg-muted"
        >
          <Braces className="h-3.5 w-3.5" />
          {t.platzhalter}
          <ChevronDown className="h-3 w-3" />
        </button>
        {dropdownOpen && (
          <div className="absolute left-0 top-full z-50 mt-1 max-h-[60vh] w-52 overflow-y-auto rounded-md border bg-popover p-1 shadow-md">
            {PLACEHOLDER_CHIP_GROUPS.map((group) => (
              <div key={group.label}>
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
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
