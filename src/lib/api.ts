import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { getPassword, setPassword, deletePassword } from 'tauri-plugin-keyring-api'

const KEYRING_SERVICE = 'adressmanager-smtp'
const KEYRING_USER = 'default'

export async function getSmtpPassword(): Promise<string | null> {
  try {
    return await getPassword(KEYRING_SERVICE, KEYRING_USER)
  } catch {
    return null
  }
}

export async function saveSmtpPassword(pw: string): Promise<void> {
  if (pw) {
    await setPassword(KEYRING_SERVICE, KEYRING_USER, pw)
  } else {
    try { await deletePassword(KEYRING_SERVICE, KEYRING_USER) } catch { /* ignore if not found */ }
  }
}

export type ContactType = 'person' | 'institution'

export type Contact = {
  id: string
  contactType: ContactType
  mitgliedsnummer: string | null
  organisation: string | null
  anrede: string | null
  titel: string | null
  vorname: string | null
  nachname: string | null
  strasse: string | null
  plz: string | null
  ort: string | null
  email: string | null
  telefonPrivat: string | null
  telefonGeschaeftlich: string | null
  telefonMobil: string | null
  fax: string | null
  eintrittsdatum: string | null
  mitgliedsstatus: string | null
  gruppe1: string | null
  funktion1: string | null
  anfangsdatum1: string | null
  enddatum1: string | null
  mandatsreferenz: string | null
  datumSepaMandat: string | null
  iban: string | null
  kontoinhaber: string | null
  verwendungszweck: string | null
  zahlungsart: string | null
  individuellerBeitrag: string | null
  beitragsart1: string | null
  ausgeschieden: string | null
  ausscheidedatum: string | null
  ausscheidegrund: string | null
  notizen: string | null
  createdAt: string
  updatedAt: string
  seenAt: string | null
  newsletterOptOut: boolean
  listIds: string[]
  /** The other half of a Paarmitgliedschaft. The link is always mutual. */
  partner: PartnerInfo | null
}

export type PartnerInfo = {
  id: string
  name: string
  strasse: string | null
  plz: string | null
  ort: string | null
  /** The partner carries payment data, i.e. pays the joint fee. */
  pays: boolean
}

export type ContactPayload = {
  contactType: ContactType
  mitgliedsnummer?: string | null
  organisation?: string | null
  anrede?: string | null
  titel?: string | null
  vorname?: string | null
  nachname?: string | null
  strasse?: string | null
  plz?: string | null
  ort?: string | null
  email?: string | null
  telefonPrivat?: string | null
  telefonGeschaeftlich?: string | null
  telefonMobil?: string | null
  fax?: string | null
  eintrittsdatum?: string | null
  mitgliedsstatus?: string | null
  gruppe1?: string | null
  funktion1?: string | null
  anfangsdatum1?: string | null
  enddatum1?: string | null
  mandatsreferenz?: string | null
  datumSepaMandat?: string | null
  iban?: string | null
  kontoinhaber?: string | null
  verwendungszweck?: string | null
  zahlungsart?: string | null
  individuellerBeitrag?: string | null
  beitragsart1?: string | null
  ausgeschieden?: string | null
  ausscheidedatum?: string | null
  ausscheidegrund?: string | null
  notizen?: string | null
  listIds: string[]
  /** Linked partner (Paarmitgliedschaft); null or missing removes an existing link. */
  partnerId?: string | null
}

export type ContactQuery = {
  search?: string
  listId?: string
  contactType?: ContactType | ''
  plzFrom?: string
  plzTo?: string
}

export type ListRecord = {
  id: string
  name: string
  createdAt: string
  memberCount: number
}

export type ContactListItem = {
  id: string
  name: string
}

export type CsvPreviewResponse = {
  columns: string[]
  mapping: Record<string, string>
  previewRows: Array<Record<string, string>>
  columnSamples: Record<string, string[]>
  totalRows: number
  formatRecognized: boolean
}

export type SplitConfig = {
  strategy: string
  assignments: Record<string, string>
}

export type SplitColumnPreviewResponse = {
  parts: string[]
  rows: Array<Record<string, string>>
}

export type CsvImportSummary = {
  total: number
  imported: number
  updated: number
  skipped: number
  importedIds: string[]
  updatedIds: string[]
}

export type ImportConflictField = {
  field: string
  fieldLabel: string
  oldValue: string
  newValue: string
}

export type ImportConflict = {
  rowIndex: number
  mitgliedsnummer: string
  contactId: string
  contactName: string
  /** How the row was recognized as this contact, e.g. "Mitgliedsnummer" or "Name + Adresse" */
  matchReason: string
  fields: ImportConflictField[]
  autoResolvable: boolean
}

export type DetectConflictsResponse = {
  conflicts: ImportConflict[]
  newCount: number
  autoUpdateCount: number
  /** Rows recognized as already existing contacts (updated, not duplicated) */
  existingCount: number
  /** Of those, rows with no changes at all */
  unchangedCount: number
  /** Rows that appear more than once in the file itself */
  duplicateRowsInFile: number
}

export type DuplicateGroup = {
  reasons: string[]
  /** Oldest first */
  contacts: Contact[]
  suggestedKeepId: string
}

export type MergeGroupRequest = {
  keepId: string
  mergeIds: string[]
}

export type MergeDuplicatesSummary = {
  mergedGroups: number
  removedContacts: number
  backupFile: string
}

export type ExportPreviewRequest = {
  listIds: string[]
  columns: string[]
  onlyCompleteAddress: boolean
  dedupeAcrossLists: boolean
}

export type ExportPreviewRow = {
  contactId: string
  values: Record<string, string>
}

export type ExportPreviewResponse = {
  totalCandidates: number
  exportedRows: number
  skippedIncompleteAddress: number
  rows: ExportPreviewRow[]
}

// Envelope template types

export type TemplateElementType = 'text' | 'placeholder' | 'image' | 'frankierwelle' | 'line' | 'return_address'

export type TemplateElement = {
  id: string
  type: TemplateElementType
  x: number
  y: number
  width: number
  height: number
  textContent?: string
  placeholderField?: string
  fontFamily?: string
  fontSize?: number
  fontWeight?: 'normal' | 'bold'
  fontStyle?: 'normal' | 'italic'
  color?: string
  textAlign?: 'left' | 'center' | 'right'
  imageSrc?: string
  frankierwelleVariant?: string
  lineDirection?: 'horizontal' | 'vertical'
  lineColor?: string
  lineWidth?: number
  groupId?: string
}

export type EnvelopeTemplateSummary = {
  id: string
  name: string
  formatId: string
  isDefault: boolean
  updatedAt: string
}

export type EnvelopeTemplate = {
  id: string
  name: string
  description: string | null
  formatId: string
  templateJson: string
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

export type EnvelopeContact = {
  id: string
  anrede: string | null
  titel: string | null
  vorname: string | null
  nachname: string | null
  organisation: string | null
  strasse: string | null
  plz: string | null
  ort: string | null
  mitgliedsnummer: string | null
  eintrittsdatum: string | null
  /** Second addressee when a couple at one address shares a piece of mail. */
  partner?: EnvelopePartner | null
}

export type EnvelopePartner = {
  id: string
  anrede: string | null
  titel: string | null
  vorname: string | null
  nachname: string | null
  mitgliedsnummer: string | null
}

export async function getContactsForEnvelopeExport(listIds: string[]) {
  return invoke<EnvelopeContact[]>('get_contacts_for_envelope_export', { listIds })
}

export async function getEnvelopeTemplates() {
  return invoke<EnvelopeTemplateSummary[]>('get_envelope_templates')
}

export async function getEnvelopeTemplate(id: string) {
  return invoke<EnvelopeTemplate>('get_envelope_template', { id })
}

export async function createEnvelopeTemplate(name: string, formatId: string, templateJson: string) {
  return invoke<EnvelopeTemplate>('create_envelope_template', { name, formatId, templateJson })
}

export async function updateEnvelopeTemplate(id: string, name: string, description: string | null, formatId: string, templateJson: string) {
  return invoke<EnvelopeTemplate>('update_envelope_template', { id, name, description, formatId, templateJson })
}

export async function deleteEnvelopeTemplate(id: string) {
  return invoke<void>('delete_envelope_template', { id })
}

export async function duplicateEnvelopeTemplate(id: string, newName: string, targetFormatId?: string) {
  return invoke<EnvelopeTemplate>('duplicate_envelope_template', { id, newName, targetFormatId })
}

export async function listSystemFonts() {
  return invoke<string[]>('list_system_fonts')
}

export async function getFontData(family: string) {
  return invoke<number[]>('get_font_data', { family })
}

export async function getFontDataVariant(family: string, weight: string, style: string) {
  return invoke<number[]>('get_font_data_variant', { family, weight, style })
}

export async function healthcheck() {
  return invoke<string>('healthcheck')
}

export async function getContacts(query: ContactQuery) {
  return invoke<Contact[]>('get_contacts', { query })
}

export async function createContact(payload: ContactPayload) {
  return invoke<Contact>('create_contact', { payload })
}

export async function updateContact(id: string, payload: ContactPayload) {
  return invoke<Contact>('update_contact', { id, payload })
}

export async function deleteContact(id: string) {
  return invoke<void>('delete_contact', { id })
}

export async function getLists() {
  return invoke<ListRecord[]>('get_lists')
}

export async function getListContacts(listId: string) {
  return invoke<ContactListItem[]>('get_list_contacts', { listId })
}

export async function createList(name: string) {
  return invoke<ListRecord>('create_list', { name })
}

export async function renameList(id: string, name: string) {
  return invoke<void>('rename_list', { id, name })
}

export async function deleteList(id: string) {
  return invoke<void>('delete_list', { id })
}

export async function removeContactFromList(listId: string, contactId: string) {
  return invoke<void>('remove_contact_from_list', { listId, contactId })
}

export async function previewCsv(csvText: string) {
  return invoke<CsvPreviewResponse>('preview_csv', { payload: { csvText } })
}

export async function detectImportConflicts(csvText: string, mapping: Record<string, string>, splits?: Record<string, SplitConfig>) {
  return invoke<DetectConflictsResponse>('detect_import_conflicts', { payload: { csvText, mapping, splits: splits ?? {} } })
}

export async function importCsv(csvText: string, targetListIds: string[], mapping: Record<string, string>, splits?: Record<string, SplitConfig>, conflictResolutions?: Record<string, string[]>) {
  return invoke<CsvImportSummary>('import_csv', { payload: { csvText, targetListIds, mapping, splits: splits ?? {}, conflictResolutions: conflictResolutions ?? {} } })
}

export async function findDuplicates() {
  return invoke<DuplicateGroup[]>('find_duplicates')
}

export async function mergeDuplicates(groups: MergeGroupRequest[]) {
  return invoke<MergeDuplicatesSummary>('merge_duplicates', { groups })
}

export async function splitColumnPreview(values: string[], strategy: string) {
  return invoke<SplitColumnPreviewResponse>('split_column_preview', { payload: { values, strategy } })
}

export async function previewExportSelection(payload: ExportPreviewRequest) {
  return invoke<ExportPreviewResponse>('preview_export_selection', { payload })
}

export async function openMailCompose(bcc: string[], subject?: string) {
  return invoke<void>('open_mail_compose', { bcc, subject })
}

// ── Mail templates ─────────────────────────────────────────────────────

export type MailTemplateKind = 'template' | 'mail'

export type MailTemplateSummary = {
  id: string
  name: string
  subject: string | null
  isDefault: boolean
  kind: MailTemplateKind
  updatedAt: string
}

export type MailTemplate = {
  id: string
  name: string
  description: string | null
  subject: string | null
  templateJson: string
  isDefault: boolean
  kind: MailTemplateKind
  createdAt: string
  updatedAt: string
}

export type SmtpSettings = {
  host: string | null
  port: number | null
  username: string | null
  encryption: string | null
  fromName: string | null
  fromEmail: string | null
  imapHost: string | null
  imapPort: number | null
}

export type MailRecipient = {
  contactId: string | null
  email: string
  anrede: string | null
  titel: string | null
  vorname: string | null
  nachname: string | null
  organisation: string | null
  strasse: string | null
  plz: string | null
  ort: string | null
  mitgliedsnummer: string | null
  eintrittsdatum: string | null
  mitgliedsstatus: string | null
}

export type BatchResult = {
  total: number
  sent: number
  failed: number
  errors: string[]
  campaignId: string | null
  /** The user stopped the batch before every recipient was mailed. */
  cancelled: boolean
  /** Set when the batch stopped itself, e.g. after repeated SMTP errors. */
  abortedReason: string | null
}

/** Connection data for the outgoing mail server; must match Rust `SmtpConfig`. */
export type SmtpConfig = {
  host: string
  port: number
  username: string
  password: string
  encryption: string
  fromName: string
  fromEmail: string
}

export type CampaignMeta = {
  templateName: string | null
  templateId: string | null
  listIds: string[] | null
  listNames: string[] | null
  optedOutCount: number | null
}

export type MailBatchProgress = {
  campaignId: string
  total: number
  done: number
  sent: number
  failed: number
  currentEmail: string
}

export type MailCampaign = {
  id: string
  templateId: string | null
  templateName: string | null
  subject: string | null
  listIds: string | null
  listNames: string | null
  totalRecipients: number
  sentOk: number
  sentFailed: number
  optedOutCount: number
  errors: string | null
  sentAt: string
  /** Mails the server accepted but that came back as undeliverable. */
  bounced: number
}

export type MailCampaignRecipient = {
  id: string
  campaignId: string
  contactId: string | null
  email: string
  status: 'sent' | 'failed'
  errorMessage: string | null
  sentAt: string
  bouncedAt: string | null
  bounceReason: string | null
}

export type CampaignStats = {
  totalCampaigns: number
  totalEmailsSent: number
  totalEmailsFailed: number
  totalOptedOut: number
  /** Sent mails that came back as undeliverable. */
  totalEmailsBounced: number
  /** Addresses currently excluded from newsletters after bouncing. */
  totalSuppressedAddresses: number
}

export type EmailBounce = {
  email: string
  /** 'hard': excluded from newsletters. 'soft': bounced, still mailed. */
  kind: 'hard' | 'soft'
  statusCode: string | null
  reason: string | null
  bouncedAt: string
  bounceCount: number
  contactNames: string | null
}

export async function getMailTemplates(kind?: MailTemplateKind) {
  return invoke<MailTemplateSummary[]>('get_mail_templates', { kind })
}

export async function getMailTemplate(id: string) {
  return invoke<MailTemplate>('get_mail_template', { id })
}

export async function createMailTemplate(name: string, subject: string | null, templateJson: string, kind?: MailTemplateKind) {
  return invoke<MailTemplate>('create_mail_template', { name, subject, templateJson, kind })
}

export async function updateMailTemplate(id: string, name: string, description: string | null, subject: string | null, templateJson: string) {
  return invoke<MailTemplate>('update_mail_template', { id, name, description, subject, templateJson })
}

export async function deleteMailTemplate(id: string) {
  return invoke<void>('delete_mail_template', { id })
}

export async function duplicateMailTemplate(id: string, newName: string) {
  return invoke<MailTemplate>('duplicate_mail_template', { id, newName })
}

export async function getSmtpSettings() {
  return invoke<SmtpSettings>('get_smtp_settings')
}

export async function saveSmtpSettings(settings: SmtpSettings) {
  return invoke<void>('save_smtp_settings', { settings })
}

export async function compileMjml(mjml: string) {
  return invoke<string>('compile_mjml', { mjml })
}

export async function sendMail(host: string, port: number, username: string, password: string, encryption: string, fromName: string, fromEmail: string, to: string, subject: string, htmlBody: string) {
  return invoke<void>('send_mail', { host, port, username, password, encryption, fromName, fromEmail, to, subject, htmlBody })
}

export async function sendTestMail(host: string, port: number, username: string, password: string, encryption: string, fromName: string, fromEmail: string, to: string) {
  return invoke<void>('send_test_mail', { host, port, username, password, encryption, fromName, fromEmail, to })
}

/**
 * Sends the newsletter in the background. Progress arrives through
 * `onMailBatchProgress`; `cancelMailBatch` stops it. With `resumeCampaignId`
 * only recipients who have not received that campaign yet are mailed.
 */
export async function sendMailBatch(
  smtp: SmtpConfig, recipients: MailRecipient[], subjectTemplate: string, mjmlTemplate: string,
  meta: CampaignMeta, delayMs: number, resumeCampaignId?: string | null,
) {
  return invoke<BatchResult>('send_mail_batch', {
    smtp, recipients, subjectTemplate, mjmlTemplate, meta, delayMs, resumeCampaignId: resumeCampaignId ?? null,
  })
}

export async function cancelMailBatch() {
  return invoke<void>('cancel_mail_batch')
}

export function onMailBatchProgress(handler: (progress: MailBatchProgress) => void): Promise<UnlistenFn> {
  return listen<MailBatchProgress>('mail-batch-progress', (event) => handler(event.payload))
}

/** Sends one mail exactly as a recipient would get it, personalised with `sample`, without logging a campaign. */
export async function sendCampaignTestMail(smtp: SmtpConfig, to: string, sample: MailRecipient, subjectTemplate: string, mjmlTemplate: string) {
  return invoke<void>('send_campaign_test_mail', { smtp, to, sample, subjectTemplate, mjmlTemplate })
}

/** Who a newsletter to the given lists goes to, and who is left out. */
export type MailAudience = {
  recipients: MailRecipient[]
  /** Contacts left out because they unsubscribed. */
  optedOutCount: number
  /** Contacts left out because their address bounced. */
  bouncedCount: number
  /** Contacts left out because another recipient has the same address. */
  duplicateCount: number
}

export async function getMailAudience(listIds: string[]) {
  return invoke<MailAudience>('get_mail_audience', { listIds })
}

/** A newsletter to be sent later. Content is fixed when scheduled; recipients are resolved when it is sent. */
export type ScheduledMail = {
  id: string
  templateId: string | null
  templateName: string | null
  subject: string
  listIds: string[]
  listNames: string[]
  sendAt: string
  status: 'pending' | 'sending' | 'sent' | 'failed' | 'missed'
  campaignId: string | null
  error: string | null
  createdAt: string
}

export async function scheduleMail(args: {
  templateId: string | null, templateName: string | null, subject: string, mjml: string,
  listIds: string[], listNames: string[], delayMs: number, sendAt: string,
}) {
  return invoke<ScheduledMail>('schedule_mail', args)
}

export async function getScheduledMails() {
  return invoke<ScheduledMail[]>('get_scheduled_mails')
}

export async function deleteScheduledMail(id: string) {
  return invoke<void>('delete_scheduled_mail', { id })
}

/** Makes a waiting or missed newsletter due right away; the scheduler sends it on its next check. */
export async function sendScheduledMailNow(id: string) {
  return invoke<void>('send_scheduled_mail_now', { id })
}

export type DueScheduledMails = {
  due: string[]
  /** Newsletters just found to be too late to send automatically. */
  missed: ScheduledMail[]
}

export async function getDueScheduledMails() {
  return invoke<DueScheduledMails>('get_due_scheduled_mails')
}

/** Sends a due scheduled newsletter; resolves to null when it was not waiting any more. */
export async function runScheduledMail(id: string, smtp: SmtpConfig) {
  return invoke<BatchResult | null>('run_scheduled_mail', { id, smtp })
}

/** Fired on `window` whenever the list of scheduled newsletters may have changed. */
export const SCHEDULED_MAILS_CHANGED_EVENT = 'adressmanager:scheduled-mails-changed'

export async function setNewsletterOptOut(contactId: string, optOut: boolean) {
  return invoke<void>('set_newsletter_opt_out', { contactId, optOut })
}

export async function getNewsletterOptOut(contactId: string) {
  return invoke<boolean>('get_newsletter_opt_out', { contactId })
}

export async function markContactSeen(contactId: string) {
  return invoke<void>('mark_contact_seen', { contactId })
}

export type InboxResult = {
  /** Number of unsubscribe mails that led to an opt-out. */
  processed: number
  contactIds: string[]
  /** Addresses that are excluded from newsletters from now on. */
  bounced: string[]
  /** Bounces that were noted without excluding the address. */
  softBounced: number
  errors: string[]
}

/** Checks the inbox for unsubscribe mails and bounces. */
export async function processInboxMails(imapHost: string, imapPort: number, username: string, password: string) {
  return invoke<InboxResult>('process_inbox_mails', { imapHost, imapPort, username, password })
}

export async function getEmailBounces() {
  return invoke<EmailBounce[]>('get_email_bounces')
}

/** Forgets a bounce, so the address receives newsletters again. */
export async function clearEmailBounce(email: string) {
  return invoke<void>('clear_email_bounce', { email })
}

export async function getCampaigns() {
  return invoke<MailCampaign[]>('get_campaigns')
}

export async function getCampaignDetail(campaignId: string) {
  return invoke<MailCampaignRecipient[]>('get_campaign_detail', { campaignId })
}

export async function getCampaignStats() {
  return invoke<CampaignStats>('get_campaign_stats')
}

// ── Letter templates ────────────────────────────────────────────────────

export type LetterTemplateSummary = {
  id: string
  name: string
  isDefault: boolean
  updatedAt: string
}

export type LetterTemplate = {
  id: string
  name: string
  description: string | null
  templateHtml: string
  templateJson: string
  pageFormat: string
  orientation: string
  marginsJson: string
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

export type LetterMargins = {
  top: number
  right: number
  bottom: number
  left: number
}

export async function getLetterTemplates() {
  return invoke<LetterTemplateSummary[]>('get_letter_templates')
}

export async function getLetterTemplate(id: string) {
  return invoke<LetterTemplate>('get_letter_template', { id })
}

export async function createLetterTemplate(name: string) {
  return invoke<LetterTemplate>('create_letter_template', { name })
}

export async function updateLetterTemplate(id: string, name: string, description: string | null, templateHtml: string, templateJson: string, marginsJson: string) {
  return invoke<LetterTemplate>('update_letter_template', { id, name, description, templateHtml, templateJson, marginsJson })
}

export async function deleteLetterTemplate(id: string) {
  return invoke<void>('delete_letter_template', { id })
}

export async function duplicateLetterTemplate(id: string, newName: string) {
  return invoke<LetterTemplate>('duplicate_letter_template', { id, newName })
}

export async function resolveLetterPlaceholders(templateHtml: string, contact: EnvelopeContact) {
  return invoke<string>('resolve_letter_placeholders', { templateHtml, contact })
}

export type PrinterInfo = {
  name: string
  isDefault: boolean
}

export type PrinterOptions = {
  inputSlots: string[]
  defaultInputSlot: string | null
}

export async function listPrinters() {
  return invoke<PrinterInfo[]>('list_printers')
}

export async function getPrinterOptions(printer: string) {
  return invoke<PrinterOptions>('get_printer_options', { printer })
}

/**
 * Print a PDF from the app data directory on envelopes. The PDF pages must be in feed
 * orientation (shortMm wide × longMm high). Resolves to the paper size name requested.
 */
export async function printEnvelopePdf(fileName: string, printer: string, shortMm: number, longMm: number, inputSlot: string | null) {
  return invoke<string>('print_envelope_pdf', { fileName, printer, shortMm, longMm, inputSlot })
}

/** Print a PDF of A4 letters from the app data directory, single-sided and unscaled. */
export async function printLetterPdf(fileName: string, printer: string, inputSlot: string | null) {
  return invoke<void>('print_letter_pdf', { fileName, printer, inputSlot })
}
