import { useEffect, useState } from 'react'
import { getVersion } from '@tauri-apps/api/app'
import { ArrowLeftRight, Building2, Check, Landmark, Loader2, Mail, Moon, Palette, RefreshCw, Sun } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { DuplicatesDialog } from '@/components/contacts/duplicates-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { getAppSettings, saveAppSettings, type AppSettings } from '@/lib/settings'
import { getSmtpSettings, getSmtpPassword, saveSmtpPassword, saveSmtpSettings, sendTestMail, type SmtpSettings } from '@/lib/api'
import { isValidIban } from '@/lib/sepa-validate'
import { checkForUpdate, installUpdate } from '@/lib/updater'

type TabId = 'verein' | 'bankdaten' | 'email' | 'importexport' | 'darstellung'

const tabs: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: 'verein', label: 'Verein', icon: Building2 },
  { id: 'bankdaten', label: 'Bankdaten', icon: Landmark },
  { id: 'email', label: 'E-Mail-Versand', icon: Mail },
  { id: 'importexport', label: 'Import & Export', icon: ArrowLeftRight },
  { id: 'darstellung', label: 'Darstellung', icon: Palette },
]

function Hint({ text }: { text: string }) {
  return <p className="text-xs text-muted-foreground">{text}</p>
}

function SectionIntro({ text }: { text: string }) {
  return <p className="text-sm text-muted-foreground mb-6">{text}</p>
}

function isVereinConfigured(s: AppSettings) {
  return !!(s.sender.name && s.sender.strasse && s.sender.plz && s.sender.ort)
}
function isBankConfigured(s: AppSettings) {
  return !!(s.sepa.kontoinhaber.trim() && isValidIban(s.sepa.iban) && s.sepa.bic.trim() && s.sepa.glaeubigerId.trim())
}
function isImportExportConfigured(s: AppSettings) {
  return !!(s.export.fileBaseName)
}

export default function SettingsPage() {
  const [searchParams] = useSearchParams()
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const requested = searchParams.get('tab')
    return tabs.some((t) => t.id === requested) ? (requested as TabId) : 'verein'
  })
  const [duplicatesOpen, setDuplicatesOpen] = useState(false)
  const [settings, setSettings] = useState<AppSettings>(() => ({ ...structuredClone(getAppSettings()) }))
  const [smtp, setSmtp] = useState<SmtpSettings>({ host: null, port: null, username: null, encryption: null, fromName: null, fromEmail: null, imapHost: null, imapPort: null })
  const [smtpPassword, setSmtpPassword] = useState('')
  const [smtpLoaded, setSmtpLoaded] = useState(false)
  const [testEmail, setTestEmail] = useState('')
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    getSmtpSettings().then(setSmtp)
    getSmtpPassword().then((pw) => { if (pw) setSmtpPassword(pw); setSmtpLoaded(true) })
  }, [])

  // Auto-save localStorage settings on change
  const updateSettings = (updater: (prev: AppSettings) => AppSettings) => {
    setSettings((prev) => {
      const next = updater(prev)
      saveAppSettings(next)
      return next
    })
  }

  const handleSmtpSave = async () => {
    setSaving(true)
    try {
      await saveSmtpSettings(smtp)
      await saveSmtpPassword(smtpPassword)
      toast.success('E-Mail-Einstellungen gespeichert.')
    } catch {
      toast.error('E-Mail-Einstellungen konnten nicht gespeichert werden.')
    } finally {
      setSaving(false)
    }
  }

  const handleSmtpTest = async () => {
    if (!smtp.host || !smtp.fromEmail || !testEmail || !smtpPassword) return
    setTesting(true)
    try {
      await sendTestMail(smtp.host, smtp.port ?? 587, smtp.username ?? '', smtpPassword, smtp.encryption ?? 'tls', smtp.fromName ?? '', smtp.fromEmail, testEmail)
      toast.success('Test-E-Mail gesendet!')
    } catch (e) {
      toast.error(`Fehler: ${e}`)
    } finally {
      setTesting(false)
    }
  }

  const updateSmtp = (key: keyof SmtpSettings, value: string | number | null) =>
    setSmtp((p) => ({ ...p, [key]: value }))

  const isEmailConfigured = smtpLoaded && !!(smtp.host && smtp.fromEmail)

  const completionDots: Record<TabId, boolean> = {
    verein: isVereinConfigured(settings),
    bankdaten: isBankConfigured(settings),
    email: isEmailConfigured,
    importexport: isImportExportConfigured(settings),
    darstellung: true,
  }

  return (
    <div className="flex gap-6 min-h-[60vh]">
      {/* Sidebar */}
      <nav className="w-48 shrink-0 space-y-1">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          const configured = completionDots[tab.id]
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors text-left',
                isActive
                  ? 'bg-secondary text-secondary-foreground'
                  : 'text-muted-foreground hover:bg-secondary/50 hover:text-foreground'
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1">{tab.label}</span>
              {configured && (
                <Check className="h-3 w-3 text-muted-foreground/60 shrink-0" />
              )}
            </button>
          )
        })}
      </nav>

      {/* Content */}
      <div className="flex-1 min-w-0 max-w-2xl">
        {activeTab === 'verein' && (
          <div>
            <h2 className="text-lg font-semibold mb-1">Verein</h2>
            <SectionIntro text="Diese Daten werden als Absenderadresse auf Briefen und Umschlägen verwendet." />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="s-sender-name">Name / Verein</Label>
                <Input id="s-sender-name" placeholder="z.B. Kunstverein e.V." value={settings.sender.name} onChange={(e) => updateSettings((p) => ({ ...p, sender: { ...p.sender, name: e.target.value } }))} />
                <Hint text="Erscheint als Absendername auf Briefen." />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="s-sender-strasse">Straße + Nr.</Label>
                <Input id="s-sender-strasse" placeholder="z.B. Musterstraße 42" value={settings.sender.strasse} onChange={(e) => updateSettings((p) => ({ ...p, sender: { ...p.sender, strasse: e.target.value } }))} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="s-sender-plz">PLZ</Label>
                <Input id="s-sender-plz" placeholder="z.B. 76131" value={settings.sender.plz} onChange={(e) => updateSettings((p) => ({ ...p, sender: { ...p.sender, plz: e.target.value } }))} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="s-sender-ort">Ort</Label>
                <Input id="s-sender-ort" placeholder="z.B. Karlsruhe" value={settings.sender.ort} onChange={(e) => updateSettings((p) => ({ ...p, sender: { ...p.sender, ort: e.target.value } }))} />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'bankdaten' && (
          <div>
            <h2 className="text-lg font-semibold mb-1">Bankdaten</h2>
            <SectionIntro text="Bankverbindung des Vereins für den SEPA-Lastschrift-Export. Die Gläubiger-ID wird von der Deutschen Bundesbank vergeben." />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="s-sepa-konto">Kontoinhaber</Label>
                <Input id="s-sepa-konto" placeholder="z.B. Kunstverein e.V." value={settings.sepa.kontoinhaber} onChange={(e) => updateSettings((p) => ({ ...p, sepa: { ...p.sepa, kontoinhaber: e.target.value } }))} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="s-sepa-iban">IBAN</Label>
                <Input id="s-sepa-iban" placeholder="DE89 3704 0044 0532 0130 00" value={settings.sepa.iban} onChange={(e) => updateSettings((p) => ({ ...p, sepa: { ...p.sepa, iban: e.target.value } }))} />
                {settings.sepa.iban.trim() && !isValidIban(settings.sepa.iban) && (
                  <p className="text-xs text-destructive">IBAN ist ungültig (Prüfziffer).</p>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="s-sepa-bic">BIC</Label>
                <Input id="s-sepa-bic" placeholder="COBADEFFXXX" value={settings.sepa.bic} onChange={(e) => updateSettings((p) => ({ ...p, sepa: { ...p.sepa, bic: e.target.value } }))} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="s-sepa-gid">Gläubiger-ID</Label>
                <Input id="s-sepa-gid" placeholder="DE98ZZZ09999999999" value={settings.sepa.glaeubigerId} onChange={(e) => updateSettings((p) => ({ ...p, sepa: { ...p.sepa, glaeubigerId: e.target.value } }))} />
                <Hint text="Wird von der Deutschen Bundesbank vergeben." />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'email' && (
          <div>
            <h2 className="text-lg font-semibold mb-1">E-Mail-Versand</h2>
            <SectionIntro text="Verbindungsdaten für den E-Mail-Versand (SMTP) und den Empfang von Abmeldungen (IMAP). Passwort wird sicher im Schlüsselbund gespeichert." />

            <h3 className="text-sm font-semibold mb-3">Postausgang (SMTP)</h3>
            <div className="grid gap-4 sm:grid-cols-2 mb-6">
              <div className="grid gap-1.5">
                <Label>SMTP-Host</Label>
                <Input value={smtp.host ?? ''} onChange={(e) => updateSmtp('host', e.target.value || null)} placeholder="smtp.example.com" />
                <Hint text="Adresse des Mailservers, z.B. smtp.gmail.com" />
              </div>
              <div className="grid gap-1.5">
                <Label>Port</Label>
                <Input type="number" value={smtp.port ?? ''} onChange={(e) => updateSmtp('port', e.target.value ? Number(e.target.value) : null)} placeholder="587" />
                <Hint text="Standard: 587 (TLS) oder 465 (SSL)" />
              </div>
              <div className="grid gap-1.5">
                <Label>Verschlüsselung</Label>
                <Select value={smtp.encryption ?? 'tls'} onValueChange={(v) => updateSmtp('encryption', v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="tls">TLS</SelectItem>
                    <SelectItem value="starttls">STARTTLS</SelectItem>
                    <SelectItem value="none">Keine</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Benutzername</Label>
                <Input value={smtp.username ?? ''} onChange={(e) => updateSmtp('username', e.target.value || null)} />
                <Hint text="Oft die E-Mail-Adresse selbst." />
              </div>
              <div className="grid gap-1.5">
                <Label>Absender-Name</Label>
                <Input value={smtp.fromName ?? ''} onChange={(e) => updateSmtp('fromName', e.target.value || null)} placeholder="Kunstverein e.V." />
              </div>
              <div className="grid gap-1.5">
                <Label>Absender-E-Mail</Label>
                <Input value={smtp.fromEmail ?? ''} onChange={(e) => updateSmtp('fromEmail', e.target.value || null)} placeholder="info@kunstverein.de" />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label>Passwort</Label>
                <Input type="password" value={smtpPassword} onChange={(e) => setSmtpPassword(e.target.value)} placeholder="SMTP-Passwort" />
              </div>
            </div>

            <div className="border-t pt-5 mb-6">
              <h3 className="text-sm font-semibold mb-3">Posteingang (IMAP)</h3>
              <p className="text-xs text-muted-foreground mb-3">Wird verwendet, um Abmelde-E-Mails und Unzustellbarkeitsmeldungen automatisch zu erkennen. Benutzername und Passwort werden von den SMTP-Einstellungen übernommen.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label>IMAP-Host</Label>
                  <Input value={smtp.imapHost ?? ''} onChange={(e) => updateSmtp('imapHost', e.target.value || null)} placeholder="imap.example.com" />
                </div>
                <div className="grid gap-1.5">
                  <Label>IMAP-Port</Label>
                  <Input type="number" value={smtp.imapPort ?? ''} onChange={(e) => updateSmtp('imapPort', e.target.value ? Number(e.target.value) : null)} placeholder="993" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="s-imap-polling">Abfrage-Intervall (Minuten)</Label>
                  <Input
                    id="s-imap-polling"
                    type="number"
                    min={0}
                    placeholder="0 = deaktiviert"
                    value={settings.imapPollingMinutes || ''}
                    onChange={(e) => updateSettings((p) => ({ ...p, imapPollingMinutes: e.target.value ? Number(e.target.value) : 0 }))}
                  />
                  <Hint text="0 = deaktiviert. Empfehlung: 5–15 Minuten." />
                </div>
              </div>
            </div>

            <div className="flex gap-2 mb-5">
              <Button onClick={handleSmtpSave} disabled={saving} type="button">
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                E-Mail-Einstellungen speichern
              </Button>
            </div>

            <div className="rounded-md border p-4 space-y-3">
              <Label className="text-sm font-medium">Verbindung testen</Label>
              <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                <Input value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="Empfänger-Adresse für Test-E-Mail" />
                <Button onClick={handleSmtpTest} disabled={testing || !smtp.host || !testEmail || !smtpPassword} type="button" variant="outline">
                  {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Test senden
                </Button>
              </div>
              <Hint text="Sendet eine kurze Test-E-Mail an die angegebene Adresse." />
            </div>
          </div>
        )}

        {activeTab === 'importexport' && (
          <div>
            <h2 className="text-lg font-semibold mb-1">Import & Export</h2>
            <SectionIntro text="Standardeinstellungen für den Import von Kontaktdaten und den Export von Listen." />

            <h3 className="text-sm font-semibold mb-3">Import</h3>
            <div className="grid gap-4 mb-6">
              <div className="grid gap-1.5 max-w-sm">
                <Label htmlFor="s-import-source">Standardname für Importquelle</Label>
                <Input id="s-import-source" value={settings.import.defaultSourceName} onChange={(e) => updateSettings((p) => ({ ...p, import: { ...p.import, defaultSourceName: e.target.value } }))} />
                <Hint text="Erscheint in Vorschau und Protokoll, wenn keine Datei gewählt wurde." />
              </div>
            </div>

            <div className="border-t pt-5 mb-6">
              <h3 className="text-sm font-semibold mb-3">Datenpflege</h3>
              <div className="grid gap-1.5 max-w-sm">
                <Button variant="outline" className="w-fit" onClick={() => setDuplicatesOpen(true)} type="button">
                  Doppelte Kontakte suchen
                </Button>
                <Hint text="Findet Kontakte, die mehrfach vorhanden sind (z. B. nach doppeltem Import), und führt sie zusammen. Vorher wird automatisch eine Sicherung angelegt." />
              </div>
              <DuplicatesDialog open={duplicatesOpen} onOpenChange={setDuplicatesOpen} />
            </div>

            <div className="border-t pt-5">
              <h3 className="text-sm font-semibold mb-3">Export</h3>
              <div className="grid gap-4 max-w-sm">
                <div className="grid gap-1.5">
                  <Label htmlFor="s-export-name">Dateiname (Basis)</Label>
                  <Input id="s-export-name" value={settings.export.fileBaseName} onChange={(e) => updateSettings((p) => ({ ...p, export: { ...p.export, fileBaseName: e.target.value } }))} />
                  <Hint text="Der Dateiname der exportierten Datei (ohne Endung)." />
                </div>
                <label className="flex items-center justify-between gap-4 text-sm">
                  <div>
                    <span>Nur vollständige Adressen</span>
                    <p className="text-xs text-muted-foreground">Kontakte ohne Straße/PLZ/Ort werden übersprungen.</p>
                  </div>
                  <Switch checked={settings.export.onlyCompleteAddress} onCheckedChange={(c) => updateSettings((p) => ({ ...p, export: { ...p.export, onlyCompleteAddress: c } }))} />
                </label>
                <label className="flex items-center justify-between gap-4 text-sm">
                  <div>
                    <span>Deduplizieren</span>
                    <p className="text-xs text-muted-foreground">Kontakte, die in mehreren Listen vorkommen, nur einmal exportieren.</p>
                  </div>
                  <Switch checked={settings.export.dedupeAcrossLists} onCheckedChange={(c) => updateSettings((p) => ({ ...p, export: { ...p.export, dedupeAcrossLists: c } }))} />
                </label>
                <div className="grid gap-1.5">
                  <Label>Exportformat</Label>
                  <Select value={settings.export.defaultFormat} onValueChange={(v) => updateSettings((p) => ({ ...p, export: { ...p.export, defaultFormat: v as 'csv' | 'tsv' } }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="csv">CSV</SelectItem>
                      <SelectItem value="tsv">TSV</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'darstellung' && (
          <div>
            <h2 className="text-lg font-semibold mb-1">Darstellung</h2>
            <SectionIntro text="Passen Sie das Erscheinungsbild der Anwendung an." />
            <ThemeToggle />
            <div className="mt-8 border-t border-border pt-6">
              <UpdateSection />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function ThemeToggle() {
  const [mode, setMode] = useState<'light' | 'dark'>(() => {
    const saved = window.localStorage.getItem('theme_mode')
    return saved === 'dark' ? 'dark' : 'light'
  })

  const toggle = (next: 'light' | 'dark') => {
    setMode(next)
    window.localStorage.setItem('theme_mode', next)
    document.documentElement.classList.toggle('dark', next === 'dark')
  }

  return (
    <div className="grid gap-3 max-w-sm">
      <Label>Farbschema</Label>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => toggle('light')}
          className={cn(
            'flex items-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium transition-colors',
            mode === 'light' ? 'border-primary bg-secondary text-secondary-foreground' : 'border-border text-muted-foreground hover:text-foreground'
          )}
        >
          <Sun className="h-4 w-4" /> Hell
        </button>
        <button
          type="button"
          onClick={() => toggle('dark')}
          className={cn(
            'flex items-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium transition-colors',
            mode === 'dark' ? 'border-primary bg-secondary text-secondary-foreground' : 'border-border text-muted-foreground hover:text-foreground'
          )}
        >
          <Moon className="h-4 w-4" /> Dunkel
        </button>
      </div>
    </div>
  )
}

function UpdateSection() {
  const [currentVersion, setCurrentVersion] = useState<string>('')
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    getVersion().then(setCurrentVersion).catch(() => {})
  }, [])

  const handleCheck = async () => {
    setChecking(true)
    try {
      const update = await checkForUpdate()
      if (!update) {
        toast.success('Sie verwenden bereits die neueste Version.')
        return
      }
      toast.info(`Neue Version verfügbar: ${update.version}`, {
        description: update.body || undefined,
        duration: Infinity,
        action: {
          label: 'Installieren',
          onClick: () => { void installUpdate(update) },
        },
        cancel: { label: 'Später', onClick: () => {} },
      })
    } catch (err) {
      toast.error(`Update-Prüfung fehlgeschlagen: ${err}`)
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="grid gap-3 max-w-sm">
      <Label>Aktualisierungen</Label>
      <Hint text={currentVersion ? `Installierte Version: ${currentVersion}` : 'Version wird geladen…'} />
      <div>
        <Button variant="outline" onClick={handleCheck} disabled={checking}>
          {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Nach Updates suchen
        </Button>
      </div>
      <Hint text="Ihre Kontakte und Einstellungen bleiben bei einer Aktualisierung erhalten." />
    </div>
  )
}
