import { useEffect, useState } from 'react'
import { MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DialogFooter } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  createMailTemplate,
  deleteMailTemplate,
  duplicateMailTemplate,
  getMailTemplate,
  getMailTemplates,
  type MailTemplateSummary,
} from '@/lib/api'
import { MailCardPreview } from '@/components/mail/mail-card-preview'
import { ScheduledMails } from '@/components/mail/scheduled-mails'
import { TEMPLATE_PRESETS, getPresetBlocks } from '@/lib/mail-template-presets'
import { stringifyTemplateJson, DEFAULT_EMAIL_STYLES } from '@/lib/mail-blocks'

export default function MailPage() {
  const navigate = useNavigate()
  const [userTemplates, setUserTemplates] = useState<MailTemplateSummary[]>([])
  const [mails, setMails] = useState<MailTemplateSummary[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [showNewMail, setShowNewMail] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<MailTemplateSummary | null>(null)
  const [dupTarget, setDupTarget] = useState<MailTemplateSummary | null>(null)
  const [dupName, setDupName] = useState('')

  const load = async () => {
    setIsLoading(true)
    try {
      const [templates, mailList] = await Promise.all([
        getMailTemplates('template'),
        getMailTemplates('mail'),
      ])
      setUserTemplates(templates)
      setMails(mailList)
    } catch { toast.error('Mails konnten nicht geladen werden.') }
    finally { setIsLoading(false) }
  }

  useEffect(() => { load() }, [])

  /** Create a blank mail */
  const handleCreateBlank = async () => {
    try {
      const tpl = await createMailTemplate('Neue Mail', null, stringifyTemplateJson([], { ...DEFAULT_EMAIL_STYLES }), 'mail')
      setShowNewMail(false)
      navigate(`/mail/${tpl.id}`)
    } catch { toast.error('Mail konnte nicht erstellt werden.') }
  }

  /** Create a new mail from a premade preset */
  const handleUsePreset = async (presetId: string, presetName: string) => {
    try {
      const { blocks, styles } = getPresetBlocks(presetId)
      const tpl = await createMailTemplate(presetName, null, stringifyTemplateJson(blocks, styles ?? { ...DEFAULT_EMAIL_STYLES }), 'mail')
      setShowNewMail(false)
      navigate(`/mail/${tpl.id}`)
    } catch { toast.error('Mail konnte nicht erstellt werden.') }
  }

  /** Create a new mail from a user template */
  const handleUseTemplate = async (tpl: MailTemplateSummary) => {
    try {
      const full = await getMailTemplate(tpl.id)
      const mail = await createMailTemplate(full.name, full.subject, full.templateJson, 'mail')
      setShowNewMail(false)
      navigate(`/mail/${mail.id}`)
    } catch { toast.error('Mail konnte nicht erstellt werden.') }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await deleteMailTemplate(deleteTarget.id)
      setDeleteTarget(null)
      load()
    } catch { toast.error('Konnte nicht gelöscht werden.') }
  }

  const handleDuplicate = async () => {
    if (!dupTarget || !dupName.trim()) return
    try {
      await duplicateMailTemplate(dupTarget.id, dupName)
      setDupTarget(null)
      load()
    } catch { toast.error('Konnte nicht dupliziert werden.') }
  }

  const premadePresets = TEMPLATE_PRESETS.filter((p) => p.id !== 'blank')

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Meine Mails</h1>
        <Button size="sm" className="gap-2" onClick={() => setShowNewMail(true)}>
          <Plus className="h-4 w-4" />
          Neue Mail
        </Button>
      </div>

      <ScheduledMails />

      {!isLoading && mails.length === 0 && (
        <p className="text-sm text-muted-foreground">Noch keine Mails erstellt.</p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {mails.map((tpl) => (
          <Card key={tpl.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => navigate(`/mail/${tpl.id}`)}>
            <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{tpl.name}</CardTitle>
              <DropdownMenu>
                <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                  <Button variant="ghost" size="sm" className="h-7 w-7 p-0">
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                  <DropdownMenuItem onClick={() => navigate(`/mail/${tpl.id}`)}>Bearbeiten</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => { setDupTarget(tpl); setDupName(`${tpl.name} (Kopie)`) }}>Duplizieren</DropdownMenuItem>
                  <DropdownMenuItem className="text-destructive" onClick={() => setDeleteTarget(tpl)}>Löschen</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </CardHeader>
            <CardContent className="space-y-2">
              <MailCardPreview templateId={tpl.id} />
              <div>
                {tpl.subject && <p className="text-xs text-muted-foreground truncate">{tpl.subject}</p>}
                <p className="text-[10px] text-muted-foreground/70 mt-1">
                  {new Date(tpl.updatedAt).toLocaleDateString('de-DE')}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* New Mail dialog with tabs */}
      <Dialog open={showNewMail} onOpenChange={setShowNewMail}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Neue Mail</DialogTitle>
          </DialogHeader>
          <Tabs defaultValue={localStorage.getItem('mail-new-tab') ?? 'vorlagen'} onValueChange={(v) => localStorage.setItem('mail-new-tab', v)}>
            <TabsList>
              <TabsTrigger value="vorlagen">Vorlagen</TabsTrigger>
              <TabsTrigger value="meine">Meine Vorlagen</TabsTrigger>
            </TabsList>

            <TabsContent value="vorlagen" className="mt-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {/* Blank card */}
                <Card className="cursor-pointer hover:shadow-md transition-shadow border-dashed" onClick={handleCreateBlank}>
                  <CardContent className="flex flex-col items-center justify-center py-8 gap-2 text-muted-foreground">
                    <div className="rounded-full bg-muted p-2.5">
                      <Plus className="h-5 w-5" />
                    </div>
                    <span className="text-sm font-medium">Leere Mail</span>
                    <span className="text-xs">Ohne Vorlage starten</span>
                  </CardContent>
                </Card>
                {premadePresets.map((preset) => (
                  <Card key={preset.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => handleUsePreset(preset.id, preset.name)}>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium">{preset.name}</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      <p className="text-xs text-muted-foreground">{preset.description}</p>
                      <MailCardPreview blocks={preset.blocks} styles={preset.styles} />
                    </CardContent>
                  </Card>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="meine" className="mt-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {/* Blank card */}
                <Card className="cursor-pointer hover:shadow-md transition-shadow border-dashed" onClick={handleCreateBlank}>
                  <CardContent className="flex flex-col items-center justify-center py-8 gap-2 text-muted-foreground">
                    <div className="rounded-full bg-muted p-2.5">
                      <Plus className="h-5 w-5" />
                    </div>
                    <span className="text-sm font-medium">Leere Mail</span>
                    <span className="text-xs">Ohne Vorlage starten</span>
                  </CardContent>
                </Card>
                {userTemplates.map((tpl) => (
                  <Card key={tpl.id} className="group cursor-pointer hover:shadow-md transition-shadow relative" onClick={() => handleUseTemplate(tpl)}>
                    <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                      <CardTitle className="text-sm font-medium">{tpl.name}</CardTitle>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                        onClick={(e) => { e.stopPropagation(); setDeleteTarget(tpl) }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      <MailCardPreview templateId={tpl.id} />
                      {tpl.subject && <p className="text-xs text-muted-foreground truncate">{tpl.subject}</p>}
                    </CardContent>
                  </Card>
                ))}
                {userTemplates.length === 0 && (
                  <p className="text-sm text-muted-foreground col-span-2">Noch keine eigenen Vorlagen gespeichert.</p>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* Duplicate dialog */}
      <Dialog open={!!dupTarget} onOpenChange={(open) => { if (!open) setDupTarget(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Duplizieren</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Name</Label>
            <Input value={dupName} onChange={(e) => setDupName(e.target.value)} autoFocus onKeyDown={(e) => e.key === 'Enter' && handleDuplicate()} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDupTarget(null)}>Abbrechen</Button>
            <Button onClick={handleDuplicate} disabled={!dupName.trim()}>Duplizieren</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Löschen?"
        description={deleteTarget?.name ?? ''}
        confirmLabel="Löschen"
        destructive
        onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}
        onConfirm={handleDelete}
      />
    </div>
  )
}
