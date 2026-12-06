import { useEffect, useId, useRef, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, FileText, Loader2, Printer, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { writeFile, BaseDirectory } from '@tauri-apps/plugin-fs'
import { openPath } from '@tauri-apps/plugin-opener'
import { appDataDir, join } from '@tauri-apps/api/path'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ENVELOPE_FORMATS, type EnvelopeFormat } from '@/lib/envelope-formats'
import { validateTemplate, type ValidationIssue } from '@/lib/envelope-validation'
import { ensureFontsForElements } from '@/lib/font-loader'
import { uiDe } from '@/lib/i18n_de'
import { coupleNote } from '@/lib/placeholders'
import { cn } from '@/lib/utils'
import { usePersistedState } from '@/lib/use-persisted-state'
import { renderSinglePreviewHtml } from '@/lib/envelope-renderer'
import { generateEnvelopePdf, type EnvelopeRotation } from '@/lib/envelope-pdf'
import {
  getEnvelopeTemplates,
  getEnvelopeTemplate,
  getLists,
  getContactsForEnvelopeExport,
  listPrinters,
  getPrinterOptions,
  printEnvelopePdf,
  type PrinterInfo,
  type PrinterOptions,
  type EnvelopeTemplateSummary,
  type EnvelopeContact,
  type TemplateElement,
  type ListRecord,
} from '@/lib/api'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  preselectedTemplateId?: string
  /** When opened from the editor, pass current elements directly to avoid stale data */
  currentElements?: TemplateElement[]
  currentFormatId?: string
}

/** Per-printer choices, remembered because feed direction and tray differ by device. */
type PrinterPrefs = {
  printer: string
  perPrinter: Record<string, { inputSlot?: string; rotation?: 90 | 270 }>
}

/** Trays that usually take envelopes, in order of preference. */
const ENVELOPE_SLOTS = ['manual', 'by-pass-tray', 'multi-purpose', 'bypass']

function slotLabel(slot: string, t: typeof uiDe.umschlaege): string {
  if (slot === 'auto') return t.fachAuto
  if (slot === 'manual') return t.fachManuell
  if (slot === 'by-pass-tray' || slot === 'multi-purpose' || slot === 'bypass') return t.fachMehrzweck
  const tray = /^tray-(\d+)$/.exec(slot)
  return tray ? `${t.fach} ${tray[1]}` : slot
}

/**
 * Small picture of the envelope as it lies in the tray: short edge leading (arrow),
 * top edge highlighted, address block where it will be printed.
 */
function FeedDiagram({ rotation }: { rotation: 90 | 270 }) {
  const topRight = rotation === 90
  // Address lines run along the long edge; the block sits in the envelope's lower right.
  const lineXs = topRight ? [17, 21, 25] : [39, 35, 31]
  const lineY = topRight ? 46 : 22
  return (
    <svg viewBox="0 0 56 84" className="h-[72px] w-12 shrink-0" aria-hidden="true">
      <path d="M28 1.5v9M24 5l4-3.5L32 5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.55" />
      <rect x="8" y="16" width="40" height="64" rx="2" fill="none" stroke="currentColor" strokeWidth="1.25" opacity="0.55" />
      <line x1={topRight ? 48 : 8} y1="16" x2={topRight ? 48 : 8} y2="80" className="stroke-primary" strokeWidth="3.5" strokeLinecap="round" />
      {lineXs.map((x, i) => (
        <line key={x} x1={x} y1={lineY} x2={x} y2={lineY + (i === 0 ? 11 : 16)} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      ))}
    </svg>
  )
}

/** CSS pixels per millimetre (96 dpi), the size the preview HTML is laid out at. */
const PX_PER_MM = 96 / 25.4

/** Tallest the envelope is drawn on the stage, in px; wide formats are limited by the stage width instead. */
const PREVIEW_MAX_HEIGHT = 300

/** The whole envelope, scaled to fit, lying on the stage as a piece of paper. */
function EnvelopePreview({ elements, format, contact }: { elements: TemplateElement[]; format: EnvelopeFormat; contact: EnvelopeContact }) {
  const frameRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  const grainId = useId()

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    const update = () => setScale(frame.clientWidth / (format.width * PX_PER_MM))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [format.width])

  return (
    <div
      ref={frameRef}
      className="relative overflow-hidden rounded-[2px] bg-white"
      style={{
        aspectRatio: `${format.width}/${format.height}`,
        width: `min(100%, ${Math.round(PREVIEW_MAX_HEIGHT * format.width / format.height)}px)`,
        // Paper edge, contact shadow, soft drop shadow.
        boxShadow: '0 0 0 1px rgba(0,0,0,0.05), 0 1.5px 0 0 #d9d7d2, 0 3px 0 0 rgba(0,0,0,0.18), 0 14px 22px -8px rgba(0,0,0,0.35), 0 34px 50px -18px rgba(0,0,0,0.40)',
      }}
    >
      {/* Absolutely positioned: the unscaled layout is full size in mm and must not widen the dialog. */}
      <div
        className="absolute left-0 top-0"
        style={{ transform: `scale(${scale})`, transformOrigin: 'top left', visibility: scale > 0 ? 'visible' : 'hidden' }}
        dangerouslySetInnerHTML={{ __html: renderSinglePreviewHtml(elements, format, contact) }}
      />
      {/* Paper: warm off-white tint and a fine grain, multiplied over the print. */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full mix-blend-multiply" aria-hidden="true">
        <filter id={grainId} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" />
          <feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.42  0 0 0 0 0.38  0 0 0 0.16 0" />
        </filter>
        <rect width="100%" height="100%" fill="#fbf9f4" />
        <rect width="100%" height="100%" filter={`url(#${grainId})`} />
      </svg>
    </div>
  )
}

export function BatchPrintDialog({ open, onOpenChange, preselectedTemplateId, currentElements, currentFormatId }: Props) {
  const t = uiDe.umschlaege
  const [templates, setTemplates] = useState<EnvelopeTemplateSummary[]>([])
  const [lists, setLists] = useState<ListRecord[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState(preselectedTemplateId ?? '')
  const [selectedListIds, setSelectedListIds] = usePersistedState<string[]>('adressmanager.envelope.lists', [])
  const [contacts, setContacts] = useState<EnvelopeContact[]>([])
  const [elements, setElements] = useState<TemplateElement[]>([])
  const [formatId, setFormatId] = useState('din_lang')
  const [previewIndex, setPreviewIndex] = useState(0)
  const [isPrinting, setIsPrinting] = useState(false)
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([])
  const [printers, setPrinters] = useState<PrinterInfo[]>([])
  const [printerOptions, setPrinterOptions] = useState<PrinterOptions | null>(null)
  const [prefs, setPrefs] = usePersistedState<PrinterPrefs>('adressmanager.envelope.printer', { printer: '', perPrinter: {} })

  useEffect(() => {
    if (!open) return
    getEnvelopeTemplates().then(setTemplates).catch(() => {})
    getLists().then(setLists).catch(() => {})
    listPrinters().then(setPrinters).catch(() => setPrinters([]))
  }, [open])

  // Remembered printer if it still exists, otherwise the system default.
  const printer = printers.find(p => p.name === prefs.printer)?.name
    ?? printers.find(p => p.isDefault)?.name
    ?? printers[0]?.name
    ?? ''

  useEffect(() => {
    setPrinterOptions(null)
    if (!printer) return
    let cancelled = false
    getPrinterOptions(printer)
      .then(o => { if (!cancelled) setPrinterOptions(o) })
      .catch(() => { if (!cancelled) setPrinterOptions({ inputSlots: [], defaultInputSlot: null }) })
    return () => { cancelled = true }
  }, [printer])

  const printerPrefs = prefs.perPrinter[printer] ?? {}
  const rotation: 90 | 270 = printerPrefs.rotation ?? 90
  const inputSlots = printerOptions?.inputSlots ?? []
  const inputSlot = (printerPrefs.inputSlot && inputSlots.includes(printerPrefs.inputSlot) ? printerPrefs.inputSlot : undefined)
    ?? ENVELOPE_SLOTS.find(s => inputSlots.includes(s))
    ?? printerOptions?.defaultInputSlot
    ?? inputSlots[0]
    ?? ''

  const updatePrinterPrefs = (patch: { inputSlot?: string; rotation?: 90 | 270 }) => {
    if (!printer) return
    setPrefs(prev => ({
      ...prev,
      perPrinter: { ...prev.perPrinter, [printer]: { ...prev.perPrinter[printer], ...patch } },
    }))
  }

  useEffect(() => {
    if (preselectedTemplateId && open) setSelectedTemplateId(preselectedTemplateId)
  }, [preselectedTemplateId, open])

  // When opened from the editor with current elements, use them directly
  useEffect(() => {
    if (!open) return
    if (currentElements && currentFormatId && selectedTemplateId === preselectedTemplateId) {
      ensureFontsForElements(currentElements).then(() => {
        setElements(currentElements)
        setFormatId(currentFormatId)
      })
      return
    }
    if (!selectedTemplateId) { setElements([]); return }
    getEnvelopeTemplate(selectedTemplateId).then(async (tpl) => {
      let els: TemplateElement[] = []
      try { els = JSON.parse(tpl.templateJson) } catch { /* empty */ }
      await ensureFontsForElements(els)
      setElements(els)
      setFormatId(tpl.formatId)
    }).catch(() => {})
  }, [selectedTemplateId, open, currentElements, currentFormatId, preselectedTemplateId])

  useEffect(() => {
    if (selectedListIds.length === 0) { setContacts([]); return }
    getContactsForEnvelopeExport(selectedListIds).then((c) => {
      setContacts(c)
      setPreviewIndex(0)
    }).catch(() => toast.error('Kontakte konnten nicht geladen werden.'))
  }, [selectedListIds])

  useEffect(() => {
    const fmt = ENVELOPE_FORMATS.find(f => f.id === formatId) ?? ENVELOPE_FORMATS[0]
    setValidationIssues(validateTemplate(elements, fmt))
  }, [elements, formatId])

  const format = ENVELOPE_FORMATS.find(f => f.id === formatId) ?? ENVELOPE_FORMATS[0]
  const currentContact = contacts[previewIndex] ?? null

  const toggleList = (listId: string) => {
    setSelectedListIds(prev =>
      prev.includes(listId) ? prev.filter(id => id !== listId) : [...prev, listId]
    )
  }

  const writePdf = async (pdfContacts: EnvelopeContact[], pdfRotation: EnvelopeRotation) => {
    const blob = await generateEnvelopePdf(elements, format, pdfContacts, pdfRotation)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const fileName = `umschlaege-${Date.now()}.pdf`
    await writeFile(fileName, bytes, { baseDir: BaseDirectory.AppData })
    return fileName
  }

  /** Send the envelopes straight to the printer with the exact envelope paper size. */
  const handlePrint = async (testOnly: boolean) => {
    if (contacts.length === 0 || elements.length === 0 || !printer) return
    setIsPrinting(true)
    const loadingId = toast.loading('Druckauftrag wird erstellt…')

    try {
      const fileName = await writePdf(testOnly ? [currentContact ?? contacts[0]] : contacts, rotation)
      const shortMm = Math.min(format.width, format.height)
      const longMm = Math.max(format.width, format.height)
      const media = await printEnvelopePdf(fileName, printer, shortMm, longMm, inputSlot || null)
      toast.dismiss(loadingId)
      toast.success(`${t.druckauftragGesendet} (${printer.replace(/_/g, ' ')}, ${media})`)
    } catch (err) {
      toast.dismiss(loadingId)
      console.error('Envelope printing failed:', err)
      toast.error(typeof err === 'string' && err ? err : 'Drucken fehlgeschlagen.')
    } finally {
      setIsPrinting(false)
    }
  }

  /** Fallback: write the PDF in the designed (landscape) layout and open it in the viewer. */
  const handleOpenPdf = async () => {
    if (contacts.length === 0 || elements.length === 0) return
    setIsPrinting(true)
    const loadingId = toast.loading('PDF wird erstellt…')

    try {
      const fileName = await writePdf(contacts, 0)

      const dir = await appDataDir()
      const filePath = await join(dir, fileName)

      toast.dismiss(loadingId)
      toast.success('PDF erstellt')

      try {
        await openPath(filePath)
      } catch {
        toast.info(`PDF gespeichert unter: ${filePath}`)
      }
    } catch (err) {
      toast.dismiss(loadingId)
      console.error('PDF generation failed:', err)
      toast.error('PDF-Erstellung fehlgeschlagen.')
    } finally {
      setIsPrinting(false)
    }
  }

  const canExport = !isPrinting && contacts.length > 0 && elements.length > 0
  const canPrint = canExport && !!printer

  const pagerButton = 'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-black/10 disabled:pointer-events-none disabled:opacity-40 dark:hover:bg-white/10'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl gap-0 overflow-hidden p-0">
        <div className="grid max-h-[92vh] min-w-0 grid-cols-1 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">

          {/* Stage: the envelope as it will come out of the printer */}
          <div className="flex min-w-0 flex-col bg-neutral-200 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300">
            {currentContact ? (
              <>
                <div className="flex min-h-56 min-w-0 flex-1 items-center justify-center px-8 py-10">
                  <EnvelopePreview elements={elements} format={format} contact={currentContact} />
                </div>
                <div className="flex items-center justify-between gap-4 px-6 pb-4 text-sm">
                  <span>
                    {format.name}, {format.width} × {format.height} mm
                    {coupleNote(contacts) ? ` · ${coupleNote(contacts)}` : ''}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button" className={pagerButton}
                      aria-label={t.vorherigerUmschlag}
                      disabled={previewIndex <= 0}
                      onClick={() => setPreviewIndex(i => i - 1)}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="tabular-nums">{previewIndex + 1} {t.seiteVon} {contacts.length}</span>
                    <button
                      type="button" className={pagerButton}
                      aria-label={t.naechsterUmschlag}
                      disabled={previewIndex >= contacts.length - 1}
                      onClick={() => setPreviewIndex(i => i + 1)}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex min-h-56 flex-1 items-center justify-center px-10 text-center text-sm">
                {t.keineKontakte}
              </div>
            )}
          </div>

          {/* Settings: what gets printed, then how */}
          <div className="flex min-h-0 min-w-0 flex-col">
            <DialogHeader className="px-6 pb-4 pt-6">
              <DialogTitle>{t.druckenTitel}</DialogTitle>
            </DialogHeader>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 pb-2">
              <div className="space-y-2">
                <Label>{t.vorlagenAuswahl}</Label>
                <Select value={selectedTemplateId} onValueChange={setSelectedTemplateId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {templates.map(tpl => (
                      <SelectItem key={tpl.id} value={tpl.id}>{tpl.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{t.empfaenger}</Label>
                <div className="max-h-40 space-y-2 overflow-y-auto rounded-md border p-3">
                  {lists.map(list => (
                    <label key={list.id} className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={selectedListIds.includes(list.id)}
                        onCheckedChange={() => toggleList(list.id)}
                      />
                      <span className="min-w-0 truncate">{list.name}</span>
                      <span className="ml-auto tabular-nums text-muted-foreground">{list.memberCount}</span>
                    </label>
                  ))}
                  {lists.length === 0 && (
                    <p className="text-sm text-muted-foreground">Keine Listen vorhanden.</p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label>{t.drucker}</Label>
                {printers.length === 0 ? (
                  <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">{t.keinDrucker}</p>
                ) : (
                  <Select value={printer} onValueChange={(v) => setPrefs(prev => ({ ...prev, printer: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {printers.map(p => (
                        <SelectItem key={p.name} value={p.name}>{p.name.replace(/_/g, ' ')}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              {printer && inputSlots.length > 0 && (
                <div className="space-y-2">
                  <Label>{t.papierfach}</Label>
                  <Select value={inputSlot} onValueChange={(v) => updatePrinterPrefs({ inputSlot: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {inputSlots.map(s => (
                        <SelectItem key={s} value={s}>{slotLabel(s, t)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {printer && (
                <div className="space-y-2">
                  <Label id="einzug-label">{t.einzug}</Label>
                  <div role="radiogroup" aria-labelledby="einzug-label" className="grid grid-cols-2 gap-3">
                    {([90, 270] as const).map(r => {
                      const selected = rotation === r
                      return (
                        <button
                          key={r}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => updatePrinterPrefs({ rotation: r })}
                          className={cn(
                            'flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left text-sm transition-colors',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            selected
                              ? 'border-primary bg-primary/10 text-foreground'
                              : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                          )}
                        >
                          <FeedDiagram rotation={r} />
                          <span className="leading-snug">{r === 90 ? t.einzugRechts : t.einzugLinks}</span>
                        </button>
                      )
                    })}
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{t.einzugHinweis}</p>
                </div>
              )}

              {validationIssues.length > 0 && (
                <div className="space-y-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
                  {validationIssues.map((issue, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs">
                      {issue.severity === 'error'
                        ? <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
                        : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                      }
                      <span>{issue.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 border-t px-6 py-4">
              <Button onClick={() => handlePrint(false)} disabled={!canPrint} className="w-full gap-2">
                {isPrinting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Printer className="h-4 w-4" />
                )}
                {contacts.length === 1 ? t.einenUmschlagDrucken : `${contacts.length} ${t.umschlaegeDrucken}`}
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => handlePrint(true)} disabled={!canPrint}>
                  {t.testdruck}
                </Button>
                <Button variant="ghost" onClick={handleOpenPdf} disabled={!canExport} className="gap-2">
                  <FileText className="h-4 w-4" />
                  {t.pdfOeffnen}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
