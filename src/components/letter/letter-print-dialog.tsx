import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, FileText, Loader2, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { writeFile, BaseDirectory } from '@tauri-apps/plugin-fs'
import { openPath } from '@tauri-apps/plugin-opener'
import { appDataDir, join } from '@tauri-apps/api/path'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { PaperPreview } from '@/components/print/paper-preview'
import { PrinterFields } from '@/components/print/printer-fields'
import { uiDe } from '@/lib/i18n_de'
import { LETTER_FORMAT, getDefaultLetterHtml } from '@/lib/letter-formats'
import { generateLetterPdf } from '@/lib/letter-pdf'
import { renderSingleLetterPreviewHtml } from '@/lib/letter-renderer'
import { coupleNote } from '@/lib/placeholders'
import { usePersistedState } from '@/lib/use-persisted-state'
import { usePrinter } from '@/lib/use-printer'
import {
  getLists,
  getContactsForEnvelopeExport,
  getLetterTemplate,
  printLetterPdf,
  type ListRecord,
  type EnvelopeContact,
} from '@/lib/api'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The letter to print: its current HTML when opened from the editor … */
  templateHtml?: string
  /** … or the id of a saved template, which is then loaded. */
  templateId?: string
}

/** Tallest the page is drawn on the stage: as much as the dialog (92vh, minus padding and pager) leaves. */
const PREVIEW_MAX_HEIGHT = 'min(560px, 92vh - 150px)'

export function LetterPrintDialog({ open, onOpenChange, templateHtml, templateId }: Props) {
  const t = uiDe.briefe
  const [lists, setLists] = useState<ListRecord[]>([])
  const [selectedListIds, setSelectedListIds] = usePersistedState<string[]>('adressmanager.letter.lists', [])
  const [contacts, setContacts] = useState<EnvelopeContact[]>([])
  const [loadedHtml, setLoadedHtml] = useState('')
  const [previewIndex, setPreviewIndex] = useState(0)
  const [isPrinting, setIsPrinting] = useState(false)
  const { printers, printer, selectPrinter, inputSlots, inputSlot, updatePrinterPrefs } =
    usePrinter<{ inputSlot?: string }>(open, 'adressmanager.letter.printer')

  useEffect(() => {
    if (open) getLists().then(setLists).catch(() => {})
  }, [open])

  useEffect(() => {
    if (!open || templateHtml !== undefined) return
    setLoadedHtml('')
    if (!templateId) return
    let cancelled = false
    getLetterTemplate(templateId)
      // A template that was never edited is still empty and shows the default letter in the editor.
      .then((tpl) => { if (!cancelled) setLoadedHtml(tpl.templateHtml || getDefaultLetterHtml()) })
      .catch(() => toast.error('Vorlage konnte nicht geladen werden.'))
    return () => { cancelled = true }
  }, [open, templateHtml, templateId])

  useEffect(() => {
    if (selectedListIds.length === 0) { setContacts([]); return }
    getContactsForEnvelopeExport(selectedListIds).then((c) => {
      setContacts(c)
      setPreviewIndex(0)
    }).catch(() => toast.error('Kontakte konnten nicht geladen werden.'))
  }, [selectedListIds])

  const html = templateHtml ?? loadedHtml
  const currentContact = contacts[previewIndex] ?? null

  const toggleList = (listId: string) => {
    setSelectedListIds(prev =>
      prev.includes(listId) ? prev.filter(id => id !== listId) : [...prev, listId]
    )
  }

  const writePdf = async (pdfContacts: EnvelopeContact[]) => {
    const blob = await generateLetterPdf(html, pdfContacts)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const fileName = `briefe-${Date.now()}.pdf`
    await writeFile(fileName, bytes, { baseDir: BaseDirectory.AppData })
    return fileName
  }

  /** Send the letters straight to the printer: A4, unscaled, one sheet per recipient. */
  const handlePrint = async (testOnly: boolean) => {
    if (contacts.length === 0 || !html || !printer) return
    setIsPrinting(true)
    const loadingId = toast.loading('Druckauftrag wird erstellt…')

    try {
      const fileName = await writePdf(testOnly ? [currentContact ?? contacts[0]] : contacts)
      await printLetterPdf(fileName, printer, inputSlot || null)
      toast.dismiss(loadingId)
      toast.success(`${uiDe.drucken.druckauftragGesendet} (${printer.replace(/_/g, ' ')}, ${LETTER_FORMAT.name})`)
    } catch (err) {
      toast.dismiss(loadingId)
      console.error('Letter printing failed:', err)
      toast.error(typeof err === 'string' && err ? err : 'Drucken fehlgeschlagen.')
    } finally {
      setIsPrinting(false)
    }
  }

  /** Fallback: write the PDF and open it in the viewer. */
  const handleOpenPdf = async () => {
    if (contacts.length === 0 || !html) return
    setIsPrinting(true)
    const loadingId = toast.loading('PDF wird erstellt…')

    try {
      const fileName = await writePdf(contacts)
      const filePath = await join(await appDataDir(), fileName)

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

  const canExport = !isPrinting && contacts.length > 0 && !!html
  const canPrint = canExport && !!printer

  const pagerButton = 'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-black/10 disabled:pointer-events-none disabled:opacity-40 dark:hover:bg-white/10'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl gap-0 overflow-hidden p-0">
        <div className="grid max-h-[92vh] min-w-0 grid-cols-1 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">

          {/* Stage: the letter as it will come out of the printer */}
          <div className="flex min-w-0 flex-col bg-neutral-200 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300">
            {currentContact && html ? (
              <>
                <div className="flex min-h-56 min-w-0 flex-1 items-center justify-center px-8 py-8">
                  <PaperPreview
                    html={renderSingleLetterPreviewHtml(html, currentContact)}
                    widthMm={LETTER_FORMAT.width}
                    heightMm={LETTER_FORMAT.height}
                    maxHeight={PREVIEW_MAX_HEIGHT}
                  />
                </div>
                <div className="flex items-center justify-between gap-4 px-6 pb-4 text-sm">
                  <span>
                    {LETTER_FORMAT.name}
                    {coupleNote(contacts) ? ` · ${coupleNote(contacts)}` : ''}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button" className={pagerButton}
                      aria-label={t.vorherigerBrief}
                      disabled={previewIndex <= 0}
                      onClick={() => setPreviewIndex(i => i - 1)}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="tabular-nums">{previewIndex + 1} {t.seiteVon} {contacts.length}</span>
                    <button
                      type="button" className={pagerButton}
                      aria-label={t.naechsterBrief}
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

          {/* Settings: who gets a letter, then how it is printed */}
          <div className="flex min-h-0 min-w-0 flex-col">
            <DialogHeader className="px-6 pb-4 pt-6">
              <DialogTitle>{t.druckenTitel}</DialogTitle>
            </DialogHeader>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 pb-4">
              <div className="space-y-2">
                <Label>{t.empfaenger}</Label>
                <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border p-3">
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

              <PrinterFields
                printers={printers}
                printer={printer}
                onPrinterChange={selectPrinter}
                inputSlots={inputSlots}
                inputSlot={inputSlot}
                onInputSlotChange={(v) => updatePrinterPrefs({ inputSlot: v })}
              />

              {printer && (
                <p className="text-xs leading-relaxed text-muted-foreground">{t.einseitigHinweis}</p>
              )}
            </div>

            <div className="space-y-2 border-t px-6 py-4">
              <Button onClick={() => handlePrint(false)} disabled={!canPrint} className="w-full gap-2">
                {isPrinting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Printer className="h-4 w-4" />
                )}
                {contacts.length === 1 ? t.einenBriefDrucken : `${contacts.length} ${t.briefeDrucken}`}
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => handlePrint(true)} disabled={!canPrint}>
                  {t.testdruck}
                </Button>
                <Button variant="ghost" onClick={handleOpenPdf} disabled={!canExport} className="gap-2">
                  <FileText className="h-4 w-4" />
                  {uiDe.drucken.pdfOeffnen}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
