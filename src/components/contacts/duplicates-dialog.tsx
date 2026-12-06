import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Circle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { findDuplicates, mergeDuplicates, type DuplicateGroup, type MergeDuplicatesSummary } from '@/lib/api'
import { formatFullName } from '@/lib/format'
import { cn } from '@/lib/utils'

type DuplicatesDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onMerged?: (summary: MergeDuplicatesSummary) => void
}

function formatDate(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function groupKey(group: DuplicateGroup) {
  return group.suggestedKeepId
}

export function DuplicatesDialog({ open, onOpenChange, onMerged }: DuplicatesDialogProps) {
  const [groups, setGroups] = useState<DuplicateGroup[] | null>(null)
  const [keepIds, setKeepIds] = useState<Record<string, string>>({})
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [isLoading, setIsLoading] = useState(false)
  const [isMerging, setIsMerging] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setIsLoading(true)
    setError(null)
    setGroups(null)
    findDuplicates()
      .then((result) => {
        if (cancelled) return
        setGroups(result)
        setKeepIds(Object.fromEntries(result.map((g) => [groupKey(g), g.suggestedKeepId])))
        setExcluded(new Set())
      })
      .catch((err) => {
        if (!cancelled) setError(typeof err === 'string' ? err : 'Duplikate konnten nicht gesucht werden.')
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => { cancelled = true }
  }, [open])

  const selectedGroups = useMemo(
    () => (groups ?? []).filter((g) => !excluded.has(groupKey(g))),
    [groups, excluded],
  )
  const removeCount = selectedGroups.reduce((sum, g) => sum + g.contacts.length - 1, 0)
  const totalExtra = (groups ?? []).reduce((sum, g) => sum + g.contacts.length - 1, 0)

  const toggleGroup = (key: string, include: boolean) => {
    setExcluded((prev) => {
      const next = new Set(prev)
      if (include) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const onMerge = async () => {
    if (selectedGroups.length === 0) return
    setIsMerging(true)
    setError(null)
    try {
      const summary = await mergeDuplicates(
        selectedGroups.map((g) => {
          const keepId = keepIds[groupKey(g)] ?? g.suggestedKeepId
          return { keepId, mergeIds: g.contacts.map((c) => c.id).filter((id) => id !== keepId) }
        }),
      )
      toast.success(`${summary.removedContacts} doppelte Kontakte zusammengeführt.`, {
        description: 'Eine Sicherung der Daten von vorher wurde angelegt.',
      })
      onMerged?.(summary)
      onOpenChange(false)
    } catch (err) {
      const msg = typeof err === 'string' ? err : 'Zusammenführen fehlgeschlagen.'
      setError(msg)
      toast.error(msg)
    } finally {
      setIsMerging(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!isMerging) onOpenChange(o) }}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Doppelte Kontakte bereinigen</DialogTitle>
          <DialogDescription>
            {isLoading && 'Suche nach doppelten Kontakten…'}
            {!isLoading && groups && groups.length === 0 && 'Keine doppelten Kontakte gefunden. Alles in Ordnung.'}
            {!isLoading && groups && groups.length > 0 && (
              <>
                {groups.length} {groups.length === 1 ? 'Kontakt ist' : 'Kontakte sind'} mehrfach vorhanden
                ({totalExtra} {totalExtra === 1 ? 'Eintrag ist' : 'Einträge sind'} zu viel).
                Pro Gruppe bleibt der markierte Kontakt erhalten. Leere Felder werden aus den Duplikaten ergänzt,
                Listen, Notizen und Abmeldungen vom Newsletter bleiben erhalten.
                Vorher wird automatisch eine Sicherung angelegt.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {isLoading && (
          <div className="flex items-center justify-center py-10 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        {!isLoading && groups && groups.length > 0 && (
          <div className="grid gap-3 overflow-y-auto pr-1 -mr-1 min-h-0">
            {groups.map((group) => {
              const key = groupKey(group)
              const included = !excluded.has(key)
              const keepId = keepIds[key] ?? group.suggestedKeepId
              return (
                <div
                  key={key}
                  className={cn('rounded-md border border-border/70 bg-background p-3 grid gap-2', !included && 'opacity-50')}
                >
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={included} onCheckedChange={(c) => toggleGroup(key, c === true)} />
                    <span className="font-medium">{formatFullName(group.contacts[0]) || '(ohne Namen)'}</span>
                    <span className="text-xs text-muted-foreground">
                      {group.contacts.length}× · gleich: {group.reasons.join(', ')}
                    </span>
                  </label>
                  <div className="grid gap-1">
                    {group.contacts.map((c) => {
                      const isKeep = c.id === keepId
                      const address = [c.strasse, [c.plz, c.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ')
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={!included}
                          onClick={() => setKeepIds((prev) => ({ ...prev, [key]: c.id }))}
                          className={cn(
                            'flex items-start gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors',
                            isKeep ? 'bg-primary/10' : 'hover:bg-muted',
                          )}
                        >
                          {isKeep
                            ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                            : <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                          <span className="grid gap-0.5 min-w-0">
                            <span className={cn(isKeep && 'font-medium')}>
                              {formatFullName(c) || '(ohne Namen)'}
                              {c.mitgliedsnummer && <span className="ml-1.5 text-muted-foreground">#{c.mitgliedsnummer}</span>}
                              <span className="ml-1.5 text-muted-foreground">
                                {isKeep ? '· bleibt erhalten' : '· wird zusammengeführt'}
                              </span>
                            </span>
                            <span className="text-muted-foreground truncate">
                              {[address, c.email].filter(Boolean).join(' · ') || 'keine Adresse'}
                              {' · '}angelegt {formatDate(c.createdAt)}
                            </span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isMerging}>
            {groups && groups.length === 0 ? 'Schließen' : 'Abbrechen'}
          </Button>
          {groups && groups.length > 0 && (
            <Button onClick={() => void onMerge()} disabled={isMerging || selectedGroups.length === 0}>
              {isMerging
                ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />Wird zusammengeführt…</>
                : `${removeCount} ${removeCount === 1 ? 'Duplikat' : 'Duplikate'} zusammenführen`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
