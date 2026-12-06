import { useCallback, useEffect, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { deleteScheduledMail, getScheduledMails, sendScheduledMailNow, SCHEDULED_MAILS_CHANGED_EVENT, type ScheduledMail } from '@/lib/api'

const STATUS_LABEL: Record<ScheduledMail['status'], string> = {
  pending: 'Geplant',
  sending: 'Wird gesendet',
  sent: 'Gesendet',
  failed: 'Fehlgeschlagen',
  missed: 'Verpasst',
}

const STATUS_VARIANT: Record<ScheduledMail['status'], 'default' | 'secondary' | 'destructive' | 'outline'> = {
  pending: 'outline',
  sending: 'default',
  sent: 'secondary',
  failed: 'destructive',
  missed: 'destructive',
}

/** How many finished newsletters stay in the list next to the open ones. */
const SENT_SHOWN = 3

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** Newsletters scheduled for later, with what became of them. Renders nothing when there are none. */
export function ScheduledMails() {
  const [mails, setMails] = useState<ScheduledMail[]>([])

  const load = useCallback(() => {
    getScheduledMails().then(setMails).catch(() => { /* list stays as it is */ })
  }, [])

  useEffect(() => {
    load()
    window.addEventListener(SCHEDULED_MAILS_CHANGED_EVENT, load)
    return () => window.removeEventListener(SCHEDULED_MAILS_CHANGED_EVENT, load)
  }, [load])

  const changed = () => window.dispatchEvent(new Event(SCHEDULED_MAILS_CHANGED_EVENT))

  const handleSendNow = async (mail: ScheduledMail) => {
    try {
      await sendScheduledMailNow(mail.id)
      toast.info(`Versand von „${mail.subject}“ wird gestartet`)
      changed()
    } catch (e) {
      toast.error(`Fehler: ${e}`)
    }
  }

  const handleDelete = async (mail: ScheduledMail) => {
    try {
      await deleteScheduledMail(mail.id)
      changed()
    } catch (e) {
      toast.error(`Fehler: ${e}`)
    }
  }

  const open = mails.filter((m) => m.status !== 'sent')
  const visible = [...open, ...mails.filter((m) => m.status === 'sent').slice(0, SENT_SHOWN)]
  if (visible.length === 0) return null

  return (
    <div>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-medium">
        <CalendarClock className="h-4 w-4 text-muted-foreground" />
        Geplante Sendungen
      </h2>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-xs">Zeitpunkt</TableHead>
              <TableHead className="text-xs">Betreff</TableHead>
              <TableHead className="text-xs">Listen</TableHead>
              <TableHead className="text-xs">Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((mail) => (
              <TableRow key={mail.id}>
                <TableCell className="whitespace-nowrap text-xs">{formatDateTime(mail.sendAt)}</TableCell>
                <TableCell className="max-w-64 truncate text-sm">{mail.subject || '(ohne Betreff)'}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{mail.listNames.join(', ') || '—'}</TableCell>
                <TableCell>
                  <Badge variant={STATUS_VARIANT[mail.status]} className="text-[10px]">{STATUS_LABEL[mail.status]}</Badge>
                  {mail.error && <span className="ml-2 text-xs text-muted-foreground" title={mail.error}>{mail.error}</span>}
                </TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  {(mail.status === 'pending' || mail.status === 'missed') && (
                    <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => handleSendNow(mail)}>Jetzt senden</Button>
                  )}
                  {mail.status !== 'sending' && (
                    <Button variant="ghost" size="sm" className="h-7 text-xs text-destructive" onClick={() => handleDelete(mail)}>
                      {mail.status === 'pending' ? 'Absagen' : 'Entfernen'}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
