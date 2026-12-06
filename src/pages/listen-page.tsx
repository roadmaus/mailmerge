import { useEffect, useState } from 'react'
import { MoreHorizontal, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { InlineEditable } from '@/components/inline-editable'
import { StatusBanner } from '@/components/status-banner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { usePersistedState } from '@/lib/use-persisted-state'
import { cn } from '@/lib/utils'
import {
  createList,
  deleteContact,
  deleteList,
  getListContacts,
  getLists,
  removeContactFromList,
  renameList,
  type ContactListItem,
  type ListRecord,
} from '@/lib/api'

type DeleteTarget =
  | { kind: 'list'; id: string; name: string }
  | { kind: 'removeMember'; listId: string; contactId: string; name: string }
  | { kind: 'deleteContact'; contactId: string; name: string }

export default function ListenPage() {
  const [lists, setLists] = useState<ListRecord[]>([])
  const [selectedListId, setSelectedListId] = usePersistedState<string | null>('adressmanager.listen.selected', null)
  const [members, setMembers] = useState<ContactListItem[]>([])
  const [newName, setNewName] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)

  const selectedList = lists.find((l) => l.id === selectedListId) ?? null

  const loadLists = async () => {
    setIsLoading(true)
    setError(null)
    try {
      const next = await getLists()
      setLists(next)
      if (!selectedListId && next.length > 0) setSelectedListId(next[0].id)
      if (selectedListId && !next.some((l) => l.id === selectedListId)) setSelectedListId(next[0]?.id ?? null)
    } catch { setError('Listen konnten nicht geladen werden.') }
    finally { setIsLoading(false) }
  }

  const loadMembers = async (listId: string) => {
    try { setMembers(await getListContacts(listId)) }
    catch { setError('Kontakte konnten nicht geladen werden.') }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void loadLists() }, [])

  useEffect(() => {
    if (!selectedListId) { setMembers([]); return }
    void loadMembers(selectedListId)
  }, [selectedListId])

  const onCreate = async () => {
    if (!newName.trim()) return
    try {
      const created = await createList(newName)
      setNewName('')
      setSelectedListId(created.id)
      await loadLists()
      toast.success('Liste erstellt.')
    } catch (err) {
      toast.error(typeof err === 'string' ? err : 'Liste konnte nicht erstellt werden.')
    }
  }

  const onRename = async (name: string) => {
    if (!selectedList) return
    try {
      await renameList(selectedList.id, name)
      await loadLists()
      toast.success('Liste umbenannt.')
    } catch (err) {
      toast.error(typeof err === 'string' ? err : 'Umbenennen fehlgeschlagen.')
    }
  }

  const executeDelete = async () => {
    if (!deleteTarget) return
    try {
      if (deleteTarget.kind === 'list') {
        await deleteList(deleteTarget.id)
        await loadLists()
        toast.success('Liste gelöscht.')
      } else if (deleteTarget.kind === 'removeMember') {
        await removeContactFromList(deleteTarget.listId, deleteTarget.contactId)
        await Promise.all([loadLists(), loadMembers(deleteTarget.listId)])
        toast.success('Kontakt aus Liste entfernt.')
      } else {
        await deleteContact(deleteTarget.contactId)
        if (selectedListId) await Promise.all([loadLists(), loadMembers(selectedListId)])
        toast.success('Kontakt gelöscht.')
      }
    } catch (err) {
      toast.error(typeof err === 'string' ? err : 'Aktion fehlgeschlagen.')
    }
    setDeleteTarget(null)
  }

  return (
    <section className="grid gap-4">
      {error && <StatusBanner message={error} variant="error" />}

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        {/* Left panel — lists */}
        <div className="grid content-start gap-1">
          {isLoading ? (
            <p className="py-4 text-sm text-muted-foreground">Lädt...</p>
          ) : (
            lists.map((list) => (
              <button
                className={cn(
                  'flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-accent/40',
                  selectedListId === list.id && 'bg-accent/50 font-medium',
                )}
                key={list.id}
                onClick={() => setSelectedListId(list.id)}
                type="button"
              >
                <span className="truncate">{list.name}</span>
                <span className="ml-2 shrink-0 text-xs text-muted-foreground">{list.memberCount}</span>
              </button>
            ))
          )}

          {/* Inline new list input */}
          <div className="mt-2 flex items-center gap-1">
            <Input
              className="h-9 text-sm"
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void onCreate() }}
              placeholder="Neue Liste..."
              value={newName}
            />
            <Button className="h-9 w-9 shrink-0 p-0" onClick={() => void onCreate()} size="icon" type="button" variant="ghost">
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Right panel — selected list */}
        <div className="min-w-0">
          {!selectedList ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Liste auswählen</p>
          ) : (
            <div className="grid gap-4">
              <div className="flex items-center justify-between gap-3">
                <InlineEditable
                  className="text-lg font-semibold tracking-tight"
                  onSave={onRename}
                  value={selectedList.name}
                />
                <span className="text-sm text-muted-foreground">{members.length} Kontakte</span>
              </div>

              <div className="overflow-hidden rounded-lg border border-border/70">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Kontakt</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {members.length === 0 ? (
                      <TableRow>
                        <TableCell className="py-6 text-muted-foreground" colSpan={2}>Keine Kontakte in dieser Liste.</TableCell>
                      </TableRow>
                    ) : members.map((m) => (
                      <TableRow key={m.id} className="group">
                        <TableCell>{m.name}</TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button className="grid h-8 w-8 place-content-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100" type="button">
                                <MoreHorizontal className="h-4 w-4" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setDeleteTarget({ kind: 'removeMember', listId: selectedList.id, contactId: m.id, name: m.name })}>
                                Aus Liste entfernen
                              </DropdownMenuItem>
                              <DropdownMenuItem className="text-destructive" onClick={() => setDeleteTarget({ kind: 'deleteContact', contactId: m.id, name: m.name })}>
                                Kontakt löschen
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <button
                className="justify-self-start text-sm text-muted-foreground underline-offset-4 hover:underline"
                onClick={() => setDeleteTarget({ kind: 'list', id: selectedList.id, name: selectedList.name })}
                type="button"
              >
                Liste löschen
              </button>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}
        title={
          deleteTarget?.kind === 'list' ? 'Liste löschen' :
          deleteTarget?.kind === 'removeMember' ? 'Aus Liste entfernen' :
          'Kontakt löschen'
        }
        description={
          deleteTarget?.kind === 'list'
            ? `Liste "${deleteTarget.name}" wirklich löschen?`
            : deleteTarget?.kind === 'removeMember'
            ? `"${deleteTarget.name}" aus dieser Liste entfernen?`
            : `"${deleteTarget?.name}" vollständig löschen? Der Kontakt wird aus allen Listen entfernt.`
        }
        confirmLabel={deleteTarget?.kind === 'removeMember' ? 'Entfernen' : 'Löschen'}
        destructive
        onConfirm={() => void executeDelete()}
      />
    </section>
  )
}
