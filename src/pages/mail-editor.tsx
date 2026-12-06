import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, BookmarkPlus, Eye, Redo2, Send, Undo2 } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { BlockCanvas } from '@/components/mail/block-canvas'
import { BlockToolbar } from '@/components/mail/block-toolbar'
import { BlockPropertiesPanel } from '@/components/mail/block-properties-panel'
import { EmailStylesPanel } from '@/components/mail/email-styles-panel'
import { MailPreviewDialog } from '@/components/mail/mail-preview-dialog'
import { MailSendDialog } from '@/components/mail/mail-send-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useHistory } from '@/lib/use-history'
import { createDefaultBlock, parseTemplateJson, stringifyTemplateJson, DEFAULT_EMAIL_STYLES, recolorBlocksForBackground, type EmailStyles, type MailBlock, type MailBlockType } from '@/lib/mail-blocks'
import { createMailTemplate, getMailTemplate, updateMailTemplate, type MailTemplate } from '@/lib/api'
import { arrayMove } from '@dnd-kit/sortable'

export default function MailEditorPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [template, setTemplate] = useState<MailTemplate | null>(null)
  const [templateName, setTemplateName] = useState('')
  const [subject, setSubject] = useState('')
  const [emailStyles, setEmailStyles] = useState<EmailStyles>({ ...DEFAULT_EMAIL_STYLES })
  const history = useHistory<MailBlock>([])
  const blocks = history.items
  const { push, undo, redo, reset } = history
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [showSend, setShowSend] = useState(false)
  const [showSaveAsTemplate, setShowSaveAsTemplate] = useState(false)
  const [saveTemplateName, setSaveTemplateName] = useState('')

  const selectedBlock = blocks.find((b) => b.id === selectedId) ?? null

  // Load template
  useEffect(() => {
    if (!id) return
    getMailTemplate(id).then((t) => {
      setTemplate(t)
      setTemplateName(t.name)
      setSubject(t.subject ?? '')
      const { blocks: parsed, styles } = parseTemplateJson(t.templateJson)
      reset(parsed)
      setEmailStyles(styles)
    }).catch(() => {
      toast.error('Vorlage konnte nicht geladen werden.')
      navigate('/mail')
    })
  }, [id, reset, navigate])

  // Autosave: debounce 500ms after any change
  const initialLoadDone = useRef(false)
  useEffect(() => {
    if (!template) return
    if (!initialLoadDone.current) {
      initialLoadDone.current = true
      return
    }
    const timer = setTimeout(() => {
      updateMailTemplate(template.id, templateName, template.description, subject, stringifyTemplateJson(blocks, emailStyles))
        .catch(() => toast.error('Automatisches Speichern fehlgeschlagen.'))
    }, 500)
    return () => clearTimeout(timer)
  }, [blocks, templateName, subject, template, emailStyles])

  const handleDelete = useCallback((blockId: string) => {
    push((prev) => prev.filter((b) => b.id !== blockId))
    if (selectedId === blockId) setSelectedId(null)
  }, [push, selectedId])

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) {
        if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); undo() }
        if (e.key === 'z' && e.shiftKey) { e.preventDefault(); redo() }
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement) && !(e.target as HTMLElement).isContentEditable) {
          e.preventDefault()
          handleDelete(selectedId)
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [selectedId, undo, redo, handleDelete])

  const handleAddBlock = (type: MailBlockType) => {
    const newBlock = createDefaultBlock(type, crypto.randomUUID(), emailStyles.backgroundColor)
    push((prev) => [...prev, newBlock])
    setSelectedId(newBlock.id)
  }

  const handleInsertBlock = (type: MailBlockType, afterIndex: number) => {
    const newBlock = createDefaultBlock(type, crypto.randomUUID(), emailStyles.backgroundColor)
    push((prev) => {
      const next = [...prev]
      next.splice(afterIndex + 1, 0, newBlock)
      return next
    })
    setSelectedId(newBlock.id)
  }

  const handleDuplicate = (blockId: string) => {
    push((prev) => {
      const idx = prev.findIndex((b) => b.id === blockId)
      if (idx === -1) return prev
      const clone = { ...prev[idx], id: crypto.randomUUID() }
      const next = [...prev]
      next.splice(idx + 1, 0, clone)
      return next
    })
  }

  const handleUpdate = (updated: MailBlock) => {
    push((prev) => prev.map((b) => b.id === updated.id ? updated : b))
  }

  const handleReorder = (activeId: string, overId: string) => {
    push((prev) => {
      const oldIndex = prev.findIndex((b) => b.id === activeId)
      const newIndex = prev.findIndex((b) => b.id === overId)
      return arrayMove(prev, oldIndex, newIndex)
    })
  }

  const handleSaveAsTemplate = async () => {
    if (!saveTemplateName.trim()) return
    try {
      await createMailTemplate(saveTemplateName, subject, stringifyTemplateJson(blocks, emailStyles))
      setShowSaveAsTemplate(false)
      toast.success('Vorlage gespeichert')
    } catch { toast.error('Vorlage konnte nicht gespeichert werden.') }
  }

  return (
    <div className="fixed inset-0 top-[var(--header-height)] flex flex-col bg-background">
      {/* Toolbar */}
      <div className="flex items-center gap-2 border-b px-4 py-2">
        <Button variant="ghost" size="sm" onClick={() => navigate('/mail')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <Input
          value={templateName}
          onChange={(e) => setTemplateName(e.target.value)}
          className="h-8 w-48 text-sm font-medium"
        />
        <div className="mx-2 h-4 w-px bg-border" />
        <Input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="h-8 flex-1 text-sm"
          placeholder="Betreff…"
        />
        <div className="mx-2 h-4 w-px bg-border" />
        <Button variant="ghost" size="sm" onClick={undo} title="Rückgängig">
          <Undo2 className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="sm" onClick={redo} title="Wiederholen">
          <Redo2 className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setShowPreview(true)} title="Vorschau">
          <Eye className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="sm" onClick={() => { setSaveTemplateName(`${templateName} (Vorlage)`); setShowSaveAsTemplate(true) }} title="Als Vorlage speichern">
          <BookmarkPlus className="h-4 w-4" />
        </Button>
        <Button size="sm" onClick={() => setShowSend(true)} className="gap-1.5">
          <Send className="h-3.5 w-3.5" />
          Senden
        </Button>
      </div>

      {/* Main area */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left sidebar - block toolbar */}
        <div className="w-44 shrink-0 overflow-auto border-r p-3">
          <BlockToolbar onAddBlock={handleAddBlock} />
        </div>

        {/* Center - canvas */}
        <BlockCanvas
          blocks={blocks}
          selectedId={selectedId}
          emailBackgroundColor={emailStyles.backgroundColor}
          onSelect={setSelectedId}
          onDelete={handleDelete}
          onDuplicate={handleDuplicate}
          onUpdate={handleUpdate}
          onReorder={handleReorder}
          onInsertBlock={handleInsertBlock}
          onAddBlock={() => handleAddBlock('text')}
        />

        {/* Right sidebar - properties */}
        <div className="w-64 shrink-0 overflow-auto border-l p-3">
          {selectedBlock ? (
            <BlockPropertiesPanel block={selectedBlock} onUpdate={handleUpdate} emailBackgroundColor={emailStyles.backgroundColor} />
          ) : (
            <EmailStylesPanel
              styles={emailStyles}
              onChange={(newStyles) => {
                const bgChanged = newStyles.backgroundColor !== emailStyles.backgroundColor
                setEmailStyles(newStyles)
                if (bgChanged && newStyles.backgroundColor) {
                  push((prev) => recolorBlocksForBackground(prev, newStyles.backgroundColor!))
                }
              }}
              hasBlockBgs={blocks.some((b) => !!b.backgroundColor)}
              onApplyBgToAll={() => {
                push((prev) => prev.map((b) => ({ ...b, backgroundColor: emailStyles.backgroundColor ?? '#ffffff' })))
              }}
              onClearBlockBgs={() => {
                push((prev) => prev.map((b) => ({ ...b, backgroundColor: undefined })))
              }}
            />
          )}
        </div>
      </div>

      <MailPreviewDialog open={showPreview} onOpenChange={setShowPreview} blocks={blocks} emailBackgroundColor={emailStyles.backgroundColor} />
      <MailSendDialog open={showSend} onOpenChange={setShowSend} blocks={blocks} subject={subject} templateName={templateName} templateId={id} emailBackgroundColor={emailStyles.backgroundColor} />

      {/* Save as template dialog */}
      <Dialog open={showSaveAsTemplate} onOpenChange={setShowSaveAsTemplate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Als Vorlage speichern</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Name</Label>
            <Input value={saveTemplateName} onChange={(e) => setSaveTemplateName(e.target.value)} autoFocus onKeyDown={(e) => e.key === 'Enter' && handleSaveAsTemplate()} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSaveAsTemplate(false)}>Abbrechen</Button>
            <Button onClick={handleSaveAsTemplate} disabled={!saveTemplateName.trim()}>Speichern</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
