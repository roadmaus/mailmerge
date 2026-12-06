import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Loader2, Mail, MailWarning, MailX, Minus, RefreshCw, TrendingUp, Users } from 'lucide-react'
import { toast } from 'sonner'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Line, Area, ComposedChart, CartesianGrid } from 'recharts'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { clearEmailBounce, getCampaignDetail, getCampaigns, getCampaignStats, getEmailBounces, getSmtpSettings, getSmtpPassword, processInboxMails, type CampaignStats, type EmailBounce, type MailCampaign, type MailCampaignRecipient } from '@/lib/api'
import { uiDe } from '@/lib/i18n_de'

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch {
    return iso
  }
}

function deliveryRate(sent: number, total: number): string {
  if (total === 0) return '—'
  return `${Math.round((sent / total) * 100)}%`
}

function deliveryRateNum(sent: number, total: number): number {
  if (total === 0) return 0
  return Math.round((sent / total) * 100)
}

// ── Trend helpers ────────────────────────────────────────────────────────

type TrendData = { current: number; previous: number }

function computeTrend(campaigns: MailCampaign[], extractor: (c: MailCampaign) => number): TrendData {
  const now = Date.now()
  const d30 = 30 * 24 * 60 * 60 * 1000
  let current = 0, previous = 0
  for (const c of campaigns) {
    const t = new Date(c.sentAt).getTime()
    const age = now - t
    if (age <= d30) current += extractor(c)
    else if (age <= d30 * 2) previous += extractor(c)
  }
  return { current, previous }
}

function TrendBadge({ current, previous }: TrendData) {
  if (previous === 0 && current === 0) return null
  if (previous === 0) return <span className="text-xs text-chart-1">+{current}</span>
  const pct = Math.round(((current - previous) / previous) * 100)
  if (pct === 0) return <span className="flex items-center gap-0.5 text-xs text-muted-foreground"><Minus className="h-3 w-3" />0%</span>
  if (pct > 0) return <span className="flex items-center gap-0.5 text-xs text-chart-1"><ArrowUp className="h-3 w-3" />+{pct}%</span>
  return <span className="flex items-center gap-0.5 text-xs text-destructive"><ArrowDown className="h-3 w-3" />{pct}%</span>
}

// ── Chart data helpers ───────────────────────────────────────────────────

type MonthlyBar = { month: string; sentOk: number; sentFailed: number }
type RateLine = { month: string; rate: number; optedOut: number }

function buildMonthlyData(campaigns: MailCampaign[]): { bars: MonthlyBar[]; lines: RateLine[] } {
  const monthMap = new Map<string, { ok: number; failed: number; optedOut: number; bounced: number }>()

  const sorted = [...campaigns].sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime())
  for (const c of sorted) {
    const d = new Date(c.sentAt)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const existing = monthMap.get(key) ?? { ok: 0, failed: 0, optedOut: 0, bounced: 0 }
    existing.ok += c.sentOk
    existing.bounced += c.bounced
    existing.failed += c.sentFailed
    existing.optedOut += c.optedOutCount
    monthMap.set(key, existing)
  }

  const bars: MonthlyBar[] = []
  const lines: RateLine[] = []
  let cumulativeOptOut = 0

  for (const [month, data] of monthMap) {
    const label = new Date(month + '-01').toLocaleDateString('de-DE', { month: 'short', year: '2-digit' })
    bars.push({ month: label, sentOk: data.ok, sentFailed: data.failed })
    cumulativeOptOut += data.optedOut
    const total = data.ok + data.failed
    lines.push({ month: label, rate: total > 0 ? Math.round(((data.ok - data.bounced) / total) * 100) : 0, optedOut: cumulativeOptOut })
  }

  return { bars, lines }
}

// ── Campaign row (unchanged) ─────────────────────────────────────────────

function CampaignRow({ campaign }: { campaign: MailCampaign }) {
  const [expanded, setExpanded] = useState(false)
  const [recipients, setRecipients] = useState<MailCampaignRecipient[]>([])
  const [loading, setLoading] = useState(false)

  const toggleExpand = async () => {
    if (!expanded && recipients.length === 0) {
      setLoading(true)
      try {
        const data = await getCampaignDetail(campaign.id)
        setRecipients(data)
      } finally {
        setLoading(false)
      }
    }
    setExpanded(!expanded)
  }

  const listNames: string[] = campaign.listNames ? JSON.parse(campaign.listNames) : []
  // Delivered means accepted by the server and not bounced afterwards.
  const rate = deliveryRateNum(campaign.sentOk - campaign.bounced, campaign.totalRecipients)

  return (
    <>
      <TableRow className="cursor-pointer hover:bg-muted/50" onClick={toggleExpand}>
        <TableCell className="w-8">
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </TableCell>
        <TableCell className="text-xs text-muted-foreground">{formatDate(campaign.sentAt)}</TableCell>
        <TableCell className="text-sm">{campaign.templateName ?? '—'}</TableCell>
        <TableCell className="max-w-48 truncate text-sm">{campaign.subject ?? '—'}</TableCell>
        <TableCell className="text-sm">{listNames.join(', ') || '—'}</TableCell>
        <TableCell className="text-right text-sm">{campaign.totalRecipients}</TableCell>
        <TableCell className="text-right text-sm text-chart-1">{campaign.sentOk}</TableCell>
        <TableCell className="text-right text-sm text-destructive">{campaign.sentFailed}</TableCell>
        <TableCell className="text-right text-sm text-chart-2">{campaign.bounced}</TableCell>
        <TableCell className="text-right text-sm">
          <div className="flex items-center justify-end gap-2">
            <div className="h-2 w-16 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-chart-1 transition-all"
                style={{ width: `${rate}%` }}
              />
            </div>
            <span className="w-10 text-right">{rate}%</span>
          </div>
        </TableCell>
      </TableRow>
      {expanded && (
        <TableRow>
          <TableCell colSpan={10} className="bg-muted/30 p-0">
            {loading ? (
              <p className="px-4 py-3 text-xs text-muted-foreground">Lade...</p>
            ) : recipients.length === 0 ? (
              <p className="px-4 py-3 text-xs text-muted-foreground">Keine Empfänger-Details vorhanden.</p>
            ) : (
              <div className="max-h-64 overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">{uiDe.metriken.email}</TableHead>
                      <TableHead className="text-xs">{uiDe.metriken.status}</TableHead>
                      <TableHead className="text-xs">{uiDe.metriken.fehler}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recipients.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="text-xs">{r.email}</TableCell>
                        <TableCell>
                          {r.bouncedAt ? (
                            <Badge variant="secondary" className="text-[10px]">{uiDe.metriken.unzustellbar}</Badge>
                          ) : (
                            <Badge variant={r.status === 'sent' ? 'default' : 'destructive'} className="text-[10px]">
                              {r.status === 'sent' ? 'Gesendet' : 'Fehlgeschlagen'}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="max-w-64 truncate text-xs text-muted-foreground" title={r.bounceReason ?? r.errorMessage ?? undefined}>{r.bounceReason ?? r.errorMessage ?? '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {campaign.optedOutCount > 0 && (
              <p className="px-4 pb-2 text-xs text-chart-2">{campaign.optedOutCount} {uiDe.metriken.optOutHinweis}</p>
            )}
          </TableCell>
        </TableRow>
      )}
    </>
  )
}

// ── Chart tooltip ────────────────────────────────────────────────────────

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium">{label}</p>
      {payload.map((p) => (
        <p key={p.name} style={{ color: p.color }}>{p.name}: {p.value}</p>
      ))}
    </div>
  )
}

// ── Main page ────────────────────────────────────────────────────────────

export default function MetrikenPage() {
  const [stats, setStats] = useState<CampaignStats | null>(null)
  const [campaigns, setCampaigns] = useState<MailCampaign[]>([])
  const [loading, setLoading] = useState(true)
  const [processing, setProcessing] = useState(false)
  const [bounces, setBounces] = useState<EmailBounce[]>([])

  const loadData = () => {
    Promise.all([getCampaignStats(), getCampaigns(), getEmailBounces()]).then(([s, c, b]) => {
      setStats(s)
      setCampaigns(c)
      setBounces(b)
    }).finally(() => setLoading(false))
  }

  const handleClearBounce = async (email: string) => {
    try {
      await clearEmailBounce(email)
      toast.success(`${uiDe.metriken.sperreAufgehoben}: ${email}`)
      loadData()
    } catch (e) {
      toast.error(`Fehler: ${e}`)
    }
  }

  useEffect(() => { loadData() }, [])

  const trends = useMemo(() => {
    if (!campaigns.length) return null
    return {
      campaigns: computeTrend(campaigns, () => 1),
      emails: computeTrend(campaigns, (c) => c.sentOk),
      failed: computeTrend(campaigns, (c) => c.sentFailed),
      optedOut: computeTrend(campaigns, (c) => c.optedOutCount),
    }
  }, [campaigns])

  const chartData = useMemo(() => buildMonthlyData(campaigns), [campaigns])

  const handleProcessUnsubscribes = async () => {
    setProcessing(true)
    try {
      const smtp = await getSmtpSettings()
      const password = await getSmtpPassword()
      if (!smtp.imapHost || !smtp.imapPort || !smtp.username || !password) {
        toast.error(uiDe.metriken.imapNichtKonfiguriert)
        return
      }
      const result = await processInboxMails(smtp.imapHost, smtp.imapPort, smtp.username, password)
      if (result.processed > 0) toast.success(`${result.processed} ${uiDe.metriken.abmeldungenVerarbeitet}`)
      if (result.bounced.length > 0) toast.warning(`${result.bounced.length} ${uiDe.metriken.adressenGesperrt}`, { description: result.bounced.join(', ') })
      if (result.softBounced > 0) toast.info(`${result.softBounced} ${uiDe.metriken.ruecklaeuferNotiert}`)
      if (result.processed > 0 || result.bounced.length > 0 || result.softBounced > 0) {
        loadData()
      } else {
        toast.info(uiDe.metriken.abmeldungenKeine)
      }
      if (result.errors.length > 0) {
        toast.warning(result.errors.join('\n'))
      }
    } catch (e) {
      toast.error(`${uiDe.metriken.abmeldungenFehler}: ${e}`)
    } finally {
      setProcessing(false)
    }
  }

  if (loading) return <p className="text-sm text-muted-foreground">Lade Metriken...</p>

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">{uiDe.metriken.titel}</h1>
        <Button onClick={handleProcessUnsubscribes} disabled={processing} variant="outline" size="sm">
          {processing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
          {uiDe.metriken.abmeldungenVerarbeiten}
        </Button>
      </div>

      {/* KPI cards with trends */}
      {stats && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium">{uiDe.metriken.gesendetKampagnen}</CardTitle>
              <Mail className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalCampaigns}</div>
              {trends && <div className="mt-1"><TrendBadge {...trends.campaigns} /></div>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium">{uiDe.metriken.gesendetEmails}</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalEmailsSent}</div>
              {trends && <div className="mt-1"><TrendBadge {...trends.emails} /></div>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium">{uiDe.metriken.zustellrate}</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {deliveryRate(stats.totalEmailsSent - stats.totalEmailsBounced, stats.totalEmailsSent + stats.totalEmailsFailed)}
              </div>
              {stats.totalEmailsBounced > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">{stats.totalEmailsBounced} {uiDe.metriken.unzustellbar.toLowerCase()}</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-medium">{uiDe.metriken.abmeldungen}</CardTitle>
              <MailX className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalOptedOut}</div>
              {trends && <div className="mt-1"><TrendBadge {...trends.optedOut} /></div>}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Charts — only show when there's data */}
      {chartData.bars.length > 1 && (
        <div className="grid gap-4 md:grid-cols-2">
          {/* Versandverlauf */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">{uiDe.metriken.versandverlauf}</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={chartData.bars}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} className="text-muted-foreground" />
                  <YAxis tick={{ fontSize: 11 }} className="text-muted-foreground" />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar dataKey="sentOk" name={uiDe.metriken.erfolgreich} stackId="a" fill="var(--color-chart-1)" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="sentFailed" name={uiDe.metriken.fehlgeschlagen} stackId="a" fill="var(--color-destructive)" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Zustellrate & Abmeldungen */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">{uiDe.metriken.zustellrateVerlauf}</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={240}>
                <ComposedChart data={chartData.lines}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} className="text-muted-foreground" />
                  <YAxis yAxisId="left" domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" className="text-muted-foreground" />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} className="text-muted-foreground" />
                  <Tooltip content={<ChartTooltip />} />
                  <Area yAxisId="right" dataKey="optedOut" name={`${uiDe.metriken.abmeldungen} (${uiDe.metriken.kumulativ})`} fill="color-mix(in oklch, var(--color-chart-2), transparent 85%)" stroke="var(--color-chart-2)" />
                  <Line yAxisId="left" dataKey="rate" name={uiDe.metriken.zustellrate} stroke="var(--color-chart-1)" strokeWidth={2} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Campaigns table */}
      <div>
        <h2 className="mb-3 text-sm font-medium">{uiDe.metriken.kampagnen}</h2>
        {campaigns.length === 0 ? (
          <p className="text-sm text-muted-foreground">{uiDe.metriken.keineKampagnen}</p>
        ) : (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead className="text-xs">{uiDe.metriken.datum}</TableHead>
                  <TableHead className="text-xs">{uiDe.metriken.vorlage}</TableHead>
                  <TableHead className="text-xs">{uiDe.metriken.betreff}</TableHead>
                  <TableHead className="text-xs">{uiDe.metriken.listen}</TableHead>
                  <TableHead className="text-right text-xs">{uiDe.metriken.empfaenger}</TableHead>
                  <TableHead className="text-right text-xs">{uiDe.metriken.gesendet}</TableHead>
                  <TableHead className="text-right text-xs">{uiDe.metriken.fehlgeschlagen}</TableHead>
                  <TableHead className="text-right text-xs">{uiDe.metriken.unzustellbar}</TableHead>
                  <TableHead className="text-right text-xs">{uiDe.metriken.zustellrate}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.map((c) => <CampaignRow key={c.id} campaign={c} />)}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* Bounced addresses */}
      {bounces.length > 0 && (
        <div>
          <h2 className="mb-1 flex items-center gap-2 text-sm font-medium">
            <MailWarning className="h-4 w-4 text-muted-foreground" />
            {uiDe.metriken.unzustellbareAdressen}
          </h2>
          <p className="mb-3 text-xs text-muted-foreground">{uiDe.metriken.unzustellbarHinweis}</p>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">{uiDe.metriken.email}</TableHead>
                  <TableHead className="text-xs">{uiDe.metriken.kontakt}</TableHead>
                  <TableHead className="text-xs">{uiDe.metriken.status}</TableHead>
                  <TableHead className="text-xs">{uiDe.metriken.grund}</TableHead>
                  <TableHead className="text-xs">{uiDe.metriken.datum}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {bounces.map((b) => {
                  const reason = [b.statusCode, b.reason].filter(Boolean).join(' ')
                  return (
                    <TableRow key={b.email}>
                      <TableCell className="text-xs">{b.email}</TableCell>
                      <TableCell className="text-xs">{b.contactNames ?? '—'}</TableCell>
                      <TableCell>
                        <Badge variant={b.kind === 'hard' ? 'destructive' : 'secondary'} className="text-[10px]">
                          {b.kind === 'hard' ? uiDe.metriken.gesperrt : `${uiDe.metriken.voruebergehend} (${b.bounceCount}×)`}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-72 truncate text-xs text-muted-foreground" title={reason}>{reason || '—'}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{formatDate(b.bouncedAt)}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => handleClearBounce(b.email)}>
                          {uiDe.metriken.sperreAufheben}
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  )
}
