import { useEffect, useState } from 'react'
import { Download, MoreHorizontal, Plus, Printer, Upload } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ENVELOPE_FORMATS } from '@/lib/envelope-formats'
import { LABEL_FORMATS, getLabelFormat, isLabelFormat } from '@/lib/label-formats'
import { uiDe } from '@/lib/i18n_de'
import { BatchPrintDialog } from '@/components/envelope/batch-print-dialog'
import { LabelPrintDialog } from '@/components/label/label-print-dialog'
import { LETTER_FORMAT } from '@/lib/letter-formats'
import { LetterCardPreview } from '@/components/letter/letter-card-preview'
import { LetterPrintDialog } from '@/components/letter/letter-print-dialog'
import { LabelCardPreview } from '@/components/label/label-card-preview'
import { save, open as dialogOpen } from '@tauri-apps/plugin-dialog'
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs'
import {
  createEnvelopeTemplate,
  deleteEnvelopeTemplate,
  duplicateEnvelopeTemplate,
  getEnvelopeTemplate,
  getEnvelopeTemplates,
  type EnvelopeTemplateSummary,
  createLetterTemplate,
  deleteLetterTemplate,
  duplicateLetterTemplate,
  getLetterTemplates,
  type LetterTemplateSummary,
} from '@/lib/api'
import { EnvelopeCardPreview } from '@/components/envelope/envelope-card-preview'

export default function UmschlaegePage() {
  const t = uiDe.umschlaege
  const tB = uiDe.briefe
  const tE = uiDe.etiketten
  const navigate = useNavigate()
  const [templates, setTemplates] = useState<EnvelopeTemplateSummary[]>([])
  const [letterTemplates, setLetterTemplates] = useState<LetterTemplateSummary[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [newFormat, setNewFormat] = useState('din_lang')
  const [deleteTarget, setDeleteTarget] = useState<EnvelopeTemplateSummary | null>(null)
  const [printTemplateId, setPrintTemplateId] = useState<string | null>(null)
  const [printLetterTemplateId, setPrintLetterTemplateId] = useState<string | null>(null)
  const [dupTarget, setDupTarget] = useState<EnvelopeTemplateSummary | null>(null)
  const [dupName, setDupName] = useState('')
  const [dupFormat, setDupFormat] = useState('din_lang')

  const [showLetterCreate, setShowLetterCreate] = useState(false)
  const [newLetterName, setNewLetterName] = useState('')
  const [deleteLetterTarget, setDeleteLetterTarget] = useState<LetterTemplateSummary | null>(null)
  const [dupLetterTarget, setDupLetterTarget] = useState<LetterTemplateSummary | null>(null)
  const [dupLetterName, setDupLetterName] = useState('')

  const [showLabelCreate, setShowLabelCreate] = useState(false)
  const [newLabelName, setNewLabelName] = useState('')
  const [newLabelFormat, setNewLabelFormat] = useState(LABEL_FORMATS[0].id)
  const [deleteLabelTarget, setDeleteLabelTarget] = useState<EnvelopeTemplateSummary | null>(null)
  const [printLabelTemplateId, setPrintLabelTemplateId] = useState<string | null>(null)
  const [dupLabelTarget, setDupLabelTarget] = useState<EnvelopeTemplateSummary | null>(null)
  const [dupLabelName, setDupLabelName] = useState('')
  const [dupLabelFormat, setDupLabelFormat] = useState(LABEL_FORMATS[0].id)

  // Envelope and label templates share the same store; split them by format type.
  const envelopeTemplates = templates.filter((tpl) => !isLabelFormat(tpl.formatId))
  const labelTemplates = templates.filter((tpl) => isLabelFormat(tpl.formatId))

  const load = async () => {
    setIsLoading(true)
    try {
      const [env, let_] = await Promise.all([getEnvelopeTemplates(), getLetterTemplates()])
      setTemplates(env)
      setLetterTemplates(let_)
    }
    catch { toast.error('Vorlagen konnten nicht geladen werden.') }
    finally { setIsLoading(false) }
  }

  useEffect(() => { load() }, [])

  const handleCreate = async () => {
    if (!newName.trim()) return
    try {
      const tpl = await createEnvelopeTemplate(newName, newFormat, '[]')
      setShowCreate(false)
      setNewName('')
      navigate(`/umschlaege/${tpl.id}`)
    } catch { toast.error('Vorlage konnte nicht erstellt werden.') }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await deleteEnvelopeTemplate(deleteTarget.id)
      setDeleteTarget(null)
      load()
    } catch { toast.error('Vorlage konnte nicht gelöscht werden.') }
  }

  const openDuplicateDialog = (tpl: EnvelopeTemplateSummary) => {
    setDupTarget(tpl)
    setDupName(`${tpl.name} (Kopie)`)
    setDupFormat(tpl.formatId)
  }

  const handleDuplicate = async () => {
    if (!dupTarget || !dupName.trim()) return
    try {
      await duplicateEnvelopeTemplate(dupTarget.id, dupName, dupFormat !== dupTarget.formatId ? dupFormat : undefined)
      setDupTarget(null)
      load()
    } catch { toast.error('Vorlage konnte nicht dupliziert werden.') }
  }

  const handleExport = async (tpl: EnvelopeTemplateSummary) => {
    try {
      const full = await getEnvelopeTemplate(tpl.id)
      const exportData = {
        name: full.name,
        formatId: full.formatId,
        elements: JSON.parse(full.templateJson),
      }
      const path = await save({
        defaultPath: `${tpl.name}.json`,
        filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (!path) return
      await writeTextFile(path, JSON.stringify(exportData, null, 2))
      toast.success(t.exportErfolgreich)
    } catch { toast.error('Export fehlgeschlagen.') }
  }

  const handleImport = async () => {
    try {
      const path = await dialogOpen({
        multiple: false,
        filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (!path) return
      const text = await readTextFile(path as string)
      const data = JSON.parse(text)
      if (!data.name || !data.formatId || !Array.isArray(data.elements)) {
        toast.error('Ungültiges Vorlagenformat.')
        return
      }
      await createEnvelopeTemplate(data.name, data.formatId, JSON.stringify(data.elements))
      toast.success(t.importErfolgreich)
      load()
    } catch { toast.error('Import fehlgeschlagen.') }
  }

  const handleLetterCreate = async () => {
    if (!newLetterName.trim()) return
    try {
      const tpl = await createLetterTemplate(newLetterName)
      setShowLetterCreate(false)
      setNewLetterName('')
      navigate(`/briefe/${tpl.id}`)
    } catch { toast.error('Briefvorlage konnte nicht erstellt werden.') }
  }

  const handleLetterDelete = async () => {
    if (!deleteLetterTarget) return
    try {
      await deleteLetterTemplate(deleteLetterTarget.id)
      setDeleteLetterTarget(null)
      load()
    } catch { toast.error('Briefvorlage konnte nicht gelöscht werden.') }
  }

  const handleLetterDuplicate = async () => {
    if (!dupLetterTarget || !dupLetterName.trim()) return
    try {
      await duplicateLetterTemplate(dupLetterTarget.id, dupLetterName)
      setDupLetterTarget(null)
      load()
    } catch { toast.error('Briefvorlage konnte nicht dupliziert werden.') }
  }

  const handleLabelCreate = async () => {
    if (!newLabelName.trim()) return
    try {
      const tpl = await createEnvelopeTemplate(newLabelName, newLabelFormat, '[]')
      setShowLabelCreate(false)
      setNewLabelName('')
      navigate(`/etiketten/${tpl.id}`)
    } catch { toast.error('Vorlage konnte nicht erstellt werden.') }
  }

  const handleLabelDelete = async () => {
    if (!deleteLabelTarget) return
    try {
      await deleteEnvelopeTemplate(deleteLabelTarget.id)
      setDeleteLabelTarget(null)
      load()
    } catch { toast.error('Vorlage konnte nicht gelöscht werden.') }
  }

  const openLabelDuplicateDialog = (tpl: EnvelopeTemplateSummary) => {
    setDupLabelTarget(tpl)
    setDupLabelName(`${tpl.name} (Kopie)`)
    setDupLabelFormat(tpl.formatId)
  }

  const handleLabelDuplicate = async () => {
    if (!dupLabelTarget || !dupLabelName.trim()) return
    try {
      await duplicateEnvelopeTemplate(dupLabelTarget.id, dupLabelName, dupLabelFormat !== dupLabelTarget.formatId ? dupLabelFormat : undefined)
      setDupLabelTarget(null)
      load()
    } catch { toast.error('Vorlage konnte nicht dupliziert werden.') }
  }

  const formatLabel = (id: string) => ENVELOPE_FORMATS.find((f) => f.id === id)?.name ?? id
  const labelFormatLabel = (id: string) => getLabelFormat(id)?.name ?? id

  return (
    <Tabs defaultValue="umschlaege" className="space-y-4">
      <TabsList>
        <TabsTrigger value="umschlaege">{t.titel}</TabsTrigger>
        <TabsTrigger value="etiketten">{tE.titel}</TabsTrigger>
        <TabsTrigger value="briefe">{tB.titel}</TabsTrigger>
      </TabsList>

      {/* ── Umschlagvorlagen ──────────────────────────────── */}
      <TabsContent value="umschlaege" className="space-y-4">
        <div className="flex items-center justify-end">
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="gap-2" onClick={handleImport}>
              <Upload className="h-4 w-4" />
              {t.importieren}
            </Button>
            <Button size="sm" className="gap-2" onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" />
              {t.neueVorlage}
            </Button>
          </div>
        </div>

        {!isLoading && envelopeTemplates.length === 0 && (
          <p className="text-sm text-muted-foreground">{t.keinVorlagen}</p>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {envelopeTemplates.map((tpl) => (
            <Card key={tpl.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => navigate(`/umschlaege/${tpl.id}`)}>
              <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{tpl.name}</CardTitle>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                    <DropdownMenuItem onClick={() => navigate(`/umschlaege/${tpl.id}`)}>{t.bearbeiten}</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setPrintTemplateId(tpl.id)}>
                      <Printer className="h-4 w-4 mr-2" />
                      {t.drucken}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleExport(tpl)}>
                      <Download className="h-4 w-4 mr-2" />
                      {t.exportieren}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => openDuplicateDialog(tpl)}>{t.duplizieren}</DropdownMenuItem>
                    <DropdownMenuItem className="text-destructive" onClick={() => setDeleteTarget(tpl)}>{t.loeschen}</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </CardHeader>
              <CardContent className="space-y-2">
                <EnvelopeCardPreview templateId={tpl.id} formatId={tpl.formatId} />
                <div>
                  <p className="text-xs text-muted-foreground">{formatLabel(tpl.formatId)}</p>
                  <p className="text-[10px] text-muted-foreground/70 mt-1">
                    {new Date(tpl.updatedAt).toLocaleDateString('de-DE')}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </TabsContent>

      {/* ── Etikettenvorlagen ─────────────────────────────── */}
      <TabsContent value="etiketten" className="space-y-4">
        <div className="flex items-center justify-end">
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="gap-2" onClick={handleImport}>
              <Upload className="h-4 w-4" />
              {tE.importieren}
            </Button>
            <Button size="sm" className="gap-2" onClick={() => setShowLabelCreate(true)}>
              <Plus className="h-4 w-4" />
              {tE.neueVorlage}
            </Button>
          </div>
        </div>

        {!isLoading && labelTemplates.length === 0 && (
          <p className="text-sm text-muted-foreground">{tE.keinVorlagen}</p>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {labelTemplates.map((tpl) => (
            <Card key={tpl.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => navigate(`/etiketten/${tpl.id}`)}>
              <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{tpl.name}</CardTitle>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                    <DropdownMenuItem onClick={() => navigate(`/etiketten/${tpl.id}`)}>{tE.bearbeiten}</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setPrintLabelTemplateId(tpl.id)}>
                      <Printer className="h-4 w-4 mr-2" />
                      {tE.drucken}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleExport(tpl)}>
                      <Download className="h-4 w-4 mr-2" />
                      {tE.exportieren}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => openLabelDuplicateDialog(tpl)}>{tE.duplizieren}</DropdownMenuItem>
                    <DropdownMenuItem className="text-destructive" onClick={() => setDeleteLabelTarget(tpl)}>{tE.loeschen}</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </CardHeader>
              <CardContent className="space-y-2">
                <LabelCardPreview templateId={tpl.id} formatId={tpl.formatId} />
                <div>
                  <p className="text-xs text-muted-foreground">{labelFormatLabel(tpl.formatId)}</p>
                  <p className="text-[10px] text-muted-foreground/70 mt-1">
                    {new Date(tpl.updatedAt).toLocaleDateString('de-DE')}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </TabsContent>

      {/* ── Briefvorlagen ─────────────────────────────────── */}
      <TabsContent value="briefe" className="space-y-4">
        <div className="flex items-center justify-end">
          <Button size="sm" className="gap-2" onClick={() => setShowLetterCreate(true)}>
            <Plus className="h-4 w-4" />
            {tB.neueVorlage}
          </Button>
        </div>

        {!isLoading && letterTemplates.length === 0 && (
          <p className="text-sm text-muted-foreground">{tB.keinVorlagen}</p>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {letterTemplates.map((tpl) => (
            <Card key={tpl.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => navigate(`/briefe/${tpl.id}`)}>
              <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{tpl.name}</CardTitle>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                    <DropdownMenuItem onClick={() => navigate(`/briefe/${tpl.id}`)}>{tB.bearbeiten}</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setPrintLetterTemplateId(tpl.id)}>
                      <Printer className="h-4 w-4 mr-2" />
                      {tB.drucken}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => { setDupLetterTarget(tpl); setDupLetterName(`${tpl.name} (Kopie)`) }}>{tB.duplizieren}</DropdownMenuItem>
                    <DropdownMenuItem className="text-destructive" onClick={() => setDeleteLetterTarget(tpl)}>{tB.loeschen}</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </CardHeader>
              <CardContent className="space-y-2">
                <LetterCardPreview templateId={tpl.id} />
                <div>
                  <p className="text-xs text-muted-foreground">{LETTER_FORMAT.name}</p>
                  <p className="text-[10px] text-muted-foreground/70 mt-1">
                    {new Date(tpl.updatedAt).toLocaleDateString('de-DE')}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </TabsContent>

      {/* Create dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.neueVorlage}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t.vorlageName}</Label>
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus onKeyDown={(e) => e.key === 'Enter' && handleCreate()} />
            </div>
            <div className="space-y-2">
              <Label>{t.format}</Label>
              <Select value={newFormat} onValueChange={setNewFormat}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ENVELOPE_FORMATS.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name} — {f.width}×{f.height}mm
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleCreate} disabled={!newName.trim()}>{t.erstellen}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BatchPrintDialog
        open={!!printTemplateId}
        onOpenChange={(open) => { if (!open) setPrintTemplateId(null) }}
        preselectedTemplateId={printTemplateId ?? undefined}
      />

      <LabelPrintDialog
        open={!!printLabelTemplateId}
        onOpenChange={(open) => { if (!open) setPrintLabelTemplateId(null) }}
        preselectedTemplateId={printLabelTemplateId ?? undefined}
      />

      <LetterPrintDialog
        open={!!printLetterTemplateId}
        onOpenChange={(open) => { if (!open) setPrintLetterTemplateId(null) }}
        templateId={printLetterTemplateId ?? undefined}
      />

      {/* Label create dialog */}
      <Dialog open={showLabelCreate} onOpenChange={setShowLabelCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tE.neueVorlage}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{tE.vorlageName}</Label>
              <Input value={newLabelName} onChange={(e) => setNewLabelName(e.target.value)} autoFocus onKeyDown={(e) => e.key === 'Enter' && handleLabelCreate()} />
            </div>
            <div className="space-y-2">
              <Label>{tE.etikettenformat}</Label>
              <Select value={newLabelFormat} onValueChange={setNewLabelFormat}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LABEL_FORMATS.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name} — {f.labelWidth}×{f.labelHeight}mm
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleLabelCreate} disabled={!newLabelName.trim()}>{tE.erstellen}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Label duplicate dialog */}
      <Dialog open={!!dupLabelTarget} onOpenChange={(open) => { if (!open) setDupLabelTarget(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tE.duplizieren}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{tE.vorlageName}</Label>
              <Input value={dupLabelName} onChange={(e) => setDupLabelName(e.target.value)} autoFocus onKeyDown={(e) => e.key === 'Enter' && handleLabelDuplicate()} />
            </div>
            <div className="space-y-2">
              <Label>{tE.etikettenformat}</Label>
              <Select value={dupLabelFormat} onValueChange={setDupLabelFormat}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LABEL_FORMATS.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name} — {f.labelWidth}×{f.labelHeight}mm
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {dupLabelTarget && dupLabelFormat !== dupLabelTarget.formatId && (
                <p className="text-xs text-muted-foreground">Elemente werden proportional skaliert.</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDupLabelTarget(null)}>Abbrechen</Button>
            <Button onClick={handleLabelDuplicate} disabled={!dupLabelName.trim()}>{tE.duplizieren}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Label delete confirm */}
      <ConfirmDialog
        open={!!deleteLabelTarget}
        title={tE.loeschenBestaetigung}
        description={deleteLabelTarget?.name ?? ''}
        confirmLabel={tE.loeschen}
        destructive
        onOpenChange={(open) => { if (!open) setDeleteLabelTarget(null) }}
        onConfirm={handleLabelDelete}
      />

      {/* Duplicate dialog */}
      <Dialog open={!!dupTarget} onOpenChange={(open) => { if (!open) setDupTarget(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.duplizieren}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t.vorlageName}</Label>
              <Input value={dupName} onChange={(e) => setDupName(e.target.value)} autoFocus onKeyDown={(e) => e.key === 'Enter' && handleDuplicate()} />
            </div>
            <div className="space-y-2">
              <Label>{t.format}</Label>
              <Select value={dupFormat} onValueChange={setDupFormat}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ENVELOPE_FORMATS.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name} — {f.width}×{f.height}mm
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {dupTarget && dupFormat !== dupTarget.formatId && (
                <p className="text-xs text-muted-foreground">Elemente werden proportional skaliert.</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDupTarget(null)}>Abbrechen</Button>
            <Button onClick={handleDuplicate} disabled={!dupName.trim()}>{t.duplizieren}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm (envelope) */}
      <ConfirmDialog
        open={!!deleteTarget}
        title={t.loeschenBestaetigung}
        description={deleteTarget?.name ?? ''}
        confirmLabel={t.loeschen}
        destructive
        onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}
        onConfirm={handleDelete}
      />

      {/* Letter create dialog */}
      <Dialog open={showLetterCreate} onOpenChange={setShowLetterCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tB.neueVorlage}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>{tB.vorlageName}</Label>
            <Input value={newLetterName} onChange={(e) => setNewLetterName(e.target.value)} autoFocus onKeyDown={(e) => e.key === 'Enter' && handleLetterCreate()} />
          </div>
          <DialogFooter>
            <Button onClick={handleLetterCreate} disabled={!newLetterName.trim()}>{tB.erstellen}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Letter duplicate dialog */}
      <Dialog open={!!dupLetterTarget} onOpenChange={(open) => { if (!open) setDupLetterTarget(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tB.duplizieren}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>{tB.vorlageName}</Label>
            <Input value={dupLetterName} onChange={(e) => setDupLetterName(e.target.value)} autoFocus onKeyDown={(e) => e.key === 'Enter' && handleLetterDuplicate()} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDupLetterTarget(null)}>Abbrechen</Button>
            <Button onClick={handleLetterDuplicate} disabled={!dupLetterName.trim()}>{tB.duplizieren}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Letter delete confirm */}
      <ConfirmDialog
        open={!!deleteLetterTarget}
        title={tB.loeschenBestaetigung}
        description={deleteLetterTarget?.name ?? ''}
        confirmLabel={tB.loeschen}
        destructive
        onOpenChange={(open) => { if (!open) setDeleteLetterTarget(null) }}
        onConfirm={handleLetterDelete}
      />
    </Tabs>
  )
}
