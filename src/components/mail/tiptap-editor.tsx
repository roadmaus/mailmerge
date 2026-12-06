import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import FontFamily from '@tiptap/extension-font-family'
import { TextStyle, FontSize } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import Color from '@tiptap/extension-color'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import Underline from '@tiptap/extension-underline'
import { useEffect, useRef } from 'react'
import { contrastColor } from '@/lib/mail-blocks'
import { BubbleToolbar } from './bubble-toolbar'

export const EMAIL_FONTS = [
  'Arial',
  'Helvetica',
  'Verdana',
  'Trebuchet MS',
  'Georgia',
  'Times New Roman',
  'Courier New',
] as const

type Props = {
  content: string
  onUpdate: (html: string) => void
  placeholder?: string
  className?: string
  editable?: boolean
  /** Effective background color — used to set default text color for contrast */
  effectiveBg?: string
}

export function TiptapEditor({ content, onUpdate, placeholder, className, editable = true, effectiveBg }: Props) {
  const defaultColor = effectiveBg ? contrastColor(effectiveBg) : undefined
  const onUpdateRef = useRef(onUpdate)
  useEffect(() => { onUpdateRef.current = onUpdate }, [onUpdate])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      FontFamily,
      TextStyle,
      FontSize,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Color,
      Link.configure({ openOnClick: false }),
      Underline,
      Placeholder.configure({ placeholder: placeholder ?? 'Text eingeben…' }),
    ],
    content,
    editable,
    onUpdate: ({ editor }) => {
      onUpdateRef.current(editor.getHTML())
    },
    editorProps: {
      attributes: {
        class: className ?? '',
      },
    },
  })

  // Sync editable prop
  useEffect(() => {
    if (editor && editor.isEditable !== editable) {
      editor.setEditable(editable)
    }
  }, [editor, editable])

  // Sync content from outside only if editor content diverged (e.g. undo/redo)
  useEffect(() => {
    if (editor && !editor.isFocused && editor.getHTML() !== content) {
      editor.commands.setContent(content, { emitUpdate: false })
    }
  }, [editor, content])

  if (!editor) return null

  return (
    <div className="email-content" style={defaultColor ? { color: defaultColor } : undefined}>
      <BubbleToolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  )
}
