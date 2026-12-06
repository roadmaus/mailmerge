import { BubbleMenu } from '@tiptap/react/menus'
import type { Editor } from '@tiptap/react'
import {
  Bold, Italic, Underline, Link, AlignLeft, AlignCenter, AlignRight,
  CaseSensitive,
} from 'lucide-react'
import { useState } from 'react'
import { EMAIL_FONTS } from './tiptap-editor'

type Props = { editor: Editor }

function activeHeadingLevel(editor: Editor): string {
  for (const level of [1, 2, 3] as const) {
    if (editor.isActive('heading', { level })) return `h${level}`
  }
  return 'p'
}

function ToolbarButton({ active, onClick, children, title }: {
  active?: boolean; onClick: () => void; children: React.ReactNode; title?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`rounded p-1.5 transition-colors ${active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
    >
      {children}
    </button>
  )
}

export function BubbleToolbar({ editor }: Props) {
  const [showLinkInput, setShowLinkInput] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')

  const applyLink = () => {
    if (linkUrl) {
      editor.chain().focus().extendMarkRange('link').setLink({ href: linkUrl }).run()
    } else {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
    }
    setShowLinkInput(false)
    setLinkUrl('')
  }

  return (
    <BubbleMenu
      editor={editor}
      className="flex items-center gap-0.5 rounded-lg border bg-popover text-popover-foreground p-1 shadow-lg"
    >
      {showLinkInput ? (
        <form onSubmit={(e) => { e.preventDefault(); applyLink() }} className="flex items-center gap-1 px-1">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://…"
            className="h-7 w-48 rounded border bg-background px-2 text-xs"
            autoFocus
          />
          <button type="submit" className="rounded bg-primary px-2 py-1 text-xs text-primary-foreground">OK</button>
          <button type="button" onClick={() => setShowLinkInput(false)} className="rounded px-2 py-1 text-xs hover:bg-muted">X</button>
        </form>
      ) : (
        <>
          {/* Text style dropdown */}
          <select
            value={activeHeadingLevel(editor)}
            onChange={(e) => {
              const v = e.target.value
              if (v === 'p') editor.chain().focus().setParagraph().run()
              else editor.chain().focus().toggleHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run()
            }}
            className="h-7 rounded border bg-background px-1 text-xs"
          >
            <option value="p">Text</option>
            <option value="h1">H1</option>
            <option value="h2">H2</option>
            <option value="h3">H3</option>
          </select>

          {/* Font family */}
          <select
            value={editor.getAttributes('textStyle').fontFamily ?? 'Arial'}
            onChange={(e) => editor.chain().focus().setFontFamily(e.target.value).run()}
            className="h-7 rounded border bg-background px-1 text-xs"
          >
            {EMAIL_FONTS.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>

          {/* Font size */}
          <select
            value={editor.getAttributes('textStyle').fontSize || '16px'}
            onChange={(e) => editor.chain().focus().setFontSize(e.target.value).run()}
            className="h-7 rounded border bg-background px-1 text-xs"
            title="Schriftgröße"
          >
            {[10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 64].map((s) => (
              <option key={s} value={`${s}px`}>{s}</option>
            ))}
          </select>

          <div className="mx-0.5 h-4 w-px bg-border" />

          {/* Inline formatting */}
          <ToolbarButton active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()} title="Fett">
            <Bold className="h-3.5 w-3.5" />
          </ToolbarButton>
          <ToolbarButton active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()} title="Kursiv">
            <Italic className="h-3.5 w-3.5" />
          </ToolbarButton>
          <ToolbarButton active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()} title="Unterstrichen">
            <Underline className="h-3.5 w-3.5" />
          </ToolbarButton>
          <ToolbarButton
            active={editor.isActive('link')}
            onClick={() => {
              const existing = editor.getAttributes('link').href ?? ''
              setLinkUrl(existing)
              setShowLinkInput(true)
            }}
            title="Link"
          >
            <Link className="h-3.5 w-3.5" />
          </ToolbarButton>

          <div className="mx-0.5 h-4 w-px bg-border" />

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

          <div className="mx-0.5 h-4 w-px bg-border" />

          {/* Alignment */}
          <ToolbarButton active={editor.isActive({ textAlign: 'left' })} onClick={() => editor.chain().focus().setTextAlign('left').run()} title="Links">
            <AlignLeft className="h-3.5 w-3.5" />
          </ToolbarButton>
          <ToolbarButton active={editor.isActive({ textAlign: 'center' })} onClick={() => editor.chain().focus().setTextAlign('center').run()} title="Zentriert">
            <AlignCenter className="h-3.5 w-3.5" />
          </ToolbarButton>
          <ToolbarButton active={editor.isActive({ textAlign: 'right' })} onClick={() => editor.chain().focus().setTextAlign('right').run()} title="Rechts">
            <AlignRight className="h-3.5 w-3.5" />
          </ToolbarButton>
        </>
      )}
    </BubbleMenu>
  )
}
