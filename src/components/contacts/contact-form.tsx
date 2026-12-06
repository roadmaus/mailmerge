import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { CircleAlert, CircleCheck, Link2, ListFilter, Plus, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { getContacts, getNewsletterOptOut, setNewsletterOptOut, type Contact, type ListRecord, type PartnerInfo } from '@/lib/api'
import { formatFullAddress, partnerInfoFromContact, sameAddress } from '@/lib/format'
import { isValidIban, isValidMandateReference, mandateReferenceKey, normalizeDate, normalizeIban, parseAmount, suggestMandateReference } from '@/lib/sepa-validate'
import { evaluateSepaRow } from '@/lib/sepa-xml'
import { DEFAULT_VERWENDUNGSZWECK, todayGerman } from '@/lib/member-defaults'

function FieldError({ text }: { text: string | null }) {
  return text ? <p className="text-xs text-destructive">{text}</p> : null
}

function FieldHint({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'warning' }) {
  return <p className={`text-xs ${tone === 'warning' ? 'text-amber-600 dark:text-amber-500' : 'text-muted-foreground'}`}>{children}</p>
}

function HintAction({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button className="font-medium text-foreground underline underline-offset-2 hover:no-underline" onClick={onClick} type="button">
      {children}
    </button>
  )
}

const NO_REFERENCES: ReadonlyMap<string, string> = new Map()

const ANREDE_OPTIONS = ['Frau', 'Herr']
const ZAHLUNGSART_OPTIONS = ['Bankeinzug', 'gegen Rechnung', 'Barzahler']

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-border/60 pt-5 first:border-t-0 first:pt-0">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  )
}

function Field({ id, label, className, children }: { id: string; label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`grid content-start gap-1.5 ${className ?? ''}`}>
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}

/** Reveals fields that are rarely filled in. */
function MoreFields({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      className="flex w-fit items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
      onClick={onClick}
      type="button"
    >
      <Plus className="h-3.5 w-3.5" />
      {label}
    </button>
  )
}

/** A dropdown of the usual values that still allows any other text ("Andere …"). */
function ChoiceField({ id, value, options, onChange }: { id: string; value: string; options: string[]; onChange: (v: string) => void }) {
  const [freeText, setFreeText] = useState(false)
  if (freeText || (value !== '' && !options.includes(value))) {
    return (
      <div className="flex gap-1.5">
        <Input id={id} autoFocus={freeText} onChange={(e) => onChange(e.target.value)} value={value} />
        <Button
          aria-label="Aus Liste wählen"
          className="shrink-0"
          onClick={() => { setFreeText(false); onChange('') }}
          size="icon"
          title="Aus Liste wählen"
          type="button"
          variant="ghost"
        >
          <ListFilter className="h-4 w-4" />
        </Button>
      </div>
    )
  }
  return (
    <Select
      onValueChange={(v) => {
        if (v === '__other__') setFreeText(true)
        else onChange(v === '__none__' ? '' : v)
      }}
      value={value || '__none__'}
    >
      <SelectTrigger id={id}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="__none__">—</SelectItem>
        {options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
        <SelectItem value="__other__">Andere …</SelectItem>
      </SelectContent>
    </Select>
  )
}

function groupIban(raw: string): string {
  return normalizeIban(raw).replace(/(.{4})(?=.)/g, '$1 ')
}

/** IBAN input shown in groups of four. The value passed up has no spaces. */
function IbanInput({ id, value, invalid, onChange }: { id: string; value: string; invalid: boolean; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  // Number of IBAN characters left of the caret, so regrouping does not move it.
  const caret = useRef<number | null>(null)
  const display = groupIban(value)
  useLayoutEffect(() => {
    const el = ref.current
    if (caret.current === null || !el) return
    let pos = 0
    for (let seen = 0; pos < display.length && seen < caret.current; pos++) {
      if (display[pos] !== ' ') seen++
    }
    el.setSelectionRange(pos, pos)
    caret.current = null
  })
  return (
    <Input
      id={id}
      ref={ref}
      aria-invalid={invalid}
      autoCapitalize="characters"
      autoComplete="off"
      className="font-mono tracking-wide"
      inputMode="text"
      onChange={(e) => {
        const before = e.target.value.slice(0, e.target.selectionStart ?? e.target.value.length)
        caret.current = before.replace(/\s+/g, '').length
        onChange(normalizeIban(e.target.value))
      }}
      placeholder="DE00 0000 0000 0000 0000 00"
      spellCheck={false}
      value={display}
    />
  )
}

/** Search-and-pick of an existing contact to link as partner. Contacts that are already part of a couple are left out. */
function PartnerPicker({ ownId, onPick }: { ownId?: string | null; onPick: (partner: PartnerInfo) => void }) {
  const [open, setOpen] = useState(false)
  const [candidates, setCandidates] = useState<Contact[] | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    getContacts({})
      .then((all) => {
        if (!cancelled) setCandidates(all.filter((c) => c.id !== ownId && c.contactType === 'person' && !c.partner))
      })
      .catch(() => toast.error('Kontakte konnten nicht geladen werden.'))
    return () => { cancelled = true }
  }, [open, ownId])

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <Button size="sm" type="button" variant="outline">
          <Link2 className="mr-1.5 h-3.5 w-3.5" />
          Kontakt verknüpfen
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <Command>
          <CommandInput placeholder="Name oder Ort suchen" />
          <CommandList>
            <CommandEmpty>{candidates === null ? 'Lädt...' : 'Kein passender Kontakt.'}</CommandEmpty>
            <CommandGroup>
              {(candidates ?? []).map((c) => {
                const info = partnerInfoFromContact(c)
                return (
                  <CommandItem
                    key={c.id}
                    onSelect={() => { onPick(info); setOpen(false) }}
                    value={`${info.name} ${c.ort ?? ''} ${c.id}`}
                  >
                    <span className="truncate">{info.name || '(ohne Namen)'}</span>
                    {c.ort && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{c.ort}</span>}
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export type ContactFormState = {
  mitgliedsnummer: string
  organisation: string
  anrede: string
  titel: string
  vorname: string
  nachname: string
  strasse: string
  plz: string
  ort: string
  email: string
  telefonPrivat: string
  telefonGeschaeftlich: string
  telefonMobil: string
  fax: string
  eintrittsdatum: string
  mitgliedsstatus: string
  gruppe1: string
  funktion1: string
  mandatsreferenz: string
  datumSepaMandat: string
  iban: string
  kontoinhaber: string
  zahlungsart: string
  individuellerBeitrag: string
  verwendungszweck: string
  // Not editable in the form, but carried through so saving does not clear them.
  anfangsdatum1: string
  enddatum1: string
  beitragsart1: string
  ausgeschieden: string
  ausscheidedatum: string
  ausscheidegrund: string
  notizen: string
  listIds: string[]
  /** The contact linked as partner (Paarmitgliedschaft). Saved together with the form. */
  partner: PartnerInfo | null
}

// eslint-disable-next-line react-refresh/only-export-components
export const emptyForm: ContactFormState = {
  mitgliedsnummer: '',
  organisation: '',
  anrede: '',
  titel: '',
  vorname: '',
  nachname: '',
  strasse: '',
  plz: '',
  ort: '',
  email: '',
  telefonPrivat: '',
  telefonGeschaeftlich: '',
  telefonMobil: '',
  fax: '',
  eintrittsdatum: '',
  mitgliedsstatus: '',
  gruppe1: '',
  funktion1: '',
  mandatsreferenz: '',
  datumSepaMandat: '',
  iban: '',
  kontoinhaber: '',
  zahlungsart: '',
  individuellerBeitrag: '',
  verwendungszweck: '',
  anfangsdatum1: '',
  enddatum1: '',
  beitragsart1: '',
  ausgeschieden: '',
  ausscheidedatum: '',
  ausscheidegrund: '',
  notizen: '',
  listIds: [],
  partner: null,
}

export function ContactForm({
  form,
  onChange,
  lists,
  contactId,
  savedMandatsreferenz,
  otherMandatsreferenzen = NO_REFERENCES,
  suggestedMitgliedsnummer,
  otherMitgliedsnummern = NO_REFERENCES,
  onOpenPartner,
  onCreatePartner,
}: {
  form: ContactFormState
  onChange: (next: ContactFormState) => void
  lists: ListRecord[]
  contactId?: string | null
  /** The reference stored for this contact, i.e. the one on the signed mandate. Empty for new contacts. */
  savedMandatsreferenz?: string | null
  /** References of all other contacts (key from `mandateReferenceKey`) mapped to the contact's name. */
  otherMandatsreferenzen?: ReadonlyMap<string, string>
  /** The next free member number that was pre-filled for a new contact. */
  suggestedMitgliedsnummer?: string | null
  /** Member numbers of all other contacts mapped to the contact's name. */
  otherMitgliedsnummern?: ReadonlyMap<string, string>
  /** Opens the linked partner's contact. Left out where leaving the form is not possible. */
  onOpenPartner?: (partnerId: string) => void
  /** Saves this contact and starts a new one that is linked to it as partner. */
  onCreatePartner?: () => void
}) {
  const [optOut, setOptOut] = useState(false)
  const [optOutLoading, setOptOutLoading] = useState(false)
  const [morePhones, setMorePhones] = useState(false)
  const [moreMembership, setMoreMembership] = useState(false)
  const [ownPayment, setOwnPayment] = useState(false)

  useEffect(() => {
    if (!contactId) return
    getNewsletterOptOut(contactId).then(setOptOut)
  }, [contactId])

  const handleOptOutChange = async (checked: boolean) => {
    if (!contactId) return
    setOptOutLoading(true)
    try {
      await setNewsletterOptOut(contactId, checked)
      setOptOut(checked)
      toast.success(checked ? 'Vom Newsletter abgemeldet' : 'Newsletter-Abo aktiviert')
    } catch {
      toast.error('Fehler beim Speichern')
    } finally {
      setOptOutLoading(false)
    }
  }
  const savedReference = savedMandatsreferenz?.trim() ?? ''
  const reference = form.mandatsreferenz.trim()
  const suggestedReference = suggestMandateReference(form.mitgliedsnummer, otherMandatsreferenzen)

  const update = (patch: Partial<ContactFormState>) => {
    const next = { ...form, ...patch }
    // As long as no reference is stored and the user has not typed their own, the reference
    // follows the member number: it appears once a valid IBAN is entered and goes with the IBAN.
    if (('iban' in patch || 'mitgliedsnummer' in patch) && !savedReference && (reference === '' || reference === suggestedReference)) {
      if (!next.iban.trim()) next.mandatsreferenz = ''
      else if (reference !== '' || isValidIban(next.iban)) {
        next.mandatsreferenz = suggestMandateReference(next.mitgliedsnummer, otherMandatsreferenzen) ?? ''
      }
    }
    // A reference that appears brings today's date as signing date with it; the date leaves with
    // the reference again unless it was changed.
    const hadReference = reference !== ''
    const hasReference = next.mandatsreferenz.trim() !== ''
    if (!savedReference && !('datumSepaMandat' in patch)) {
      if (!hadReference && hasReference && !next.datumSepaMandat.trim()) next.datumSepaMandat = todayGerman()
      else if (hadReference && !hasReference && reference === suggestedReference && next.datumSepaMandat === todayGerman()) next.datumSepaMandat = ''
    }
    onChange(next)
  }
  const set = (key: Exclude<keyof ContactFormState, 'partner'>, value: string | string[]) => update({ [key]: value })

  /** A new contact starts with member values filled in; this takes the untouched ones out again. */
  const clearMemberDefaults = () => {
    update({
      mitgliedsnummer: '',
      eintrittsdatum: form.eintrittsdatum === todayGerman() ? '' : form.eintrittsdatum,
      verwendungszweck: form.verwendungszweck === DEFAULT_VERWENDUNGSZWECK ? '' : form.verwendungszweck,
    })
  }

  const toggleList = (listId: string, checked: boolean) => {
    const next = checked
      ? form.listIds.includes(listId) ? form.listIds : [...form.listIds, listId]
      : form.listIds.filter((id) => id !== listId)
    set('listIds', next)
  }

  const ibanError = form.iban.trim() && !isValidIban(form.iban) ? 'IBAN ist ungültig (Prüfziffer).' : null
  const mitgliedsnummer = form.mitgliedsnummer.trim()
  const mitgliedsnummerOwner = mitgliedsnummer ? otherMitgliedsnummern.get(mitgliedsnummer) : undefined
  const referenceOwner = reference ? otherMandatsreferenzen.get(mandateReferenceKey(reference)) : undefined
  const referenceError = !reference
    ? null
    : !isValidMandateReference(reference)
      ? 'Höchstens 35 Zeichen aus Buchstaben, Ziffern und - / . : ohne Leerzeichen oder Umlaute.'
      : referenceOwner !== undefined
        ? `Wird bereits bei ${referenceOwner || 'einem anderen Kontakt'} verwendet.`
        : null
  const referenceChanged = savedReference !== '' && reference !== savedReference
  const referenceIsSuggested = !savedReference && reference !== '' && reference === suggestedReference
  const eintrittsdatumError = form.eintrittsdatum.trim() && !normalizeDate(form.eintrittsdatum) ? 'Datum als TT.MM.JJJJ eingeben.' : null
  const mandatDatumError = form.datumSepaMandat.trim() && !normalizeDate(form.datumSepaMandat) ? 'Datum als TT.MM.JJJJ eingeben.' : null
  const betragError = form.individuellerBeitrag.trim() && parseAmount(form.individuellerBeitrag) === null ? 'Betrag in Euro eingeben, z.B. 60,00.' : null


  const showPhones = morePhones || !!form.telefonGeschaeftlich.trim() || !!form.telefonMobil.trim()
  const showFunktion = moreMembership || !!form.funktion1.trim()

  const partner = form.partner
  const hasAddress = [form.strasse, form.plz, form.ort].every((v) => v.trim() !== '')
  const partnerSharesAddress = !!partner && hasAddress && sameAddress(form, partner)
  const partnerAddress = partner ? formatFullAddress(partner).replace('\n', ', ') : ''
  // In a couple one partner usually pays for both: the other one's payment fields stay out of the way.
  const hasOwnPayment = [form.individuellerBeitrag, form.zahlungsart, form.iban, form.kontoinhaber, form.mandatsreferenz, form.datumSepaMandat].some((v) => v.trim() !== '')
  const paidByPartner = !!partner?.pays && !hasOwnPayment && !ownPayment

  // Same checks as the SEPA export, so the form says up front whether this contact can be collected.
  // Composed like the export does it: this is the account holder name the bank file falls back to.
  const contactName = [form.anrede, form.titel, form.vorname, form.nachname, form.organisation].map((p) => p.trim()).filter(Boolean).join(' ')
  const sepaStarted = !!(form.iban.trim() || reference || form.datumSepaMandat.trim())
  const sepaCheck = evaluateSepaRow(
    {
      iban: form.iban,
      kontoinhaber: form.kontoinhaber,
      mandatsreferenz: form.mandatsreferenz,
      datum_sepa_mandat: form.datumSepaMandat,
      individueller_beitrag: form.individuellerBeitrag,
    },
    contactName,
  )
  const sepaProblems = sepaCheck.ok ? [] : sepaCheck.problems
  if (referenceOwner !== undefined) sepaProblems.push('Mandatsreferenz doppelt vergeben')

  return (
    <div className="grid gap-5">
      <Section title="Person">
        <div className="grid grid-cols-2 items-start gap-3">
          <Field id="cf-anrede" label="Anrede">
            <ChoiceField id="cf-anrede" onChange={(v) => set('anrede', v)} options={ANREDE_OPTIONS} value={form.anrede} />
          </Field>
          <Field id="cf-titel" label="Titel">
            <Input id="cf-titel" onChange={(e) => set('titel', e.target.value)} placeholder="z.B. Dr." value={form.titel} />
          </Field>
          <Field id="cf-vorname" label="Vorname">
            <Input id="cf-vorname" onChange={(e) => set('vorname', e.target.value)} value={form.vorname} />
          </Field>
          <Field id="cf-nachname" label="Nachname">
            <Input id="cf-nachname" onChange={(e) => set('nachname', e.target.value)} value={form.nachname} />
          </Field>
          <Field className="col-span-2" id="cf-organisation" label="Organisation">
            <Input id="cf-organisation" onChange={(e) => set('organisation', e.target.value)} value={form.organisation} />
          </Field>
        </div>
      </Section>

      {lists.length > 0 && (
        <Section title="Listen">
          <div className="grid grid-cols-2 gap-2">
            {lists.map((list) => (
              <label className="flex items-center gap-2 text-sm" key={list.id}>
                <Checkbox
                  checked={form.listIds.includes(list.id)}
                  onCheckedChange={(checked) => toggleList(list.id, checked === true)}
                />
                {list.name}
              </label>
            ))}
          </div>
        </Section>
      )}

      <Section title="Adresse">
        <Field id="cf-strasse" label="Straße und Hausnummer">
          <Input id="cf-strasse" onChange={(e) => set('strasse', e.target.value)} value={form.strasse} />
        </Field>
        <div className="grid grid-cols-[7rem_1fr] items-start gap-3">
          <Field id="cf-plz" label="PLZ">
            <Input id="cf-plz" onChange={(e) => set('plz', e.target.value)} value={form.plz} />
          </Field>
          <Field id="cf-ort" label="Ort">
            <Input id="cf-ort" onChange={(e) => set('ort', e.target.value)} value={form.ort} />
          </Field>
        </div>
      </Section>

      <Section title="Kontakt">
        <div className="grid grid-cols-2 items-start gap-3">
          <Field id="cf-email" label="E-Mail">
            <Input id="cf-email" onChange={(e) => set('email', e.target.value)} type="email" value={form.email} />
          </Field>
          <Field id="cf-telefon-privat" label="Telefon">
            <Input id="cf-telefon-privat" onChange={(e) => set('telefonPrivat', e.target.value)} value={form.telefonPrivat} />
          </Field>
          {showPhones && (
            <>
              <Field id="cf-telefon-mobil" label="Telefon mobil">
                <Input id="cf-telefon-mobil" onChange={(e) => { setMorePhones(true); set('telefonMobil', e.target.value) }} value={form.telefonMobil} />
              </Field>
              <Field id="cf-telefon-geschaeftlich" label="Telefon geschäftlich">
                <Input id="cf-telefon-geschaeftlich" onChange={(e) => { setMorePhones(true); set('telefonGeschaeftlich', e.target.value) }} value={form.telefonGeschaeftlich} />
              </Field>
            </>
          )}
        </div>
        {!showPhones && <MoreFields label="Weitere Telefonnummern" onClick={() => setMorePhones(true)} />}
      </Section>

      <Section title="Mitgliedschaft">
        <div className="grid grid-cols-2 items-start gap-3">
          <Field id="cf-mitgliedsnummer" label="Mitgliedsnr.">
            <Input id="cf-mitgliedsnummer" onChange={(e) => set('mitgliedsnummer', e.target.value)} value={form.mitgliedsnummer} />
            {mitgliedsnummerOwner !== undefined ? (
              <FieldHint tone="warning">Ist bereits an {mitgliedsnummerOwner || 'einen anderen Kontakt'} vergeben.</FieldHint>
            ) : suggestedMitgliedsnummer && mitgliedsnummer === suggestedMitgliedsnummer ? (
              <FieldHint>
                Nächste freie Nummer. Kein Mitglied?{' '}
                <HintAction onClick={clearMemberDefaults}>Leeren</HintAction>
              </FieldHint>
            ) : null}
          </Field>
          <Field id="cf-mitgliedsstatus" label="Status">
            <Select onValueChange={(v) => set('mitgliedsstatus', v === '__none__' ? '' : v)} value={form.mitgliedsstatus || '__none__'}>
              <SelectTrigger id="cf-mitgliedsstatus"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">—</SelectItem>
                <SelectItem value="aktiv">Aktiv</SelectItem>
                <SelectItem value="passiv">Passiv</SelectItem>
                <SelectItem value="kein">Kein Mitglied</SelectItem>
                <SelectItem value="ehren">Ehrenmitglied</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field id="cf-eintrittsdatum" label="Eintrittsdatum">
            <DateField id="cf-eintrittsdatum" invalid={!!eintrittsdatumError} onChange={(v) => set('eintrittsdatum', v)} value={form.eintrittsdatum} />
            <FieldError text={eintrittsdatumError} />
          </Field>
          <Field id="cf-gruppe1" label="Gruppe">
            <Input id="cf-gruppe1" onChange={(e) => set('gruppe1', e.target.value)} value={form.gruppe1} />
          </Field>
          {showFunktion && (
            <Field className="col-span-2" id="cf-funktion1" label="Funktion">
              <Input id="cf-funktion1" onChange={(e) => { setMoreMembership(true); set('funktion1', e.target.value) }} value={form.funktion1} />
            </Field>
          )}
        </div>
        {!showFunktion && <MoreFields label="Funktion im Verein" onClick={() => setMoreMembership(true)} />}
      </Section>

      <Section title="Paarmitgliedschaft">
        {partner ? (
          <>
            <div className="flex items-center gap-3 rounded-xl border bg-muted/30 px-4 py-3">
              <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="grid min-w-0 flex-1 gap-0.5">
                {onOpenPartner ? (
                  <button
                    className="w-fit max-w-full truncate text-left text-sm font-medium underline-offset-2 hover:underline"
                    onClick={() => onOpenPartner(partner.id)}
                    title="Kontakt öffnen"
                    type="button"
                  >
                    {partner.name || '(ohne Namen)'}
                  </button>
                ) : (
                  <span className="truncate text-sm font-medium">{partner.name || '(ohne Namen)'}</span>
                )}
                <span className="truncate text-xs text-muted-foreground">
                  {partnerSharesAddress ? 'Gleiche Adresse: Post geht gemeinsam an beide.' : partnerAddress || 'Keine Adresse hinterlegt'}
                </span>
              </div>
              <Button onClick={() => update({ partner: null })} size="sm" type="button" variant="ghost">Lösen</Button>
            </div>
            {!partnerSharesAddress && (
              <FieldHint>
                Die Adressen unterscheiden sich, beide erhalten eigene Post.
                {partnerAddress && (
                  <>
                    {' '}
                    <HintAction onClick={() => update({ strasse: partner.strasse ?? '', plz: partner.plz ?? '', ort: partner.ort ?? '' })}>
                      Adresse übernehmen
                    </HintAction>
                  </>
                )}
              </FieldHint>
            )}
          </>
        ) : (
          <>
            <FieldHint>
              Für zwei Personen, die gemeinsam Mitglied sind. Beide bleiben eigene Kontakte; Post an dieselbe Adresse geht gemeinsam an beide.
            </FieldHint>
            <div className="flex flex-wrap gap-2">
              <PartnerPicker onPick={(picked) => update({ partner: picked })} ownId={contactId} />
              {onCreatePartner && (
                <Button onClick={onCreatePartner} size="sm" title="Speichert diesen Kontakt und legt die zweite Person an" type="button" variant="outline">
                  <UserPlus className="mr-1.5 h-3.5 w-3.5" />
                  Neue Person anlegen
                </Button>
              )}
            </div>
          </>
        )}
      </Section>

      <Section title="Beitrag">
        {paidByPartner ? (
          <FieldHint>
            Der Beitrag läuft über {partner?.name || 'den verknüpften Kontakt'}.{' '}
            <HintAction onClick={() => setOwnPayment(true)}>Eigenen Beitrag erfassen</HintAction>
          </FieldHint>
        ) : (
        <>
        <div className="grid grid-cols-2 items-start gap-3">
          <Field id="cf-beitrag" label="Beitrag (€)">
            <Input id="cf-beitrag" aria-invalid={!!betragError} inputMode="decimal" placeholder="z.B. 60,00" onChange={(e) => set('individuellerBeitrag', e.target.value)} value={form.individuellerBeitrag} />
            <FieldError text={betragError} />
          </Field>
          <Field id="cf-zahlungsart" label="Zahlungsart">
            <ChoiceField id="cf-zahlungsart" onChange={(v) => set('zahlungsart', v)} options={ZAHLUNGSART_OPTIONS} value={form.zahlungsart} />
          </Field>
        </div>

        <div className="grid gap-3 rounded-xl border bg-muted/30 p-4">
          <div className="grid gap-1">
            <p className="text-sm font-medium">SEPA-Lastschrift</p>
            {!sepaStarted ? (
              <p className="text-xs text-muted-foreground">Kein Mandat hinterlegt. Mit der IBAN beginnen.</p>
            ) : sepaProblems.length === 0 ? (
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-500">
                <CircleCheck className="h-3.5 w-3.5 shrink-0" />
                Bereit für den Lastschrifteinzug.
              </p>
            ) : (
              <p className="flex items-start gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-500">
                <CircleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>Noch kein Einzug möglich: {sepaProblems.join(', ')}.</span>
              </p>
            )}
          </div>
          <Field id="cf-iban" label="IBAN">
            <IbanInput id="cf-iban" invalid={!!ibanError} onChange={(v) => set('iban', v)} value={form.iban} />
            <FieldError text={ibanError} />
          </Field>
          <Field id="cf-kontoinhaber" label="Kontoinhaber">
            <Input id="cf-kontoinhaber" onChange={(e) => set('kontoinhaber', e.target.value)} placeholder={contactName || undefined} value={form.kontoinhaber} />
            {!form.kontoinhaber.trim() && contactName && sepaStarted && (
              <FieldHint>Leer lassen, wenn das Konto dem Mitglied selbst gehört.</FieldHint>
            )}
          </Field>
          <div className="grid grid-cols-2 items-start gap-3">
            <Field id="cf-mandatsreferenz" label="Mandatsreferenz">
              <Input id="cf-mandatsreferenz" aria-invalid={!!referenceError} onChange={(e) => set('mandatsreferenz', e.target.value)} value={form.mandatsreferenz} />
              <FieldError text={referenceError} />
              {referenceChanged ? (
                <FieldHint tone="warning">
                  Auf dem unterschriebenen Mandat steht {savedReference}. Nur ändern, wenn ein neues Mandat vorliegt.{' '}
                  <HintAction onClick={() => set('mandatsreferenz', savedReference)}>Zurücksetzen</HintAction>
                </FieldHint>
              ) : referenceIsSuggested ? (
                <FieldHint>Automatisch aus der Mitgliedsnr. erzeugt. Bitte so auf das Mandat übernehmen.</FieldHint>
              ) : !reference && isValidIban(form.iban) && suggestedReference ? (
                <FieldHint>
                  Vorschlag: {suggestedReference}{' '}
                  <HintAction onClick={() => set('mandatsreferenz', suggestedReference)}>Übernehmen</HintAction>
                </FieldHint>
              ) : !reference && isValidIban(form.iban) ? (
                <FieldHint>Mit einer Mitgliedsnr. wird die Referenz automatisch vorgeschlagen.</FieldHint>
              ) : null}
            </Field>
            <Field id="cf-datum-sepa-mandat" label="Unterschrieben am">
              <DateField disableFuture id="cf-datum-sepa-mandat" invalid={!!mandatDatumError} onChange={(v) => set('datumSepaMandat', v)} value={form.datumSepaMandat} />
              <FieldError text={mandatDatumError} />
              {referenceIsSuggested && form.datumSepaMandat === todayGerman() && (
                <FieldHint>Heute eingetragen. Bitte mit dem Datum auf dem Mandat abgleichen.</FieldHint>
              )}
            </Field>
          </div>
          <Field id="cf-verwendungszweck" label="Verwendungszweck">
            <Input id="cf-verwendungszweck" maxLength={140} placeholder="z.B. Mitgliedsbeitrag" onChange={(e) => set('verwendungszweck', e.target.value)} value={form.verwendungszweck} />
          </Field>
        </div>
        </>
        )}
      </Section>

      <Section title="Notizen">
        <Textarea aria-label="Notizen" id="cf-notizen" onChange={(e) => set('notizen', e.target.value)} rows={3} value={form.notizen} />
      </Section>

      {contactId && (
        <Section title="Newsletter">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={optOut} disabled={optOutLoading} onCheckedChange={handleOptOutChange} />
            Vom Newsletter abgemeldet
          </label>
        </Section>
      )}
    </div>
  )
}
