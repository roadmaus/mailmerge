import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Maximize2, Printer, ZoomIn, ZoomOut } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import FontFamily from '@tiptap/extension-font-family'
import { TextStyle, FontSize } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import Color from '@tiptap/extension-color'
import Underline from '@tiptap/extension-underline'
import Placeholder from '@tiptap/extension-placeholder'
import { Button } from '@/components/ui/button'
import { LetterToolbar } from '@/components/letter/letter-toolbar'
import { LetterPrintDialog } from '@/components/letter/letter-print-dialog'
import { PlaceholderChip } from '@/extensions/placeholder-chip'
import { LETTER_FORMAT, PLACEHOLDER_CHIP_LABELS, getDefaultLetterHtml } from '@/lib/letter-formats'
import { uiDe } from '@/lib/i18n_de'
import {
  getLetterTemplate,
  updateLetterTemplate,
  listSystemFonts,
  type LetterTemplate,
} from '@/lib/api'

const t = uiDe.briefe

// 1mm = 3.7795px at 96dpi
const MM_TO_PX = 3.7795

function clampZoom(z: number) {
  return Math.round(Math.min(Math.max(z, 25), 500))
}

export default function LetterEditorPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [template, setTemplate] = useState<LetterTemplate | null>(null)
  const [systemFonts, setSystemFonts] = useState<string[]>([])
  const [showPrintDialog, setShowPrintDialog] = useState(false)
  const [printHtml, setPrintHtml] = useState('')
  const [zoom, setZoom] = useState(() => {
    if (!id) return 100
    const stored = localStorage.getItem(`letter-zoom-${id}`)
    return stored ? Number(stored) : 100
  })
  const [autoFit, setAutoFit] = useState(() => {
    if (!id) return true
    return !localStorage.getItem(`letter-zoom-${id}`)
  })

  const format = LETTER_FORMAT
  const containerRef = useRef<HTMLDivElement>(null)
  const scale = zoom / 100

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      FontFamily,
      TextStyle,
      FontSize,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Color,
      Underline,
      Placeholder.configure({ placeholder: 'Brieftext eingeben…' }),
      PlaceholderChip.configure({ fieldLabels: PLACEHOLDER_CHIP_LABELS }),
    ],
    content: '',
    editorProps: {
      attributes: {
        class: 'letter-body-tiptap',
        style: `outline:none; font-family:Arial,sans-serif; font-size:11pt; line-height:1.5; min-height:100%; padding:${20 * MM_TO_PX}px ${25 * MM_TO_PX}px;`,
      },
    },
  })

  // Track current HTML for autosave without re-renders
  const htmlRef = useRef('')
  const templateRef = useRef<LetterTemplate | null>(null)
  useEffect(() => { templateRef.current = template }, [template])

  // Load template
  useEffect(() => {
    if (!id) return
    getLetterTemplate(id)
      .then((tpl) => {
        setTemplate(tpl)
        const html = tpl.templateHtml || getDefaultLetterHtml()
        htmlRef.current = html
        if (editor) {
          editor.commands.setContent(html, { emitUpdate: false })
        }
      })
      .catch(() => toast.error('Vorlage konnte nicht geladen werden.'))
  }, [id, editor])

  useEffect(() => {
    listSystemFonts().then(setSystemFonts).catch(() => {})
  }, [])

  // Autosave on editor updates
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    if (!editor) return
    const handler = () => {
      const html = editor.getHTML()
      htmlRef.current = html
      const tpl = templateRef.current
      if (!tpl) return
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => {
        updateLetterTemplate(tpl.id, tpl.name, tpl.description, html, '[]', '{}')
          .catch(() => toast.error('Automatisches Speichern fehlgeschlagen.'))
      }, 500)
    }
    editor.on('update', handler)
    return () => { editor.off('update', handler) }
  }, [editor])

  // Zoom handling
  const handleZoomChange = useCallback((newZoom: number) => {
    setZoom(newZoom)
    if (id) localStorage.setItem(`letter-zoom-${id}`, String(newZoom))
  }, [id])

  const handleManualZoom = useCallback((newZoom: number) => {
    setAutoFit(false)
    handleZoomChange(newZoom)
  }, [handleZoomChange])

  const handleFitZoom = useCallback(() => {
    setAutoFit(true)
    if (id) localStorage.removeItem(`letter-zoom-${id}`)
  }, [id])

  const pageW = format.width * MM_TO_PX
  const pageH = format.height * MM_TO_PX

  const computeFitZoom = useCallback(() => {
    const el = containerRef.current
    if (!el) return null
    const pad = 38
    const availW = el.clientWidth - 2 * pad
    const availH = el.clientHeight - 2 * pad
    if (availW <= 0 || availH <= 0) return null
    return Math.min(availW / pageW, availH / pageH) * 100
  }, [pageW, pageH])

  useEffect(() => {
    const el = containerRef.current
    if (!el || !autoFit) return
    const observer = new ResizeObserver(() => {
      const fit = computeFitZoom()
      if (fit != null) handleZoomChange(clampZoom(fit))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [autoFit, computeFitZoom, handleZoomChange])

  // Ctrl+scroll zoom
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const handler = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const delta = -e.deltaY * 0.5
      handleManualZoom(clampZoom(zoom + delta))
    }
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [zoom, handleManualZoom])

  if (!template || !editor) return null

  const scaledW = pageW * scale
  const scaledH = pageH * scale

  return (
    <div className="fixed inset-0 top-[var(--header-height)] z-30 flex flex-col bg-background">
      {/* Header bar */}
      <div className="flex items-center gap-1.5 border-b border-border px-3 py-1.5 min-w-0">
        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => navigate('/umschlaege')} title={t.zurueck}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <span className="text-sm font-medium truncate">{template.name}</span>
        <span className="text-xs text-muted-foreground shrink-0">{format.name} — {format.width}×{format.height}mm</span>

        <div className="ml-auto flex items-center gap-1 shrink-0">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleManualZoom(Math.max(25, zoom - 25))} title="Verkleinern">
            <ZoomOut className="h-4 w-4" />
          </Button>
          <input type="range" min={25} max={500} step={25} value={zoom} className="zoom-slider w-20 h-6 cursor-pointer" onChange={(e) => handleManualZoom(+e.target.value)} />
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleManualZoom(Math.min(500, zoom + 25))} title="Vergrößern">
            <ZoomIn className="h-4 w-4" />
          </Button>
          <span className="text-xs w-8 text-right tabular-nums">{zoom}%</span>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={handleFitZoom} title="Einpassen">
            <Maximize2 className="h-4 w-4" />
          </Button>
          <div className="w-px h-5 bg-border mx-1" />
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => { setPrintHtml(htmlRef.current); setShowPrintDialog(true) }} title={t.drucken}>
            <Printer className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Toolbar */}
      <LetterToolbar editor={editor} systemFonts={systemFonts} />

      {/* Page area */}
      <div ref={containerRef} className="flex-1 min-w-0 overflow-auto bg-muted/30 flex items-start justify-center p-8">
        <div
          className="bg-white shadow-lg border border-border"
          style={{
            width: scaledW,
            height: scaledH,
            overflow: 'hidden',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: pageW,
              height: pageH,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          >
            <EditorContent editor={editor} className="h-full [&_.tiptap]:h-full [&_.tiptap]:p-0" />
          </div>
        </div>
      </div>

      <LetterPrintDialog
        open={showPrintDialog}
        onOpenChange={setShowPrintDialog}
        templateHtml={printHtml}
      />
    </div>
  )
}
