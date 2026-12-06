import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Check, CircleMinus, Copy, Filter, Mail, MailX, MoreHorizontal, Users, X } from 'lucide-react'
import { toast } from 'sonner'
import { BulkActionBar } from '@/components/contacts/bulk-action-bar'
import { ContactForm, emptyForm, type ContactFormState } from '@/components/contacts/contact-form'
import { ContactSheet } from '@/components/contacts/contact-sheet'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DuplicatesDialog } from '@/components/contacts/duplicates-dialog'
import { StatusBanner } from '@/components/status-banner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  createContact,
  deleteContact,
  findDuplicates,
  getContacts,
  getLists,
  markContactSeen,
  openMailCompose,
  type Contact,
  type ContactPayload,
  type ListRecord,
  updateContact,
} from '@/lib/api'
import { formatFullAddress, formatFullName, partnerInfoFromContact } from '@/lib/format'
import { DEFAULT_VERWENDUNGSZWECK, todayGerman } from '@/lib/member-defaults'
import { mandateReferenceKey } from '@/lib/sepa-validate'
import { usePersistedState } from '@/lib/use-persisted-state'

type DeleteIntent = { mode: 'single'; id: string } | { mode: 'batch'; ids: string[] }

type SortField = 'name' | 'ort' | 'plz' | 'mitgliedsnummer' | 'eintrittsdatum' | 'createdAt'
type SortDirection = 'asc' | 'desc'

const SORT_OPTIONS: { value: SortField; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'ort', label: 'Ort' },
  { value: 'plz', label: 'PLZ' },
  { value: 'mitgliedsnummer', label: 'Mitgliedsnr.' },
  { value: 'eintrittsdatum', label: 'Eintrittsdatum' },
  { value: 'createdAt', label: 'Hinzugefügt' },
]

// 'filled' = field must have a value, 'empty' = field must be empty/null
type FieldFilterState = 'off' | 'filled' | 'empty'

type FieldFilterDef = { key: keyof Contact; label: string; group: string }

const FILTERABLE_FIELDS: FieldFilterDef[] = [
  { key: 'anrede', label: 'Anrede', group: 'Person' },
  { key: 'titel', label: 'Titel', group: 'Person' },
  { key: 'vorname', label: 'Vorname', group: 'Person' },
  { key: 'nachname', label: 'Nachname', group: 'Person' },
  { key: 'organisation', label: 'Organisation', group: 'Person' },
  { key: 'strasse', label: 'Straße', group: 'Adresse' },
  { key: 'plz', label: 'PLZ', group: 'Adresse' },
  { key: 'ort', label: 'Ort', group: 'Adresse' },
  { key: 'email', label: 'E-Mail', group: 'Kontakt' },
  { key: 'telefonPrivat', label: 'Tel. privat', group: 'Kontakt' },
  { key: 'telefonGeschaeftlich', label: 'Tel. geschäftl.', group: 'Kontakt' },
  { key: 'telefonMobil', label: 'Tel. mobil', group: 'Kontakt' },
  { key: 'mitgliedsnummer', label: 'Mitgliedsnr.', group: 'Mitgliedschaft' },
  { key: 'mitgliedsstatus', label: 'Status', group: 'Mitgliedschaft' },
  { key: 'eintrittsdatum', label: 'Eintrittsdatum', group: 'Mitgliedschaft' },
  { key: 'gruppe1', label: 'Gruppe', group: 'Mitgliedschaft' },
  { key: 'funktion1', label: 'Funktion', group: 'Mitgliedschaft' },
  { key: 'iban', label: 'IBAN', group: 'Zahlung' },
  { key: 'kontoinhaber', label: 'Kontoinhaber', group: 'Zahlung' },
  { key: 'mandatsreferenz', label: 'Mandatsreferenz', group: 'Zahlung' },
  { key: 'zahlungsart', label: 'Zahlungsart', group: 'Zahlung' },
  { key: 'notizen', label: 'Notizen', group: 'Sonstiges' },
]

const FIELD_FILTER_GROUPS = [...new Set(FILTERABLE_FIELDS.map((f) => f.group))]

/** Max age (ms) for the review dot — 14 days */
const REVIEW_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000

/** True when the contact needs review (import conflict or newsletter opt-out, not yet viewed). */
function needsReview(c: Contact): boolean {
  // seen_at is NULL → explicitly flagged for review
  if (c.seenAt == null) {
    const age = Date.now() - new Date(c.updatedAt).getTime()
    return age < REVIEW_MAX_AGE_MS
  }
  // seen_at < updatedAt → changed since last viewed (e.g. opt-out via IMAP polling)
  if (c.updatedAt > c.seenAt) {
    const age = Date.now() - new Date(c.updatedAt).getTime()
    return age < REVIEW_MAX_AGE_MS
  }
  return false
}

function inferContactType(form: ContactFormState): ContactPayload['contactType'] {
  const hasPerson = form.vorname.trim().length > 0 || form.nachname.trim().length > 0
  const hasOrg = form.organisation.trim().length > 0
  return hasOrg && !hasPerson ? 'institution' : 'person'
}

/** Highest purely numeric member number plus one, keeping leading zeros if the highest one has them. */
function nextMitgliedsnummer(numbers: (string | null | undefined)[]): string {
  let highest = ''
  for (const raw of numbers) {
    const nr = raw?.trim() ?? ''
    if (/^\d+$/.test(nr) && (highest === '' || BigInt(nr) > BigInt(highest))) highest = nr
  }
  if (highest === '') return '1'
  return (BigInt(highest) + 1n).toString().padStart(highest.length, '0')
}

function toPayload(form: ContactFormState): ContactPayload {
  const n = (v: string) => { const t = v.trim(); return t.length > 0 ? t : null }
  return {
    contactType: inferContactType(form),
    mitgliedsnummer: n(form.mitgliedsnummer),
    organisation: n(form.organisation),
    anrede: n(form.anrede),
    titel: n(form.titel),
    vorname: n(form.vorname),
    nachname: n(form.nachname),
    strasse: n(form.strasse),
    plz: n(form.plz),
    ort: n(form.ort),
    email: n(form.email),
    telefonPrivat: n(form.telefonPrivat),
    telefonGeschaeftlich: n(form.telefonGeschaeftlich),
    telefonMobil: n(form.telefonMobil),
    fax: n(form.fax),
    eintrittsdatum: n(form.eintrittsdatum),
    mitgliedsstatus: n(form.mitgliedsstatus),
    gruppe1: n(form.gruppe1),
    funktion1: n(form.funktion1),
    anfangsdatum1: n(form.anfangsdatum1),
    enddatum1: n(form.enddatum1),
    mandatsreferenz: n(form.mandatsreferenz),
    datumSepaMandat: n(form.datumSepaMandat),
    iban: n(form.iban),
    kontoinhaber: n(form.kontoinhaber),
    verwendungszweck: n(form.verwendungszweck),
    zahlungsart: n(form.zahlungsart),
    individuellerBeitrag: n(form.individuellerBeitrag),
    beitragsart1: n(form.beitragsart1),
    ausgeschieden: n(form.ausgeschieden),
    ausscheidedatum: n(form.ausscheidedatum),
    ausscheidegrund: n(form.ausscheidegrund),
    notizen: n(form.notizen),
    listIds: form.listIds,
    partnerId: form.partner?.id ?? null,
  }
}

function fromContact(c: Contact): ContactFormState {
  return {
    mitgliedsnummer: c.mitgliedsnummer ?? '',
    organisation: c.organisation ?? '',
    anrede: c.anrede ?? '',
    titel: c.titel ?? '',
    vorname: c.vorname ?? '',
    nachname: c.nachname ?? '',
    strasse: c.strasse ?? '',
    plz: c.plz ?? '',
    ort: c.ort ?? '',
    email: c.email ?? '',
    telefonPrivat: c.telefonPrivat ?? '',
    telefonGeschaeftlich: c.telefonGeschaeftlich ?? '',
    telefonMobil: c.telefonMobil ?? '',
    fax: c.fax ?? '',
    eintrittsdatum: c.eintrittsdatum ?? '',
    mitgliedsstatus: c.mitgliedsstatus ?? '',
    gruppe1: c.gruppe1 ?? '',
    funktion1: c.funktion1 ?? '',
    mandatsreferenz: c.mandatsreferenz ?? '',
    datumSepaMandat: c.datumSepaMandat ?? '',
    iban: c.iban ?? '',
    kontoinhaber: c.kontoinhaber ?? '',
    zahlungsart: c.zahlungsart ?? '',
    individuellerBeitrag: c.individuellerBeitrag ?? '',
    verwendungszweck: c.verwendungszweck ?? '',
    anfangsdatum1: c.anfangsdatum1 ?? '',
    enddatum1: c.enddatum1 ?? '',
    beitragsart1: c.beitragsart1 ?? '',
    ausgeschieden: c.ausgeschieden ?? '',
    ausscheidedatum: c.ausscheidedatum ?? '',
    ausscheidegrund: c.ausscheidegrund ?? '',
    notizen: c.notizen ?? '',
    listIds: c.listIds,
    partner: c.partner,
  }
}

function SortableHeader({ field, label, current, direction, onToggle }: {
  field: SortField; label: string; current: SortField; direction: SortDirection; onToggle: (f: SortField) => void
}) {
  const active = current === field
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 text-xs font-medium hover:text-foreground transition-colors -ml-1 px-1 py-0.5 rounded"
      onClick={() => onToggle(field)}
    >
      {label}
      {active ? (
        direction === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
      ) : (
        <ArrowUpDown className="h-3 w-3 opacity-30" />
      )}
    </button>
  )
}

export default function KontaktePage() {
  const [contacts, setContacts] = useState<Contact[]>([])
  const [lists, setLists] = useState<ListRecord[]>([])
  const [search, setSearch] = useState('')
  const [listIdFilter, setListIdFilter] = usePersistedState('adressmanager.kontakte.list', '')
  const [plzFrom, setPlzFrom] = useState('')
  const [plzTo, setPlzTo] = useState('')
  const [showReviewOnly, setShowUnseenOnly] = useState(false)
  const [showOptedOutOnly, setShowOptedOutOnly] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [fieldFilters, setFieldFilters] = useState<Record<string, FieldFilterState>>({})
  const [sortField, setSortField] = usePersistedState<SortField>('adressmanager.kontakte.sortField', 'name')
  const [sortDirection, setSortDirection] = usePersistedState<SortDirection>('adressmanager.kontakte.sortDir', 'asc')
  const [selectedBulkIds, setSelectedBulkIds] = useState<string[]>([])

  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [sheetOpen, setSheetOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [sheetForm, setSheetForm] = useState<ContactFormState>(emptyForm)
  // The form as it was loaded, to tell whether leaving it would lose changes.
  const [sheetBaseline, setSheetBaseline] = useState('')
  const loadSheetForm = (form: ContactFormState) => {
    setSheetForm(form)
    setSheetBaseline(JSON.stringify(form))
  }
  // Counts up for each new-contact form, so a form started from another one begins fresh.
  const [newFormNonce, setNewFormNonce] = useState(0)
  const [pendingPartnerId, setPendingPartnerId] = useState<string | null>(null)

  const [deleteIntent, setDeleteIntent] = useState<DeleteIntent | null>(null)

  // Duplicate detection (e.g. after a list was imported twice)
  const [duplicateCount, setDuplicateCount] = useState(0)
  const [duplicatesOpen, setDuplicatesOpen] = useState(false)
  const checkDuplicates = async () => {
    try {
      const groups = await findDuplicates()
      setDuplicateCount(groups.reduce((sum, g) => sum + g.contacts.length - 1, 0))
    } catch {
      setDuplicateCount(0)
    }
  }
  useEffect(() => { void checkDuplicates() }, [])

  // Batch edit state
  const [bulkEditQueue, setBulkEditQueue] = useState<Contact[]>([])
  const [bulkEditIndex, setBulkEditIndex] = useState(0)
  const isBulkEditing = bulkEditQueue.length > 0

  const isCreating = sheetOpen && !editingId && !isBulkEditing

  // Mandate references of all contacts except the one being edited, for the suggestion and the duplicate check.
  const otherMandatsreferenzen = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of contacts) {
      if (c.id !== editingId && c.mandatsreferenz?.trim()) map.set(mandateReferenceKey(c.mandatsreferenz), formatFullName(c))
    }
    return map
  }, [contacts, editingId])
  const otherMitgliedsnummern = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of contacts) {
      if (c.id !== editingId && c.mitgliedsnummer?.trim()) map.set(c.mitgliedsnummer.trim(), formatFullName(c))
    }
    return map
  }, [contacts, editingId])
  const [suggestedMitgliedsnummer, setSuggestedMitgliedsnummer] = useState<string | null>(null)
  /** Form for a new contact: next free member number, today as entry date, the usual payment reference, and the list currently shown. */
  const startNewContact = (alsoTaken: (string | null)[] = []) => {
    const next = nextMitgliedsnummer([...contacts.map((c) => c.mitgliedsnummer), ...alsoTaken])
    setSuggestedMitgliedsnummer(next)
    const listIds = lists.some((l) => l.id === listIdFilter) ? [listIdFilter] : []
    loadSheetForm({ ...emptyForm, mitgliedsnummer: next, eintrittsdatum: todayGerman(), verwendungszweck: DEFAULT_VERWENDUNGSZWECK, listIds })
  }
  const savedMandatsreferenz = useMemo(
    () => (editingId ? contacts.find((c) => c.id === editingId)?.mandatsreferenz ?? null : null),
    [contacts, editingId],
  )

  const refreshData = async (silent = false) => {
    if (!silent) setIsLoading(true)
    setError(null)
    try {
      const [nextContacts, nextLists] = await Promise.all([
        getContacts({ search, listId: listIdFilter, plzFrom: plzFrom || undefined, plzTo: plzTo || undefined }),
        getLists(),
      ])
      setContacts(nextContacts)
      setLists(nextLists)
      const ids = new Set(nextContacts.map((c) => c.id))
      setSelectedBulkIds((prev) => prev.filter((id) => ids.has(id)))
    } catch {
      setError('Daten konnten nicht geladen werden.')
    } finally {
      if (!silent) setIsLoading(false)
    }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void refreshData() }, [search, listIdFilter, plzFrom, plzTo])

  const activeFieldFilters = useMemo(() =>
    Object.entries(fieldFilters).filter(([, v]) => v !== 'off') as Array<[string, 'filled' | 'empty']>,
  [fieldFilters])

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => d === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDirection('asc')
    }
  }

  const filteredContacts = useMemo(() => {
    let result = contacts
    if (showReviewOnly) {
      result = result.filter((c) => needsReview(c))
    }
    if (showOptedOutOnly) {
      result = result.filter((c) => c.newsletterOptOut)
    }
    for (const [key, mode] of activeFieldFilters) {
      result = result.filter((c) => {
        const val = c[key as keyof Contact]
        const hasValue = val != null && val !== ''
        return mode === 'filled' ? hasValue : !hasValue
      })
    }
    // Sort
    const dir = sortDirection === 'asc' ? 1 : -1
    result = [...result].sort((a, b) => {
      let aVal: string | null = null
      let bVal: string | null = null
      switch (sortField) {
        case 'name':
          aVal = (a.nachname ?? a.organisation ?? '').toLowerCase()
          bVal = (b.nachname ?? b.organisation ?? '').toLowerCase()
          break
        case 'ort':
          aVal = (a.ort ?? '').toLowerCase()
          bVal = (b.ort ?? '').toLowerCase()
          break
        case 'plz':
          aVal = a.plz
          bVal = b.plz
          break
        case 'mitgliedsnummer':
          aVal = a.mitgliedsnummer
          bVal = b.mitgliedsnummer
          break
        case 'eintrittsdatum':
          aVal = a.eintrittsdatum
          bVal = b.eintrittsdatum
          break
        case 'createdAt':
          aVal = a.createdAt
          bVal = b.createdAt
          break
      }
      if (aVal == null && bVal == null) return 0
      if (aVal == null) return 1
      if (bVal == null) return -1
      return aVal < bVal ? -dir : aVal > bVal ? dir : 0
    })
    return result
  }, [contacts, showReviewOnly, showOptedOutOnly, activeFieldFilters, sortField, sortDirection])

  const openCreate = () => {
    setEditingId(null)
    setBulkEditQueue([])
    startNewContact()
    setSheetOpen(true)
  }

  const openEdit = (contact: Contact) => {
    setEditingId(contact.id)
    setBulkEditQueue([])
    loadSheetForm(fromContact(contact))
    setSheetOpen(true)
    // Mark as seen so the dot disappears on next refresh
    void markContactSeen(contact.id).then(() => refreshData(true))
  }

  const submitSheet = async () => {
    setIsSaving(true)
    setError(null)
    try {
      const payload = toPayload(sheetForm)
      if (editingId) {
        await updateContact(editingId, payload)
        toast.success('Kontakt aktualisiert.')
      } else {
        await createContact(payload)
        toast.success('Kontakt gespeichert.')
      }
      setSheetOpen(false)
      await refreshData(true)
    } catch (err) {
      const msg = typeof err === 'string' ? err : 'Speichern fehlgeschlagen.'
      setError(msg)
      toast.error(msg)
    } finally {
      setIsSaving(false)
    }
  }

  const submitAndNext = async () => {
    setIsSaving(true)
    setError(null)
    try {
      const payload = toPayload(sheetForm)
      await createContact(payload)
      toast.success('Kontakt gespeichert.')
      // `contacts` is refreshed only after this handler, so count the number just saved as taken.
      startNewContact([payload.mitgliedsnummer ?? null])
      await refreshData(true)
    } catch (err) {
      const msg = typeof err === 'string' ? err : 'Speichern fehlgeschlagen.'
      setError(msg)
      toast.error(msg)
    } finally {
      setIsSaving(false)
    }
  }

  /** Opens the contact linked as partner, which may be outside the current search or list filter. */
  const showPartner = async (partnerId: string) => {
    setPendingPartnerId(null)
    try {
      const partner = contacts.find((c) => c.id === partnerId) ?? (await getContacts({})).find((c) => c.id === partnerId)
      if (!partner) {
        toast.error('Der verknüpfte Kontakt wurde nicht gefunden.')
        return
      }
      setError(null)
      openEdit(partner)
    } catch {
      toast.error('Der verknüpfte Kontakt konnte nicht geladen werden.')
    }
  }
  const openPartner = (partnerId: string) => {
    if (JSON.stringify(sheetForm) !== sheetBaseline) setPendingPartnerId(partnerId)
    else void showPartner(partnerId)
  }

  /** Saves the contact in the sheet and starts a new one linked to it: same address and lists, own member number. */
  const createPartner = async () => {
    setIsSaving(true)
    setError(null)
    try {
      const payload = toPayload(sheetForm)
      const saved = editingId ? await updateContact(editingId, payload) : await createContact(payload)
      toast.success('Kontakt gespeichert. Jetzt die zweite Person erfassen.')
      const isMember = !!saved.mitgliedsnummer?.trim()
      const next = isMember ? nextMitgliedsnummer([...contacts.map((c) => c.mitgliedsnummer), saved.mitgliedsnummer]) : ''
      setEditingId(null)
      setSuggestedMitgliedsnummer(isMember ? next : null)
      setNewFormNonce((n) => n + 1)
      loadSheetForm({
        ...emptyForm,
        strasse: saved.strasse ?? '',
        plz: saved.plz ?? '',
        ort: saved.ort ?? '',
        mitgliedsnummer: next,
        eintrittsdatum: isMember ? todayGerman() : '',
        mitgliedsstatus: saved.mitgliedsstatus ?? '',
        listIds: saved.listIds,
        partner: partnerInfoFromContact(saved),
      })
      await refreshData(true)
    } catch (err) {
      const msg = typeof err === 'string' ? err : 'Speichern fehlgeschlagen.'
      setError(msg)
      toast.error(msg)
    } finally {
      setIsSaving(false)
    }
  }

  // Batch edit helpers
  const sendEmail = async (contacts: Contact[]) => {
    const emails = contacts.map((c) => c.email).filter((e): e is string => !!e && e.trim().length > 0)
    const withoutEmail = contacts.length - emails.length
    if (emails.length === 0) {
      toast.warning('Keine E-Mail-Adressen vorhanden.')
      return
    }
    try {
      await openMailCompose(emails)
      let msg = `E-Mail an ${emails.length} Empfänger wird geöffnet.`
      if (withoutEmail > 0) msg += ` ${withoutEmail} Kontakte ohne E-Mail übersprungen.`
      toast.success(msg)
    } catch (err) {
      toast.error(typeof err === 'string' ? err : 'E-Mail konnte nicht geöffnet werden.')
    }
  }

  const openBulkEdit = () => {
    const queue = filteredContacts.filter((c) => selectedBulkIds.includes(c.id))
    if (queue.length === 0) return
    setBulkEditQueue(queue)
    setBulkEditIndex(0)
    setEditingId(queue[0].id)
    loadSheetForm(fromContact(queue[0]))
    setSheetOpen(true)
  }

  const bulkSaveAndAdvance = async () => {
    setIsSaving(true)
    setError(null)
    try {
      await updateContact(bulkEditQueue[bulkEditIndex].id, toPayload(sheetForm))
      toast.success('Kontakt aktualisiert.')
      await refreshData(true)
      advanceBulkEdit()
    } catch (err) {
      const msg = typeof err === 'string' ? err : 'Speichern fehlgeschlagen.'
      setError(msg)
      toast.error(msg)
    } finally {
      setIsSaving(false)
    }
  }

  const advanceBulkEdit = () => {
    const next = bulkEditIndex + 1
    if (next >= bulkEditQueue.length) {
      exitBulkEdit()
      return
    }
    setBulkEditIndex(next)
    setEditingId(bulkEditQueue[next].id)
    loadSheetForm(fromContact(bulkEditQueue[next]))
  }

  /** Closes the sheet without saving; a save error shown for it no longer applies. */
  const cancelSheet = () => {
    setError(null)
    setSheetOpen(false)
  }

  const exitBulkEdit = () => {
    setBulkEditQueue([])
    setBulkEditIndex(0)
    setSelectedBulkIds([])
    setSheetOpen(false)
  }

  const confirmDelete = async () => {
    if (!deleteIntent) return
    const ids = deleteIntent.mode === 'single' ? [deleteIntent.id] : deleteIntent.ids
    setIsDeleting(true)
    try {
      const results = await Promise.allSettled(ids.map((id) => deleteContact(id)))
      const failed = results.filter((r) => r.status === 'rejected').length
      setDeleteIntent(null)
      setSelectedBulkIds([])
      if (failed > 0) {
        toast.error(`${failed} von ${ids.length} konnten nicht gelöscht werden.`)
      } else {
        toast.success(`${ids.length} Kontakt(e) gelöscht.`)
      }
      await refreshData(true)
    } catch {
      toast.error('Löschung fehlgeschlagen.')
    } finally {
      setIsDeleting(false)
    }
  }

  const allVisibleSelected = filteredContacts.length > 0 && filteredContacts.every((c) => selectedBulkIds.includes(c.id))

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      const merged = new Set([...selectedBulkIds, ...filteredContacts.map((c) => c.id)])
      setSelectedBulkIds([...merged])
    } else {
      const visible = new Set(filteredContacts.map((c) => c.id))
      setSelectedBulkIds((prev) => prev.filter((id) => !visible.has(id)))
    }
  }

  const toggleBulk = (id: string, checked: boolean) => {
    setSelectedBulkIds((prev) =>
      checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id)
    )
  }

  const listMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const l of lists) m.set(l.id, l.name)
    return m
  }, [lists])

  // Sheet title and footer depend on mode
  const isLastBulk = isBulkEditing && bulkEditIndex >= bulkEditQueue.length - 1

  const sheetTitle = isBulkEditing
    ? `Bearbeiten (${bulkEditIndex + 1} von ${bulkEditQueue.length})`
    : isCreating
      ? 'Kontakt hinzufügen'
      : 'Kontakt bearbeiten'

  const sheetFooter = isBulkEditing ? (
    <div className="flex gap-2">
      <Button disabled={isSaving} onClick={() => void bulkSaveAndAdvance()} type="button">
        {isLastBulk ? 'Speichern & Fertig' : 'Speichern & Weiter'}
      </Button>
      {!isLastBulk && (
        <Button onClick={advanceBulkEdit} type="button" variant="outline">
          Überspringen
        </Button>
      )}
      <Button onClick={exitBulkEdit} type="button" variant="outline">
        Abbrechen
      </Button>
    </div>
  ) : (
    <div className="flex gap-2">
      <Button disabled={isSaving} onClick={() => void submitSheet()} type="button">
        Speichern
      </Button>
      {isCreating && (
        <Button disabled={isSaving} onClick={() => void submitAndNext()} type="button" variant="outline">
          Speichern & Nächster
        </Button>
      )}
      <Button onClick={cancelSheet} type="button" variant="outline">
        Abbrechen
      </Button>
    </div>
  )

  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          className="max-w-sm"
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Suche (Name, Ort, PLZ, E-Mail)"
          value={search}
        />
        <Select onValueChange={(v) => setListIdFilter(v === '__all__' ? '' : v)} value={listIdFilter || '__all__'}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">Alle Listen</SelectItem>
            {lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button
          variant={showFilters ? 'secondary' : 'outline'}
          onClick={() => setShowFilters((v) => !v)}
          type="button"
        >
          <Filter className="mr-1.5 h-3.5 w-3.5" />
          Filter
          {activeFieldFilters.length > 0 && (
            <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none text-primary-foreground">
              {activeFieldFilters.length}
            </span>
          )}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" type="button">
              <ArrowUpDown className="mr-1.5 h-3.5 w-3.5" />
              {SORT_OPTIONS.find((o) => o.value === sortField)?.label}
              {sortDirection === 'asc' ? <ArrowUp className="ml-1 h-3 w-3" /> : <ArrowDown className="ml-1 h-3 w-3" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {SORT_OPTIONS.map((opt) => (
              <DropdownMenuItem
                key={opt.value}
                onClick={() => toggleSort(opt.value)}
              >
                <span className="flex-1">{opt.label}</span>
                {sortField === opt.value && (
                  sortDirection === 'asc' ? <ArrowUp className="ml-2 h-3 w-3" /> : <ArrowDown className="ml-2 h-3 w-3" />
                )}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" onClick={() => sendEmail(filteredContacts)} type="button">
            <Mail className="mr-1.5 h-3.5 w-3.5" />
            E-Mail
          </Button>
          <Button onClick={openCreate} type="button">+ Kontakt</Button>
        </div>
      </div>

      {showFilters && (
        <div className="grid gap-3 rounded-lg border border-border/50 bg-muted/20 p-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground">PLZ</span>
              <Input className="w-20 h-8 text-xs" placeholder="Von" value={plzFrom} onChange={(e) => setPlzFrom(e.target.value)} />
              <span className="text-xs text-muted-foreground">–</span>
              <Input className="w-20 h-8 text-xs" placeholder="Bis" value={plzTo} onChange={(e) => setPlzTo(e.target.value)} />
            </div>
            <Button
              variant={showReviewOnly ? 'default' : 'outline'}
              size="sm"
              className="h-8 text-xs"
              onClick={() => setShowUnseenOnly((v) => !v)}
              type="button"
            >
              <span className="mr-1.5 h-2 w-2 rounded-full bg-primary inline-block" />
              Zu prüfen
            </Button>
            <Button
              variant={showOptedOutOnly ? 'default' : 'outline'}
              size="sm"
              className="h-8 text-xs"
              onClick={() => setShowOptedOutOnly((v) => !v)}
              type="button"
            >
              <MailX className="mr-1 h-3 w-3" />
              Newsletter abgemeldet
            </Button>
            {activeFieldFilters.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs text-muted-foreground"
                onClick={() => setFieldFilters({})}
                type="button"
              >
                <X className="mr-1 h-3 w-3" />
                Filter zurücksetzen
              </Button>
            )}
          </div>

          <div className="grid gap-2">
            {FIELD_FILTER_GROUPS.map((group) => (
              <div key={group} className="flex items-start gap-2">
                <span className="w-24 shrink-0 pt-1 text-right text-[11px] font-medium text-muted-foreground">{group}</span>
                <div className="flex flex-wrap gap-1">
                  {FILTERABLE_FIELDS.filter((f) => f.group === group).map((f) => {
                    const state = fieldFilters[f.key] ?? 'off'
                    const cycle = () => {
                      const next: FieldFilterState = state === 'off' ? 'filled' : state === 'filled' ? 'empty' : 'off'
                      setFieldFilters((prev) => ({ ...prev, [f.key]: next }))
                    }
                    return (
                      <button
                        key={f.key}
                        type="button"
                        onClick={cycle}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors ${
                          state === 'filled'
                            ? 'border-primary/40 bg-primary/10 text-primary'
                            : state === 'empty'
                              ? 'border-destructive/40 bg-destructive/10 text-destructive'
                              : 'border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
                        }`}
                      >
                        {state === 'filled' && <Check className="h-3 w-3" />}
                        {state === 'empty' && <CircleMinus className="h-3 w-3" />}
                        {f.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && <StatusBanner message={error} variant="error" />}

      {duplicateCount > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm" role="status">
          <Copy className="h-4 w-4 shrink-0 text-amber-600" />
          <p className="flex-1">
            {duplicateCount === 1
              ? '1 Kontakt ist doppelt vorhanden.'
              : `${duplicateCount} Kontakte sind doppelt vorhanden.`}
            {' '}Das passiert z. B., wenn eine Liste zweimal importiert wurde.
          </p>
          <Button size="sm" onClick={() => setDuplicatesOpen(true)} type="button">
            Jetzt bereinigen
          </Button>
        </div>
      )}

      <DuplicatesDialog
        open={duplicatesOpen}
        onOpenChange={setDuplicatesOpen}
        onMerged={() => { void refreshData(true); void checkDuplicates() }}
      />

      <div className="overflow-hidden rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Alle auswählen"
                  checked={allVisibleSelected}
                  onCheckedChange={(c) => toggleSelectAll(c === true)}
                />
              </TableHead>
              <TableHead>
                <SortableHeader field="name" label="Name" current={sortField} direction={sortDirection} onToggle={toggleSort} />
              </TableHead>
              <TableHead>
                <SortableHeader field="ort" label="Adresse" current={sortField} direction={sortDirection} onToggle={toggleSort} />
              </TableHead>
              <TableHead>Listen</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow><TableCell className="py-6 text-muted-foreground" colSpan={5}>Lädt...</TableCell></TableRow>
            ) : filteredContacts.length === 0 ? (
              <TableRow><TableCell className="py-6 text-muted-foreground" colSpan={5}>Keine Kontakte gefunden.</TableCell></TableRow>
            ) : filteredContacts.map((c) => (
              <TableRow key={c.id} className="group cursor-pointer" onClick={() => openEdit(c)}>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    checked={selectedBulkIds.includes(c.id)}
                    onCheckedChange={(checked) => toggleBulk(c.id, checked === true)}
                  />
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2 font-medium">
                    {c.newsletterOptOut && needsReview(c) ? (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-destructive" title="Newsletter abgemeldet" />
                    ) : needsReview(c) ? (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-primary" title="Neue Änderung" />
                    ) : null}
                    {formatFullName({ anrede: c.anrede, titel: c.titel, vorname: c.vorname, nachname: c.nachname, organisation: c.organisation }) || '(ohne Namen)'}
                  </div>
                  {c.organisation && c.vorname && (
                    <div className="text-xs text-muted-foreground">{c.organisation}</div>
                  )}
                  {c.partner && (
                    <div className="flex items-center gap-1 text-xs text-muted-foreground" title="Paarmitgliedschaft">
                      <Users className="h-3 w-3 shrink-0" />
                      mit {c.partner.name || '(ohne Namen)'}
                    </div>
                  )}
                </TableCell>
                <TableCell className="whitespace-pre-wrap text-sm text-foreground/85">
                  {formatFullAddress(c)}
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {c.listIds.map((lid) => (
                      <span className="rounded-md bg-secondary px-1.5 py-0.5 text-xs text-secondary-foreground" key={lid}>
                        {listMap.get(lid) ?? lid}
                      </span>
                    ))}
                  </div>
                </TableCell>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="grid h-8 w-8 place-content-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100" type="button">
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => openEdit(c)}>Bearbeiten</DropdownMenuItem>
                      <DropdownMenuItem className="text-destructive" onClick={() => setDeleteIntent({ mode: 'single', id: c.id })}>
                        Löschen
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <BulkActionBar
        count={selectedBulkIds.length}
        onDelete={() => setDeleteIntent({ mode: 'batch', ids: [...selectedBulkIds] })}
        onEdit={openBulkEdit}
        onEmail={() => sendEmail(filteredContacts.filter((c) => selectedBulkIds.includes(c.id)))}
        onMarkSeen={async () => {
          await Promise.all(selectedBulkIds.map((id) => markContactSeen(id)))
          toast.success(`${selectedBulkIds.length} Kontakte als gesehen markiert.`)
          setSelectedBulkIds([])
          await refreshData(true)
        }}
        onCancel={() => setSelectedBulkIds([])}
      />

      <ContactSheet
        open={sheetOpen}
        onOpenChange={(open) => {
          if (!open && isBulkEditing) {
            exitBulkEdit()
          } else {
            if (!open) setError(null)
            setSheetOpen(open)
          }
        }}
        title={sheetTitle}
        footer={sheetFooter}
      >
        <ContactForm
          key={editingId ?? `new-${newFormNonce}`}
          form={sheetForm}
          lists={lists}
          onChange={setSheetForm}
          contactId={editingId}
          savedMandatsreferenz={savedMandatsreferenz}
          suggestedMitgliedsnummer={isCreating ? suggestedMitgliedsnummer : null}
          otherMitgliedsnummern={otherMitgliedsnummern}
          otherMandatsreferenzen={otherMandatsreferenzen}
          onOpenPartner={isBulkEditing ? undefined : openPartner}
          onCreatePartner={isBulkEditing || isSaving ? undefined : () => void createPartner()}
        />
      </ContactSheet>

      <ConfirmDialog
        open={pendingPartnerId !== null}
        onOpenChange={(open) => { if (!open) setPendingPartnerId(null) }}
        title="Änderungen verwerfen?"
        description="Dieser Kontakt hat ungespeicherte Änderungen. Beim Wechsel zum verknüpften Kontakt gehen sie verloren."
        confirmLabel="Verwerfen und wechseln"
        onConfirm={() => { if (pendingPartnerId) void showPartner(pendingPartnerId) }}
      />

      <ConfirmDialog
        open={Boolean(deleteIntent)}
        onOpenChange={(open) => { if (!open) setDeleteIntent(null) }}
        title="Löschung bestätigen"
        description={
          deleteIntent?.mode === 'single'
            ? 'Diesen Kontakt wirklich löschen?'
            : `${deleteIntent?.ids.length ?? 0} Kontakte wirklich löschen?`
        }
        confirmLabel={isDeleting ? 'Löscht...' : 'Ja, löschen'}
        destructive
        busy={isDeleting}
        onConfirm={() => void confirmDelete()}
      />
    </section>
  )
}
