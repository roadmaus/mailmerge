import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { uiDe } from '@/lib/i18n_de'
import { coupleNote } from '@/lib/placeholders'
import {
  getLists,
  getContactsForEnvelopeExport,
  type ListRecord,
  type EnvelopeContact,
} from '@/lib/api'
import { renderLetterToHtml, renderSingleLetterPreviewHtml } from '@/lib/letter-renderer'
import { usePersistedState } from '@/lib/use-persisted-state'

const t = uiDe.briefe

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  templateHtml: string
}

export function LetterPrintDialog({ open, onOpenChange, templateHtml }: Props) {
  const [lists, setLists] = useState<ListRecord[]>([])
  const [selectedListIds, setSelectedListIds] = usePersistedState<string[]>('adressmanager.letter.lists', [])
  const [contacts, setContacts] = useState<EnvelopeContact[]>([])
  const [currentPage, setCurrentPage] = useState(0)
  const [step, setStep] = useState<'select' | 'preview'>('select')

  // Reset the dialog to its initial step each time it opens (render-phase, no effect).
  const [wasOpen, setWasOpen] = useState(false)
  if (open && !wasOpen) {
    setWasOpen(true)
    setStep('select')
    setSelectedListIds([])
    setContacts([])
    setCurrentPage(0)
  } else if (!open && wasOpen) {
    setWasOpen(false)
  }

  useEffect(() => {
    if (open) getLists().then(setLists).catch(() => {})
  }, [open])

  const toggleList = (id: string) => {
    setSelectedListIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])
  }

  const loadPreview = async () => {
    if (selectedListIds.length === 0) return
    try {
      const c = await getContactsForEnvelopeExport(selectedListIds)
      if (c.length === 0) {
        toast.info(t.keineKontakte)
        return
      }
      setContacts(c)
      setCurrentPage(0)
      setStep('preview')
    } catch {
      toast.error('Vorschau konnte nicht geladen werden.')
    }
  }

  const handlePrint = () => {
    const html = renderLetterToHtml(templateHtml, contacts)
    const printWindow = window.open('', '_blank')
    if (!printWindow) return
    printWindow.document.write(html)
    printWindow.document.close()
    printWindow.print()
  }

  const currentContact = contacts[currentPage]
  const previewHtml = currentContact ? renderSingleLetterPreviewHtml(templateHtml, currentContact) : ''

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t.drucken}</DialogTitle>
        </DialogHeader>

        {step === 'select' && (
          <div className="space-y-3">
            <Label>{t.listenAuswahl}</Label>
            <div className="max-h-60 space-y-2 overflow-auto">
              {lists.map((list) => (
                <label key={list.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={selectedListIds.includes(list.id)} onCheckedChange={() => toggleList(list.id)} />
                  {list.name} <span className="text-muted-foreground">({list.memberCount})</span>
                </label>
              ))}
            </div>
            <DialogFooter>
              <Button onClick={loadPreview} disabled={selectedListIds.length === 0}>{t.vorschau}</Button>
            </DialogFooter>
          </div>
        )}

        {step === 'preview' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>
                {currentPage + 1} {t.seiteVon} {contacts.length}
                {coupleNote(contacts) ? ` · ${coupleNote(contacts)}` : ''}
              </span>
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" disabled={currentPage === 0} onClick={() => setCurrentPage((p) => p - 1)}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="sm" disabled={currentPage >= contacts.length - 1} onClick={() => setCurrentPage((p) => p + 1)}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div
              className="mx-auto border bg-white text-black shadow-sm"
              style={{ width: '100%', maxWidth: 500, aspectRatio: '210 / 297', overflow: 'hidden', position: 'relative' }}
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setStep('select')}>{t.zurueck}</Button>
              <Button onClick={handlePrint} className="gap-2">
                <Printer className="h-4 w-4" />
                {t.drucken}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
