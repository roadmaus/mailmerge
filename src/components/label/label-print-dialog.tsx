import { useEffect, useState } from 'react'
import { Loader2, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { writeFile, BaseDirectory } from '@tauri-apps/plugin-fs'
import { openPath } from '@tauri-apps/plugin-opener'
import { appDataDir, join } from '@tauri-apps/api/path'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { LABEL_FORMATS, getLabelFormat, cellsPerSheet, isLabelFormat } from '@/lib/label-formats'
import { ensureFontsForElements } from '@/lib/font-loader'
import { getAppSettings, saveAppSettings } from '@/lib/settings'
import { uiDe } from '@/lib/i18n_de'
import { coupleNote } from '@/lib/placeholders'
import { usePersistedState } from '@/lib/use-persisted-state'
import { renderLabelSheetPreviewHtml } from '@/lib/label-renderer'
import { generateLabelPdf } from '@/lib/label-pdf'
import {
  getEnvelopeTemplates,
  getEnvelopeTemplate,
  getLists,
  getContactsForEnvelopeExport,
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

export function LabelPrintDialog({ open, onOpenChange, preselectedTemplateId, currentElements, currentFormatId }: Props) {
  const t = uiDe.etiketten
  const [templates, setTemplates] = useState<EnvelopeTemplateSummary[]>([])
  const [lists, setLists] = useState<ListRecord[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState(preselectedTemplateId ?? '')
  const [selectedListIds, setSelectedListIds] = usePersistedState<string[]>('adressmanager.label.lists', [])
  const [contacts, setContacts] = useState<EnvelopeContact[]>([])
  const [elements, setElements] = useState<TemplateElement[]>([])
  const [formatId, setFormatId] = useState(LABEL_FORMATS[0].id)
  const [startCell, setStartCell] = useState(1)
  const [offsetX, setOffsetX] = useState(0)
  const [offsetY, setOffsetY] = useState(0)
  const [isPrinting, setIsPrinting] = useState(false)

  // Load the persisted printer-drift calibration when the dialog opens.
  useEffect(() => {
    if (!open) return
    const cal = getAppSettings().labelCalibration
    setOffsetX(cal.offsetX)
    setOffsetY(cal.offsetY)
  }, [open])

  const updateCalibration = (axis: 'x' | 'y', value: number) => {
    const next = Number.isFinite(value) ? value : 0
    if (axis === 'x') setOffsetX(next)
    else setOffsetY(next)
    const settings = getAppSettings()
    saveAppSettings({
      ...settings,
      labelCalibration: {
        offsetX: axis === 'x' ? next : offsetX,
        offsetY: axis === 'y' ? next : offsetY,
      },
    })
  }

  useEffect(() => {
    if (!open) return
    getEnvelopeTemplates().then((all) => setTemplates(all.filter((tpl) => isLabelFormat(tpl.formatId)))).catch(() => {})
    getLists().then(setLists).catch(() => {})
  }, [open])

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
    getContactsForEnvelopeExport(selectedListIds).then(setContacts)
      .catch(() => toast.error('Kontakte konnten nicht geladen werden.'))
  }, [selectedListIds])

  const format = getLabelFormat(formatId) ?? LABEL_FORMATS[0]
  const perSheet = cellsPerSheet(format)

  // Clamp start cell when the format changes
  useEffect(() => {
    setStartCell((v) => Math.min(Math.max(1, v), perSheet))
  }, [perSheet])

  const toggleList = (listId: string) => {
    setSelectedListIds(prev =>
      prev.includes(listId) ? prev.filter(id => id !== listId) : [...prev, listId]
    )
  }

  const sheetCount = contacts.length > 0
    ? Math.ceil((startCell - 1 + contacts.length) / perSheet)
    : 0

  const handlePrint = async () => {
    if (contacts.length === 0 || elements.length === 0) return
    setIsPrinting(true)
    const loadingId = toast.loading('PDF wird erstellt…')

    try {
      const blob = await generateLabelPdf(elements, format, contacts, { startCell: startCell - 1, offsetX, offsetY })
      const buffer = await blob.arrayBuffer()
      const bytes = new Uint8Array(buffer)
      const fileName = `etiketten-${Date.now()}.pdf`

      await writeFile(fileName, bytes, { baseDir: BaseDirectory.AppData })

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t.druckenExport}</DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-6">
          {/* Left column: selectors */}
          <div className="space-y-4">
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
              <Label>{t.listenAuswahl}</Label>
              <div className="max-h-40 overflow-y-auto space-y-2 rounded-md border p-3">
                {lists.map(list => (
                  <label key={list.id} className="flex items-center gap-2 text-sm cursor-pointer">
                    <Checkbox
                      checked={selectedListIds.includes(list.id)}
                      onCheckedChange={() => toggleList(list.id)}
                    />
                    {list.name}
                    <span className="text-muted-foreground ml-auto">({list.memberCount})</span>
                  </label>
                ))}
                {lists.length === 0 && (
                  <p className="text-sm text-muted-foreground">Keine Listen vorhanden.</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="start-cell">{t.startBeiEtikett}</Label>
              <Input
                id="start-cell"
                type="number"
                min={1}
                max={perSheet}
                value={startCell}
                onChange={(e) => {
                  const n = Number(e.target.value)
                  setStartCell(Number.isFinite(n) ? Math.min(Math.max(1, Math.round(n)), perSheet) : 1)
                }}
              />
              <p className="text-xs text-muted-foreground">{t.startBeiEtikettHinweis.replace('{n}', String(perSheet))}</p>
            </div>

            <div className="space-y-2">
              <Label>{t.kalibrierung}</Label>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground w-3">X</span>
                  <Input
                    type="number"
                    step={0.5}
                    className="h-8"
                    value={offsetX}
                    onChange={(e) => updateCalibration('x', Number(e.target.value))}
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground w-3">Y</span>
                  <Input
                    type="number"
                    step={0.5}
                    className="h-8"
                    value={offsetY}
                    onChange={(e) => updateCalibration('y', Number(e.target.value))}
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{t.kalibrierungHinweis}</p>
            </div>

            <p className="text-sm text-muted-foreground">
              {contacts.length} {t.kontakteGeladen}{sheetCount > 0 ? ` · ${sheetCount} ${sheetCount === 1 ? t.bogen : t.boegen}` : ''}
              {coupleNote(contacts) ? ` · ${coupleNote(contacts)}` : ''}
            </p>
          </div>

          {/* Right column: preview */}
          <div className="space-y-2">
            <Label>{t.vorschau}</Label>
            {contacts.length > 0 && elements.length > 0 ? (
              <div
                className="border rounded bg-white overflow-hidden"
                style={{ aspectRatio: `${format.pageWidth}/${format.pageHeight}` }}
                dangerouslySetInnerHTML={{
                  __html: renderLabelSheetPreviewHtml(elements, format, contacts, { startCell: startCell - 1 })
                }}
              />
            ) : (
              <div className="flex items-center justify-center h-32 border rounded bg-muted/30 text-sm text-muted-foreground">
                {t.keineKontakte}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button onClick={handlePrint} disabled={isPrinting || contacts.length === 0 || elements.length === 0} className="gap-2">
            {isPrinting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Printer className="h-4 w-4" />
            )}
            {isPrinting ? 'PDF wird erstellt…' : t.druckenExport}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
