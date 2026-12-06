import { useCallback, useEffect, useRef, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { uiDe } from '@/lib/i18n_de'
import { getDueScheduledMails, getSmtpSettings, getSmtpPassword, processInboxMails, runScheduledMail, SCHEDULED_MAILS_CHANGED_EVENT } from '@/lib/api'
import { getAppSettings } from '@/lib/settings'
import { checkForUpdateOnStartup } from '@/lib/updater'

type ThemeMode = 'light' | 'dark'

const navItems = [
  { to: '/kontakte', label: uiDe.nav.kontakte },
  { to: '/listen', label: uiDe.nav.listen },
  { to: '/import', label: uiDe.nav.import },
  { to: '/export', label: uiDe.nav.export },
  { to: '/umschlaege', label: uiDe.nav.umschlaege },
  { to: '/mail', label: 'E-Mail' },
  { to: '/metriken', label: uiDe.metriken.titel },
  { to: '/einstellungen', label: uiDe.nav.einstellungen },
]

function AppLayout() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'light'
    const saved = window.localStorage.getItem('theme_mode')
    if (saved === 'light' || saved === 'dark') return saved
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', themeMode === 'dark')
    window.localStorage.setItem('theme_mode', themeMode)
  }, [themeMode])

  // Check for app updates once on startup (silent if up to date or offline).
  useEffect(() => {
    void checkForUpdateOnStartup()
  }, [])

  // IMAP polling for unsubscribe emails
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const activeMinutesRef = useRef(0)
  useEffect(() => {
    const poll = async () => {
      try {
        const smtp = await getSmtpSettings()
        const password = await getSmtpPassword()
        if (!smtp.imapHost || !smtp.imapPort || !smtp.username || !password) return
        const result = await processInboxMails(smtp.imapHost, smtp.imapPort, smtp.username, password)
        if (result.processed > 0) {
          toast.success(`${result.processed} ${uiDe.metriken.abmeldungenVerarbeitet}`)
        }
        if (result.bounced.length > 0) {
          toast.warning(`${result.bounced.length} ${uiDe.metriken.adressenGesperrt}`, { description: result.bounced.join(', ') })
        }
        // Each mail that needs a human is reported once, so it must not be dropped here.
        if (result.errors.length > 0) {
          toast.warning(result.errors.join('\n'), { duration: Infinity, closeButton: true })
        }
      } catch { /* silent */ }
    }
    const syncInterval = () => {
      const minutes = getAppSettings().imapPollingMinutes
      if (minutes === activeMinutesRef.current) return
      activeMinutesRef.current = minutes
      if (pollingRef.current) { clearInterval(pollingRef.current); pollingRef.current = null }
      if (minutes > 0) {
        pollingRef.current = setInterval(poll, minutes * 60_000)
      }
    }
    syncInterval()
    // Check if setting changed every 30s (lightweight — only reads localStorage)
    const settingsCheck = setInterval(syncInterval, 30_000)
    const onStorage = (e: StorageEvent) => { if (e.key?.includes('settings')) syncInterval() }
    window.addEventListener('storage', onStorage)
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current)
      clearInterval(settingsCheck)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  // Scheduled newsletters: the app sends them itself, so it has to be running at the time.
  useEffect(() => {
    let running = false
    const check = async () => {
      if (running) return
      running = true
      try {
        const { due, missed } = await getDueScheduledMails()
        for (const mail of missed) {
          toast.warning(`Geplanter Versand verpasst: „${mail.subject}“`, {
            description: 'Die App war zum geplanten Zeitpunkt nicht geöffnet. Unter „E-Mail“ kann der Versand jetzt gestartet oder gelöscht werden.',
            duration: Infinity,
            closeButton: true,
          })
        }
        if (due.length > 0) {
          const smtp = await getSmtpSettings()
          const password = await getSmtpPassword()
          if (!smtp.host || !smtp.fromEmail || !password) {
            toast.error('Geplanter Versand nicht möglich: SMTP ist nicht vollständig eingerichtet.', { id: 'scheduled-mail-smtp' })
          } else {
            const config = { host: smtp.host, port: smtp.port ?? 587, username: smtp.username ?? '', password, encryption: smtp.encryption ?? 'tls', fromName: smtp.fromName ?? '', fromEmail: smtp.fromEmail }
            for (const id of due) {
              window.dispatchEvent(new Event(SCHEDULED_MAILS_CHANGED_EVENT))
              try {
                const res = await runScheduledMail(id, config)
                if (res && res.failed === 0 && !res.cancelled && !res.abortedReason) toast.success(`Geplanter Versand abgeschlossen: ${res.sent} E-Mails gesendet`)
                else if (res) toast.warning(`Geplanter Versand: ${res.sent} von ${res.total} gesendet`, { description: res.abortedReason ?? undefined, duration: Infinity, closeButton: true })
              } catch (e) {
                // Another send is running: the newsletter stays waiting and is tried again on the next check.
                if (!String(e).includes('läuft bereits')) toast.error(`Geplanter Versand fehlgeschlagen: ${e}`, { duration: Infinity, closeButton: true })
              }
            }
          }
        }
        if (due.length > 0 || missed.length > 0) window.dispatchEvent(new Event(SCHEDULED_MAILS_CHANGED_EVENT))
      } catch { /* silent: tried again on the next check */ }
      finally { running = false }
    }
    void check()
    const interval = setInterval(check, 30_000)
    window.addEventListener(SCHEDULED_MAILS_CHANGED_EVENT, check)
    return () => { clearInterval(interval); window.removeEventListener(SCHEDULED_MAILS_CHANGED_EVENT, check) }
  }, [])

  const headerRef = useCallback((node: HTMLElement | null) => {
    if (!node) return
    const update = () => document.documentElement.style.setProperty('--header-height', `${node.offsetHeight}px`)
    update()
    const obs = new ResizeObserver(update)
    obs.observe(node)
    return () => obs.disconnect()
  }, [])

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header ref={headerRef} data-tauri-drag-region className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-sm">
        <div data-tauri-drag-region className="flex h-[38px] items-center pl-24 pr-6">
          <span className="pointer-events-none flex select-none items-baseline gap-1.5">
            <span className="font-serif text-lg font-semibold tracking-tight">{uiDe.appNameFirst}</span>
            <span className="text-[10px] font-semibold tracking-[0.18em] text-primary">{uiDe.appNameSecond}</span>
          </span>
          <div className="flex-1" />
          <button
            aria-label="Hell-Dunkel umschalten"
            className="grid h-8 w-8 place-content-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
            onClick={() => setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            type="button"
          >
            {themeMode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex select-none items-center justify-center gap-0.5 px-6 pb-2">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'relative rounded-md px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground transition-colors hover:text-foreground',
                  isActive && 'bg-secondary text-secondary-foreground'
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}

export default AppLayout
