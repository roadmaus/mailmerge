import { useEffect, useState } from 'react'
import { CalendarClock, Loader2, Send, Square } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cancelMailBatch, getCampaigns, getLists, getMailAudience, getSmtpPassword, getSmtpSettings, onMailBatchProgress, scheduleMail, sendCampaignTestMail, sendMailBatch, SCHEDULED_MAILS_CHANGED_EVENT, type BatchResult, type ListRecord, type MailBatchProgress, type MailCampaign, type MailRecipient, type SmtpConfig, type SmtpSettings } from '@/lib/api'
import type { MailBlock } from '@/lib/mail-blocks'
import { usePersistedState } from '@/lib/use-persisted-state'
import { blocksToMjml, prepareEmbeddedImages } from '@/lib/mail-mjml'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  blocks: MailBlock[]
  subject: string
  templateName?: string
  templateId?: string
  emailBackgroundColor?: string
}

/** Value for a `datetime-local` input: local time, to the minute. */
function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function formatDateTime(date: Date): string {
  return date.toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** Stands in for a real recipient when a test mail is sent before any list is selected. */
const SAMPLE_RECIPIENT: MailRecipient = {
  contactId: '00000000-0000-4000-8000-000000000000',
  email: '',
  anrede: 'Frau',
  titel: null,
  vorname: 'Erika',
  nachname: 'Mustermann',
  organisation: 'Musterfirma GmbH',
  strasse: 'Musterstraße 1',
  plz: '12345',
  ort: 'Musterstadt',
  mitgliedsnummer: '1000',
  eintrittsdatum: '01.01.2020',
  mitgliedsstatus: 'Aktiv',
}

export function MailSendDialog({ open, onOpenChange, blocks, subject, templateName, templateId, emailBackgroundColor }: Props) {
  const [lists, setLists] = useState<ListRecord[]>([])
  const [selectedListIds, setSelectedListIds] = usePersistedState<string[]>('adressmanager.mail.lists', [])
  const [delaySeconds, setDelaySeconds] = usePersistedState<number>('adressmanager.mail.delaySeconds', 1)
  const [recipients, setRecipients] = useState<MailRecipient[]>([])
  const [optedOutCount, setOptedOutCount] = useState(0)
  const [bouncedCount, setBouncedCount] = useState(0)
  const [duplicateCount, setDuplicateCount] = useState(0)
  const [sendLater, setSendLater] = useState(false)
  const [sendAt, setSendAt] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [lastCampaign, setLastCampaign] = useState<MailCampaign | null>(null)
  const [smtp, setSmtp] = useState<SmtpSettings | null>(null)
  const [password, setPassword] = useState('')
  const [testEmail, setTestEmail] = useState('')
  const [testing, setTesting] = useState(false)
  const [sending, setSending] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [progress, setProgress] = useState<MailBatchProgress | null>(null)
  const [result, setResult] = useState<BatchResult | null>(null)

  useEffect(() => {
    if (!open) return
    getLists().then(setLists)
    getSmtpSettings().then(setSmtp)
    getSmtpPassword().then((pw) => { if (pw) setPassword(pw) })
    setConfirming(false)
  }, [open])

  // The last time this mail went out, to warn before sending it twice.
  useEffect(() => {
    if (!open || !templateId) { setLastCampaign(null); return }
    getCampaigns().then((campaigns) => setLastCampaign(campaigns.find((c) => c.templateId === templateId) ?? null))
  }, [open, templateId, result])

  useEffect(() => {
    getMailAudience(selectedListIds).then((audience) => {
      setRecipients(audience.recipients)
      setOptedOutCount(audience.optedOutCount)
      setBouncedCount(audience.bouncedCount)
      setDuplicateCount(audience.duplicateCount)
    })
  }, [selectedListIds])

  useEffect(() => {
    if (!open) return
    const unlisten = onMailBatchProgress(setProgress)
    return () => { void unlisten.then((stop) => stop()) }
  }, [open])

  const toggleList = (id: string) => {
    setSelectedListIds((prev) => prev.includes(id) ? prev.filter((l) => l !== id) : [...prev, id])
    setResult(null)
    setConfirming(false)
  }

  const smtpConfig = (): SmtpConfig | null => {
    if (!smtp?.host || !smtp.fromEmail) return null
    return {
      host: smtp.host,
      port: smtp.port ?? 587,
      username: smtp.username ?? '',
      password,
      encryption: smtp.encryption ?? 'tls',
      fromName: smtp.fromName ?? '',
      fromEmail: smtp.fromEmail,
    }
  }

  const buildMjml = () => prepareEmbeddedImages(blocksToMjml(blocks, emailBackgroundColor))

  const handleTestSend = async () => {
    const config = smtpConfig()
    if (!config || !testEmail) return
    setTesting(true)
    try {
      // Personalised like the real mail, with the first recipient's data if there is one.
      await sendCampaignTestMail(config, testEmail, recipients[0] ?? SAMPLE_RECIPIENT, subject, await buildMjml())
      toast.success('Test-E-Mail gesendet!')
    } catch (e) {
      toast.error(`Fehler: ${e}`)
    } finally {
      setTesting(false)
    }
  }

  const handleBatchSend = async (resumeCampaignId?: string | null) => {
    const config = smtpConfig()
    if (!config || recipients.length === 0) return
    setConfirming(false)
    setSending(true)
    setCancelling(false)
    setProgress(null)
    try {
      const mjml = await buildMjml()
      const selectedListNames = lists.filter((l) => selectedListIds.includes(l.id)).map((l) => l.name)
      const res = await sendMailBatch(
        config, recipients, subject, mjml,
        { templateName: templateName ?? null, templateId: templateId ?? null, listIds: selectedListIds, listNames: selectedListNames, optedOutCount },
        Math.max(0, delaySeconds) * 1000,
        resumeCampaignId,
      )
      setResult(res)
      if (res.cancelled) toast.info(`Versand abgebrochen: ${res.sent} von ${res.total} gesendet`)
      else if (res.abortedReason) toast.error(res.abortedReason)
      else if (res.failed === 0) toast.success(`${res.sent} E-Mails erfolgreich gesendet!`)
      else toast.warning(`${res.sent} gesendet, ${res.failed} fehlgeschlagen`)
    } catch (e) {
      toast.error(`Fehler: ${e}`)
    } finally {
      setSending(false)
      setCancelling(false)
      setProgress(null)
    }
  }

  const scheduledDate = sendLater && sendAt ? new Date(sendAt) : null
  const scheduleValid = !!scheduledDate && !Number.isNaN(scheduledDate.getTime()) && scheduledDate.getTime() > Date.now()

  const handleSchedule = async () => {
    if (!scheduledDate || !scheduleValid || selectedListIds.length === 0) return
    setConfirming(false)
    try {
      await scheduleMail({
        templateId: templateId ?? null,
        templateName: templateName ?? null,
        subject,
        mjml: await buildMjml(),
        listIds: selectedListIds,
        listNames: lists.filter((l) => selectedListIds.includes(l.id)).map((l) => l.name),
        delayMs: Math.max(0, delaySeconds) * 1000,
        sendAt: scheduledDate.toISOString(),
      })
      window.dispatchEvent(new Event(SCHEDULED_MAILS_CHANGED_EVENT))
      toast.success(`Versand geplant für ${formatDateTime(scheduledDate)}`)
      onOpenChange(false)
    } catch (e) {
      toast.error(`Fehler: ${e}`)
    }
  }

  const handleCancel = async () => {
    setCancelling(true)
    try { await cancelMailBatch() } catch (e) { toast.error(`Fehler: ${e}`) }
  }

  // The send keeps running in the background, so the dialog stays open until it is done or cancelled.
  const handleOpenChange = (next: boolean) => {
    if (sending && !next) return
    onOpenChange(next)
  }

  const smtpConfigured = smtp?.host && smtp?.fromEmail
  const remaining = result ? result.total - result.sent : 0
  const percent = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>E-Mail senden</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {!smtpConfigured && (
            <p className="text-sm text-destructive">SMTP ist nicht konfiguriert. Bitte zuerst in den Einstellungen einrichten.</p>
          )}
          {smtpConfigured && !password && (
            <p className="text-sm text-destructive">SMTP-Passwort nicht hinterlegt. Bitte in den Einstellungen speichern.</p>
          )}

          {/* Test send */}
          <div className="space-y-2 rounded-md border p-3">
            <Label className="text-xs font-medium">Test senden</Label>
            <div className="flex gap-2">
              <Input value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="test@example.com" className="flex-1" />
              <Button size="sm" onClick={handleTestSend} disabled={testing || sending || !smtpConfigured || !testEmail}>
                {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Senden'}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Platzhalter werden mit den Daten {recipients.length > 0 ? 'des ersten Empfängers' : 'einer Beispielperson'} gefüllt.
            </p>
          </div>

          {/* List selection */}
          <div className="space-y-2">
            <Label className="text-xs font-medium">Listen auswählen</Label>
            <div className="max-h-40 space-y-1 overflow-auto rounded-md border p-2">
              {lists.map((list) => (
                <label key={list.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={selectedListIds.includes(list.id)} onChange={() => toggleList(list.id)} disabled={sending} />
                  {list.name} <span className="text-muted-foreground">({list.memberCount})</span>
                </label>
              ))}
            </div>
            {(recipients.length > 0 || optedOutCount > 0 || bouncedCount > 0) && (
              <p className="text-xs text-muted-foreground">
                {recipients.length} Empfänger mit E-Mail-Adresse
                {optedOutCount > 0 && <span className="ml-1 text-orange-500">({optedOutCount} abgemeldete Kontakte ausgeschlossen)</span>}
                {bouncedCount > 0 && <span className="ml-1 text-orange-500">({bouncedCount} mit unzustellbarer Adresse ausgeschlossen)</span>}
                {duplicateCount > 0 && <span className="ml-1">({duplicateCount} mit gleicher Adresse zusammengefasst)</span>}
              </p>
            )}
          </div>

          {/* When to send */}
          <div className="space-y-2">
            <Label className="text-xs font-medium">Zeitpunkt</Label>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" name="mail-send-when" checked={!sendLater} onChange={() => { setSendLater(false); setConfirming(false) }} disabled={sending} />
                Sofort
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="mail-send-when"
                  checked={sendLater}
                  onChange={() => {
                    setSendLater(true)
                    setConfirming(false)
                    if (!sendAt) setSendAt(toLocalInputValue(new Date(Date.now() + 60 * 60 * 1000)))
                  }}
                  disabled={sending}
                />
                Später
              </label>
              {sendLater && (
                <Input
                  type="datetime-local"
                  value={sendAt}
                  min={toLocalInputValue(new Date())}
                  onChange={(e) => { setSendAt(e.target.value); setConfirming(false) }}
                  className="h-8 w-56"
                />
              )}
            </div>
            {sendLater && (
              <p className="text-xs text-muted-foreground">
                {sendAt && !scheduleValid && <span className="block text-destructive">Der Zeitpunkt muss in der Zukunft liegen.</span>}
                Die App muss zum geplanten Zeitpunkt geöffnet sein. Der Inhalt wird jetzt festgehalten, die Empfänger werden erst beim Versand aus den Listen ermittelt.
              </p>
            )}
          </div>

          {/* Throttling */}
          <div className="space-y-1">
            <Label htmlFor="mail-delay" className="text-xs font-medium">Pause zwischen zwei E-Mails (Sekunden)</Label>
            <Input
              id="mail-delay"
              type="number"
              min={0}
              step={0.5}
              value={delaySeconds}
              onChange={(e) => setDelaySeconds(e.target.value ? Math.max(0, Number(e.target.value)) : 0)}
              disabled={sending}
              className="h-8 w-24"
            />
            <p className="text-xs text-muted-foreground">Viele Mailanbieter begrenzen, wie viele E-Mails pro Stunde versendet werden dürfen.</p>
          </div>

          {/* Progress */}
          {sending && (
            <div className="space-y-2 rounded-md border p-3 text-sm">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary transition-all" style={{ width: `${percent}%` }} />
              </div>
              {progress ? (
                <p>
                  <strong>{progress.done}</strong> von {progress.total} verarbeitet
                  {progress.failed > 0 && <span className="ml-1 text-destructive">({progress.failed} fehlgeschlagen)</span>}
                  <span className="block truncate text-xs text-muted-foreground">{progress.currentEmail}</span>
                </p>
              ) : (
                <p className="text-muted-foreground">Verbindung zum Mailserver wird aufgebaut…</p>
              )}
            </div>
          )}

          {/* Result */}
          {result && !sending && (
            <div className="rounded-md border p-3 text-sm space-y-1">
              <p>Gesendet: <strong>{result.sent}</strong> / {result.total}</p>
              {result.cancelled && <p className="text-orange-500">Versand wurde abgebrochen.</p>}
              {result.abortedReason && <p className="text-destructive">{result.abortedReason}</p>}
              {result.failed > 0 && <p className="text-destructive">Fehlgeschlagen: {result.failed}</p>}
              {result.errors.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-xs text-muted-foreground">Fehlerdetails</summary>
                  <ul className="mt-1 space-y-0.5 text-xs">
                    {result.errors.map((err, i) => <li key={i}>{err}</li>)}
                  </ul>
                </details>
              )}
              {remaining > 0 && result.campaignId && !confirming && (
                <Button size="sm" variant="outline" className="mt-2" onClick={() => handleBatchSend(result.campaignId)} disabled={!smtpConfigured}>
                  An die übrigen {remaining} senden
                </Button>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          {sending ? (
            <Button variant="destructive" onClick={handleCancel} disabled={cancelling} className="gap-2">
              {cancelling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}
              {cancelling ? 'Wird abgebrochen…' : 'Versand abbrechen'}
            </Button>
          ) : confirming ? (
            <div className="w-full space-y-3">
              <div className="rounded-md border border-orange-500/50 bg-orange-500/10 p-3 text-sm">
                {sendLater && scheduledDate ? (
                  <p>„{subject || '(ohne Betreff)'}“ am <strong>{formatDateTime(scheduledDate)}</strong> an die ausgewählten Listen senden (derzeit {recipients.length} Empfänger)?</p>
                ) : (
                  <p>„{subject || '(ohne Betreff)'}“ jetzt an <strong>{recipients.length} Empfänger</strong> senden? Gesendete E-Mails lassen sich nicht zurückholen.</p>
                )}
                {!subject.trim() && <p className="mt-1 text-destructive">Die E-Mail hat keinen Betreff.</p>}
                {lastCampaign && (
                  <p className="mt-1 text-orange-600 dark:text-orange-400">
                    Diese Mail wurde bereits am {formatDateTime(new Date(lastCampaign.sentAt))} an {lastCampaign.sentOk} Empfänger gesendet.
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setConfirming(false)}>Zurück</Button>
                {sendLater ? (
                  <Button onClick={handleSchedule} className="gap-2"><CalendarClock className="h-4 w-4" />Ja, Versand planen</Button>
                ) : (
                  <Button onClick={() => handleBatchSend()} className="gap-2"><Send className="h-4 w-4" />Ja, jetzt senden</Button>
                )}
              </div>
            </div>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Schließen</Button>
              {sendLater ? (
                <Button onClick={() => setConfirming(true)} disabled={!smtpConfigured || !scheduleValid || recipients.length === 0} className="gap-2">
                  <CalendarClock className="h-4 w-4" />
                  Versand planen
                </Button>
              ) : (
                <Button onClick={() => setConfirming(true)} disabled={!smtpConfigured || recipients.length === 0} className="gap-2">
                  <Send className="h-4 w-4" />
                  An {recipients.length} senden
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
