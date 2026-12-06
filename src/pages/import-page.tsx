import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronsUpDown, ChevronDown, ChevronRight, FileSpreadsheet, PartyPopper, Plus, Scissors, Upload, Users, X, ArrowRight, CircleDot, CircleCheck, Circle } from 'lucide-react'
import { toast } from 'sonner'
import { SectionReveal } from '@/components/section-reveal'
import { StatusBanner } from '@/components/status-banner'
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
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  getLists,
  previewCsv,
  importCsv,
  detectImportConflicts,
  splitColumnPreview,
  type CsvImportSummary,
  type CsvPreviewResponse,
  type DetectConflictsResponse,
  type ListRecord,
  type SplitColumnPreviewResponse,
} from '@/lib/api'
import { formatFullAddress, formatFullName } from '@/lib/format'
import { uiDe } from '@/lib/i18n_de'

/** The target fields we support mapping to */
const ESSENTIAL_GROUPS = new Set(['name', 'address', 'contact'])

const TARGET_FIELDS: Array<{ key: string; label: string; group: 'name' | 'address' | 'contact' | 'mitglied' | 'zahlung' | 'other' }> = [
  { key: 'organisation', label: 'Organisation', group: 'name' },
  { key: 'anrede', label: 'Anrede', group: 'name' },
  { key: 'titel', label: 'Titel', group: 'name' },
  { key: 'vorname', label: 'Vorname', group: 'name' },
  { key: 'nachname', label: 'Nachname', group: 'name' },
  { key: 'strasse', label: 'Straße', group: 'address' },
  { key: 'plz', label: 'PLZ', group: 'address' },
  { key: 'ort', label: 'Ort', group: 'address' },
  { key: 'email', label: 'E-Mail', group: 'contact' },
  { key: 'telefon_privat', label: 'Telefon privat', group: 'contact' },
  { key: 'telefon_geschaeftlich', label: 'Telefon geschäftlich', group: 'contact' },
  { key: 'telefon_mobil', label: 'Telefon mobil', group: 'contact' },
  { key: 'fax', label: 'Fax', group: 'contact' },
  { key: 'mitgliedsnummer', label: 'Mitgliedsnr.', group: 'mitglied' },
  { key: 'eintrittsdatum', label: 'Eintrittsdatum', group: 'mitglied' },
  { key: 'gruppe_1', label: 'Gruppe', group: 'mitglied' },
  { key: 'funktion_1', label: 'Funktion', group: 'mitglied' },
  { key: 'anfangsdatum_1', label: 'Anfangsdatum', group: 'mitglied' },
  { key: 'enddatum_1', label: 'Enddatum', group: 'mitglied' },
  { key: 'mandatsreferenz', label: 'Mandatsreferenz', group: 'zahlung' },
  { key: 'datum_sepa_mandat', label: 'Datum SEPA Mandat', group: 'zahlung' },
  { key: 'iban', label: 'IBAN', group: 'zahlung' },
  { key: 'kontoinhaber', label: 'Kontoinhaber', group: 'zahlung' },
  { key: 'verwendungszweck', label: 'Verwendungszweck', group: 'zahlung' },
  { key: 'zahlungsart', label: 'Zahlungsart', group: 'zahlung' },
  { key: 'individueller_beitrag', label: 'Individueller Beitrag', group: 'zahlung' },
  { key: 'beitragsart_1', label: 'Beitragsart', group: 'zahlung' },
  { key: 'ausgeschieden', label: 'Ausgeschieden', group: 'other' },
  { key: 'ausscheidedatum', label: 'Ausscheidedatum', group: 'other' },
  { key: 'ausscheidegrund', label: 'Ausscheidegrund', group: 'other' },
  { key: 'notizen', label: 'Notizen', group: 'other' },
]

const GROUP_LABELS: Record<string, string> = {
  name: 'Name',
  address: 'Adresse',
  contact: 'Kontakt',
  mitglied: 'Mitgliedschaft',
  zahlung: 'Zahlung',
  other: 'Sonstiges',
}

const SPLIT_STRATEGIES = [
  { key: 'first_space_split', label: uiDe.import.firstSpaceSplit },
  { key: 'space_split', label: uiDe.import.spaceSplit },
  { key: 'comma_split', label: uiDe.import.commaSplit },
  { key: 'name_split', label: uiDe.import.nameSplit },
]

// Encoding for split-derived virtual columns in the mapping
const SPLIT_PREFIX = 'split::'
function encodeSplitRef(sourceCol: string, partName: string) {
  return `${SPLIT_PREFIX}${sourceCol}::${partName}`
}
function decodeSplitRef(value: string): { sourceCol: string; partName: string } | null {
  if (!value.startsWith(SPLIT_PREFIX)) return null
  const rest = value.slice(SPLIT_PREFIX.length)
  const sep = rest.indexOf('::')
  if (sep === -1) return null
  return { sourceCol: rest.slice(0, sep), partName: rest.slice(sep + 2) }
}

const PART_LABELS: Record<string, string> = {
  titel: 'Titel',
  vorname: 'Vorname',
  nachname: 'Nachname',
  part1: 'Teil 1',
  part2: 'Teil 2',
}

type ActiveSplit = {
  strategy: string
  preview: SplitColumnPreviewResponse
}

/** Column picker that shows real columns + virtual split parts */
function ColumnPicker({
  columns,
  columnSamples,
  activeSplits,
  value,
  usedValues,
  onChange,
}: {
  columns: string[]
  columnSamples: Record<string, string[]>
  activeSplits: Record<string, ActiveSplit>
  value: string
  usedValues: Set<string>
  onChange: (val: string) => void
}) {
  const [open, setOpen] = useState(false)

  const availableColumns = columns.filter((col) =>
    !/^Spalte \d+$/.test(col) && (columnSamples[col]?.length ?? 0) > 0
  )

  const displayLabel = useMemo(() => {
    if (!value) return '—'
    const split = decodeSplitRef(value)
    if (split) return `${split.sourceCol} → ${PART_LABELS[split.partName] ?? split.partName}`
    return value
  }, [value])

  const splitEntries = useMemo(() => {
    const entries: Array<{ sourceCol: string; partName: string; encoded: string; label: string }> = []
    for (const [col, split] of Object.entries(activeSplits)) {
      for (const part of split.preview.parts) {
        const encoded = encodeSplitRef(col, part)
        entries.push({ sourceCol: col, partName: part, encoded, label: `${col} → ${PART_LABELS[part] ?? part}` })
      }
    }
    return entries
  }, [activeSplits])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn(
            'h-8 w-full justify-between text-xs font-normal',
            value && decodeSplitRef(value) && 'border-primary/40 bg-primary/5',
            !value && 'text-muted-foreground',
          )}
        >
          <span className="truncate">{displayLabel}</span>
          <ChevronsUpDown className="ml-1 h-3 w-3 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder="Spalte suchen…" className="h-8 text-xs" />
          <CommandList>
            <CommandEmpty>Keine Spalte gefunden.</CommandEmpty>
            <CommandGroup heading="Spalten">
              <CommandItem
                value="__none__"
                onSelect={() => { onChange(''); setOpen(false) }}
                className="text-xs text-muted-foreground"
              >
                <Check className={cn('mr-2 h-3 w-3', value ? 'opacity-0' : 'opacity-100')} />
                Nicht zuordnen
              </CommandItem>
              {availableColumns.map((col) => {
                if (activeSplits[col]) return null
                const inUse = usedValues.has(col) && col !== value
                const samples = columnSamples[col] ?? []
                return (
                  <CommandItem
                    key={col}
                    value={col}
                    onSelect={() => { onChange(col); setOpen(false) }}
                    disabled={inUse}
                    className={cn('text-xs', inUse && 'opacity-30')}
                  >
                    <Check className={cn('mr-2 h-3 w-3 shrink-0', value === col ? 'opacity-100' : 'opacity-0')} />
                    <div className="grid min-w-0 gap-0">
                      <span className="truncate font-medium">{col}</span>
                      {samples.length > 0 && (
                        <span className="truncate text-muted-foreground">
                          {samples.join(', ')}
                        </span>
                      )}
                    </div>
                  </CommandItem>
                )
              })}
            </CommandGroup>
            {splitEntries.length > 0 && (
              <CommandGroup heading="Aufgeteilte Spalten">
                {splitEntries.map(({ encoded, label, sourceCol, partName }) => {
                  const inUse = usedValues.has(encoded) && encoded !== value
                  const splitData = activeSplits[sourceCol]
                  const sampleVals = splitData?.preview.rows
                    .map((r) => r[partName])
                    .filter(Boolean)
                    .slice(0, 2) ?? []
                  return (
                    <CommandItem
                      key={encoded}
                      value={label}
                      onSelect={() => { onChange(encoded); setOpen(false) }}
                      disabled={inUse}
                      className={cn('text-xs', inUse && 'opacity-30')}
                    >
                      <Check className={cn('mr-2 h-3 w-3 shrink-0', value === encoded ? 'opacity-100' : 'opacity-0')} />
                      <div className="grid min-w-0 gap-0">
                        <span className="truncate font-medium">
                          <Scissors className="mr-1 inline h-3 w-3 text-primary" />
                          {label}
                        </span>
                        {sampleVals.length > 0 && (
                          <span className="truncate text-muted-foreground">
                            {sampleVals.join(', ')}
                          </span>
                        )}
                      </div>
                    </CommandItem>
                  )
                })}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** Step indicator dot */
function StepDot({ state }: { state: 'done' | 'active' | 'pending' }) {
  if (state === 'done') return <CircleCheck className="h-5 w-5 text-primary" />
  if (state === 'active') return <CircleDot className="h-5 w-5 text-primary" />
  return <Circle className="h-5 w-5 text-muted-foreground/40" />
}

export default function ImportPage() {
  const [lists, setLists] = useState<ListRecord[]>([])
  const [targetListIds, setTargetListIds] = useState<string[]>([])
  const [showListDialog, setShowListDialog] = useState(false)
  const [csvText, setCsvText] = useState('')
  const [preview, setPreview] = useState<CsvPreviewResponse | null>(null)
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [summary, setSummary] = useState<CsvImportSummary | null>(null)
  const [isPreviewing, setIsPreviewing] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)
  const [fileName, setFileName] = useState('')
  const [showAllFields, setShowAllFields] = useState(true)
  const [activeSplits, setActiveSplits] = useState<Record<string, ActiveSplit>>({})
  const [splitConfigColumn, setSplitConfigColumn] = useState<string | null>(null)
  const [splitConfigStrategy, setSplitConfigStrategy] = useState('first_space_split')
  const [splitPreviewData, setSplitPreviewData] = useState<SplitColumnPreviewResponse | null>(null)
  const [showSplitTools, setShowSplitTools] = useState(false)
  const [inputMode, setInputMode] = useState<'file' | 'paste'>('paste')
  const [conflictData, setConflictData] = useState<DetectConflictsResponse | null>(null)
  const [importForecast, setImportForecast] = useState<DetectConflictsResponse | null>(null)
  const [conflictResolutions, setConflictResolutions] = useState<Record<string, Set<string>>>({})
  const [isDetecting, setIsDetecting] = useState(false)

  const navigate = useNavigate()
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const hasMappedFields = Object.values(mapping).some((v) => v?.trim().length > 0)
  const canImport = Boolean(preview && hasMappedFields)

  const ensureLists = useCallback(async () => {
    if (lists.length > 0) return
    try {
      const loaded = await getLists()
      setLists(loaded)
    } catch { setError('Listen konnten nicht geladen werden.') }
  }, [lists.length])

  const runPreview = useCallback(async () => {
    setIsPreviewing(true)
    setError(null)
    setSummary(null)
    setActiveSplits({})
    setSplitConfigColumn(null)
    try {
      const next = await previewCsv(csvText)
      setPreview(next)
      setMapping({ ...next.mapping })
      setShowAllFields(next.formatRecognized)
      await ensureLists()
    } catch (err) {
      setError(typeof err === 'string' ? err : 'Vorschau fehlgeschlagen.')
      setPreview(null)
    } finally {
      setIsPreviewing(false)
    }
  }, [csvText, ensureLists])

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (!csvText.trim()) { setPreview(null); setMapping({}); return }
    debounceRef.current = setTimeout(() => { void runPreview() }, 500)
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [csvText])

  useEffect(() => {
    if (!splitConfigColumn || !preview?.columnSamples[splitConfigColumn]) {
      setSplitPreviewData(null)
      return
    }
    void splitColumnPreview(preview.columnSamples[splitConfigColumn], splitConfigStrategy).then(setSplitPreviewData)
  }, [splitConfigColumn, splitConfigStrategy, preview])

  const handleFile = async (file: File | null) => {
    if (!file) return
    setFileName(file.name)
    setSummary(null)
    setCsvText(await file.text())
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
    const file = e.dataTransfer.files[0]
    if (file) void handleFile(file)
  }

  const buildSplitsForImport = useCallback(() => {
    const splits: Record<string, { strategy: string; assignments: Record<string, string> }> = {}
    for (const [targetField, value] of Object.entries(mapping)) {
      const ref = decodeSplitRef(value)
      if (!ref) continue
      const splitDef = activeSplits[ref.sourceCol]
      if (!splitDef) continue
      if (!splits[ref.sourceCol]) {
        splits[ref.sourceCol] = { strategy: splitDef.strategy, assignments: {} }
      }
      splits[ref.sourceCol].assignments[ref.partName] = targetField
    }
    return splits
  }, [mapping, activeSplits])

  const buildMappingForImport = useCallback(() => {
    const clean: Record<string, string> = {}
    for (const [field, value] of Object.entries(mapping)) {
      if (!decodeSplitRef(value)) {
        clean[field] = value
      }
    }
    return clean
  }, [mapping])

  const resetForm = () => {
    setCsvText('')
    setPreview(null)
    setMapping({})
    setSummary(null)
    setFileName('')
    setError(null)
    setActiveSplits({})
    setSplitConfigColumn(null)
    setShowSplitTools(false)
    setInputMode('file')
    setConflictData(null)
    setImportForecast(null)
    setConflictResolutions({})
    setTargetListIds([])
    setShowListDialog(false)
  }

  const onImport = async () => {
    if (!canImport || !preview) return
    await ensureLists()
    setIsDetecting(true)
    setError(null)
    try {
      const result = await detectImportConflicts(csvText, buildMappingForImport(), buildSplitsForImport())
      setImportForecast(result)
      if (result.conflicts.length > 0) {
        setConflictData(result)
        setConflictResolutions({})
        return
      }
      // No conflicts — show list selection dialog
      setShowListDialog(true)
    } catch (err) {
      const msg = typeof err === 'string' ? err : 'Konflikterkennung fehlgeschlagen.'
      setError(msg)
      toast.error(msg)
    } finally {
      setIsDetecting(false)
    }
  }

  const doImport = async (resolutions: Record<string, string[]>) => {
    if (targetListIds.length === 0) return
    setIsImporting(true)
    setError(null)
    try {
      const result = await importCsv(csvText, targetListIds, buildMappingForImport(), buildSplitsForImport(), resolutions)
      setSummary(result)
      setConflictData(null)
      setShowListDialog(false)
    } catch (err) {
      const msg = typeof err === 'string' ? err : 'Import fehlgeschlagen.'
      setError(msg)
      toast.error(msg)
    } finally {
      setIsImporting(false)
    }
  }

  const toggleConflictField = (contactId: string, fieldName: string, checked: boolean) => {
    setConflictResolutions((prev) => {
      const current = prev[contactId] ?? new Set<string>()
      const next = new Set(current)
      if (checked) next.add(fieldName)
      else next.delete(fieldName)
      return { ...prev, [contactId]: next }
    })
  }

  const setAllFieldsForContact = (contactId: string, fields: string[], selectAll: boolean) => {
    setConflictResolutions((prev) => ({
      ...prev,
      [contactId]: selectAll ? new Set(fields) : new Set<string>(),
    }))
  }

  const allConflictsResolved = conflictData ? conflictData.conflicts.every((c) => c.contactId in conflictResolutions) : false

  const onConfirmConflicts = () => {
    if (!allConflictsResolved) return
    // After conflicts resolved, show list dialog
    setShowListDialog(true)
  }

  const toggleTargetList = (id: string, checked: boolean) => {
    setTargetListIds((prev) => checked ? [...prev, id] : prev.filter((x) => x !== id))
  }

  const onConfirmListDialog = async () => {
    const serialized: Record<string, string[]> = {}
    for (const [id, fields] of Object.entries(conflictResolutions)) {
      serialized[id] = Array.from(fields)
    }
    await doImport(serialized)
  }

  const usedValues = useMemo(() => new Set(Object.values(mapping).filter(Boolean)), [mapping])

  const setFieldMapping = (fieldKey: string, value: string) => {
    setMapping((prev) => {
      const next = { ...prev }
      delete next[fieldKey]
      if (value) next[fieldKey] = value
      return next
    })
  }

  const confirmSplit = () => {
    if (!splitConfigColumn || !splitPreviewData) return
    setActiveSplits((prev) => ({
      ...prev,
      [splitConfigColumn]: { strategy: splitConfigStrategy, preview: splitPreviewData },
    }))
    setMapping((prev) => {
      const next = { ...prev }
      for (const [field, val] of Object.entries(next)) {
        if (val === splitConfigColumn) delete next[field]
      }
      return next
    })
    setSplitConfigColumn(null)
    setSplitPreviewData(null)
  }

  const removeSplit = (col: string) => {
    setActiveSplits((prev) => {
      const next = { ...prev }
      delete next[col]
      return next
    })
    setMapping((prev) => {
      const next = { ...prev }
      for (const [field, val] of Object.entries(next)) {
        const ref = decodeSplitRef(val)
        if (ref && ref.sourceCol === col) delete next[field]
      }
      return next
    })
  }

  const groups = useMemo(() => {
    const order = ['name', 'address', 'contact', 'mitglied', 'zahlung', 'other']
    return order.map((g) => ({
      key: g,
      label: GROUP_LABELS[g],
      fields: TARGET_FIELDS.filter((f) => f.group === g),
    }))
  }, [])

  const splittableColumns = useMemo(() =>
    (preview?.columns ?? []).filter((col) =>
      !activeSplits[col] && (preview?.columnSamples[col]?.length ?? 0) > 0
    ),
  [preview, activeSplits])

  // Compute mapped field count for summary
  const mappedCount = Object.values(mapping).filter(Boolean).length

  // Step states
  const step1Done = Boolean(preview)
  const step2Done = step1Done && hasMappedFields
  const step1State = step1Done ? 'done' as const : 'active' as const
  const step2State = step1Done ? (step2Done ? 'done' as const : 'active' as const) : 'pending' as const
  const step3State = step2Done ? (summary ? 'done' as const : 'active' as const) : 'pending' as const

  // ── Success screen ──
  if (summary) {
    const listNames = lists.filter((l) => targetListIds.includes(l.id)).map((l) => l.name)
    return (
      <section className="grid place-items-center py-16 animate-in fade-in-0 slide-in-from-bottom-4 duration-500">
        <div className="grid place-items-center gap-6 text-center max-w-sm">
          <div className="grid h-16 w-16 place-content-center rounded-full bg-primary/12">
            <PartyPopper className="h-7 w-7 text-primary" />
          </div>

          <div className="grid gap-1">
            <h2 className="text-lg font-semibold">Import abgeschlossen</h2>
            {listNames.length > 0 && <p className="text-sm text-muted-foreground">in {listNames.map((n) => `„${n}"`).join(', ')}</p>}
          </div>

          <div className="flex gap-6 text-center">
            <div>
              <p className="text-2xl font-semibold text-primary">{summary.imported}</p>
              <p className="text-xs text-muted-foreground">Neu</p>
            </div>
            <div className="w-px bg-border" />
            <div>
              <p className="text-2xl font-semibold">{summary.updated}</p>
              <p className="text-xs text-muted-foreground">Aktualisiert</p>
            </div>
            {summary.skipped > 0 && (
              <>
                <div className="w-px bg-border" />
                <div>
                  <p className="text-2xl font-semibold text-muted-foreground">{summary.skipped}</p>
                  <p className="text-xs text-muted-foreground">Übersprungen</p>
                </div>
              </>
            )}
            <div className="w-px bg-border" />
            <div>
              <p className="text-2xl font-semibold text-muted-foreground">{summary.total}</p>
              <p className="text-xs text-muted-foreground">Gesamt</p>
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <Button onClick={() => navigate('/kontakte')}>
              <Users className="mr-1.5 h-4 w-4" />
              Kontakte ansehen
            </Button>
            <Button variant="outline" onClick={resetForm}>
              <Plus className="mr-1.5 h-4 w-4" />
              Weiteren Import
            </Button>
          </div>
        </div>
      </section>
    )
  }

  // ── Import flow ──
  return (
    <section className="grid gap-8 pb-8">
      {error && <StatusBanner message={error} variant="error" />}

      {/* ── Step 1: Data Source ── */}
      <div className="grid gap-4">
        <div className="flex items-center gap-3">
          <StepDot state={step1State} />
          <div>
            <h2 className="text-sm font-semibold">Datenquelle</h2>
            <p className="text-xs text-muted-foreground">CSV-Datei hochladen oder Daten einfügen</p>
          </div>
        </div>

        <div className="ml-8">
          {/* Toggle between file and paste */}
          <div className="mb-3 flex gap-1 rounded-lg border border-border/70 p-1 w-fit">
            <button
              type="button"
              className={cn(
                'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                inputMode === 'paste' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => setInputMode('paste')}
            >
              <FileSpreadsheet className="mr-1.5 inline h-3 w-3" />
              Einfügen
            </button>
            <button
              type="button"
              className={cn(
                'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                inputMode === 'file' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => setInputMode('file')}
            >
              <Upload className="mr-1.5 inline h-3 w-3" />
              Datei
            </button>
          </div>

          {inputMode === 'file' ? (
            <div
              className={cn(
                'grid place-items-center rounded-lg border-2 border-dashed p-10 transition-colors cursor-pointer',
                isDragOver ? 'border-primary bg-primary/5' : 'border-border/50 hover:border-primary/40 hover:bg-primary/3',
              )}
              onClick={() => fileInputRef.current?.click()}
              onDragEnter={(e) => { e.preventDefault(); setIsDragOver(true) }}
              onDragLeave={() => setIsDragOver(false)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={onDrop}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click() }}
            >
              <input
                accept=".csv,.tsv,.txt"
                className="hidden"
                onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
                ref={fileInputRef}
                type="file"
              />
              <div className="grid place-items-center gap-2 text-center">
                <div className="grid h-12 w-12 place-content-center rounded-full bg-primary/10">
                  <Upload className="h-5 w-5 text-primary" />
                </div>
                {fileName ? (
                  <div>
                    <p className="text-sm font-medium">{fileName}</p>
                    <p className="text-xs text-muted-foreground">Klicken um andere Datei zu wählen</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-sm font-medium">CSV hierher ziehen</p>
                    <p className="text-xs text-muted-foreground">oder klicken zum Auswählen</p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <Textarea
              className="min-h-36 font-mono text-xs"
              onChange={(e) => { setCsvText(e.target.value); setSummary(null) }}
              placeholder="Mitgliedsnummer;Anrede;Vorname;Nachname;Strasse;PLZ;Ort"
              value={csvText}
            />
          )}
        </div>

        {isPreviewing && <div className="ml-8"><StatusBanner message="Vorschau wird erstellt…" variant="info" /></div>}

        {preview && !preview.formatRecognized && (
          <div className="ml-8"><StatusBanner message={uiDe.import.formatNotRecognized} variant="warning" /></div>
        )}

        {preview && (
          <div className="ml-8 flex items-center gap-4 text-xs text-muted-foreground">
            <span className="rounded-md bg-muted/40 px-2 py-1">{preview.columns.length} Spalten</span>
            <span className="rounded-md bg-muted/40 px-2 py-1">{preview.totalRows} Zeilen</span>
            {preview.formatRecognized && <span className="rounded-md bg-primary/10 px-2 py-1 text-primary">Format erkannt</span>}
          </div>
        )}
      </div>

      {/* ── Step 2: Mapping ── */}
      <SectionReveal ready={Boolean(preview)}>
        <div className="grid gap-4">
          <div className="flex items-center gap-3">
            <StepDot state={step2State} />
            <div className="flex-1">
              <h2 className="text-sm font-semibold">Zuordnung</h2>
              <p className="text-xs text-muted-foreground">
                CSV-Spalten den Kontaktfeldern zuordnen
                {mappedCount > 0 && <span className="ml-1 text-primary">— {mappedCount} Felder zugeordnet</span>}
              </p>
            </div>
          </div>

          <div className="ml-8 grid gap-5">
            {/* Split column tools — collapsed by default */}
            {(splittableColumns.length > 0 || Object.keys(activeSplits).length > 0) && (
              <div>
                <button
                  type="button"
                  className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  onClick={() => setShowSplitTools((v) => !v)}
                >
                  <Scissors className="h-3 w-3" />
                  Spalte aufteilen
                  {Object.keys(activeSplits).length > 0 && (
                    <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">
                      {Object.keys(activeSplits).length}
                    </span>
                  )}
                  <ChevronRight className={cn('h-3 w-3 transition-transform', showSplitTools && 'rotate-90')} />
                </button>

                {showSplitTools && (
                  <div className="mt-2 grid gap-2 rounded-lg border border-border/50 bg-muted/10 p-3">
                    {/* Active splits */}
                    {Object.entries(activeSplits).map(([col, split]) => (
                      <div key={col} className="flex items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-2.5 py-1.5">
                        <Scissors className="h-3 w-3 text-primary shrink-0" />
                        <span className="text-xs font-medium">„{col}"</span>
                        <span className="text-xs text-muted-foreground">→ {split.preview.parts.map((p) => PART_LABELS[p] ?? p).join(', ')}</span>
                        <Button variant="ghost" size="icon" className="ml-auto h-5 w-5" onClick={() => removeSplit(col)}>
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}

                    {/* Split configurator */}
                    {splitConfigColumn ? (
                      <div className="grid gap-2 rounded-md border border-border/50 bg-background p-3">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-medium">„{splitConfigColumn}" aufteilen</p>
                          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setSplitConfigColumn(null)}>
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                        <Select value={splitConfigStrategy} onValueChange={setSplitConfigStrategy}>
                          <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {SPLIT_STRATEGIES.map((s) => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        {splitPreviewData && splitPreviewData.rows.length > 0 && (
                          <div className="overflow-x-auto rounded-md border border-border/50">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead className="text-xs">Eingabe</TableHead>
                                  {splitPreviewData.parts.map((p) => <TableHead key={p} className="text-xs">{PART_LABELS[p] ?? p}</TableHead>)}
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {splitPreviewData.rows.map((row, i) => (
                                  <TableRow key={i}>
                                    <TableCell className="text-xs text-muted-foreground">{preview?.columnSamples[splitConfigColumn]?.[i]}</TableCell>
                                    {splitPreviewData.parts.map((p) => <TableCell key={p} className="text-xs">{row[p] ?? ''}</TableCell>)}
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        )}
                        <div className="flex justify-end">
                          <Button size="sm" className="h-7 text-xs" onClick={confirmSplit} disabled={!splitPreviewData?.parts.length}>
                            {uiDe.import.splitApply}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {splittableColumns.map((col) => (
                          <button
                            key={col}
                            type="button"
                            className="rounded-md border border-border/50 bg-background px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:border-primary/30 transition-colors"
                            onClick={() => { setSplitConfigColumn(col); setSplitConfigStrategy('first_space_split') }}
                          >
                            {col}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Field mapping — grouped */}
            <div className="grid gap-4">
              {groups.filter(({ key }) => showAllFields || ESSENTIAL_GROUPS.has(key)).map(({ key: groupKey, label: groupLabel, fields }) => (
                <div key={groupKey}>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">{groupLabel}</p>
                  <div className="grid gap-1.5">
                    {fields.map(({ key, label }) => {
                      const assignedValue = mapping[key] ?? ''
                      const splitRef = decodeSplitRef(assignedValue)
                      let samples: string[] = []
                      if (splitRef) {
                        const splitData = activeSplits[splitRef.sourceCol]
                        if (splitData) samples = splitData.preview.rows.map((r) => r[splitRef.partName]).filter(Boolean).slice(0, 3)
                      } else if (assignedValue) {
                        samples = preview?.columnSamples[assignedValue] ?? []
                      }
                      return (
                        <div className="grid grid-cols-[8rem_1fr_1fr] items-center gap-2" key={key}>
                          <span className="text-right text-xs text-foreground/80">{label}</span>
                          <ColumnPicker
                            columns={preview?.columns ?? []}
                            columnSamples={preview?.columnSamples ?? {}}
                            activeSplits={activeSplits}
                            value={assignedValue}
                            usedValues={usedValues}
                            onChange={(val) => setFieldMapping(key, val)}
                          />
                          <span className="min-w-0 truncate text-xs text-muted-foreground">
                            {samples.length > 0 ? samples.join(' · ') : ''}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}

              <button
                type="button"
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors w-fit"
                onClick={() => setShowAllFields((v) => !v)}
              >
                <ChevronDown className={cn('h-3 w-3 transition-transform', showAllFields && 'rotate-180')} />
                {showAllFields ? 'Vereinsfelder ausblenden' : 'Alle Felder anzeigen (Mitgliedschaft, Zahlung, …)'}
              </button>
            </div>
          </div>
        </div>
      </SectionReveal>

      {/* ── Step 3: Preview & Import ── */}
      <SectionReveal ready={Boolean(preview && hasMappedFields)}>
        <div className="grid gap-4">
          <div className="flex items-center gap-3">
            <StepDot state={step3State} />
            <div className="flex-1">
              <h2 className="text-sm font-semibold">Vorschau & Import</h2>
              <p className="text-xs text-muted-foreground">Ergebnis prüfen und importieren</p>
            </div>
          </div>

          <div className="ml-8 grid gap-4">
            {preview && preview.previewRows.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-border/70">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8 text-xs">#</TableHead>
                      <TableHead className="text-xs">Name</TableHead>
                      <TableHead className="text-xs">Adresse</TableHead>
                      <TableHead className="text-xs">E-Mail</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.previewRows.slice(0, 8).map((row, idx) => {
                      const get = (field: string) => {
                        const val = mapping[field]
                        if (!val) return ''
                        if (!decodeSplitRef(val)) return row[val] ?? ''
                        return ''
                      }
                      return (
                        <TableRow key={idx}>
                          <TableCell className="text-xs text-muted-foreground">{idx + 1}</TableCell>
                          <TableCell className="text-sm">
                            {formatFullName({ anrede: get('anrede'), titel: get('titel'), vorname: get('vorname'), nachname: get('nachname'), organisation: get('organisation') }) || '—'}
                          </TableCell>
                          <TableCell className="whitespace-pre-wrap text-sm">
                            {formatFullAddress({ strasse: get('strasse'), plz: get('plz'), ort: get('ort') })}
                          </TableCell>
                          <TableCell className="text-sm">{get('email')}</TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {!conflictData && (
              <Button
                disabled={!canImport || isImporting || isDetecting}
                onClick={() => void onImport()}
                type="button"
                className="w-fit"
              >
                {isDetecting ? 'Prüfe Konflikte…' : isImporting ? 'Import läuft…' : (
                  <>
                    {preview?.totalRows} Kontakte importieren
                    <ArrowRight className="ml-1.5 h-4 w-4" />
                  </>
                )}
              </Button>
            )}

            {/* Conflict resolution UI */}
            {conflictData && conflictData.conflicts.length > 0 && (
              <div className="grid gap-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
                <div className="grid gap-1">
                  <h3 className="text-sm font-semibold">Konflikte bei {conflictData.conflicts.length} Kontakten</h3>
                  <p className="text-xs text-muted-foreground">
                    {conflictData.newCount > 0 && <>{conflictData.newCount} neue Kontakte. </>}
                    {conflictData.autoUpdateCount > 0 && <>{conflictData.autoUpdateCount} reine Adressänderungen werden automatisch aktualisiert. </>}
                    Bitte entscheide für die folgenden Kontakte:
                  </p>
                </div>

                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => {
                      const all: Record<string, Set<string>> = {}
                      for (const c of conflictData.conflicts) all[c.contactId] = new Set(c.fields.map((f) => f.field))
                      setConflictResolutions(all)
                    }}
                  >
                    Alle aktualisieren
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => {
                      const all: Record<string, Set<string>> = {}
                      for (const c of conflictData.conflicts) all[c.contactId] = new Set<string>()
                      setConflictResolutions(all)
                    }}
                  >
                    Alle überspringen
                  </Button>
                </div>

                <div className="grid gap-3 max-h-96 overflow-y-auto">
                  {conflictData.conflicts.map((conflict) => {
                    const selectedFields = conflictResolutions[conflict.contactId]
                    const selectedCount = selectedFields?.size ?? 0
                    const totalFields = conflict.fields.length
                    return (
                      <div key={conflict.contactId} className="rounded-md border border-border/70 bg-background p-3 grid gap-2">
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="text-sm font-medium">{conflict.contactName}</span>
                            {conflict.mitgliedsnummer && <span className="ml-2 text-xs text-muted-foreground">#{conflict.mitgliedsnummer}</span>}
                            <span className="ml-2 text-xs text-muted-foreground">erkannt über: {conflict.matchReason}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">
                              {selectedFields != null ? `${selectedCount} von ${totalFields} Feldern` : ''}
                            </span>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-6 text-xs px-2"
                              onClick={() => setAllFieldsForContact(conflict.contactId, conflict.fields.map((f) => f.field), true)}
                            >
                              Alle
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-6 text-xs px-2"
                              onClick={() => setAllFieldsForContact(conflict.contactId, [], false)}
                            >
                              Keine
                            </Button>
                          </div>
                        </div>
                        <div className="overflow-x-auto">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead className="text-xs w-10"></TableHead>
                                <TableHead className="text-xs w-32">Feld</TableHead>
                                <TableHead className="text-xs">Aktuell</TableHead>
                                <TableHead className="text-xs">Neu</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {conflict.fields.map((f) => {
                                const isChecked = selectedFields?.has(f.field) ?? false
                                return (
                                  <TableRow key={f.field} className={cn(!isChecked && selectedFields != null && 'opacity-40')}>
                                    <TableCell className="text-xs">
                                      <Checkbox
                                        checked={isChecked}
                                        onCheckedChange={(c) => toggleConflictField(conflict.contactId, f.field, c === true)}
                                      />
                                    </TableCell>
                                    <TableCell className="text-xs font-medium">{f.fieldLabel}</TableCell>
                                    <TableCell className="text-xs text-muted-foreground">{f.oldValue || '—'}</TableCell>
                                    <TableCell className={cn('text-xs', isChecked && 'font-medium')}>{f.newValue || '—'}</TableCell>
                                  </TableRow>
                                )
                              })}
                            </TableBody>
                          </Table>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="flex gap-2">
                  <Button
                    disabled={!allConflictsResolved || isImporting}
                    onClick={() => void onConfirmConflicts()}
                    type="button"
                  >
                    {isImporting ? 'Import läuft…' : (
                      <>
                        Import mit Auflösungen starten
                        <ArrowRight className="ml-1.5 h-4 w-4" />
                      </>
                    )}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => { setConflictData(null); setConflictResolutions({}) }}
                    type="button"
                  >
                    Abbrechen
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </SectionReveal>

      {/* List selection dialog */}
      <Dialog open={showListDialog} onOpenChange={setShowListDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Listen zuordnen</DialogTitle>
            <DialogDescription>
              In welche Listen sollen die importierten Kontakte aufgenommen werden?
            </DialogDescription>
          </DialogHeader>
          {importForecast && (importForecast.existingCount > 0 || importForecast.duplicateRowsInFile > 0) && (
            <div className="grid gap-1 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
              {importForecast.newCount === 0 ? (
                <p className="font-medium">Alle Kontakte dieser Datei sind bereits vorhanden. Es wird niemand doppelt angelegt.</p>
              ) : (
                <p className="font-medium">
                  {importForecast.newCount} {importForecast.newCount === 1 ? 'Kontakt ist' : 'Kontakte sind'} neu.
                </p>
              )}
              {importForecast.existingCount > 0 && (
                <p className="text-xs text-muted-foreground">
                  {importForecast.existingCount} {importForecast.existingCount === 1 ? 'Kontakt ist' : 'Kontakte sind'} schon
                  vorhanden und {importForecast.existingCount === 1 ? 'wird' : 'werden'} nur aktualisiert
                  {importForecast.unchangedCount > 0 && <> ({importForecast.unchangedCount} davon ohne Änderungen)</>}.
                  Leere Felder in der Datei löschen keine vorhandenen Daten.
                </p>
              )}
              {importForecast.duplicateRowsInFile > 0 && (
                <p className="text-xs text-muted-foreground">
                  {importForecast.duplicateRowsInFile} {importForecast.duplicateRowsInFile === 1 ? 'Zeile steht' : 'Zeilen stehen'} doppelt
                  in der Datei und {importForecast.duplicateRowsInFile === 1 ? 'wird' : 'werden'} nur einmal übernommen.
                </p>
              )}
            </div>
          )}
          <div className="grid gap-2 py-2">
            {lists.map((l) => (
              <label className="flex items-center gap-2 text-sm" key={l.id}>
                <Checkbox
                  checked={targetListIds.includes(l.id)}
                  onCheckedChange={(c) => toggleTargetList(l.id, c === true)}
                />
                <span>{l.name}</span>
                <span className="text-xs text-muted-foreground ml-auto">{l.memberCount}</span>
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowListDialog(false)}>Abbrechen</Button>
            <Button
              disabled={targetListIds.length === 0 || isImporting}
              onClick={() => void onConfirmListDialog()}
            >
              {isImporting ? 'Import läuft…' : (
                <>
                  {preview?.totalRows} Kontakte importieren
                  <ArrowRight className="ml-1.5 h-4 w-4" />
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
