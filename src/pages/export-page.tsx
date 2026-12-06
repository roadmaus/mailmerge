import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronUp, Download, FileSpreadsheet, ListChecks, Columns3, Settings2, Eye, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { InlineEditable } from '@/components/inline-editable'
import { StatusBanner } from '@/components/status-banner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { SepaDatePicker } from '@/components/sepa-date-picker'
import { cn } from '@/lib/utils'
import {
  getLists,
  previewExportSelection,
  type ExportPreviewResponse,
  type ListRecord,
} from '@/lib/api'
import { getAppSettings } from '@/lib/settings'
import { buildSepaDirectDebitXml, evaluateSepaRow, validateCreditor, validateSepaExport, type SepaTransaction } from '@/lib/sepa-xml'
import { defaultCollectionDate } from '@/lib/sepa-validate'
import { usePersistedState } from '@/lib/use-persisted-state'

// ── Column definitions ──

type ColumnDef = { key: string; label: string; group: string }

const ALL_COLUMNS: ColumnDef[] = [
  { key: 'anrede', label: 'Anrede', group: 'Name' },
  { key: 'titel', label: 'Titel', group: 'Name' },
  { key: 'vorname', label: 'Vorname', group: 'Name' },
  { key: 'nachname', label: 'Nachname', group: 'Name' },
  { key: 'organisation', label: 'Organisation', group: 'Name' },
  { key: 'strasse', label: 'Straße', group: 'Adresse' },
  { key: 'plz', label: 'PLZ', group: 'Adresse' },
  { key: 'ort', label: 'Ort', group: 'Adresse' },
  { key: 'email', label: 'E-Mail', group: 'Kontakt' },
  { key: 'telefon_privat', label: 'Telefon privat', group: 'Kontakt' },
  { key: 'telefon_geschaeftlich', label: 'Telefon geschäftlich', group: 'Kontakt' },
  { key: 'telefon_mobil', label: 'Telefon mobil', group: 'Kontakt' },
  { key: 'fax', label: 'Fax', group: 'Kontakt' },
  { key: 'mitgliedsnummer', label: 'Mitgliedsnr.', group: 'Mitgliedschaft' },
  { key: 'eintrittsdatum', label: 'Eintrittsdatum', group: 'Mitgliedschaft' },
  { key: 'mitgliedsstatus', label: 'Mitgliedsstatus', group: 'Mitgliedschaft' },
  { key: 'partner', label: 'Partner:in', group: 'Mitgliedschaft' },
  { key: 'iban', label: 'IBAN', group: 'Zahlung' },
  { key: 'kontoinhaber', label: 'Kontoinhaber', group: 'Zahlung' },
  { key: 'mandatsreferenz', label: 'Mandatsreferenz', group: 'Zahlung' },
  { key: 'datum_sepa_mandat', label: 'Datum SEPA Mandat', group: 'Zahlung' },
  { key: 'verwendungszweck', label: 'Verwendungszweck', group: 'Zahlung' },
  { key: 'zahlungsart', label: 'Zahlungsart', group: 'Zahlung' },
  { key: 'individueller_beitrag', label: 'Individueller Beitrag', group: 'Zahlung' },
  { key: 'beitragsart_1', label: 'Beitragsart', group: 'Zahlung' },
  { key: 'gruppe_1', label: 'Gruppe', group: 'Sonstiges' },
  { key: 'funktion_1', label: 'Funktion', group: 'Sonstiges' },
  { key: 'ausgeschieden', label: 'Ausgeschieden', group: 'Sonstiges' },
  { key: 'ausscheidedatum', label: 'Ausscheidedatum', group: 'Sonstiges' },
  { key: 'ausscheidegrund', label: 'Ausscheidegrund', group: 'Sonstiges' },
  { key: 'notizen', label: 'Notizen', group: 'Sonstiges' },
]

const COLUMN_GROUPS = ['Name', 'Adresse', 'Kontakt', 'Mitgliedschaft', 'Zahlung', 'Sonstiges']

// ── Export templates ──

type ExportTemplate = {
  id: string
  label: string
  description: string
  columns: string[]
  forceSeparator?: string
  sparkasseMode?: boolean
  sepaXmlMode?: boolean
}

const SEPA_COLUMNS = ['vorname', 'nachname', 'organisation', 'iban', 'kontoinhaber', 'mandatsreferenz', 'datum_sepa_mandat', 'individueller_beitrag', 'verwendungszweck']

const EXPORT_TEMPLATES: ExportTemplate[] = [
  {
    id: 'adressliste',
    label: 'Adressliste',
    description: 'Standardfelder für Serienbrief & Etiketten',
    columns: ['anrede', 'titel', 'vorname', 'nachname', 'organisation', 'strasse', 'plz', 'ort'],
  },
  {
    id: 'sepa',
    label: 'SEPA-Lastschrift',
    description: 'SEPA-XML Lastschriftdatei (pain.008)',
    columns: SEPA_COLUMNS,
    sepaXmlMode: true,
  },
  {
    id: 'sparkasse',
    label: 'Sparkasse CSV',
    description: 'Überweisungsvorlagen im Sparkasse-Format (Legacy)',
    columns: ['vorname', 'nachname', 'organisation', 'iban', 'individueller_beitrag', 'verwendungszweck'],
    sparkasseMode: true,
    forceSeparator: ';',
  },
  {
    id: 'email',
    label: 'E-Mail-Liste',
    description: 'Name und E-Mail-Adresse',
    columns: ['vorname', 'nachname', 'email'],
  },
  {
    id: 'mitglieder',
    label: 'Mitgliederliste',
    description: 'Mitgliedsdaten mit Status & Eintrittsdatum',
    columns: ['mitgliedsnummer', 'anrede', 'titel', 'vorname', 'nachname', 'eintrittsdatum', 'mitgliedsstatus'],
  },
]

function todayForFilename() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function escapeField(value: string, sep: string) {
  const escaped = value.replaceAll('"', '""')
  return escaped.includes('\n') || escaped.includes('"') || escaped.includes(sep) ? `"${escaped}"` : escaped
}

function sanitize(v: string) { return (v.trim().replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, '-')) || 'mailmerge-export' }

function composeName(values: Record<string, string>) {
  return [values.anrede, values.titel, values.vorname, values.nachname, values.organisation]
    .map((v) => v?.trim()).filter(Boolean).join(' ')
}

function buildSparkasseCsv(rows: ExportPreviewResponse['rows']) {
  return rows.map((r) => {
    const name = composeName(r.values)
    const fields = [
      'SEPA',
      name,
      '',
      r.values.iban ?? '',
      '',
      '',
      r.values.individueller_beitrag ?? '',
      r.values.verwendungszweck ?? '',
    ]
    return fields.map((f) => escapeField(f, ';')).join(';')
  }).join('\n')
}

function buildCsvText(
  rows: ExportPreviewResponse['rows'],
  columns: string[],
  sep: string,
) {
  const colDefs = columns.map((k) => ALL_COLUMNS.find((c) => c.key === k)).filter(Boolean) as ColumnDef[]
  const header = colDefs.map((c) => escapeField(c.label, sep)).join(sep)
  const dataRows = rows.map((r) =>
    colDefs.map((c) => escapeField(r.values[c.key] ?? '', sep)).join(sep)
  )
  return [header, ...dataRows].join('\n')
}

function downloadFile(content: string, base: string, ext: string) {
  // The BOM helps Excel read CSV as UTF-8; XML must start with its declaration.
  const blob = new Blob([ext === 'xml' ? content : `\uFEFF${content}`], { type: 'text/plain;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${sanitize(base)}-${todayForFilename()}.${ext}`
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(a.href)
}

export default function ExportPage() {
  const [initialSettings] = useState(() => getAppSettings())
  const [lists, setLists] = useState<ListRecord[]>([])
  const [selectedListIds, setSelectedListIds] = usePersistedState<string[]>('adressmanager.export.lists', [])
  const [onlyComplete, setOnlyComplete] = useState(initialSettings.export.onlyCompleteAddress)
  const [dedupe, setDedupe] = useState(initialSettings.export.dedupeAcrossLists)
  const [selectedColumns, setSelectedColumns] = usePersistedState<string[]>('adressmanager.export.columns', ['anrede', 'titel', 'vorname', 'nachname', 'organisation', 'strasse', 'plz', 'ort'])
  const [templateId, setTemplateId] = usePersistedState('adressmanager.export.template', 'adressliste')
  const [format, setFormat] = useState<'csv' | 'tsv'>(initialSettings.export.defaultFormat)
  const [fileBaseName, setFileBaseName] = useState(initialSettings.export.fileBaseName)
  const [preview, setPreview] = useState<ExportPreviewResponse | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isPreviewing, setIsPreviewing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [columnsExpanded, setColumnsExpanded] = useState(false)

  const [onlyProblems, setOnlyProblems] = useState(false)
  const [sepaCollectionDate, setSepaCollectionDate] = useState(() => defaultCollectionDate())

  const activeTemplate = EXPORT_TEMPLATES.find((t) => t.id === templateId)
  const isSparkasse = activeTemplate?.sparkasseMode === true
  const isSepa = activeTemplate?.sepaXmlMode === true
  const canExport = (preview?.rows.length ?? 0) > 0
  // Payment files: everyone on the lists counts regardless of postal address, and nobody twice.
  const isPayment = isSepa || isSparkasse
  const effectiveOnlyComplete = isPayment ? false : onlyComplete
  const effectiveDedupe = isPayment ? true : dedupe
  // Payment files always use the template's columns, whatever was picked before.
  const columns = isPayment && activeTemplate ? activeTemplate.columns : selectedColumns

  useEffect(() => {
    const load = async () => {
      setIsLoading(true)
      try {
        const loaded = await getLists()
        setLists(loaded)
        if (loaded.length > 0) setSelectedListIds((c) => c.length > 0 ? c.filter((id) => loaded.some((l) => l.id === id)) : [loaded[0].id])
      } catch { setError('Listen konnten nicht geladen werden.') }
      finally { setIsLoading(false) }
    }
    void load()
  }, [setSelectedListIds])

  useEffect(() => {
    if (selectedListIds.length === 0 || columns.length === 0) {
      setPreview(null)
      return
    }
    let active = true
    const run = async () => {
      setIsPreviewing(true)
      try {
        const r = await previewExportSelection({
          listIds: selectedListIds,
          columns: columns,
          onlyCompleteAddress: effectiveOnlyComplete,
          dedupeAcrossLists: effectiveDedupe,
        })
        if (active) setPreview(r)
      } catch {
        if (active) setError('Vorschau fehlgeschlagen.')
      } finally {
        if (active) setIsPreviewing(false)
      }
    }
    void run()
    return () => { active = false }
  }, [selectedListIds, columns, effectiveOnlyComplete, effectiveDedupe])

  const toggleList = (id: string, checked: boolean) => {
    setSelectedListIds((c) => checked ? (c.includes(id) ? c : [...c, id]) : c.filter((x) => x !== id))
  }

  const toggleColumn = (key: string, checked: boolean) => {
    setSelectedColumns((prev) => checked ? [...prev, key] : prev.filter((k) => k !== key))
  }

  const selectTemplate = (id: string) => {
    setTemplateId(id)
    const tmpl = EXPORT_TEMPLATES.find((t) => t.id === id)
    if (tmpl) setSelectedColumns(tmpl.columns)
  }


  const previewColumnLabels = useMemo(() => {
    if (isSparkasse) return ['URSPRUNG', 'NAME', 'KONTO', 'IBAN', 'BLZ', 'BIC', 'BETRAG', 'VERW_ZWECK']
    return columns.map((k) => ALL_COLUMNS.find((c) => c.key === k)?.label ?? k)
  }, [columns, isSparkasse])

  const onExport = () => {
    if (!preview || preview.rows.length === 0) return

    if (isSepa) {
      const sepa = getAppSettings().sepa
      if (validateCreditor(sepa).length > 0) {
        toast.error('Bankdaten des Vereins unvollständig. Bitte in den Einstellungen ausfüllen.')
        return
      }

      const skipped: string[] = []
      const transactions: SepaTransaction[] = []
      for (const r of preview.rows) {
        const result = evaluateSepaRow(r.values, composeName(r.values))
        if (result.ok) transactions.push(result.tx)
        else skipped.push(composeName(r.values) || r.contactId)
      }

      if (skipped.length > 0) {
        toast.warning(`${skipped.length} Kontakt(e) übersprungen (fehlende oder ungültige Bankdaten): ${skipped.slice(0, 5).join(', ')}${skipped.length > 5 ? '…' : ''}`)
      }

      const errors = validateSepaExport(sepa, transactions)
      if (errors.length > 0) {
        toast.error(errors.join(' '))
        return
      }

      const xml = buildSepaDirectDebitXml(sepa, transactions, sepaCollectionDate)
      downloadFile(xml, fileBaseName, 'xml')
      toast.success(`SEPA-XML erstellt (${transactions.length} Lastschriften).`)
      return
    }

    if (isSparkasse) {
      downloadFile(buildSparkasseCsv(preview.rows), fileBaseName, 'csv')
      toast.success('Sparkasse-CSV erstellt.')
    } else {
      const sep = format === 'csv' ? ',' : '\t'
      const ext = format === 'csv' ? 'csv' : 'tsv'
      downloadFile(buildCsvText(preview.rows, columns, sep), fileBaseName, ext)
      toast.success(`${ext.toUpperCase()}-Datei erstellt.`)
    }
  }

  const columnGroups = useMemo(() =>
    COLUMN_GROUPS.map((g) => ({
      label: g,
      columns: ALL_COLUMNS.filter((c) => c.group === g),
    })),
  [])

  const sepaProblems = useMemo(() => {
    const map = new Map<string, string[]>()
    if (!isSepa || !preview) return map
    for (const r of preview.rows) {
      const result = evaluateSepaRow(r.values, composeName(r.values))
      if (!result.ok) map.set(r.contactId, result.problems)
    }
    return map
  }, [isSepa, preview])

  const sepaStats = useMemo(() => {
    if (!isSepa || !preview) return null
    let sum = 0
    for (const r of preview.rows) {
      const result = evaluateSepaRow(r.values, composeName(r.values))
      if (result.ok) sum += result.tx.betrag
    }
    return { valid: preview.rows.length - sepaProblems.size, incomplete: sepaProblems.size, sum }
  }, [isSepa, preview, sepaProblems])

  const creditorErrors = useMemo(() => (isSepa ? validateCreditor(initialSettings.sepa) : []), [isSepa, initialSettings])

  const showOnlyProblems = isSepa && onlyProblems && sepaProblems.size > 0
  const filteredRows = useMemo(() => {
    const rows = preview?.rows ?? []
    return showOnlyProblems ? rows.filter((r) => sepaProblems.has(r.contactId)) : rows
  }, [preview, showOnlyProblems, sepaProblems])
  const previewRows = useMemo(() => filteredRows.slice(0, 100), [filteredRows])

  const totalSelected = selectedListIds.reduce((sum, id) => {
    const list = lists.find((l) => l.id === id)
    return sum + (list?.memberCount ?? 0)
  }, 0)

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 pb-6">
      {error && <StatusBanner message={error} variant="error" />}

      {/* ── Step 1: Lists ── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">1</div>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ListChecks className="h-4 w-4 text-muted-foreground" />
              Listen auswählen
            </CardTitle>
            {selectedListIds.length > 0 && (
              <Badge variant="secondary" className="ml-auto text-[11px]">
                {selectedListIds.length} {selectedListIds.length === 1 ? 'Liste' : 'Listen'} — {totalSelected} Kontakte
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Laden...</p>
          ) : lists.length === 0 ? (
            <p className="text-sm text-muted-foreground">Keine Listen vorhanden.</p>
          ) : (
            <div className="grid gap-1">
              {lists.map((l) => (
                <label
                  key={l.id}
                  className={cn(
                    'flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
                    selectedListIds.includes(l.id)
                      ? 'bg-primary/5 text-foreground'
                      : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Checkbox checked={selectedListIds.includes(l.id)} onCheckedChange={(c) => toggleList(l.id, c === true)} />
                    {l.name}
                  </span>
                  <span className="tabular-nums text-xs text-muted-foreground">{l.memberCount}</span>
                </label>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Step 2: Template ── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">2</div>
            <CardTitle className="flex items-center gap-2 text-sm">
              <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
              Vorlage wählen
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 sm:grid-cols-2">
            {EXPORT_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTemplate(t.id)}
                className={cn(
                  'group relative flex flex-col items-start gap-0.5 rounded-lg border px-3.5 py-2.5 text-left transition-all',
                  templateId === t.id
                    ? 'border-primary/40 bg-primary/5 ring-1 ring-primary/20'
                    : 'border-border hover:border-primary/20 hover:bg-muted/30',
                )}
              >
                {templateId === t.id && (
                  <div className="absolute top-2 right-2.5">
                    <Check className="h-3.5 w-3.5 text-primary" />
                  </div>
                )}
                <span className={cn('text-sm font-medium', templateId === t.id ? 'text-foreground' : 'text-foreground/80')}>
                  {t.label}
                </span>
                <span className="text-[12px] leading-snug text-muted-foreground">{t.description}</span>
              </button>
            ))}
          </div>

          {/* Collapsible column picker (payment files have a fixed layout) */}
          {!isPayment && <div className="mt-4">
            <button
              type="button"
              onClick={() => setColumnsExpanded(!columnsExpanded)}
              className="flex w-full items-center gap-2 rounded-md py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <Columns3 className="h-3.5 w-3.5" />
              Spalten anpassen ({selectedColumns.length} gewählt)
              {columnsExpanded ? <ChevronUp className="ml-auto h-3.5 w-3.5" /> : <ChevronDown className="ml-auto h-3.5 w-3.5" />}
            </button>

            {columnsExpanded && (
              <div className="mt-3 grid gap-4 rounded-lg border border-dashed border-border/70 bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-3">
                {columnGroups.map(({ label, columns }) => (
                  <div key={label}>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">{label}</p>
                    <div className="grid gap-0.5">
                      {columns.map((col) => (
                        <label
                          className={cn(
                            'flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm transition-colors',
                            selectedColumns.includes(col.key)
                              ? 'text-foreground'
                              : 'text-muted-foreground hover:text-foreground',
                          )}
                          key={col.key}
                        >
                          <Checkbox
                            checked={selectedColumns.includes(col.key)}
                            onCheckedChange={(c) => toggleColumn(col.key, c === true)}
                          />
                          {col.label}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>}

          {isSepa && creditorErrors.length > 0 && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-destructive/35 bg-destructive/12 px-3 py-2 text-sm text-destructive" role="alert">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Für die Lastschriftdatei fehlen Bankdaten des Vereins ({creditorErrors.join(', ')}).{' '}
                <Link className="font-medium underline underline-offset-2" to="/einstellungen?tab=bankdaten">Bankdaten eintragen</Link>
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Step 3: Options & Export ── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">3</div>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Settings2 className="h-4 w-4 text-muted-foreground" />
              Optionen & Export
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            {/* Left: options */}
            <div className="grid content-start gap-3">
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className={cn(isPayment && 'text-muted-foreground')}>Nur vollständige Adressen</span>
                <Switch checked={effectiveOnlyComplete} disabled={isPayment} onCheckedChange={setOnlyComplete} />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className={cn(isPayment && 'text-muted-foreground')}>Duplikate entfernen</span>
                <Switch checked={effectiveDedupe} disabled={isPayment} onCheckedChange={setDedupe} />
              </label>
              {isPayment && (
                <p className="text-xs text-muted-foreground">
                  Bei Zahlungsdateien fest eingestellt: Jeder Kontakt wird genau einmal berücksichtigt, unabhängig von der Postadresse.
                </p>
              )}

              {/* SEPA collection date */}
              {isSepa && (
                <div className="grid gap-1.5">
                  <span className="text-sm">Einzugsdatum</span>
                  <SepaDatePicker value={sepaCollectionDate} onChange={setSepaCollectionDate} />
                </div>
              )}

              {/* Format */}
              {isSepa ? (
                <p className="text-xs text-muted-foreground">Format: SEPA-XML (pain.008.001.08)</p>
              ) : !isSparkasse ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">Format:</span>
                  <div className="flex gap-1">
                    <button
                      className={cn(
                        'rounded-md border px-3 py-1 text-xs font-medium transition-all',
                        format === 'csv'
                          ? 'border-primary/40 bg-primary/10 text-foreground'
                          : 'border-border text-muted-foreground hover:text-foreground',
                      )}
                      onClick={() => setFormat('csv')}
                      type="button"
                    >CSV</button>
                    <button
                      className={cn(
                        'rounded-md border px-3 py-1 text-xs font-medium transition-all',
                        format === 'tsv'
                          ? 'border-primary/40 bg-primary/10 text-foreground'
                          : 'border-border text-muted-foreground hover:text-foreground',
                      )}
                      onClick={() => setFormat('tsv')}
                      type="button"
                    >TSV</button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Format: Semikolon-getrennte CSV (Sparkasse)</p>
              )}

              {/* File name */}
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Dateiname:</span>
                <InlineEditable value={fileBaseName} onSave={setFileBaseName} />
              </div>
            </div>

            {/* Right: export action */}
            <div className="flex flex-col items-end justify-end gap-2">
              {preview && (
                <div className="text-right text-xs text-muted-foreground space-y-0.5">
                  {sepaStats ? (
                    <>
                      <div>
                        <span className="tabular-nums font-medium text-foreground">{sepaStats.valid}</span> {sepaStats.valid === 1 ? 'Lastschrift' : 'Lastschriften'}, Summe{' '}
                        <span className="tabular-nums font-medium text-foreground">{sepaStats.sum.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })}</span>
                      </div>
                      {sepaStats.incomplete > 0 && (
                        <div className="text-destructive"><span className="tabular-nums font-medium">{sepaStats.incomplete}</span> übersprungen (fehlende oder ungültige Bankdaten, rot markiert)</div>
                      )}
                    </>
                  ) : (
                    <>
                      <span className="tabular-nums font-medium text-foreground">{preview.exportedRows}</span> Zeilen werden exportiert
                      {preview.skippedIncompleteAddress > 0 && (
                        <> — <span className="tabular-nums">{preview.skippedIncompleteAddress}</span> übersprungen</>
                      )}
                    </>
                  )}
                </div>
              )}
              <Button disabled={!canExport || (sepaStats !== null && sepaStats.valid === 0) || creditorErrors.length > 0} onClick={onExport} type="button" size="lg" className="gap-2 px-6">
                <Download className="h-4 w-4" />
                Exportieren
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── Preview ── */}
      {(preview || isPreviewing) && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2.5">
              <Eye className="h-4 w-4 text-muted-foreground" />
              <CardTitle className="text-sm">Vorschau</CardTitle>
              {isPreviewing && (
                <Badge variant="secondary" className="ml-2 animate-pulse text-[11px]">Aktualisiert...</Badge>
              )}
              <div className="ml-auto flex items-center gap-4">
                {isSepa && sepaProblems.size > 0 && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    Nur Probleme ({sepaProblems.size})
                    <Switch checked={onlyProblems} onCheckedChange={setOnlyProblems} />
                  </label>
                )}
                {filteredRows.length > previewRows.length && (
                  <span className="text-xs text-muted-foreground">
                    Zeige {previewRows.length} von {filteredRows.length}
                  </span>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {preview && previewRows.length > 0 ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {showOnlyProblems && <TableHead className="text-xs whitespace-nowrap">Problem</TableHead>}
                      {isSparkasse ? (
                        previewColumnLabels.map((h) => <TableHead key={h} className="text-xs whitespace-nowrap">{h}</TableHead>)
                      ) : (
                        columns.map((col) => (
                          <TableHead key={col} className="text-xs whitespace-nowrap">
                            {ALL_COLUMNS.find((c) => c.key === col)?.label ?? col}
                          </TableHead>
                        ))
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {previewRows.map((r) => {
                      const problems = sepaProblems.get(r.contactId)
                      return (
                      <TableRow key={r.contactId} className={problems ? 'bg-destructive/10' : ''} title={problems?.join(' · ')}>
                        {showOnlyProblems && <TableCell className="text-xs text-destructive">{problems?.join(', ')}</TableCell>}
                        {isSparkasse ? (
                          <>
                            <TableCell className="text-xs">SEPA</TableCell>
                            <TableCell className="text-xs">{composeName(r.values)}</TableCell>
                            <TableCell className="text-xs"></TableCell>
                            <TableCell className="text-xs">{r.values.iban}</TableCell>
                            <TableCell className="text-xs"></TableCell>
                            <TableCell className="text-xs"></TableCell>
                            <TableCell className="text-xs">{r.values.individueller_beitrag}</TableCell>
                            <TableCell className="text-xs">{r.values.verwendungszweck}</TableCell>
                          </>
                        ) : (
                          columns.map((col) => (
                            <TableCell key={col} className="text-xs">{r.values[col] ?? ''}</TableCell>
                          ))
                        )}
                      </TableRow>
                    )})}
                  </TableBody>
                </Table>
              </div>
            ) : preview && previewRows.length === 0 ? (
              <p className="px-6 pb-6 text-sm text-muted-foreground">Keine exportierbaren Kontakte.</p>
            ) : null}
          </CardContent>
        </Card>
      )}

      {/* Empty state */}
      {!preview && !isPreviewing && selectedListIds.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/60 py-12 text-center">
          <FileSpreadsheet className="h-8 w-8 text-muted-foreground/40" />
          <p className="text-sm text-muted-foreground">Wähle mindestens eine Liste, um die Vorschau zu sehen.</p>
        </div>
      )}
    </div>
  )
}
