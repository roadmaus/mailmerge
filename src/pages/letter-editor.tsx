import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Eye, EyeOff, Maximize2, Printer, ZoomIn, ZoomOut } from 'lucide-react'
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
import { LETTER_ADDRESS_WINDOW, LETTER_FOLD_MARKS, LETTER_FORMAT, PLACEHOLDER_CHIP_LABELS, getDefaultLetterHtml } from '@/lib/letter-formats'
import { LETTER_STYLE } from '@/lib/letter-renderer'
import { usePersistedState } from '@/lib/use-persisted-state'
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

/** Largest zoom "fit" chooses: beyond this the text only gets bigger, not easier to write. */
const FIT_MAX_ZOOM = 125

const PAGE_W = LETTER_FORMAT.width * MM_TO_PX
const PAGE_H = LETTER_FORMAT.height * MM_TO_PX
const PADDING_V = LETTER_STYLE.paddingVerticalMm * MM_TO_PX
/** Height of the text area of one printed page. */
const PAGE_TEXT_H = PAGE_H - 2 * PADDING_V

function clampZoom(z: number) {
  return Math.round(Math.min(Math.max(z, 25), 500))
}

/** Guides drawn over the page: the envelope window and the fold marks. Not printed. */
function PageGuides() {
  const w = LETTER_ADDRESS_WINDOW
  return (
    <>
      <div
        className="pointer-events-none absolute rounded-[3px] border border-dashed border-sky-500/70 bg-sky-500/5"
        style={{ left: w.x * MM_TO_PX, top: w.y * MM_TO_PX, width: w.width * MM_TO_PX, height: w.height * MM_TO_PX }}
      >
        <span className="absolute -top-4 left-0 whitespace-nowrap text-[10px] leading-none text-sky-600">{t.anschriftFenster}</span>
      </div>
      {LETTER_FOLD_MARKS.map((mark) => (
        <div
          key={mark.y}
          className="pointer-events-none absolute left-0 flex items-center gap-1"
          style={{ top: mark.y * MM_TO_PX, transform: 'translateY(-50%)' }}
        >
          <span className="h-px w-5 bg-sky-500/70" />
          <span className="text-[10px] leading-none text-sky-600">{t.falzmarke}</span>
        </div>
      ))}
    </>
  )
}

export default function LetterEditorPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [template, setTemplate] = useState<LetterTemplate | null>(null)
  const [systemFonts, setSystemFonts] = useState<string[]>([])
  const [showPrintDialog, setShowPrintDialog] = useState(false)
  const [printHtml, setPrintHtml] = useState('')
  const [showGuides, setShowGuides] = usePersistedState('adressmanager.letter.guides', true)
  const [isSaving, setIsSaving] = useState(false)
  /** Height of the letter as laid out (unscaled px); grows past one page with the text. */
  const [contentH, setContentH] = useState(PAGE_H)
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
  const pageRef = useRef<HTMLDivElement>(null)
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
        style: `outline:none; font-family:${LETTER_STYLE.fontFamily},sans-serif; font-size:${LETTER_STYLE.fontSizePt}pt; line-height:${LETTER_STYLE.lineHeight}; min-height:${PAGE_H}px; padding:${PADDING_V}px ${LETTER_STYLE.paddingHorizontalMm * MM_TO_PX}px;`,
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
      setIsSaving(true)
      saveTimer.current = setTimeout(() => {
        updateLetterTemplate(tpl.id, tpl.name, tpl.description, html, '[]', '{}')
          .catch(() => toast.error('Automatisches Speichern fehlgeschlagen.'))
          // A newer edit has its own save pending.
          .finally(() => { if (htmlRef.current === html) setIsSaving(false) })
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

  // Fit to the width, as a word processor does: fitting the whole page makes the text too small to write.
  const computeFitZoom = useCallback(() => {
    const el = containerRef.current
    if (!el) return null
    const pad = 38
    const availW = el.clientWidth - 2 * pad
    if (availW <= 0) return null
    return Math.min((availW / PAGE_W) * 100, FIT_MAX_ZOOM)
  }, [])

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

  // Follow the height of the letter as text is added or removed.
  const isReady = !!template && !!editor
  useEffect(() => {
    const page = pageRef.current
    if (!page || !isReady) return
    const update = () => setContentH(Math.max(PAGE_H, page.offsetHeight))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(page)
    return () => observer.disconnect()
  }, [isReady])

  if (!template || !editor) return null

  // The print fills one page's text area after the other; the editor shows the letter in one piece.
  const pageCount = Math.max(1, Math.ceil((contentH - 2 * PADDING_V - 1) / PAGE_TEXT_H))
  const pageBreaks = Array.from({ length: pageCount - 1 }, (_, i) => PADDING_V + (i + 1) * PAGE_TEXT_H)

  return (
    <div className="fixed inset-0 top-[var(--header-height)] z-30 flex flex-col bg-background">
      {/* Header bar */}
      <div className="flex items-center gap-1.5 border-b border-border px-3 py-1.5 min-w-0">
        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => navigate('/umschlaege')} title={t.zurueck}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <span className="text-sm font-medium truncate">{template.name}</span>
        <span className="text-xs text-muted-foreground shrink-0">{format.name}</span>
        {pageCount > 1 && (
          <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400" title={t.mehrseitigHinweis}>
            {pageCount} {t.seiten}
          </span>
        )}
        <span className="text-xs text-muted-foreground/70 shrink-0" aria-live="polite">{isSaving ? t.speichert : t.speichern}</span>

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
          <Button variant={showGuides ? 'default' : 'ghost'} size="icon" className="h-8 w-8" onClick={() => setShowGuides((v) => !v)} title={t.hilfslinien}>
            {showGuides ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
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
            width: PAGE_W * scale,
            height: contentH * scale,
            overflow: 'hidden',
            flexShrink: 0,
          }}
        >
          <div
            ref={pageRef}
            className="relative"
            style={{
              width: PAGE_W,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          >
            <EditorContent editor={editor} />
            {showGuides && <PageGuides />}
            {pageBreaks.map((y) => (
              // The label stays in the right margin, clear of the text.
              <div key={y} className="pointer-events-none absolute inset-x-0 flex items-center gap-2 pr-2" style={{ top: y, transform: 'translateY(-50%)' }}>
                <span className="h-px flex-1 border-t border-dashed border-amber-500" />
                <span className="text-[10px] leading-none text-amber-600">{t.seitenende}</span>
              </div>
            ))}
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
