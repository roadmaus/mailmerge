mod dedupe;
mod printing;

use dedupe::{ContactIndex, Ident};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;

#[derive(Clone)]
struct AppState {
  db_path: PathBuf,
  /// Set while a newsletter batch is running, so only one runs at a time.
  mail_sending: Arc<AtomicBool>,
  /// Set by `cancel_mail_batch`; the running batch stops before its next mail.
  mail_cancel: Arc<AtomicBool>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Contact {
  id: String,
  contact_type: String,
  mitgliedsnummer: Option<String>,
  organisation: Option<String>,
  anrede: Option<String>,
  titel: Option<String>,
  vorname: Option<String>,
  nachname: Option<String>,
  strasse: Option<String>,
  plz: Option<String>,
  ort: Option<String>,
  email: Option<String>,
  telefon_privat: Option<String>,
  telefon_geschaeftlich: Option<String>,
  telefon_mobil: Option<String>,
  fax: Option<String>,
  eintrittsdatum: Option<String>,
  mitgliedsstatus: Option<String>,
  gruppe_1: Option<String>,
  funktion_1: Option<String>,
  anfangsdatum_1: Option<String>,
  enddatum_1: Option<String>,
  mandatsreferenz: Option<String>,
  datum_sepa_mandat: Option<String>,
  iban: Option<String>,
  kontoinhaber: Option<String>,
  verwendungszweck: Option<String>,
  zahlungsart: Option<String>,
  individueller_beitrag: Option<String>,
  beitragsart_1: Option<String>,
  ausgeschieden: Option<String>,
  ausscheidedatum: Option<String>,
  ausscheidegrund: Option<String>,
  notizen: Option<String>,
  created_at: String,
  updated_at: String,
  seen_at: Option<String>,
  newsletter_opt_out: bool,
  list_ids: Vec<String>,
  /// The other half of a Paarmitgliedschaft, if this contact is linked to one.
  #[serde(default)]
  partner: Option<PartnerInfo>,
}

/// What a contact shows about its linked partner (Paarmitgliedschaft).
#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PartnerInfo {
  id: String,
  name: String,
  strasse: Option<String>,
  plz: Option<String>,
  ort: Option<String>,
  /// The partner carries payment data (IBAN, mandate or amount), i.e. pays the joint fee.
  pays: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ContactPayload {
  contact_type: String,
  mitgliedsnummer: Option<String>,
  organisation: Option<String>,
  anrede: Option<String>,
  titel: Option<String>,
  vorname: Option<String>,
  nachname: Option<String>,
  strasse: Option<String>,
  plz: Option<String>,
  ort: Option<String>,
  email: Option<String>,
  telefon_privat: Option<String>,
  telefon_geschaeftlich: Option<String>,
  telefon_mobil: Option<String>,
  fax: Option<String>,
  eintrittsdatum: Option<String>,
  mitgliedsstatus: Option<String>,
  gruppe_1: Option<String>,
  funktion_1: Option<String>,
  anfangsdatum_1: Option<String>,
  enddatum_1: Option<String>,
  mandatsreferenz: Option<String>,
  datum_sepa_mandat: Option<String>,
  iban: Option<String>,
  kontoinhaber: Option<String>,
  verwendungszweck: Option<String>,
  zahlungsart: Option<String>,
  individueller_beitrag: Option<String>,
  beitragsart_1: Option<String>,
  ausgeschieden: Option<String>,
  ausscheidedatum: Option<String>,
  ausscheidegrund: Option<String>,
  notizen: Option<String>,
  list_ids: Vec<String>,
  /// Contact linked as partner (Paarmitgliedschaft). `None` removes an existing link.
  #[serde(default)]
  partner_id: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ContactQuery {
  search: Option<String>,
  list_id: Option<String>,
  contact_type: Option<String>,
  plz_from: Option<String>,
  plz_to: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ContactListItem {
  id: String,
  name: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ListRecord {
  id: String,
  name: String,
  created_at: String,
  member_count: i64,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CsvPreviewRequest {
  csv_text: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CsvPreviewResponse {
  columns: Vec<String>,
  mapping: HashMap<String, String>,
  preview_rows: Vec<HashMap<String, String>>,
  column_samples: HashMap<String, Vec<String>>,
  total_rows: usize,
  format_recognized: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CsvImportRequest {
  csv_text: String,
  target_list_ids: Vec<String>,
  mapping: HashMap<String, String>,
  #[serde(default)]
  splits: HashMap<String, SplitConfig>,
  #[serde(default)]
  conflict_resolutions: HashMap<String, Vec<String>>, // contactId -> list of accepted field names (empty = skip all)
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct SplitConfig {
  strategy: String, // "name_split", "space_split", "comma_split"
  /// Maps split part names to target DB fields, e.g. {"vorname": "vorname", "nachname": "nachname", "titel": "titel"}
  assignments: HashMap<String, String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SplitColumnPreviewRequest {
  values: Vec<String>,
  strategy: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SplitColumnPreviewResponse {
  parts: Vec<String>,
  rows: Vec<HashMap<String, String>>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CsvImportSummary {
  total: usize,
  imported: usize,
  updated: usize,
  skipped: usize,
  imported_ids: Vec<String>,
  updated_ids: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportConflictField {
  field: String,
  field_label: String,
  old_value: String,
  new_value: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportConflict {
  row_index: usize,
  mitgliedsnummer: String,
  contact_id: String,
  contact_name: String,
  /// How the row was recognized as this existing contact (e.g. "Mitgliedsnummer", "Name + Adresse").
  match_reason: String,
  fields: Vec<ImportConflictField>,
  auto_resolvable: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DetectConflictsRequest {
  csv_text: String,
  mapping: HashMap<String, String>,
  #[serde(default)]
  splits: HashMap<String, SplitConfig>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DetectConflictsResponse {
  conflicts: Vec<ImportConflict>,
  new_count: usize,
  auto_update_count: usize,
  /// Rows recognized as contacts that already exist (will be updated, not duplicated).
  existing_count: usize,
  /// Of those, rows whose data is identical to what is already stored.
  unchanged_count: usize,
  /// Rows that appear more than once in the file itself (imported once).
  duplicate_rows_in_file: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DuplicateGroup {
  /// Why these contacts are considered the same, e.g. ["Name + Adresse"].
  reasons: Vec<String>,
  /// Oldest first.
  contacts: Vec<Contact>,
  suggested_keep_id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MergeGroupRequest {
  keep_id: String,
  merge_ids: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct MergeDuplicatesSummary {
  merged_groups: usize,
  removed_contacts: usize,
  backup_file: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportPreviewRequest {
  list_ids: Vec<String>,
  columns: Vec<String>,
  only_complete_address: bool,
  dedupe_across_lists: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportPreviewRow {
  contact_id: String,
  values: HashMap<String, String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportPreviewResponse {
  total_candidates: usize,
  exported_rows: usize,
  skipped_incomplete_address: usize,
  rows: Vec<ExportPreviewRow>,
}

const ALL_CONTACT_COLUMNS: &str = "id, contact_type, mitgliedsnummer, organisation, anrede, titel, vorname, nachname, strasse, plz, ort, email, telefon_privat, telefon_geschaeftlich, telefon_mobil, fax, eintrittsdatum, mitgliedsstatus, gruppe_1, funktion_1, anfangsdatum_1, enddatum_1, mandatsreferenz, datum_sepa_mandat, iban, kontoinhaber, verwendungszweck, zahlungsart, individueller_beitrag, beitragsart_1, ausgeschieden, ausscheidedatum, ausscheidegrund, notizen, created_at, updated_at, seen_at, newsletter_opt_out";

fn now_iso() -> String {
  chrono::Utc::now().to_rfc3339()
}

fn normalize_text(value: &str) -> String {
  value.trim().split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

fn open_db(path: &PathBuf) -> Result<Connection, String> {
  let conn = Connection::open(path).map_err(|e| format!("Datenbank konnte nicht geöffnet werden: {e}"))?;
  conn.pragma_update(None, "foreign_keys", "ON").map_err(|e| format!("PRAGMA konnte nicht gesetzt werden: {e}"))?;
  Ok(conn)
}

fn init_schema(conn: &Connection) -> Result<(), String> {
  conn.execute_batch(
    "
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      contact_type TEXT NOT NULL CHECK(contact_type IN ('person','institution')),
      mitgliedsnummer TEXT,
      organisation TEXT,
      anrede TEXT,
      titel TEXT,
      vorname TEXT,
      nachname TEXT,
      strasse TEXT,
      plz TEXT,
      ort TEXT,
      email TEXT,
      telefon_privat TEXT,
      telefon_geschaeftlich TEXT,
      telefon_mobil TEXT,
      fax TEXT,
      eintrittsdatum TEXT,
      mitgliedsstatus TEXT CHECK(mitgliedsstatus IS NULL OR mitgliedsstatus IN ('aktiv','passiv','kein','ehren')),
      gruppe_1 TEXT,
      funktion_1 TEXT,
      anfangsdatum_1 TEXT,
      enddatum_1 TEXT,
      mandatsreferenz TEXT,
      datum_sepa_mandat TEXT,
      iban TEXT,
      kontoinhaber TEXT,
      verwendungszweck TEXT,
      zahlungsart TEXT,
      individueller_beitrag TEXT,
      beitragsart_1 TEXT,
      ausgeschieden TEXT,
      ausscheidedatum TEXT,
      ausscheidegrund TEXT,
      notizen TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lists (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS list_memberships (
      list_id TEXT NOT NULL,
      contact_id TEXT NOT NULL,
      PRIMARY KEY (list_id, contact_id),
      FOREIGN KEY (list_id) REFERENCES lists(id) ON DELETE CASCADE,
      FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS envelope_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      format_id TEXT NOT NULL,
      template_json TEXT NOT NULL DEFAULT '[]',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS template_assets (
      id TEXT PRIMARY KEY,
      template_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      data BLOB NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (template_id) REFERENCES envelope_templates(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS mail_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      subject TEXT,
      template_json TEXT NOT NULL DEFAULT '[]',
      is_default INTEGER NOT NULL DEFAULT 0,
      kind TEXT NOT NULL DEFAULT 'template',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS smtp_settings (
      id TEXT PRIMARY KEY DEFAULT 'default',
      host TEXT,
      port INTEGER,
      username TEXT,
      encryption TEXT CHECK(encryption IS NULL OR encryption IN ('none','starttls','tls')),
      from_name TEXT,
      from_email TEXT
    );

    CREATE TABLE IF NOT EXISTS letter_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      template_html TEXT NOT NULL DEFAULT '',
      page_format TEXT NOT NULL DEFAULT 'A4',
      orientation TEXT NOT NULL DEFAULT 'portrait',
      margins_json TEXT NOT NULL DEFAULT '{\"top\":25,\"right\":25,\"bottom\":20,\"left\":25}',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_contacts_mitgliedsnummer ON contacts(mitgliedsnummer);
    CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email);
    CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(vorname, nachname);
    CREATE INDEX IF NOT EXISTS idx_contacts_location ON contacts(plz, ort);
    CREATE INDEX IF NOT EXISTS idx_memberships_contact ON list_memberships(contact_id);
    CREATE INDEX IF NOT EXISTS idx_memberships_list ON list_memberships(list_id);
    ",
  ).map_err(|e| format!("Schema konnte nicht initialisiert werden: {e}"))?;
  Ok(())
}

fn get_meta(conn: &Connection, key: &str) -> Result<Option<String>, String> {
  conn.query_row("SELECT value FROM app_meta WHERE key = ?1", params![key], |r| r.get::<_, String>(0))
    .optional()
    .map_err(|e| format!("Meta-Wert konnte nicht gelesen werden: {e}"))
}

fn set_meta(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
  conn.execute(
    "INSERT INTO app_meta(key, value) VALUES(?1, ?2) \
     ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    params![key, value],
  ).map_err(|e| format!("Meta-Wert konnte nicht gespeichert werden: {e}"))?;
  Ok(())
}

/// Copy the live SQLite file to a timestamp-free, version-named backup before a
/// schema migration runs. Keeps the most recent `KEEP_BACKUPS` backups.
fn backup_db(db_path: &PathBuf, from_version: &str) -> Result<(), String> {
  const KEEP_BACKUPS: usize = 2;
  if !db_path.exists() {
    return Ok(());
  }
  let dir = db_path.parent().ok_or("Datenverzeichnis nicht gefunden")?;
  let safe_ver: String = from_version
    .chars()
    .map(|c| if c.is_alphanumeric() || c == '.' || c == '-' { c } else { '_' })
    .collect();
  let backup_path = dir.join(format!("adressmanager.backup-{safe_ver}.sqlite"));
  fs::copy(db_path, &backup_path)
    .map_err(|e| format!("Sicherung der Datenbank fehlgeschlagen: {e}"))?;

  // Prune oldest backups beyond the retention limit.
  let mut backups: Vec<PathBuf> = fs::read_dir(dir)
    .map_err(|e| format!("Datenverzeichnis konnte nicht gelesen werden: {e}"))?
    .filter_map(|e| e.ok())
    .map(|e| e.path())
    .filter(|p| {
      p.file_name()
        .and_then(|n| n.to_str())
        .map(|n| n.starts_with("adressmanager.backup-") && n.ends_with(".sqlite"))
        .unwrap_or(false)
    })
    .collect();
  if backups.len() > KEEP_BACKUPS {
    backups.sort_by_key(|p| fs::metadata(p).and_then(|m| m.modified()).ok());
    for p in backups.iter().take(backups.len() - KEEP_BACKUPS) {
      let _ = fs::remove_file(p);
    }
  }
  Ok(())
}

fn has_column(conn: &Connection, table: &str, column: &str) -> Result<bool, String> {
  let cols: Vec<String> = conn.prepare(&format!("PRAGMA table_info({table})"))
    .map_err(|e| format!("Migration fehlgeschlagen: {e}"))?
    .query_map([], |row| row.get::<_, String>(1))
    .map_err(|e| format!("Migration fehlgeschlagen: {e}"))?
    .filter_map(|r| r.ok())
    .collect();
  Ok(cols.iter().any(|c| c == column))
}

fn run_migrations(conn: &mut Connection) -> Result<(), String> {
  // Wrap all migrations in a single transaction so a crash or error mid-way
  // rolls back cleanly instead of leaving a half-migrated database.
  let tx = conn.transaction()
    .map_err(|e| format!("Migrations-Transaktion konnte nicht gestartet werden: {e}"))?;

  // Add template_json column to letter_templates if not present
  if !has_column(&tx, "letter_templates", "template_json")? {
    tx.execute_batch("ALTER TABLE letter_templates ADD COLUMN template_json TEXT NOT NULL DEFAULT '[]'")
      .map_err(|e| format!("Migration fehlgeschlagen: {e}"))?;
  }

  // Add seen_at column to contacts (for unread/new dot indicator)
  if !has_column(&tx, "contacts", "seen_at")? {
    tx.execute_batch("ALTER TABLE contacts ADD COLUMN seen_at TEXT")
      .map_err(|e| format!("Migration fehlgeschlagen: {e}"))?;
    // Backfill: mark all existing contacts as already seen
    tx.execute_batch("UPDATE contacts SET seen_at = updated_at WHERE seen_at IS NULL")
      .map_err(|e| format!("Migration fehlgeschlagen: {e}"))?;
  }

  // Add newsletter_opt_out column to contacts
  if !has_column(&tx, "contacts", "newsletter_opt_out")? {
    tx.execute_batch("ALTER TABLE contacts ADD COLUMN newsletter_opt_out INTEGER NOT NULL DEFAULT 0")
      .map_err(|e| format!("Migration fehlgeschlagen: {e}"))?;
  }

  // Paarmitgliedschaft: two contacts point at each other. The link is kept symmetric
  // by `set_partner`; deleting one contact clears it on the other.
  if !has_column(&tx, "contacts", "partner_id")? {
    tx.execute_batch("ALTER TABLE contacts ADD COLUMN partner_id TEXT REFERENCES contacts(id) ON DELETE SET NULL")
      .map_err(|e| format!("Migration fehlgeschlagen: {e}"))?;
  }
  tx.execute_batch("CREATE INDEX IF NOT EXISTS idx_contacts_partner ON contacts(partner_id)")
    .map_err(|e| format!("Migration fehlgeschlagen: {e}"))?;

  // Add IMAP settings columns to smtp_settings
  if !has_column(&tx, "smtp_settings", "imap_host")? {
    tx.execute_batch("ALTER TABLE smtp_settings ADD COLUMN imap_host TEXT")
      .map_err(|e| format!("Migration fehlgeschlagen: {e}"))?;
  }
  if !has_column(&tx, "smtp_settings", "imap_port")? {
    tx.execute_batch("ALTER TABLE smtp_settings ADD COLUMN imap_port INTEGER")
      .map_err(|e| format!("Migration fehlgeschlagen: {e}"))?;
  }

  // Add kind column to mail_templates
  if !has_column(&tx, "mail_templates", "kind")? {
    tx.execute_batch("ALTER TABLE mail_templates ADD COLUMN kind TEXT NOT NULL DEFAULT 'mail'")
      .map_err(|e| format!("Migration fehlgeschlagen: {e}"))?;
  }

  // Create mail_campaigns table
  tx.execute_batch(
    "CREATE TABLE IF NOT EXISTS mail_campaigns (
      id TEXT PRIMARY KEY,
      template_id TEXT,
      template_name TEXT,
      subject TEXT,
      list_ids TEXT,
      list_names TEXT,
      total_recipients INTEGER NOT NULL,
      sent_ok INTEGER NOT NULL,
      sent_failed INTEGER NOT NULL,
      opted_out_count INTEGER NOT NULL DEFAULT 0,
      errors TEXT,
      sent_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mail_campaign_recipients (
      id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL REFERENCES mail_campaigns(id) ON DELETE CASCADE,
      contact_id TEXT,
      email TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('sent','failed')),
      error_message TEXT,
      sent_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_campaign_recipients_campaign ON mail_campaign_recipients(campaign_id);

    -- Inbox mails (unsubscribes, bounces) the IMAP poller has already dealt with, by Message-ID
    CREATE TABLE IF NOT EXISTS processed_inbox_mails (
      message_key TEXT PRIMARY KEY,
      processed_at TEXT NOT NULL
    );

    -- Addresses that bounced. 'hard' ones are excluded from newsletters.
    CREATE TABLE IF NOT EXISTS email_bounces (
      email TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK(kind IN ('hard','soft')),
      status_code TEXT,
      reason TEXT,
      bounced_at TEXT NOT NULL,
      bounce_count INTEGER NOT NULL DEFAULT 1
    );
    "
  ).map_err(|e| format!("Migration fehlgeschlagen: {e}"))?;

  // Newsletters to be sent at a later time; `mjml` is the content as it was when scheduled
  tx.execute_batch(
    "CREATE TABLE IF NOT EXISTS scheduled_mails (
      id TEXT PRIMARY KEY,
      template_id TEXT,
      template_name TEXT,
      subject TEXT NOT NULL,
      mjml TEXT NOT NULL,
      list_ids TEXT NOT NULL,
      list_names TEXT NOT NULL,
      delay_ms INTEGER NOT NULL DEFAULT 0,
      send_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending','sending','sent','failed','missed')),
      campaign_id TEXT,
      error TEXT,
      created_at TEXT NOT NULL
    );"
  ).map_err(|e| format!("Migration fehlgeschlagen: {e}"))?;

  // A sent newsletter mail that came back as undeliverable
  if !has_column(&tx, "mail_campaign_recipients", "bounced_at")? {
    tx.execute_batch("ALTER TABLE mail_campaign_recipients ADD COLUMN bounced_at TEXT; ALTER TABLE mail_campaign_recipients ADD COLUMN bounce_reason TEXT;")
      .map_err(|e| format!("Migration fehlgeschlagen: {e}"))?;
  }

  tx.commit()
    .map_err(|e| format!("Migration konnte nicht abgeschlossen werden: {e}"))?;
  Ok(())
}

fn default_lists(conn: &Connection) -> Result<(), String> {
  let defaults = ["Mitglieder", "Freundeskreis", "Ehrenamtliche", "Institutionen"];
  let now = now_iso();
  for name in defaults {
    conn.execute(
      "INSERT OR IGNORE INTO lists (id, name, created_at) VALUES (?1, ?2, ?3)",
      params![Uuid::new_v4().to_string(), name, now],
    ).map_err(|e| format!("Standardlisten konnten nicht angelegt werden: {e}"))?;
  }
  Ok(())
}

fn contact_list_ids(conn: &Connection, contact_id: &str) -> Result<Vec<String>, String> {
  let mut stmt = conn
    .prepare("SELECT list_id FROM list_memberships WHERE contact_id = ?1 ORDER BY list_id")
    .map_err(|e| format!("Listen-Mitgliedschaften konnten nicht geladen werden: {e}"))?;
  let rows = stmt
    .query_map(params![contact_id], |row| row.get::<_, String>(0))
    .map_err(|e| format!("Listen-Mitgliedschaften konnten nicht gelesen werden: {e}"))?;
  let mut out = Vec::new();
  for row in rows {
    out.push(row.map_err(|e| format!("Listen-Mitgliedschaften fehlerhaft: {e}"))?);
  }
  Ok(out)
}

fn person_or_org_name(vorname: Option<String>, nachname: Option<String>, organisation: Option<String>) -> String {
  let person = [vorname, nachname].into_iter().flatten()
    .map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" ");
  if person.is_empty() { organisation.unwrap_or_default().trim().to_string() } else { person }
}

fn contact_partner(conn: &Connection, contact_id: &str) -> Result<Option<PartnerInfo>, rusqlite::Error> {
  conn.query_row(
    "SELECT p.id, p.vorname, p.nachname, p.organisation, p.strasse, p.plz, p.ort,
            trim(coalesce(p.iban, '')) <> '' OR trim(coalesce(p.mandatsreferenz, '')) <> ''
              OR trim(coalesce(p.individueller_beitrag, '')) <> ''
     FROM contacts c JOIN contacts p ON p.id = c.partner_id WHERE c.id = ?1",
    params![contact_id],
    |row| Ok(PartnerInfo {
      id: row.get(0)?,
      name: person_or_org_name(row.get(1)?, row.get(2)?, row.get(3)?),
      strasse: row.get(4)?,
      plz: row.get(5)?,
      ort: row.get(6)?,
      pays: row.get(7)?,
    }),
  ).optional()
}

/// Link `contact_id` and `partner_id` as a couple, or remove the link when `partner_id` is `None`.
/// Both rows always point at each other; anyone previously linked to either side is released.
fn set_partner(conn: &Connection, contact_id: &str, partner_id: Option<&str>) -> Result<(), String> {
  let err = |e: rusqlite::Error| format!("Paarmitgliedschaft konnte nicht gespeichert werden: {e}");
  let partner_id = partner_id.map(str::trim).filter(|p| !p.is_empty());
  if partner_id == Some(contact_id) {
    return Err("Ein Kontakt kann nicht mit sich selbst verknüpft werden.".to_string());
  }
  let current: Option<String> = conn
    .query_row("SELECT partner_id FROM contacts WHERE id = ?1", params![contact_id], |r| r.get(0))
    .optional().map_err(err)?.flatten();
  if current.as_deref() == partner_id {
    return Ok(());
  }
  let tx = conn.unchecked_transaction().map_err(err)?;
  match partner_id {
    None => {
      tx.execute("UPDATE contacts SET partner_id = NULL WHERE id = ?1 OR partner_id = ?1", params![contact_id]).map_err(err)?;
    }
    Some(partner) => {
      let exists: i64 = tx.query_row("SELECT COUNT(*) FROM contacts WHERE id = ?1", params![partner], |r| r.get(0)).map_err(err)?;
      if exists == 0 {
        return Err("Der ausgewählte Kontakt für die Paarmitgliedschaft existiert nicht mehr.".to_string());
      }
      tx.execute(
        "UPDATE contacts SET partner_id = NULL WHERE id IN (?1, ?2) OR partner_id IN (?1, ?2)",
        params![contact_id, partner],
      ).map_err(err)?;
      tx.execute("UPDATE contacts SET partner_id = ?2 WHERE id = ?1", params![contact_id, partner]).map_err(err)?;
      tx.execute("UPDATE contacts SET partner_id = ?2 WHERE id = ?1", params![partner, contact_id]).map_err(err)?;
    }
  }
  tx.commit().map_err(err)
}

fn map_contact(conn: &Connection, row: &rusqlite::Row<'_>) -> Result<Contact, rusqlite::Error> {
  let id: String = row.get("id")?;
  let list_ids = contact_list_ids(conn, &id).map_err(|_| rusqlite::Error::InvalidQuery)?;
  let partner = contact_partner(conn, &id)?;
  Ok(Contact {
    id,
    contact_type: row.get("contact_type")?,
    mitgliedsnummer: row.get("mitgliedsnummer")?,
    organisation: row.get("organisation")?,
    anrede: row.get("anrede")?,
    titel: row.get("titel")?,
    vorname: row.get("vorname")?,
    nachname: row.get("nachname")?,
    strasse: row.get("strasse")?,
    plz: row.get("plz")?,
    ort: row.get("ort")?,
    email: row.get("email")?,
    telefon_privat: row.get("telefon_privat")?,
    telefon_geschaeftlich: row.get("telefon_geschaeftlich")?,
    telefon_mobil: row.get("telefon_mobil")?,
    fax: row.get("fax")?,
    eintrittsdatum: row.get("eintrittsdatum")?,
    mitgliedsstatus: row.get("mitgliedsstatus")?,
    gruppe_1: row.get("gruppe_1")?,
    funktion_1: row.get("funktion_1")?,
    anfangsdatum_1: row.get("anfangsdatum_1")?,
    enddatum_1: row.get("enddatum_1")?,
    mandatsreferenz: row.get("mandatsreferenz")?,
    datum_sepa_mandat: row.get("datum_sepa_mandat")?,
    iban: row.get("iban")?,
    kontoinhaber: row.get("kontoinhaber")?,
    verwendungszweck: row.get("verwendungszweck")?,
    zahlungsart: row.get("zahlungsart")?,
    individueller_beitrag: row.get("individueller_beitrag")?,
    beitragsart_1: row.get("beitragsart_1")?,
    ausgeschieden: row.get("ausgeschieden")?,
    ausscheidedatum: row.get("ausscheidedatum")?,
    ausscheidegrund: row.get("ausscheidegrund")?,
    notizen: row.get("notizen")?,
    created_at: row.get("created_at")?,
    updated_at: row.get("updated_at")?,
    seen_at: row.get("seen_at")?,
    newsletter_opt_out: row.get::<_, i32>("newsletter_opt_out").unwrap_or(0) != 0,
    list_ids,
    partner,
  })
}

fn matches_query(contact: &Contact, query: &ContactQuery) -> bool {
  if let Some(contact_type) = &query.contact_type {
    if !contact_type.is_empty() && contact.contact_type != *contact_type {
      return false;
    }
  }
  if let Some(list_id) = &query.list_id {
    if !list_id.is_empty() && !contact.list_ids.iter().any(|id| id == list_id) {
      return false;
    }
  }
  if let Some(search) = &query.search {
    let needle = normalize_text(search);
    if !needle.is_empty() {
      let haystack = [
        contact.vorname.clone().unwrap_or_default(),
        contact.nachname.clone().unwrap_or_default(),
        contact.organisation.clone().unwrap_or_default(),
        contact.email.clone().unwrap_or_default(),
        contact.ort.clone().unwrap_or_default(),
        contact.plz.clone().unwrap_or_default(),
        contact.strasse.clone().unwrap_or_default(),
        contact.mitgliedsnummer.clone().unwrap_or_default(),
      ].join(" ").to_lowercase();
      if !haystack.contains(&needle) {
        return false;
      }
    }
  }
  if let Some(plz_from) = &query.plz_from {
    let c = contact.plz.clone().unwrap_or_default();
    if !plz_from.is_empty() && (!c.chars().all(|ch| ch.is_ascii_digit()) || c < *plz_from) {
      return false;
    }
  }
  if let Some(plz_to) = &query.plz_to {
    let c = contact.plz.clone().unwrap_or_default();
    if !plz_to.is_empty() && (!c.chars().all(|ch| ch.is_ascii_digit()) || c > *plz_to) {
      return false;
    }
  }
  true
}

fn has_complete_post_address(contact: &Contact) -> bool {
  let street = contact.strasse.clone().unwrap_or_default();
  let plz = contact.plz.clone().unwrap_or_default();
  let ort = contact.ort.clone().unwrap_or_default();
  !street.trim().is_empty() && !plz.trim().is_empty() && !ort.trim().is_empty()
}

fn get_contact_field_value(contact: &Contact, field: &str) -> String {
  match field {
    "mitgliedsnummer" => contact.mitgliedsnummer.clone(),
    "organisation" => contact.organisation.clone(),
    "anrede" => contact.anrede.clone(),
    "titel" => contact.titel.clone(),
    "vorname" => contact.vorname.clone(),
    "nachname" => contact.nachname.clone(),
    "strasse" => contact.strasse.clone(),
    "plz" => contact.plz.clone(),
    "ort" => contact.ort.clone(),
    "email" => contact.email.clone(),
    "telefon_privat" => contact.telefon_privat.clone(),
    "telefon_geschaeftlich" => contact.telefon_geschaeftlich.clone(),
    "telefon_mobil" => contact.telefon_mobil.clone(),
    "fax" => contact.fax.clone(),
    "eintrittsdatum" => contact.eintrittsdatum.clone(),
    "mitgliedsstatus" => contact.mitgliedsstatus.clone(),
    "gruppe_1" => contact.gruppe_1.clone(),
    "funktion_1" => contact.funktion_1.clone(),
    "anfangsdatum_1" => contact.anfangsdatum_1.clone(),
    "enddatum_1" => contact.enddatum_1.clone(),
    "mandatsreferenz" => contact.mandatsreferenz.clone(),
    "datum_sepa_mandat" => contact.datum_sepa_mandat.clone(),
    "iban" => contact.iban.clone(),
    "kontoinhaber" => contact.kontoinhaber.clone(),
    "verwendungszweck" => contact.verwendungszweck.clone(),
    "zahlungsart" => contact.zahlungsart.clone(),
    "individueller_beitrag" => contact.individueller_beitrag.clone(),
    "beitragsart_1" => contact.beitragsart_1.clone(),
    "ausgeschieden" => contact.ausgeschieden.clone(),
    "ausscheidedatum" => contact.ausscheidedatum.clone(),
    "ausscheidegrund" => contact.ausscheidegrund.clone(),
    "notizen" => contact.notizen.clone(),
    "contact_type" => Some(contact.contact_type.clone()),
    "partner" => contact.partner.as_ref().map(|p| p.name.clone()),
    _ => None,
  }.unwrap_or_default()
}

fn clean_opt(value: Option<&String>) -> Option<String> {
  let out = value.cloned().unwrap_or_default().trim().to_string();
  if out.is_empty() { None } else { Some(out) }
}

/// Known academic/professional title prefixes (longest first for greedy matching)
const TITLE_PATTERNS: &[&str] = &[
  "Prof. Dr.-Ing.", "Prof. Dr.", "Pof. Dr.", "Dr.-Ing.", "Prof.", "Dr.",
];

/// Fix typos in extracted titles
fn normalize_title(t: &str) -> String {
  t.replace("Pof.", "Prof.")
}

/// Strip title prefixes from a name string, returning (extracted_title, cleaned_name).
/// Both outputs are trimmed. extracted_title collects all found prefixes.
fn strip_titles(name: &str) -> (Option<String>, String) {
  let mut remaining = name.trim().to_string();
  let mut found: Vec<String> = Vec::new();

  loop {
    let mut matched = false;
    for pat in TITLE_PATTERNS {
      if remaining.starts_with(pat) {
        found.push(normalize_title(pat));
        remaining = remaining[pat.len()..].trim_start().to_string();
        matched = true;
        break; // restart from longest patterns
      }
    }
    if !matched { break; }
  }

  if found.is_empty() {
    (None, remaining)
  } else {
    // Deduplicate: "Prof. Dr." already contains "Dr.", so keep as-is
    // but remove exact duplicates
    found.dedup();
    (Some(found.join(" ")), remaining)
  }
}

/// Clean titel/vorname/nachname: extract titles embedded in name fields,
/// merge into titel, and deduplicate.
fn clean_titel_from_names(
  titel: Option<String>,
  vorname: Option<String>,
  nachname: Option<String>,
) -> (Option<String>, Option<String>, Option<String>) {
  let (title_from_vn, clean_vn, vn_changed) = match &vorname {
    Some(v) => { let (t, n) = strip_titles(v); let changed = t.is_some(); (t, if n.is_empty() { None } else { Some(n) }, changed) }
    None => (None, None, false),
  };
  let (title_from_nn, clean_nn, nn_changed) = match &nachname {
    Some(v) => { let (t, n) = strip_titles(v); let changed = t.is_some(); (t, if n.is_empty() { None } else { Some(n) }, changed) }
    None => (None, None, false),
  };

  // Merge: prefer explicit titel field, fall back to what we extracted from names
  let base_titel = titel.as_deref().map(|t| normalize_title(t.trim()));
  let final_titel = match (base_titel, title_from_vn, title_from_nn) {
    (Some(t), _, _) if !t.is_empty() => Some(t),
    (_, Some(t), _) => Some(t),
    (_, _, Some(t)) => Some(t),
    _ => None,
  };

  // Only fall back to original if no title was stripped from that field
  let final_vn = if vn_changed { clean_vn } else { vorname };
  let final_nn = if nn_changed { clean_nn } else { nachname };

  (final_titel, final_vn, final_nn)
}

/// Hardcoded CSV header → DB field mapping
fn default_csv_mapping() -> HashMap<&'static str, &'static str> {
  HashMap::from([
    ("Mitgliedsnummer", "mitgliedsnummer"),
    ("Organisation", "organisation"),
    ("Anrede", "anrede"),
    ("Titel", "titel"),
    ("Vorname", "vorname"),
    ("Nachname", "nachname"),
    ("Strasse", "strasse"),
    ("PLZ", "plz"),
    ("Ort", "ort"),
    ("E-Mail", "email"),
    ("Telefon privat", "telefon_privat"),
    ("Telefon geschäftlich", "telefon_geschaeftlich"),
    ("Telefon mobil", "telefon_mobil"),
    ("Fax", "fax"),
    ("Eintrittsdatum", "eintrittsdatum"),
    ("Gruppe 1", "gruppe_1"),
    ("Funktion 1", "funktion_1"),
    ("Anfangsdatum 1", "anfangsdatum_1"),
    ("Enddatum 1", "enddatum_1"),
    ("Mandatsreferenz", "mandatsreferenz"),
    ("Datum SEPA Mandat", "datum_sepa_mandat"),
    ("IBAN", "iban"),
    ("Kontoinhaber", "kontoinhaber"),
    ("Verwendungszweck", "verwendungszweck"),
    ("Zahlungsart", "zahlungsart"),
    ("individueller Beitrag", "individueller_beitrag"),
    ("Beitragsart 1", "beitragsart_1"),
    ("Ausgeschieden", "ausgeschieden"),
    ("Ausscheidedatum", "ausscheidedatum"),
    ("Ausscheidegrund", "ausscheidegrund"),
  ])
}

const ADDRESS_FIELDS: &[&str] = &["strasse", "plz", "ort"];

fn field_label(field: &str) -> &str {
  match field {
    "partner" => "Partner:in",
    "mitgliedsnummer" => "Mitgliedsnr.",
    "organisation" => "Organisation",
    "anrede" => "Anrede",
    "titel" => "Titel",
    "vorname" => "Vorname",
    "nachname" => "Nachname",
    "strasse" => "Straße",
    "plz" => "PLZ",
    "ort" => "Ort",
    "email" => "E-Mail",
    "telefon_privat" => "Telefon privat",
    "telefon_geschaeftlich" => "Telefon geschäftlich",
    "telefon_mobil" => "Telefon mobil",
    "fax" => "Fax",
    "eintrittsdatum" => "Eintrittsdatum",
    "mitgliedsstatus" => "Mitgliedsstatus",
    "gruppe_1" => "Gruppe",
    "funktion_1" => "Funktion",
    "anfangsdatum_1" => "Anfangsdatum",
    "enddatum_1" => "Enddatum",
    "mandatsreferenz" => "Mandatsreferenz",
    "datum_sepa_mandat" => "Datum SEPA Mandat",
    "iban" => "IBAN",
    "kontoinhaber" => "Kontoinhaber",
    "verwendungszweck" => "Verwendungszweck",
    "zahlungsart" => "Zahlungsart",
    "individueller_beitrag" => "Individueller Beitrag",
    "beitragsart_1" => "Beitragsart",
    "ausgeschieden" => "Ausgeschieden",
    "ausscheidedatum" => "Ausscheidedatum",
    "ausscheidegrund" => "Ausscheidegrund",
    "notizen" => "Notizen",
    other => other,
  }
}

/// Build a map of field_name -> value from a CSV row using the mapping and splits.
/// This is shared between detect_import_conflicts and import_csv.
fn extract_row_fields(
  row: &HashMap<String, String>,
  mapping: &HashMap<String, String>,
  splits: &HashMap<String, SplitConfig>,
) -> HashMap<String, Option<String>> {
  let mut split_field_overrides: HashMap<String, String> = HashMap::new();
  for (source_col, split_cfg) in splits {
    if let Some(val) = row.get(source_col) {
      let split_result = apply_split(val, &split_cfg.strategy);
      for (part_name, target_field) in &split_cfg.assignments {
        if let Some(part_val) = split_result.get(part_name) {
          let trimmed = part_val.trim().to_string();
          if !trimmed.is_empty() {
            split_field_overrides.insert(target_field.clone(), trimmed);
          }
        }
      }
    }
  }

  let get_with_splits = |field: &str| -> Option<String> {
    if let Some(v) = split_field_overrides.get(field) {
      return Some(v.clone());
    }
    get_field(row, mapping, field)
  };

  let all_fields = [
    "mitgliedsnummer", "organisation", "anrede", "titel", "vorname", "nachname",
    "strasse", "plz", "ort", "email", "telefon_privat", "telefon_geschaeftlich",
    "telefon_mobil", "fax", "eintrittsdatum", "mitgliedsstatus",
    "gruppe_1", "funktion_1", "anfangsdatum_1", "enddatum_1",
    "mandatsreferenz", "datum_sepa_mandat", "iban", "kontoinhaber",
    "verwendungszweck", "zahlungsart", "individueller_beitrag", "beitragsart_1",
    "ausgeschieden", "ausscheidedatum", "ausscheidegrund",
  ];

  let mut result = HashMap::new();
  for field in all_fields {
    result.insert(field.to_string(), get_with_splits(field));
  }

  // Apply titel cleaning
  let raw_titel = result.get("titel").cloned().flatten();
  let vorname = result.get("vorname").cloned().flatten();
  let nachname = result.get("nachname").cloned().flatten();
  let (titel, clean_vn, clean_nn) = clean_titel_from_names(raw_titel, vorname, nachname);
  result.insert("titel".to_string(), titel);
  result.insert("vorname".to_string(), clean_vn);
  result.insert("nachname".to_string(), clean_nn);

  // Derive mitgliedsstatus from boolean columns if present
  let status = derive_mitgliedsstatus(row);
  if status.is_some() {
    result.insert("mitgliedsstatus".to_string(), status);
  }

  result
}

/// Get a DB field value from an existing contact row
fn get_contact_db_field(conn: &Connection, contact_id: &str, field: &str) -> Option<String> {
  let sql = format!("SELECT {} FROM contacts WHERE id = ?1", field);
  conn.query_row(&sql, params![contact_id], |row| row.get::<_, Option<String>>(0)).ok().flatten()
}

fn detect_delimiter(csv_text: &str) -> u8 {
  let first_line = csv_text.lines().next().unwrap_or("");
  let semicolons = first_line.matches(';').count();
  let commas = first_line.matches(',').count();
  let tabs = first_line.matches('\t').count();
  if tabs >= semicolons && tabs >= commas { b'\t' }
  else if commas > semicolons { b',' }
  else { b';' }
}

fn parse_csv_rows(csv_text: &str) -> Result<(Vec<String>, Vec<Vec<String>>), String> {
  let delimiter = detect_delimiter(csv_text);
  let mut reader = csv::ReaderBuilder::new()
    .delimiter(delimiter)
    .quote(b'"')
    .has_headers(false)
    .flexible(true)
    .from_reader(csv_text.as_bytes());

  let mut all_rows: Vec<Vec<String>> = Vec::new();
  for record in reader.records() {
    let rec = record.map_err(|e| format!("CSV konnte nicht gelesen werden: {e}"))?;
    all_rows.push(rec.iter().map(|v| v.trim().to_string()).collect());
  }

  if all_rows.is_empty() {
    return Err("CSV enthält keine Datenzeilen.".to_string());
  }

  let columns = all_rows.remove(0);
  Ok((columns, all_rows))
}

fn column_aliases() -> HashMap<String, &'static str> {
  let mut m: HashMap<String, &str> = HashMap::new();
  // Exact German headers (lowercase)
  for (header, field) in default_csv_mapping() {
    m.insert(header.to_lowercase(), field);
  }
  // Additional aliases
  let extras: &[(&str, &str)] = &[
    ("name", "nachname"),
    ("strasse", "strasse"), ("straße", "strasse"), ("street", "strasse"), ("address", "strasse"), ("anschrift", "strasse"),
    ("email", "email"), ("e-mail", "email"), ("mail", "email"),
    ("telefon", "telefon_privat"), ("phone", "telefon_privat"), ("tel", "telefon_privat"),
    ("stadt", "ort"), ("city", "ort"),
    ("postleitzahl", "plz"), ("zip", "plz"), ("zip code", "plz"), ("postal code", "plz"),
    ("firma", "organisation"), ("company", "organisation"), ("organisation", "organisation"), ("organization", "organisation"),
    ("first name", "vorname"), ("firstname", "vorname"), ("given name", "vorname"),
    ("last name", "nachname"), ("lastname", "nachname"), ("surname", "nachname"), ("family name", "nachname"),
    ("fax", "fax"),
    ("iban", "iban"),
    ("titel", "titel"), ("title", "titel"),
    ("anrede", "anrede"), ("salutation", "anrede"),
    ("mitgliedsnummer", "mitgliedsnummer"), ("member number", "mitgliedsnummer"), ("member id", "mitgliedsnummer"),
    ("mobile", "telefon_mobil"), ("handy", "telefon_mobil"), ("cell", "telefon_mobil"), ("mobil", "telefon_mobil"),
    ("notizen", "notizen"), ("notes", "notizen"), ("bemerkungen", "notizen"),
  ];
  for (alias, field) in extras {
    m.entry(alias.to_string()).or_insert(field);
  }
  m
}

fn infer_mapping_from_columns(columns: &[String]) -> HashMap<String, String> {
  let aliases = column_aliases();
  let mut mapping = HashMap::new();
  let mut used_fields: std::collections::HashSet<String> = std::collections::HashSet::new();
  for col in columns {
    let lower = col.trim().to_lowercase();
    if let Some(&field) = aliases.get(&lower) {
      if !used_fields.contains(field) {
        mapping.insert(field.to_string(), col.clone());
        used_fields.insert(field.to_string());
      }
    }
  }
  mapping
}

fn is_truthy(val: &str) -> bool {
  let v = val.trim().to_lowercase();
  v == "1" || v == "x" || v == "ja" || v == "yes" || v == "true" || v == "wahr"
}

fn derive_mitgliedsstatus(row: &HashMap<String, String>) -> Option<String> {
  if row.get("aktives Mitglied").map_or(false, |v| is_truthy(v)) { return Some("aktiv".to_string()); }
  if row.get("passives Mitglied").map_or(false, |v| is_truthy(v)) { return Some("passiv".to_string()); }
  if row.get("kein Mitglied").map_or(false, |v| is_truthy(v)) { return Some("kein".to_string()); }
  if row.get("Ehrenmitglied").map_or(false, |v| is_truthy(v)) { return Some("ehren".to_string()); }
  None
}

fn get_field<'a>(row: &'a HashMap<String, String>, mapping: &HashMap<String, String>, field: &str) -> Option<String> {
  let col = mapping.get(field)?;
  clean_opt(row.get(col))
}

#[tauri::command]
fn healthcheck() -> String {
  "ok".to_string()
}

#[tauri::command]
fn preview_csv(payload: CsvPreviewRequest) -> Result<CsvPreviewResponse, String> {
  let (columns, data_rows) = parse_csv_rows(&payload.csv_text)?;
  let mapping = infer_mapping_from_columns(&columns);

  let preview_rows: Vec<HashMap<String, String>> = data_rows.iter().take(10).map(|row| {
    let mut out = HashMap::new();
    for (idx, col) in columns.iter().enumerate() {
      let value = row.get(idx).cloned().unwrap_or_default();
      out.insert(col.clone(), value);
    }
    out
  }).collect();

  // Collect up to 3 unique non-empty samples per column
  let mut column_samples: HashMap<String, Vec<String>> = HashMap::new();
  for col in &columns {
    let mut samples: Vec<String> = Vec::new();
    let col_idx = columns.iter().position(|c| c == col);
    if let Some(idx) = col_idx {
      for row in &data_rows {
        if let Some(val) = row.get(idx) {
          let trimmed = val.trim().to_string();
          if !trimmed.is_empty() && !samples.contains(&trimmed) {
            let display = if trimmed.len() > 30 {
              format!("{}…", &trimmed[..trimmed.char_indices().take(27).last().map(|(i, c)| i + c.len_utf8()).unwrap_or(27)])
            } else {
              trimmed
            };
            samples.push(display);
            if samples.len() >= 3 { break; }
          }
        }
      }
    }
    if !samples.is_empty() {
      column_samples.insert(col.clone(), samples);
    }
  }

  // Format is "recognized" only if exact Kunstverein headers match (not fuzzy aliases)
  let exact_defaults = default_csv_mapping();
  let exact_match_count = columns.iter().filter(|col| exact_defaults.contains_key(col.as_str())).count();
  let format_recognized = exact_match_count >= 3;

  Ok(CsvPreviewResponse {
    columns,
    mapping,
    preview_rows,
    column_samples,
    total_rows: data_rows.len(),
    format_recognized,
  })
}

fn apply_split(value: &str, strategy: &str) -> HashMap<String, String> {
  let mut parts = HashMap::new();
  let trimmed = value.trim();
  if trimmed.is_empty() { return parts; }

  match strategy {
    "name_split" => {
      let (title, remainder) = strip_titles(trimmed);
      if let Some(t) = title {
        parts.insert("titel".to_string(), t);
      }
      // Last token = nachname, rest = vorname
      let tokens: Vec<&str> = remainder.split_whitespace().collect();
      match tokens.len() {
        0 => {},
        1 => { parts.insert("nachname".to_string(), tokens[0].to_string()); },
        _ => {
          parts.insert("nachname".to_string(), tokens.last().unwrap().to_string());
          parts.insert("vorname".to_string(), tokens[..tokens.len()-1].join(" "));
        }
      }
    },
    "comma_split" => {
      // "Nachname, Vorname" format
      let halves: Vec<&str> = trimmed.splitn(2, ',').collect();
      if halves.len() == 2 {
        parts.insert("part1".to_string(), halves[0].trim().to_string());
        parts.insert("part2".to_string(), halves[1].trim().to_string());
      } else {
        parts.insert("part1".to_string(), trimmed.to_string());
      }
    },
    "first_space_split" => {
      // Split by first space (e.g. "20095 Hamburg" → "20095" + "Hamburg")
      if let Some(pos) = trimmed.find(' ') {
        parts.insert("part1".to_string(), trimmed[..pos].trim().to_string());
        parts.insert("part2".to_string(), trimmed[pos+1..].trim().to_string());
      } else {
        parts.insert("part1".to_string(), trimmed.to_string());
      }
    },
    "space_split" | _ => {
      // Split by last space (e.g. "Max von Müller" → "Max von" + "Müller")
      if let Some(pos) = trimmed.rfind(' ') {
        parts.insert("part1".to_string(), trimmed[..pos].trim().to_string());
        parts.insert("part2".to_string(), trimmed[pos+1..].trim().to_string());
      } else {
        parts.insert("part1".to_string(), trimmed.to_string());
      }
    },
  }
  parts
}

#[tauri::command]
fn split_column_preview(payload: SplitColumnPreviewRequest) -> Result<SplitColumnPreviewResponse, String> {
  let mut all_part_names: Vec<String> = Vec::new();
  let mut rows: Vec<HashMap<String, String>> = Vec::new();

  for val in &payload.values {
    let split = apply_split(val, &payload.strategy);
    for key in split.keys() {
      if !all_part_names.contains(key) {
        all_part_names.push(key.clone());
      }
    }
    rows.push(split);
  }

  all_part_names.sort();

  Ok(SplitColumnPreviewResponse {
    parts: all_part_names,
    rows,
  })
}

/// Contact fields written by the CSV import (besides mitgliedsnummer and contact_type).
const IMPORT_FIELDS: &[&str] = &[
  "organisation", "anrede", "titel", "vorname", "nachname",
  "strasse", "plz", "ort", "email", "telefon_privat", "telefon_geschaeftlich",
  "telefon_mobil", "fax", "eintrittsdatum", "mitgliedsstatus",
  "gruppe_1", "funktion_1", "anfangsdatum_1", "enddatum_1",
  "mandatsreferenz", "datum_sepa_mandat", "iban", "kontoinhaber",
  "verwendungszweck", "zahlungsart", "individueller_beitrag", "beitragsart_1",
  "ausgeschieden", "ausscheidedatum", "ausscheidegrund",
];

fn row_contact_type(fields: &HashMap<String, Option<String>>) -> &'static str {
  let has = |k: &str| fields.get(k).cloned().flatten().is_some();
  if has("organisation") && !has("vorname") && !has("nachname") { "institution" } else { "person" }
}

/// All contacts, oldest first.
fn load_all_contacts(conn: &Connection) -> Result<Vec<Contact>, String> {
  let sql = format!("SELECT {ALL_CONTACT_COLUMNS} FROM contacts ORDER BY created_at ASC, id ASC");
  let mut stmt = conn.prepare(&sql)
    .map_err(|e| format!("Kontakte konnten nicht geladen werden: {e}"))?;
  let rows = stmt.query_map([], |row| map_contact(conn, row))
    .map_err(|e| format!("Kontakte konnten nicht geladen werden: {e}"))?;
  let mut out = Vec::new();
  for row in rows {
    out.push(row.map_err(|e| format!("Kontakt konnte nicht gelesen werden: {e}"))?);
  }
  Ok(out)
}

fn load_contact_index(conn: &Connection) -> Result<ContactIndex, String> {
  let mut index = ContactIndex::default();
  for c in load_all_contacts(conn)? {
    index.add(Ident::from_contact(&c));
  }
  Ok(index)
}

#[tauri::command]
fn find_duplicates(state: State<'_, AppState>) -> Result<Vec<DuplicateGroup>, String> {
  let conn = open_db(&state.db_path)?;
  let contacts = load_all_contacts(&conn)?;
  let mut index = ContactIndex::default();
  for c in &contacts {
    index.add(Ident::from_contact(c));
  }
  Ok(index.duplicate_groups().into_iter().map(|(members, reasons)| {
    let group: Vec<Contact> = members.iter().map(|&i| contacts[i].clone()).collect();
    DuplicateGroup {
      reasons: reasons.into_iter().map(String::from).collect(),
      suggested_keep_id: group[0].id.clone(),
      contacts: group,
    }
  }).collect())
}

/// Columns filled from a duplicate when the kept contact has no value.
const MERGE_FILL_FIELDS: &[&str] = &[
  "mitgliedsnummer", "organisation", "anrede", "titel", "vorname", "nachname",
  "strasse", "plz", "ort", "email", "telefon_privat", "telefon_geschaeftlich",
  "telefon_mobil", "fax", "eintrittsdatum", "mitgliedsstatus",
  "gruppe_1", "funktion_1", "anfangsdatum_1", "enddatum_1",
  "mandatsreferenz", "datum_sepa_mandat", "iban", "kontoinhaber",
  "verwendungszweck", "zahlungsart", "individueller_beitrag", "beitragsart_1",
  "ausgeschieden", "ausscheidedatum", "ausscheidegrund",
];

/// Copy the database next to itself before a cleanup. Keeps the last 5.
fn backup_before_cleanup(db_path: &PathBuf) -> Result<PathBuf, String> {
  const KEEP: usize = 5;
  const PREFIX: &str = "adressmanager.vor-bereinigung-";
  let dir = db_path.parent().ok_or("Datenverzeichnis nicht gefunden")?;
  let stamp = chrono::Local::now().format("%Y-%m-%d_%H-%M-%S");
  let backup_path = dir.join(format!("{PREFIX}{stamp}.sqlite"));
  fs::copy(db_path, &backup_path)
    .map_err(|e| format!("Sicherung der Datenbank fehlgeschlagen: {e}"))?;

  let mut backups: Vec<PathBuf> = fs::read_dir(dir)
    .map_err(|e| format!("Datenverzeichnis konnte nicht gelesen werden: {e}"))?
    .filter_map(|e| e.ok())
    .map(|e| e.path())
    .filter(|p| p.file_name().and_then(|n| n.to_str()).map(|n| n.starts_with(PREFIX)).unwrap_or(false))
    .collect();
  if backups.len() > KEEP {
    backups.sort();
    for p in backups.iter().take(backups.len() - KEEP) {
      let _ = fs::remove_file(p);
    }
  }
  Ok(backup_path)
}

/// Merge each group into its kept contact: empty fields are filled from the
/// duplicates, notes are combined, list memberships and mail history move
/// over, a newsletter opt-out is kept. Then the duplicates are deleted.
#[tauri::command]
fn merge_duplicates(state: State<'_, AppState>, groups: Vec<MergeGroupRequest>) -> Result<MergeDuplicatesSummary, String> {
  let backup = backup_before_cleanup(&state.db_path)?;
  let mut conn = open_db(&state.db_path)?;
  let (merged_groups, removed_contacts) = merge_groups_in_db(&mut conn, &groups)?;
  Ok(MergeDuplicatesSummary {
    merged_groups,
    removed_contacts,
    backup_file: backup.to_string_lossy().to_string(),
  })
}

/// Returns (merged groups, removed contacts).
fn merge_groups_in_db(conn: &mut Connection, groups: &[MergeGroupRequest]) -> Result<(usize, usize), String> {
  let tx = conn.transaction().map_err(|e| format!("Transaktion konnte nicht gestartet werden: {e}"))?;
  let now = now_iso();
  let mut merged_groups = 0usize;
  let mut removed_contacts = 0usize;

  for group in groups {
    let exists = |id: &str| -> Result<bool, String> {
      tx.query_row("SELECT COUNT(*) FROM contacts WHERE id = ?1", params![id], |r| r.get::<_, i64>(0))
        .map(|n| n > 0)
        .map_err(|e| format!("Kontakt konnte nicht geprüft werden: {e}"))
    };
    if !exists(&group.keep_id)? {
      continue;
    }
    let mut merged_any = false;

    for other in &group.merge_ids {
      if *other == group.keep_id || !exists(other)? {
        continue;
      }

      for field in MERGE_FILL_FIELDS {
        tx.execute(
          &format!(
            "UPDATE contacts SET {field} = (SELECT {field} FROM contacts WHERE id = ?2)
             WHERE id = ?1 AND trim(coalesce({field}, '')) = ''
               AND (SELECT trim(coalesce({field}, '')) FROM contacts WHERE id = ?2) <> ''"
          ),
          params![group.keep_id, other],
        ).map_err(|e| format!("Zusammenführen fehlgeschlagen ({field}): {e}"))?;
      }

      // Notes: append the duplicate's note if it differs.
      tx.execute(
        "UPDATE contacts SET notizen = CASE
            WHEN trim(coalesce(notizen, '')) = '' THEN (SELECT notizen FROM contacts WHERE id = ?2)
            ELSE notizen || char(10) || char(10) || (SELECT notizen FROM contacts WHERE id = ?2)
          END
         WHERE id = ?1
           AND (SELECT trim(coalesce(notizen, '')) FROM contacts WHERE id = ?2) <> ''
           AND trim(coalesce(notizen, '')) <> (SELECT trim(notizen) FROM contacts WHERE id = ?2)",
        params![group.keep_id, other],
      ).map_err(|e| format!("Notizen konnten nicht übernommen werden: {e}"))?;

      // Opt-out wins; keep the earliest "created" date.
      tx.execute(
        "UPDATE contacts SET
           newsletter_opt_out = max(newsletter_opt_out, (SELECT newsletter_opt_out FROM contacts WHERE id = ?2)),
           created_at = min(created_at, (SELECT created_at FROM contacts WHERE id = ?2))
         WHERE id = ?1",
        params![group.keep_id, other],
      ).map_err(|e| format!("Zusammenführen fehlgeschlagen: {e}"))?;

      tx.execute(
        "INSERT OR IGNORE INTO list_memberships (list_id, contact_id)
         SELECT list_id, ?1 FROM list_memberships WHERE contact_id = ?2",
        params![group.keep_id, other],
      ).map_err(|e| format!("Listen-Zuordnung konnte nicht übernommen werden: {e}"))?;

      tx.execute(
        "UPDATE mail_campaign_recipients SET contact_id = ?1 WHERE contact_id = ?2",
        params![group.keep_id, other],
      ).map_err(|e| format!("Versandverlauf konnte nicht übernommen werden: {e}"))?;

      // A couple link of the duplicate moves to the kept contact, unless that one has its own.
      tx.execute(
        "UPDATE contacts SET partner_id = (SELECT partner_id FROM contacts WHERE id = ?2)
         WHERE id = ?1 AND partner_id IS NULL
           AND (SELECT partner_id FROM contacts WHERE id = ?2) IS NOT NULL
           AND (SELECT partner_id FROM contacts WHERE id = ?2) <> ?1",
        params![group.keep_id, other],
      ).map_err(|e| format!("Paarmitgliedschaft konnte nicht übernommen werden: {e}"))?;
      tx.execute(
        "UPDATE contacts SET partner_id = ?1
         WHERE partner_id = ?2 AND id = (SELECT partner_id FROM contacts WHERE id = ?1)",
        params![group.keep_id, other],
      ).map_err(|e| format!("Paarmitgliedschaft konnte nicht übernommen werden: {e}"))?;

      tx.execute("DELETE FROM contacts WHERE id = ?1", params![other])
        .map_err(|e| format!("Duplikat konnte nicht gelöscht werden: {e}"))?;

      removed_contacts += 1;
      merged_any = true;
    }

    if merged_any {
      tx.execute("UPDATE contacts SET updated_at = ?2 WHERE id = ?1", params![group.keep_id, now])
        .map_err(|e| format!("Zusammenführen fehlgeschlagen: {e}"))?;
      merged_groups += 1;
    }
  }

  tx.commit().map_err(|e| format!("Bereinigung konnte nicht abgeschlossen werden: {e}"))?;
  Ok((merged_groups, removed_contacts))
}

#[cfg(test)]
mod partner_tests {
  use super::*;

  fn db() -> Connection {
    let mut conn = Connection::open_in_memory().unwrap();
    conn.pragma_update(None, "foreign_keys", "ON").unwrap();
    init_schema(&conn).unwrap();
    run_migrations(&mut conn).unwrap();
    for (id, vn, nn) in [("anna", "Anna", "Müller"), ("joerg", "Jörg", "Schmidt"), ("eva", "Eva", "Klein")] {
      conn.execute(
        "INSERT INTO contacts (id, contact_type, vorname, nachname, strasse, plz, ort, created_at, updated_at)
         VALUES (?1, 'person', ?2, ?3, 'Hauptstraße 5', '10115', 'Berlin', 'x', 'x')",
        params![id, vn, nn],
      ).unwrap();
    }
    conn
  }

  fn partner(conn: &Connection, id: &str) -> Option<String> {
    conn.query_row("SELECT partner_id FROM contacts WHERE id = ?1", params![id], |r| r.get(0)).unwrap()
  }

  #[test]
  fn link_is_symmetric_and_exclusive() {
    let conn = db();
    set_partner(&conn, "anna", Some("joerg")).unwrap();
    assert_eq!(partner(&conn, "anna").as_deref(), Some("joerg"));
    assert_eq!(partner(&conn, "joerg").as_deref(), Some("anna"));
    assert_eq!(contact_partner(&conn, "anna").unwrap().unwrap().name, "Jörg Schmidt");

    // Linking Eva to Jörg releases Anna.
    set_partner(&conn, "eva", Some("joerg")).unwrap();
    assert_eq!(partner(&conn, "anna"), None);
    assert_eq!(partner(&conn, "joerg").as_deref(), Some("eva"));

    set_partner(&conn, "joerg", None).unwrap();
    assert_eq!(partner(&conn, "eva"), None);
    assert_eq!(partner(&conn, "joerg"), None);

    assert!(set_partner(&conn, "anna", Some("anna")).is_err());
    assert!(set_partner(&conn, "anna", Some("gibt-es-nicht")).is_err());
  }

  #[test]
  fn deleting_one_partner_clears_the_other() {
    let conn = db();
    set_partner(&conn, "anna", Some("joerg")).unwrap();
    conn.execute("DELETE FROM contacts WHERE id = 'joerg'", []).unwrap();
    assert_eq!(partner(&conn, "anna"), None);
  }

  #[test]
  fn merging_a_duplicate_keeps_its_couple_link() {
    let mut conn = db();
    set_partner(&conn, "eva", Some("joerg")).unwrap();
    // "anna" is kept, "eva" is merged into it and removed.
    merge_groups_in_db(&mut conn, &[MergeGroupRequest { keep_id: "anna".into(), merge_ids: vec!["eva".into()] }]).unwrap();
    assert_eq!(partner(&conn, "anna").as_deref(), Some("joerg"));
    assert_eq!(partner(&conn, "joerg").as_deref(), Some("anna"));
  }

  fn envelope(id: &str, nachname: &str, strasse: &str) -> EnvelopeContact {
    EnvelopeContact {
      id: id.into(), anrede: None, titel: None, vorname: None, nachname: Some(nachname.into()),
      organisation: None, strasse: Some(strasse.into()), plz: Some("10115".into()), ort: Some("Berlin".into()),
      mitgliedsnummer: None, eintrittsdatum: None, partner: None,
    }
  }

  #[test]
  fn couple_at_one_address_gets_one_piece_of_mail() {
    let links: HashMap<String, String> = [("a", "b"), ("b", "a"), ("c", "d"), ("d", "c"), ("e", "x"), ("x", "e")]
      .into_iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
    let merged = merge_couples(vec![
      envelope("a", "Müller", "Hauptstraße 5"),
      envelope("b", "Schmidt", "Hauptstr. 5"),   // same address, written differently
      envelope("c", "Klein", "Hauptstraße 5"),
      envelope("d", "Groß", "Nebenweg 1"),        // couple living apart
      envelope("e", "Allein", "Hauptstraße 5"),   // partner is not among the recipients
    ], &links);
    let ids: Vec<&str> = merged.iter().map(|c| c.id.as_str()).collect();
    assert_eq!(ids, vec!["a", "c", "d", "e"]);
    assert_eq!(merged[0].partner.as_ref().unwrap().nachname.as_deref(), Some("Schmidt"));
    assert!(merged[1..].iter().all(|c| c.partner.is_none()));
  }
}

#[cfg(test)]
mod merge_tests {
  use super::*;

  fn insert(conn: &Connection, id: &str, created: &str, mnr: Option<&str>, email: Option<&str>, notes: Option<&str>, opt_out: i32) {
    conn.execute(
      "INSERT INTO contacts (id, contact_type, mitgliedsnummer, vorname, nachname, plz, ort, email, notizen, created_at, updated_at, seen_at, newsletter_opt_out)
       VALUES (?1, 'person', ?2, 'Jürgen', 'Müller', '10115', 'Berlin', ?3, ?4, ?5, ?5, ?5, ?6)",
      params![id, mnr, email, notes, created, opt_out],
    ).unwrap();
  }

  #[test]
  fn reimport_duplicates_are_found_and_merged() {
    let mut conn = Connection::open_in_memory().unwrap();
    init_schema(&conn).unwrap();
    run_migrations(&mut conn).unwrap();
    conn.execute_batch(
      "INSERT INTO lists (id, name, created_at) VALUES ('l1', 'Mitglieder', 'x'), ('l2', 'Freundeskreis', 'x');
       INSERT INTO mail_campaigns (id, total_recipients, sent_ok, sent_failed, sent_at) VALUES ('c1', 1, 1, 0, 'x');"
    ).unwrap();
    // Original (with member number, manual note) and the re-imported copy
    // (no member number, but an e-mail and a newsletter opt-out).
    insert(&conn, "orig", "2026-01-01", Some("0042"), None, Some("Zahlt bar"), 0);
    insert(&conn, "copy", "2026-12-04", None, Some("j.mueller@example.org"), None, 1);
    // Someone else entirely.
    conn.execute(
      "INSERT INTO contacts (id, contact_type, vorname, nachname, plz, created_at, updated_at) VALUES ('other', 'person', 'Anna', 'Müller', '10115', 'x', 'x')",
      [],
    ).unwrap();
    conn.execute_batch(
      "INSERT INTO list_memberships VALUES ('l1', 'orig'), ('l1', 'copy'), ('l2', 'copy');
       INSERT INTO mail_campaign_recipients (id, campaign_id, contact_id, email, status, sent_at) VALUES ('r1', 'c1', 'copy', 'j.mueller@example.org', 'sent', 'x');"
    ).unwrap();

    let contacts = load_all_contacts(&conn).unwrap();
    let mut index = ContactIndex::default();
    for c in &contacts { index.add(Ident::from_contact(c)); }
    let groups = index.duplicate_groups();
    assert_eq!(groups.len(), 1, "only Jürgen is duplicated");
    let ids: Vec<&str> = groups[0].0.iter().map(|&i| contacts[i].id.as_str()).collect();
    assert_eq!(ids, vec!["orig", "copy"]);

    let (merged, removed) = merge_groups_in_db(&mut conn, &[MergeGroupRequest {
      keep_id: "orig".into(),
      merge_ids: vec!["copy".into()],
    }]).unwrap();
    assert_eq!((merged, removed), (1, 1));

    let (mnr, email, notes, opt_out): (String, String, String, i32) = conn.query_row(
      "SELECT mitgliedsnummer, email, notizen, newsletter_opt_out FROM contacts WHERE id = 'orig'", [],
      |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    ).unwrap();
    assert_eq!(mnr, "0042", "kept contact's own data stays");
    assert_eq!(email, "j.mueller@example.org", "empty field filled from duplicate");
    assert_eq!(notes, "Zahlt bar");
    assert_eq!(opt_out, 1, "newsletter opt-out is never lost");

    let count = |sql: &str| conn.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap();
    assert_eq!(count("SELECT COUNT(*) FROM contacts"), 2);
    assert_eq!(count("SELECT COUNT(*) FROM list_memberships WHERE contact_id = 'orig'"), 2, "lists merged");
    assert_eq!(count("SELECT COUNT(*) FROM mail_campaign_recipients WHERE contact_id = 'orig'"), 1, "mail history moved");
  }
}

#[tauri::command]
fn detect_import_conflicts(state: State<'_, AppState>, payload: DetectConflictsRequest) -> Result<DetectConflictsResponse, String> {
  let conn = open_db(&state.db_path)?;
  let (columns, data_rows) = parse_csv_rows(&payload.csv_text)?;

  let mut index = load_contact_index(&conn)?;
  let existing_len = index.len();

  let mut conflicts = Vec::new();
  let mut conflict_ids: HashSet<String> = HashSet::new();
  let mut new_count = 0usize;
  let mut auto_update_count = 0usize;
  let mut existing_count = 0usize;
  let mut unchanged_count = 0usize;
  let mut duplicate_rows_in_file = 0usize;

  for (row_idx, row_vec) in data_rows.iter().enumerate() {
    let row: HashMap<String, String> = columns.iter().enumerate()
      .map(|(idx, col)| (col.clone(), row_vec.get(idx).cloned().unwrap_or_default()))
      .collect();

    let fields = extract_row_fields(&row, &payload.mapping, &payload.splits);
    let mitgliedsnummer = fields.get("mitgliedsnummer").cloned().flatten();
    let ident = Ident::from_import_fields(format!("__row_{row_idx}"), row_contact_type(&fields), &fields);

    let (contact_id, reason) = match index.find(&ident) {
      None => {
        new_count += 1;
        index.add(ident);
        continue;
      }
      Some((idx, _)) if idx >= existing_len => {
        // Same person appears earlier in this file → imported only once.
        duplicate_rows_in_file += 1;
        continue;
      }
      Some((idx, reason)) => (index.get(idx).id.clone(), reason),
    };
    existing_count += 1;

    // Compare fields. Empty cells in the file never erase stored data,
    // so they are not differences.
    let mut diff_fields = Vec::new();
    for field in IMPORT_FIELDS {
      let new_val = fields.get(*field).cloned().flatten().unwrap_or_default();
      if new_val.is_empty() {
        continue;
      }
      let old_val = get_contact_db_field(&conn, &contact_id, field).unwrap_or_default();
      if new_val != old_val {
        diff_fields.push(ImportConflictField {
          field: field.to_string(),
          field_label: field_label(field).to_string(),
          old_value: old_val,
          new_value: new_val,
        });
      }
    }

    if diff_fields.is_empty() {
      unchanged_count += 1;
      continue;
    }

    // Address changes and filling in empty fields are applied without asking.
    let auto_resolvable = diff_fields.iter()
      .all(|f| ADDRESS_FIELDS.contains(&f.field.as_str()) || f.old_value.trim().is_empty());

    if auto_resolvable {
      auto_update_count += 1;
    } else if conflict_ids.insert(contact_id.clone()) {
      // Get display name for the contact
      let name: String = conn.query_row(
        "SELECT CASE WHEN contact_type = 'institution' THEN coalesce(organisation, '(ohne Namen)')
                ELSE trim(coalesce(vorname, '') || ' ' || coalesce(nachname, '')) END
         FROM contacts WHERE id = ?1",
        params![contact_id],
        |row| row.get(0),
      ).unwrap_or_else(|_| "(unbekannt)".to_string());

      let stored_mnr = get_contact_db_field(&conn, &contact_id, "mitgliedsnummer");
      conflicts.push(ImportConflict {
        row_index: row_idx,
        mitgliedsnummer: stored_mnr.or(mitgliedsnummer).unwrap_or_default(),
        contact_id,
        contact_name: name,
        match_reason: reason.to_string(),
        fields: diff_fields,
        auto_resolvable,
      });
    }
  }

  Ok(DetectConflictsResponse {
    conflicts,
    new_count,
    auto_update_count,
    existing_count,
    unchanged_count,
    duplicate_rows_in_file,
  })
}

#[tauri::command]
fn import_csv(state: State<'_, AppState>, payload: CsvImportRequest) -> Result<CsvImportSummary, String> {
  let mut conn = open_db(&state.db_path)?;
  let tx = conn.transaction().map_err(|e| format!("Import-Transaktion konnte nicht gestartet werden: {e}"))?;

  // Verify target lists exist
  for list_id in &payload.target_list_ids {
    let list_exists: i64 = tx
      .query_row("SELECT COUNT(*) FROM lists WHERE id = ?1", params![list_id], |row| row.get(0))
      .map_err(|e| format!("Zielliste konnte nicht geprüft werden: {e}"))?;
    if list_exists == 0 {
      return Err(format!("Die gewählte Liste ({list_id}) existiert nicht."));
    }
  }

  let (columns, data_rows) = parse_csv_rows(&payload.csv_text)?;
  let mapping = &payload.mapping;

  // Existing contacts are recognized by Mitgliedsnummer, or — when the file has
  // none — by name + address / e-mail. Re-importing a list therefore updates
  // contacts instead of creating everyone a second time.
  let mut index = load_contact_index(&tx)?;
  let mut created_ids: HashSet<String> = HashSet::new();
  let mut updated_seen: HashSet<String> = HashSet::new();

  let mut summary = CsvImportSummary { total: data_rows.len(), imported: 0, updated: 0, skipped: 0, imported_ids: Vec::new(), updated_ids: Vec::new() };

  for row_vec in &data_rows {
    let row: HashMap<String, String> = columns.iter().enumerate()
      .map(|(idx, col)| (col.clone(), row_vec.get(idx).cloned().unwrap_or_default()))
      .collect();

    let fields = extract_row_fields(&row, mapping, &payload.splits);
    let contact_type = row_contact_type(&fields);
    let get = |f: &str| fields.get(f).cloned().flatten();
    let now = now_iso();

    let new_id = Uuid::new_v4().to_string();
    let ident = Ident::from_import_fields(new_id.clone(), contact_type, &fields);
    let existing_id: Option<String> = index.find(&ident).map(|(idx, _)| index.get(idx).id.clone());

    if let Some(id) = existing_id {
      let add_to_lists = |tx: &rusqlite::Transaction<'_>| -> Result<(), String> {
        for lid in &payload.target_list_ids {
          tx.execute(
            "INSERT OR IGNORE INTO list_memberships (list_id, contact_id) VALUES (?1, ?2)",
            params![lid, id],
          ).map_err(|e| format!("Listen-Zuordnung fehlgeschlagen: {e}"))?;
        }
        Ok(())
      };

      // Check conflict resolution for this contact
      let accepted_fields = payload.conflict_resolutions.get(&id);

      // If resolution exists and is empty vec, skip all fields
      if let Some(fields_list) = accepted_fields {
        if fields_list.is_empty() {
          add_to_lists(&tx)?;
          // Mark as needing review even when all fields were skipped
          tx.execute("UPDATE contacts SET seen_at = NULL WHERE id = ?1", params![id])
            .map_err(|e| format!("seen_at konnte nicht zurückgesetzt werden: {e}"))?;
          if updated_seen.insert(id.clone()) && !created_ids.contains(&id) {
            summary.skipped += 1;
          }
          continue;
        }
      }

      // Only non-empty values are written: an empty cell never erases data.
      // With a conflict resolution, only the accepted fields are written.
      let mut sets: Vec<(&str, String)> = IMPORT_FIELDS.iter()
        .filter_map(|f| get(f).map(|v| (*f, v)))
        .filter(|(name, _)| match accepted_fields {
          Some(list) => list.iter().any(|f| f == name),
          None => true,
        })
        .collect();

      // Fill in a missing Mitgliedsnummer (never overwrite an existing one).
      if let Some(mnr) = get("mitgliedsnummer") {
        if get_contact_db_field(&tx, &id, "mitgliedsnummer").is_none() {
          sets.push(("mitgliedsnummer", mnr));
        }
      }

      if !sets.is_empty() {
        let set_clause: String = sets.iter().enumerate()
          .map(|(i, (name, _))| format!("{}=?{}", name, i + 1))
          .collect::<Vec<_>>()
          .join(", ");
        let param_count = sets.len();
        let sql = format!(
          "UPDATE contacts SET {}, updated_at=?{} WHERE id=?{}",
          set_clause, param_count + 1, param_count + 2
        );
        let mut params_vec: Vec<&dyn rusqlite::types::ToSql> = sets.iter().map(|(_, v)| v as &dyn rusqlite::types::ToSql).collect();
        params_vec.push(&now);
        params_vec.push(&id);
        tx.execute(&sql, params_vec.as_slice())
          .map_err(|e| format!("Kontakt konnte nicht aktualisiert werden: {e}"))?;
      }

      // Mark as needing review if this contact had conflicts
      if accepted_fields.is_some() {
        tx.execute("UPDATE contacts SET seen_at = NULL WHERE id = ?1", params![id])
          .map_err(|e| format!("seen_at konnte nicht zurückgesetzt werden: {e}"))?;
      }

      add_to_lists(&tx)?;

      // A row repeated in the file, or matching a contact created earlier in
      // this import, is not counted twice.
      if updated_seen.insert(id.clone()) && !created_ids.contains(&id) {
        summary.updated_ids.push(id);
        summary.updated += 1;
      }
    } else {
      let notizen: Option<String> = None;
      tx.execute(
        &format!("INSERT INTO contacts ({ALL_CONTACT_COLUMNS}) VALUES ({})","?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24,?25,?26,?27,?28,?29,?30,?31,?32,?33,?34,?35,?36,?37,?38"),
        params![
          new_id, contact_type, get("mitgliedsnummer"), get("organisation"), get("anrede"), get("titel"),
          get("vorname"), get("nachname"), get("strasse"), get("plz"), get("ort"), get("email"),
          get("telefon_privat"), get("telefon_geschaeftlich"), get("telefon_mobil"), get("fax"),
          get("eintrittsdatum"), get("mitgliedsstatus"), get("gruppe_1"), get("funktion_1"),
          get("anfangsdatum_1"), get("enddatum_1"), get("mandatsreferenz"), get("datum_sepa_mandat"),
          get("iban"), get("kontoinhaber"), get("verwendungszweck"), get("zahlungsart"),
          get("individueller_beitrag"), get("beitragsart_1"), get("ausgeschieden"),
          get("ausscheidedatum"), get("ausscheidegrund"),
          notizen,
          now, now, now, 0i32
        ],
      ).map_err(|e| format!("Kontakt konnte nicht importiert werden: {e}"))?;

      for lid in &payload.target_list_ids {
        tx.execute(
          "INSERT OR IGNORE INTO list_memberships (list_id, contact_id) VALUES (?1, ?2)",
          params![lid, new_id],
        ).map_err(|e| format!("Listen-Zuordnung fehlgeschlagen: {e}"))?;
      }

      index.add(ident);
      created_ids.insert(new_id.clone());
      summary.imported_ids.push(new_id);
      summary.imported += 1;
    }
  }

  tx.commit().map_err(|e| format!("Import konnte nicht abgeschlossen werden: {e}"))?;
  Ok(summary)
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct EnvelopeContact {
  id: String,
  anrede: Option<String>,
  titel: Option<String>,
  vorname: Option<String>,
  nachname: Option<String>,
  organisation: Option<String>,
  strasse: Option<String>,
  plz: Option<String>,
  ort: Option<String>,
  mitgliedsnummer: Option<String>,
  eintrittsdatum: Option<String>,
  /// Set when a couple living at one address gets a single piece of mail: the second addressee.
  #[serde(default)]
  partner: Option<EnvelopePartner>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct EnvelopePartner {
  id: String,
  anrede: Option<String>,
  titel: Option<String>,
  vorname: Option<String>,
  nachname: Option<String>,
  mitgliedsnummer: Option<String>,
}

/// Couples (Paarmitgliedschaft) who are both among the recipients and share an address
/// get one piece of mail: the later one is folded into the earlier one as `partner`.
fn merge_couples(contacts: Vec<EnvelopeContact>, partner_of: &HashMap<String, String>) -> Vec<EnvelopeContact> {
  let address = |c: &EnvelopeContact| {
    (
      dedupe::norm_street(c.strasse.as_deref().unwrap_or("")),
      dedupe::norm_plz(c.plz.as_deref().unwrap_or("")),
      dedupe::norm(c.ort.as_deref().unwrap_or("")),
    )
  };
  let position: HashMap<String, usize> = contacts.iter().enumerate().map(|(i, c)| (c.id.clone(), i)).collect();
  let mut folded: HashSet<usize> = HashSet::new();
  let mut partners: HashMap<usize, EnvelopePartner> = HashMap::new();
  for (i, c) in contacts.iter().enumerate() {
    if folded.contains(&i) || partners.contains_key(&i) {
      continue;
    }
    let Some(&j) = partner_of.get(&c.id).and_then(|p| position.get(p)) else { continue };
    if j == i || folded.contains(&j) || partners.contains_key(&j) || address(c) != address(&contacts[j]) {
      continue;
    }
    let p = &contacts[j];
    partners.insert(i, EnvelopePartner {
      id: p.id.clone(),
      anrede: p.anrede.clone(),
      titel: p.titel.clone(),
      vorname: p.vorname.clone(),
      nachname: p.nachname.clone(),
      mitgliedsnummer: p.mitgliedsnummer.clone(),
    });
    folded.insert(j);
  }
  contacts.into_iter().enumerate()
    .filter(|(i, _)| !folded.contains(i))
    .map(|(i, mut c)| { c.partner = partners.remove(&i); c })
    .collect()
}

#[tauri::command]
fn get_contacts_for_envelope_export(
  state: State<'_, AppState>,
  list_ids: Vec<String>,
) -> Result<Vec<EnvelopeContact>, String> {
  let conn = open_db(&state.db_path)?;
  let mut cleaned: Vec<String> = list_ids.iter()
    .map(|id| id.trim().to_string()).filter(|id| !id.is_empty()).collect();
  cleaned.sort();
  cleaned.dedup();

  if cleaned.is_empty() {
    return Err("Mindestens eine Liste muss ausgewählt werden.".to_string());
  }

  let query =
    "SELECT DISTINCT c.id, c.anrede, c.titel, c.vorname, c.nachname, c.organisation, c.strasse, c.plz, c.ort, c.mitgliedsnummer, c.eintrittsdatum
     FROM contacts c INNER JOIN list_memberships m ON m.contact_id = c.id WHERE m.list_id = ?1";
  let mut stmt = conn.prepare(query)
    .map_err(|e| format!("Kontakte konnten nicht geladen werden: {e}"))?;

  let mut seen = std::collections::HashSet::new();
  let mut results = Vec::new();

  for list_id in cleaned {
    let rows = stmt.query_map(params![list_id], |row| {
      Ok(EnvelopeContact {
        id: row.get("id")?,
        anrede: row.get("anrede")?,
        titel: row.get("titel")?,
        vorname: row.get("vorname")?,
        nachname: row.get("nachname")?,
        organisation: row.get("organisation")?,
        strasse: row.get("strasse")?,
        plz: row.get("plz")?,
        ort: row.get("ort")?,
        mitgliedsnummer: row.get("mitgliedsnummer")?,
        eintrittsdatum: row.get("eintrittsdatum")?,
        partner: None,
      })
    }).map_err(|e| format!("Kontakte konnten nicht geladen werden: {e}"))?;

    for row in rows {
      let contact = row.map_err(|e| format!("Kontakt konnte nicht gelesen werden: {e}"))?;
      if seen.insert(contact.id.clone()) {
        // Skip contacts with incomplete postal address
        let street = contact.strasse.as_deref().unwrap_or("").trim();
        let plz = contact.plz.as_deref().unwrap_or("").trim();
        let ort = contact.ort.as_deref().unwrap_or("").trim();
        if !street.is_empty() && !plz.is_empty() && !ort.is_empty() {
          results.push(contact);
        }
      }
    }
  }

  // Sort by PLZ (numeric) → Ort (alpha) → Nachname (alpha), same as export flow
  results.sort_by(|a, b| {
    let a_plz = a.plz.as_ref().and_then(|v| v.parse::<u32>().ok());
    let b_plz = b.plz.as_ref().and_then(|v| v.parse::<u32>().ok());
    let plz_order = match (a_plz, b_plz) {
      (Some(a_n), Some(b_n)) => a_n.cmp(&b_n),
      (Some(_), None) => std::cmp::Ordering::Less,
      (None, Some(_)) => std::cmp::Ordering::Greater,
      (None, None) => std::cmp::Ordering::Equal,
    };
    if plz_order != std::cmp::Ordering::Equal { return plz_order; }
    let ort_order = a.ort.as_ref().map(|v| v.to_lowercase()).unwrap_or_default()
      .cmp(&b.ort.as_ref().map(|v| v.to_lowercase()).unwrap_or_default());
    if ort_order != std::cmp::Ordering::Equal { return ort_order; }
    let a_name = a.nachname.as_ref().map(|v| v.to_lowercase()).unwrap_or_default();
    let b_name = b.nachname.as_ref().map(|v| v.to_lowercase()).unwrap_or_default();
    a_name.cmp(&b_name)
  });

  let mut partner_of: HashMap<String, String> = HashMap::new();
  {
    let mut stmt = conn.prepare("SELECT id, partner_id FROM contacts WHERE partner_id IS NOT NULL")
      .map_err(|e| format!("Paarmitgliedschaften konnten nicht geladen werden: {e}"))?;
    let rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))
      .map_err(|e| format!("Paarmitgliedschaften konnten nicht geladen werden: {e}"))?;
    for row in rows {
      let (id, partner) = row.map_err(|e| format!("Paarmitgliedschaften konnten nicht gelesen werden: {e}"))?;
      partner_of.insert(id, partner);
    }
  }

  Ok(merge_couples(results, &partner_of))
}

#[tauri::command]
fn preview_export_selection(
  state: State<'_, AppState>,
  payload: ExportPreviewRequest,
) -> Result<ExportPreviewResponse, String> {
  let conn = open_db(&state.db_path)?;
  let mut cleaned_list_ids: Vec<String> = payload.list_ids.iter()
    .map(|id| id.trim().to_string()).filter(|id| !id.is_empty()).collect();
  cleaned_list_ids.sort();
  cleaned_list_ids.dedup();

  if cleaned_list_ids.is_empty() {
    return Err("Mindestens eine Liste muss für den Export ausgewählt werden.".to_string());
  }

  let query = format!(
    "SELECT {ALL_CONTACT_COLUMNS} FROM contacts c INNER JOIN list_memberships m ON m.contact_id = c.id WHERE m.list_id = ?1"
  );
  let mut stmt = conn.prepare(&query)
    .map_err(|e| format!("Exportdaten konnten nicht geladen werden: {e}"))?;

  let mut collected: Vec<Contact> = Vec::new();
  let mut deduped: HashMap<String, Contact> = HashMap::new();

  for list_id in cleaned_list_ids {
    let rows = stmt.query_map(params![list_id], |row| {
      Ok(Contact {
        id: row.get("id")?,
        contact_type: row.get("contact_type")?,
        mitgliedsnummer: row.get("mitgliedsnummer")?,
        organisation: row.get("organisation")?,
        anrede: row.get("anrede")?,
        titel: row.get("titel")?,
        vorname: row.get("vorname")?,
        nachname: row.get("nachname")?,
        strasse: row.get("strasse")?,
        plz: row.get("plz")?,
        ort: row.get("ort")?,
        email: row.get("email")?,
        telefon_privat: row.get("telefon_privat")?,
        telefon_geschaeftlich: row.get("telefon_geschaeftlich")?,
        telefon_mobil: row.get("telefon_mobil")?,
        fax: row.get("fax")?,
        eintrittsdatum: row.get("eintrittsdatum")?,
        mitgliedsstatus: row.get("mitgliedsstatus")?,
        gruppe_1: row.get("gruppe_1")?,
        funktion_1: row.get("funktion_1")?,
        anfangsdatum_1: row.get("anfangsdatum_1")?,
        enddatum_1: row.get("enddatum_1")?,
        mandatsreferenz: row.get("mandatsreferenz")?,
        datum_sepa_mandat: row.get("datum_sepa_mandat")?,
        iban: row.get("iban")?,
        kontoinhaber: row.get("kontoinhaber")?,
        verwendungszweck: row.get("verwendungszweck")?,
        zahlungsart: row.get("zahlungsart")?,
        individueller_beitrag: row.get("individueller_beitrag")?,
        beitragsart_1: row.get("beitragsart_1")?,
        ausgeschieden: row.get("ausgeschieden")?,
        ausscheidedatum: row.get("ausscheidedatum")?,
        ausscheidegrund: row.get("ausscheidegrund")?,
        notizen: row.get("notizen")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        seen_at: row.get("seen_at")?,
        newsletter_opt_out: row.get::<_, i32>("newsletter_opt_out").unwrap_or(0) != 0,
        list_ids: Vec::new(),
        partner: contact_partner(&conn, &row.get::<_, String>("id")?)?,
      })
    }).map_err(|e| format!("Exportdaten konnten nicht geladen werden: {e}"))?;

    for row in rows {
      let contact = row.map_err(|e| format!("Exportdaten konnten nicht gelesen werden: {e}"))?;
      if payload.dedupe_across_lists {
        deduped.entry(contact.id.clone()).or_insert(contact);
      } else {
        collected.push(contact);
      }
    }
  }

  if payload.dedupe_across_lists {
    collected = deduped.into_values().collect();
  }

  let total_candidates = collected.len();
  let mut skipped_incomplete_address = 0usize;
  let mut rows = Vec::new();

  for contact in collected {
    if payload.only_complete_address && !has_complete_post_address(&contact) {
      skipped_incomplete_address += 1;
      continue;
    }
    let mut values = HashMap::new();
    for col in &payload.columns {
      values.insert(col.clone(), get_contact_field_value(&contact, col));
    }
    rows.push(ExportPreviewRow {
      contact_id: contact.id.clone(),
      values,
    });
  }

  // Sort by PLZ → Ort → Nachname
  rows.sort_by(|a, b| {
    let a_plz = a.values.get("plz").and_then(|v| if v.is_empty() { None } else { v.parse::<u32>().ok() });
    let b_plz = b.values.get("plz").and_then(|v| if v.is_empty() { None } else { v.parse::<u32>().ok() });
    let plz_order = match (a_plz, b_plz) {
      (Some(a_n), Some(b_n)) => a_n.cmp(&b_n),
      (Some(_), None) => std::cmp::Ordering::Less,
      (None, Some(_)) => std::cmp::Ordering::Greater,
      (None, None) => std::cmp::Ordering::Equal,
    };
    if plz_order != std::cmp::Ordering::Equal { return plz_order; }
    let a_ort = a.values.get("ort").map(|v| v.to_lowercase()).unwrap_or_default();
    let b_ort = b.values.get("ort").map(|v| v.to_lowercase()).unwrap_or_default();
    let ort_order = a_ort.cmp(&b_ort);
    if ort_order != std::cmp::Ordering::Equal { return ort_order; }
    let a_name = a.values.get("nachname").map(|v| v.to_lowercase()).unwrap_or_default();
    let b_name = b.values.get("nachname").map(|v| v.to_lowercase()).unwrap_or_default();
    a_name.cmp(&b_name)
  });

  Ok(ExportPreviewResponse {
    total_candidates,
    exported_rows: rows.len(),
    skipped_incomplete_address,
    rows,
  })
}

#[tauri::command]
fn get_contacts(state: State<'_, AppState>, query: ContactQuery) -> Result<Vec<Contact>, String> {
  let conn = open_db(&state.db_path)?;
  let sql = format!(
    "SELECT {ALL_CONTACT_COLUMNS} FROM contacts ORDER BY
      CASE WHEN plz GLOB '[0-9][0-9][0-9][0-9][0-9]' THEN 0 ELSE 1 END,
      plz ASC, coalesce(ort, '') ASC, coalesce(nachname, organisation, '') ASC"
  );
  let mut stmt = conn.prepare(&sql)
    .map_err(|e| format!("Kontakte konnten nicht geladen werden: {e}"))?;
  let rows = stmt.query_map([], |row| map_contact(&conn, row))
    .map_err(|e| format!("Kontakte konnten nicht geladen werden: {e}"))?;
  let mut items = Vec::new();
  for row in rows {
    let contact = row.map_err(|e| format!("Kontakt konnte nicht gelesen werden: {e}"))?;
    if matches_query(&contact, &query) {
      items.push(contact);
    }
  }
  Ok(items)
}

#[tauri::command]
fn get_lists(state: State<'_, AppState>) -> Result<Vec<ListRecord>, String> {
  let conn = open_db(&state.db_path)?;
  let mut stmt = conn.prepare(
    "SELECT l.id, l.name, l.created_at,
       (SELECT COUNT(*) FROM list_memberships m WHERE m.list_id = l.id) AS member_count
     FROM lists l ORDER BY l.name COLLATE NOCASE ASC"
  ).map_err(|e| format!("Listen konnten nicht geladen werden: {e}"))?;
  let rows = stmt.query_map([], |row| {
    Ok(ListRecord {
      id: row.get("id")?,
      name: row.get("name")?,
      created_at: row.get("created_at")?,
      member_count: row.get("member_count")?,
    })
  }).map_err(|e| format!("Listen konnten nicht geladen werden: {e}"))?;
  let mut lists = Vec::new();
  for row in rows {
    lists.push(row.map_err(|e| format!("Liste konnte nicht gelesen werden: {e}"))?);
  }
  Ok(lists)
}

#[tauri::command]
fn get_list_contacts(state: State<'_, AppState>, list_id: String) -> Result<Vec<ContactListItem>, String> {
  let conn = open_db(&state.db_path)?;
  let mut stmt = conn.prepare(
    "SELECT c.id,
       CASE WHEN c.contact_type = 'institution' THEN coalesce(c.organisation, '(ohne Namen)')
            ELSE trim(coalesce(c.vorname, '') || ' ' || coalesce(c.nachname, ''))
       END AS name
     FROM contacts c INNER JOIN list_memberships m ON m.contact_id = c.id
     WHERE m.list_id = ?1 ORDER BY name COLLATE NOCASE ASC"
  ).map_err(|e| format!("Listenkontakte konnten nicht geladen werden: {e}"))?;
  let rows = stmt.query_map(params![list_id], |row| {
    Ok(ContactListItem { id: row.get("id")?, name: row.get("name")? })
  }).map_err(|e| format!("Listenkontakte konnten nicht geladen werden: {e}"))?;
  let mut contacts = Vec::new();
  for row in rows {
    contacts.push(row.map_err(|e| format!("Listenkontakt konnte nicht gelesen werden: {e}"))?);
  }
  Ok(contacts)
}

#[tauri::command]
fn create_list(state: State<'_, AppState>, name: String) -> Result<ListRecord, String> {
  let conn = open_db(&state.db_path)?;
  let now = now_iso();
  let id = Uuid::new_v4().to_string();
  conn.execute("INSERT INTO lists (id, name, created_at) VALUES (?1, ?2, ?3)", params![id, name.trim(), now])
    .map_err(|e| format!("Liste konnte nicht erstellt werden: {e}"))?;
  Ok(ListRecord { id, name: name.trim().to_string(), created_at: now, member_count: 0 })
}

#[tauri::command]
fn rename_list(state: State<'_, AppState>, id: String, name: String) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  conn.execute("UPDATE lists SET name = ?1 WHERE id = ?2", params![name.trim(), id])
    .map_err(|e| format!("Liste konnte nicht umbenannt werden: {e}"))?;
  Ok(())
}

#[tauri::command]
fn delete_list(state: State<'_, AppState>, id: String) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  conn.execute("DELETE FROM lists WHERE id = ?1", params![id])
    .map_err(|e| format!("Liste konnte nicht gelöscht werden: {e}"))?;
  Ok(())
}

fn upsert_memberships(conn: &Connection, contact_id: &str, list_ids: &[String]) -> Result<(), String> {
  conn.execute("DELETE FROM list_memberships WHERE contact_id = ?1", params![contact_id])
    .map_err(|e| format!("Listen-Zuordnung konnte nicht aktualisiert werden: {e}"))?;
  for list_id in list_ids {
    conn.execute(
      "INSERT OR IGNORE INTO list_memberships (list_id, contact_id) VALUES (?1, ?2)",
      params![list_id, contact_id],
    ).map_err(|e| format!("Listen-Zuordnung konnte nicht gespeichert werden: {e}"))?;
  }
  Ok(())
}

/// A mandate reference identifies one signed SEPA mandate, so no two contacts may share one.
/// Banks compare references case-insensitively. `own_id` is the contact being saved, if it exists already.
fn ensure_mandatsreferenz_unique(conn: &Connection, reference: Option<&str>, own_id: Option<&str>) -> Result<(), String> {
  let Some(reference) = reference.map(str::trim).filter(|r| !r.is_empty()) else { return Ok(()) };
  let mut stmt = conn
    .prepare(
      "SELECT id, vorname, nachname, organisation FROM contacts
       WHERE upper(trim(mandatsreferenz)) = upper(?1)",
    )
    .map_err(|e| format!("Mandatsreferenz konnte nicht geprüft werden: {e}"))?;
  let rows = stmt
    .query_map(params![reference], |row| {
      Ok((
        row.get::<_, String>(0)?,
        row.get::<_, Option<String>>(1)?,
        row.get::<_, Option<String>>(2)?,
        row.get::<_, Option<String>>(3)?,
      ))
    })
    .map_err(|e| format!("Mandatsreferenz konnte nicht geprüft werden: {e}"))?;
  let mut owner: Option<String> = None;
  for row in rows {
    let (id, vorname, nachname, organisation) = row.map_err(|e| format!("Mandatsreferenz konnte nicht geprüft werden: {e}"))?;
    if Some(id.as_str()) == own_id {
      // The contact already carries this reference: saving other fields must stay possible.
      return Ok(());
    }
    if owner.is_none() {
      let person = [vorname, nachname].into_iter().flatten().filter(|s| !s.trim().is_empty()).collect::<Vec<_>>().join(" ");
      owner = Some(if person.is_empty() { organisation.unwrap_or_default() } else { person });
    }
  }
  match owner {
    None => Ok(()),
    Some(name) if name.trim().is_empty() => Err(format!("Die Mandatsreferenz „{reference}“ wird bereits bei einem anderen Kontakt verwendet.")),
    Some(name) => Err(format!("Die Mandatsreferenz „{reference}“ wird bereits bei {name} verwendet.")),
  }
}

#[tauri::command]
fn create_contact(state: State<'_, AppState>, payload: ContactPayload) -> Result<Contact, String> {
  let conn = open_db(&state.db_path)?;
  ensure_mandatsreferenz_unique(&conn, payload.mandatsreferenz.as_deref(), None)?;
  let now = now_iso();
  let id = Uuid::new_v4().to_string();
  conn.execute(
    &format!("INSERT INTO contacts ({ALL_CONTACT_COLUMNS}) VALUES ({})","?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24,?25,?26,?27,?28,?29,?30,?31,?32,?33,?34,?35,?36,?37,?38"),
    params![
      id, payload.contact_type, payload.mitgliedsnummer, payload.organisation,
      payload.anrede, payload.titel, payload.vorname, payload.nachname,
      payload.strasse, payload.plz, payload.ort, payload.email,
      payload.telefon_privat, payload.telefon_geschaeftlich, payload.telefon_mobil, payload.fax,
      payload.eintrittsdatum, payload.mitgliedsstatus,
      payload.gruppe_1, payload.funktion_1, payload.anfangsdatum_1, payload.enddatum_1,
      payload.mandatsreferenz, payload.datum_sepa_mandat, payload.iban, payload.kontoinhaber,
      payload.verwendungszweck, payload.zahlungsart, payload.individueller_beitrag, payload.beitragsart_1,
      payload.ausgeschieden, payload.ausscheidedatum, payload.ausscheidegrund,
      payload.notizen, now, now, now, 0i32
    ],
  ).map_err(|e| format!("Kontakt konnte nicht erstellt werden: {e}"))?;
  upsert_memberships(&conn, &id, &payload.list_ids)?;
  set_partner(&conn, &id, payload.partner_id.as_deref())?;
  let sql = format!("SELECT {ALL_CONTACT_COLUMNS} FROM contacts WHERE id = ?1");
  let mut stmt = conn.prepare(&sql).map_err(|e| format!("Kontakt konnte nicht geladen werden: {e}"))?;
  stmt.query_row(params![id], |row| map_contact(&conn, row))
    .map_err(|e| format!("Kontakt konnte nicht geladen werden: {e}"))
}

#[tauri::command]
fn update_contact(state: State<'_, AppState>, id: String, payload: ContactPayload) -> Result<Contact, String> {
  let conn = open_db(&state.db_path)?;
  ensure_mandatsreferenz_unique(&conn, payload.mandatsreferenz.as_deref(), Some(&id))?;
  let now = now_iso();
  conn.execute(
    "UPDATE contacts SET
      contact_type=?1, mitgliedsnummer=?2, organisation=?3, anrede=?4, titel=?5,
      vorname=?6, nachname=?7, strasse=?8, plz=?9, ort=?10, email=?11,
      telefon_privat=?12, telefon_geschaeftlich=?13, telefon_mobil=?14, fax=?15,
      eintrittsdatum=?16, mitgliedsstatus=?17,
      gruppe_1=?18, funktion_1=?19, anfangsdatum_1=?20, enddatum_1=?21,
      mandatsreferenz=?22, datum_sepa_mandat=?23, iban=?24, kontoinhaber=?25,
      verwendungszweck=?26, zahlungsart=?27, individueller_beitrag=?28, beitragsart_1=?29,
      ausgeschieden=?30, ausscheidedatum=?31, ausscheidegrund=?32,
      notizen=?33, updated_at=?34
    WHERE id=?35",
    params![
      payload.contact_type, payload.mitgliedsnummer, payload.organisation,
      payload.anrede, payload.titel, payload.vorname, payload.nachname,
      payload.strasse, payload.plz, payload.ort, payload.email,
      payload.telefon_privat, payload.telefon_geschaeftlich, payload.telefon_mobil, payload.fax,
      payload.eintrittsdatum, payload.mitgliedsstatus,
      payload.gruppe_1, payload.funktion_1, payload.anfangsdatum_1, payload.enddatum_1,
      payload.mandatsreferenz, payload.datum_sepa_mandat, payload.iban, payload.kontoinhaber,
      payload.verwendungszweck, payload.zahlungsart, payload.individueller_beitrag, payload.beitragsart_1,
      payload.ausgeschieden, payload.ausscheidedatum, payload.ausscheidegrund,
      payload.notizen, now, id
    ],
  ).map_err(|e| format!("Kontakt konnte nicht aktualisiert werden: {e}"))?;
  upsert_memberships(&conn, &id, &payload.list_ids)?;
  set_partner(&conn, &id, payload.partner_id.as_deref())?;
  let sql = format!("SELECT {ALL_CONTACT_COLUMNS} FROM contacts WHERE id = ?1");
  let mut stmt = conn.prepare(&sql).map_err(|e| format!("Kontakt konnte nicht geladen werden: {e}"))?;
  stmt.query_row(params![id], |row| map_contact(&conn, row))
    .map_err(|e| format!("Kontakt konnte nicht geladen werden: {e}"))
}

#[tauri::command]
fn delete_contact(state: State<'_, AppState>, id: String) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  conn.execute("DELETE FROM contacts WHERE id = ?1", params![id])
    .map_err(|e| format!("Kontakt konnte nicht gelöscht werden: {e}"))?;
  Ok(())
}

#[tauri::command]
fn remove_contact_from_list(state: State<'_, AppState>, list_id: String, contact_id: String) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  conn.execute(
    "DELETE FROM list_memberships WHERE list_id = ?1 AND contact_id = ?2",
    params![list_id, contact_id],
  ).map_err(|e| format!("Kontakt konnte nicht aus Liste entfernt werden: {e}"))?;
  Ok(())
}

// --- Envelope Template types and commands ---

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct EnvelopeTemplateSummary {
  id: String,
  name: String,
  format_id: String,
  is_default: bool,
  updated_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct EnvelopeTemplate {
  id: String,
  name: String,
  description: Option<String>,
  format_id: String,
  template_json: String,
  is_default: bool,
  created_at: String,
  updated_at: String,
}

#[tauri::command]
fn get_envelope_templates(state: State<'_, AppState>) -> Result<Vec<EnvelopeTemplateSummary>, String> {
  let conn = open_db(&state.db_path)?;
  let mut stmt = conn.prepare(
    "SELECT id, name, format_id, is_default, updated_at FROM envelope_templates ORDER BY updated_at DESC"
  ).map_err(|e| format!("Vorlagen konnten nicht geladen werden: {e}"))?;
  let rows = stmt.query_map([], |row| {
    Ok(EnvelopeTemplateSummary {
      id: row.get("id")?,
      name: row.get("name")?,
      format_id: row.get("format_id")?,
      is_default: row.get::<_, i64>("is_default")? != 0,
      updated_at: row.get("updated_at")?,
    })
  }).map_err(|e| format!("Vorlagen konnten nicht geladen werden: {e}"))?;
  let mut templates = Vec::new();
  for row in rows {
    templates.push(row.map_err(|e| format!("Vorlage konnte nicht gelesen werden: {e}"))?);
  }
  Ok(templates)
}

#[tauri::command]
fn get_envelope_template(state: State<'_, AppState>, id: String) -> Result<EnvelopeTemplate, String> {
  let conn = open_db(&state.db_path)?;
  conn.query_row(
    "SELECT id, name, description, format_id, template_json, is_default, created_at, updated_at FROM envelope_templates WHERE id = ?1",
    params![id],
    |row| Ok(EnvelopeTemplate {
      id: row.get("id")?,
      name: row.get("name")?,
      description: row.get("description")?,
      format_id: row.get("format_id")?,
      template_json: row.get("template_json")?,
      is_default: row.get::<_, i64>("is_default")? != 0,
      created_at: row.get("created_at")?,
      updated_at: row.get("updated_at")?,
    })
  ).map_err(|e| format!("Vorlage nicht gefunden: {e}"))
}

#[tauri::command]
fn create_envelope_template(state: State<'_, AppState>, name: String, format_id: String, template_json: String) -> Result<EnvelopeTemplate, String> {
  let conn = open_db(&state.db_path)?;
  let now = now_iso();
  let id = Uuid::new_v4().to_string();
  conn.execute(
    "INSERT INTO envelope_templates (id, name, format_id, template_json, is_default, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?5)",
    params![id, name.trim(), format_id, template_json, now],
  ).map_err(|e| format!("Vorlage konnte nicht erstellt werden: {e}"))?;
  Ok(EnvelopeTemplate {
    id, name: name.trim().to_string(), description: None, format_id, template_json,
    is_default: false, created_at: now.clone(), updated_at: now,
  })
}

#[tauri::command]
fn update_envelope_template(state: State<'_, AppState>, id: String, name: String, description: Option<String>, format_id: String, template_json: String) -> Result<EnvelopeTemplate, String> {
  let conn = open_db(&state.db_path)?;
  let now = now_iso();
  conn.execute(
    "UPDATE envelope_templates SET name = ?1, description = ?2, format_id = ?3, template_json = ?4, updated_at = ?5 WHERE id = ?6",
    params![name.trim(), description, format_id, template_json, now, id],
  ).map_err(|e| format!("Vorlage konnte nicht aktualisiert werden: {e}"))?;
  get_envelope_template(state, id)
}

#[tauri::command]
fn delete_envelope_template(state: State<'_, AppState>, id: String) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  conn.execute("DELETE FROM envelope_templates WHERE id = ?1", params![id])
    .map_err(|e| format!("Vorlage konnte nicht gelöscht werden: {e}"))?;
  Ok(())
}

#[tauri::command]
fn duplicate_envelope_template(state: State<'_, AppState>, id: String, new_name: String, target_format_id: Option<String>) -> Result<EnvelopeTemplate, String> {
  let source = get_envelope_template(State::clone(&state), id)?;

  let (format_id, template_json) = match target_format_id {
    Some(ref tid) if tid != &source.format_id => {
      // Hardcoded format dimensions (mm) matching ENVELOPE_FORMATS in envelope-formats.ts
      let format_dims: std::collections::HashMap<&str, (f64, f64)> = [
        ("din_lang", (220.0, 110.0)),
        ("din_c6c5", (229.0, 114.0)),
        ("din_c6", (162.0, 114.0)),
        ("din_c7", (114.0, 81.0)),
        ("din_b6", (176.0, 125.0)),
        ("din_c5", (229.0, 162.0)),
        ("din_b5", (250.0, 176.0)),
        ("din_c4", (324.0, 229.0)),
      ].into_iter().collect();

      let (old_w, old_h) = format_dims.get(source.format_id.as_str())
        .ok_or_else(|| format!("Unbekanntes Quellformat: {}", source.format_id))?;
      let (new_w, new_h) = format_dims.get(tid.as_str())
        .ok_or_else(|| format!("Unbekanntes Zielformat: {}", tid))?;

      let scale_x = new_w / old_w;
      let scale_y = new_h / old_h;

      let mut elements: serde_json::Value = serde_json::from_str(&source.template_json)
        .map_err(|e| format!("Template-JSON ungültig: {e}"))?;

      if let Some(arr) = elements.as_array_mut() {
        for el in arr.iter_mut() {
          if let Some(obj) = el.as_object_mut() {
            if let Some(v) = obj.get("x").and_then(|v| v.as_f64()) {
              obj.insert("x".to_string(), serde_json::json!(v * scale_x));
            }
            if let Some(v) = obj.get("y").and_then(|v| v.as_f64()) {
              obj.insert("y".to_string(), serde_json::json!(v * scale_y));
            }
          }
        }
      }

      (tid.clone(), serde_json::to_string(&elements).map_err(|e| format!("JSON-Serialisierung fehlgeschlagen: {e}"))?)
    }
    _ => (source.format_id, source.template_json),
  };

  create_envelope_template(state, new_name, format_id, template_json)
}

#[tauri::command]
fn list_system_fonts() -> Result<Vec<String>, String> {
    let source = font_kit::source::SystemSource::new();
    let families = source.all_families().map_err(|e| format!("Schriften konnten nicht geladen werden: {e}"))?;
    let mut names: Vec<String> = families.into_iter().filter(|n| !n.starts_with('.')).collect();
    names.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));
    names.dedup();
    Ok(names)
}

#[tauri::command]
fn get_font_data(family: String) -> Result<Vec<u8>, String> {
    get_font_data_variant(family, "normal".into(), "normal".into())
}

#[tauri::command]
fn get_font_data_variant(family: String, weight: String, style: String) -> Result<Vec<u8>, String> {
    use font_kit::family_name::FamilyName;
    use font_kit::properties::{Properties, Style, Weight};
    use font_kit::source::SystemSource;

    let w = match weight.as_str() {
        "bold" | "700" => Weight::BOLD,
        _ => Weight::NORMAL,
    };
    let s = match style.as_str() {
        "italic" => Style::Italic,
        _ => Style::Normal,
    };
    let props = Properties { weight: w, style: s, ..Properties::new() };

    let source = SystemSource::new();
    let handle = source
        .select_best_match(&[FamilyName::Title(family.clone())], &props)
        .map_err(|e| format!("Schrift '{family}' ({weight}, {style}) nicht gefunden: {e}"))?;
    let font = handle.load().map_err(|e| format!("Schrift konnte nicht geladen werden: {e}"))?;
    match font.copy_font_data() {
        Some(data) => Ok((*data).clone()),
        None => Err(format!("Schriftdaten für '{family}' nicht verfügbar")),
    }
}

// ── Mail template structs ──────────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MailTemplateSummary {
  id: String,
  name: String,
  subject: Option<String>,
  is_default: bool,
  kind: String,
  updated_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MailTemplate {
  id: String,
  name: String,
  description: Option<String>,
  subject: Option<String>,
  template_json: String,
  is_default: bool,
  kind: String,
  created_at: String,
  updated_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SmtpSettings {
  host: Option<String>,
  port: Option<i64>,
  username: Option<String>,
  encryption: Option<String>,
  from_name: Option<String>,
  from_email: Option<String>,
  imap_host: Option<String>,
  imap_port: Option<i64>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MailRecipient {
  contact_id: Option<String>,
  email: String,
  anrede: Option<String>,
  titel: Option<String>,
  vorname: Option<String>,
  nachname: Option<String>,
  organisation: Option<String>,
  strasse: Option<String>,
  plz: Option<String>,
  ort: Option<String>,
  mitgliedsnummer: Option<String>,
  eintrittsdatum: Option<String>,
  mitgliedsstatus: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BatchResult {
  total: usize,
  sent: usize,
  failed: usize,
  errors: Vec<String>,
  campaign_id: Option<String>,
  /// The user stopped the batch before every recipient was mailed.
  cancelled: bool,
  /// Set when the batch stopped itself, e.g. after repeated SMTP errors.
  aborted_reason: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MailCampaign {
  id: String,
  template_id: Option<String>,
  template_name: Option<String>,
  subject: Option<String>,
  list_ids: Option<String>,
  list_names: Option<String>,
  total_recipients: i64,
  sent_ok: i64,
  sent_failed: i64,
  opted_out_count: i64,
  errors: Option<String>,
  sent_at: String,
  /// Mails that were accepted by the server but came back as undeliverable.
  bounced: i64,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MailCampaignRecipient {
  id: String,
  campaign_id: String,
  contact_id: Option<String>,
  email: String,
  status: String,
  error_message: Option<String>,
  sent_at: String,
  bounced_at: Option<String>,
  bounce_reason: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CampaignStats {
  total_campaigns: i64,
  total_emails_sent: i64,
  total_emails_failed: i64,
  total_opted_out: i64,
  /// Sent mails that came back as undeliverable.
  total_emails_bounced: i64,
  /// Addresses currently excluded from newsletters after bouncing.
  total_suppressed_addresses: i64,
}

// ── Mail template CRUD commands ────────────────────────────────────────

#[tauri::command]
fn get_mail_templates(state: State<'_, AppState>, kind: Option<String>) -> Result<Vec<MailTemplateSummary>, String> {
  let conn = open_db(&state.db_path)?;
  let kind_filter = kind.unwrap_or_else(|| "template".to_string());
  let mut stmt = conn.prepare(
    "SELECT id, name, subject, is_default, kind, updated_at FROM mail_templates WHERE kind = ?1 ORDER BY updated_at DESC"
  ).map_err(|e| format!("Mail-Vorlagen konnten nicht geladen werden: {e}"))?;
  let rows = stmt.query_map(params![kind_filter], |row| {
    Ok(MailTemplateSummary {
      id: row.get("id")?,
      name: row.get("name")?,
      subject: row.get("subject")?,
      is_default: row.get::<_, i64>("is_default")? != 0,
      kind: row.get("kind")?,
      updated_at: row.get("updated_at")?,
    })
  }).map_err(|e| format!("Mail-Vorlagen konnten nicht geladen werden: {e}"))?;
  let mut templates = Vec::new();
  for row in rows {
    templates.push(row.map_err(|e| format!("Mail-Vorlage konnte nicht gelesen werden: {e}"))?);
  }
  Ok(templates)
}

#[tauri::command]
fn get_mail_template(state: State<'_, AppState>, id: String) -> Result<MailTemplate, String> {
  let conn = open_db(&state.db_path)?;
  conn.query_row(
    "SELECT id, name, description, subject, template_json, is_default, kind, created_at, updated_at FROM mail_templates WHERE id = ?1",
    params![id],
    |row| Ok(MailTemplate {
      id: row.get("id")?,
      name: row.get("name")?,
      description: row.get("description")?,
      subject: row.get("subject")?,
      template_json: row.get("template_json")?,
      is_default: row.get::<_, i64>("is_default")? != 0,
      kind: row.get("kind")?,
      created_at: row.get("created_at")?,
      updated_at: row.get("updated_at")?,
    })
  ).map_err(|e| format!("Mail-Vorlage nicht gefunden: {e}"))
}

#[tauri::command]
fn create_mail_template(state: State<'_, AppState>, name: String, subject: Option<String>, template_json: String, kind: Option<String>) -> Result<MailTemplate, String> {
  let conn = open_db(&state.db_path)?;
  let now = now_iso();
  let id = Uuid::new_v4().to_string();
  let kind = kind.unwrap_or_else(|| "template".to_string());
  conn.execute(
    "INSERT INTO mail_templates (id, name, subject, template_json, is_default, kind, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?6)",
    params![id, name.trim(), subject, template_json, kind, now],
  ).map_err(|e| format!("Mail-Vorlage konnte nicht erstellt werden: {e}"))?;
  Ok(MailTemplate {
    id, name: name.trim().to_string(), description: None, subject, template_json,
    is_default: false, kind, created_at: now.clone(), updated_at: now,
  })
}

#[tauri::command]
fn update_mail_template(state: State<'_, AppState>, id: String, name: String, description: Option<String>, subject: Option<String>, template_json: String) -> Result<MailTemplate, String> {
  let conn = open_db(&state.db_path)?;
  let now = now_iso();
  conn.execute(
    "UPDATE mail_templates SET name = ?1, description = ?2, subject = ?3, template_json = ?4, updated_at = ?5 WHERE id = ?6",
    params![name.trim(), description, subject, template_json, now, id],
  ).map_err(|e| format!("Mail-Vorlage konnte nicht aktualisiert werden: {e}"))?;
  get_mail_template(state, id)
}

#[tauri::command]
fn delete_mail_template(state: State<'_, AppState>, id: String) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  conn.execute("DELETE FROM mail_templates WHERE id = ?1", params![id])
    .map_err(|e| format!("Mail-Vorlage konnte nicht gelöscht werden: {e}"))?;
  Ok(())
}

#[tauri::command]
fn duplicate_mail_template(state: State<'_, AppState>, id: String, new_name: String) -> Result<MailTemplate, String> {
  let source = get_mail_template(State::clone(&state), id)?;
  create_mail_template(state, new_name, source.subject, source.template_json, Some(source.kind))
}

// ── Letter template types & commands ───────────────────────────────────

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LetterTemplateSummary {
  id: String,
  name: String,
  is_default: bool,
  updated_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LetterTemplate {
  id: String,
  name: String,
  description: Option<String>,
  template_html: String,
  template_json: String,
  page_format: String,
  orientation: String,
  margins_json: String,
  is_default: bool,
  created_at: String,
  updated_at: String,
}

#[tauri::command]
fn get_letter_templates(state: State<'_, AppState>) -> Result<Vec<LetterTemplateSummary>, String> {
  let conn = open_db(&state.db_path)?;
  let mut stmt = conn.prepare(
    "SELECT id, name, is_default, updated_at FROM letter_templates ORDER BY updated_at DESC"
  ).map_err(|e| format!("Briefvorlagen konnten nicht geladen werden: {e}"))?;
  let rows = stmt.query_map([], |row| {
    Ok(LetterTemplateSummary {
      id: row.get("id")?,
      name: row.get("name")?,
      is_default: row.get::<_, i64>("is_default")? != 0,
      updated_at: row.get("updated_at")?,
    })
  }).map_err(|e| format!("Briefvorlagen konnten nicht geladen werden: {e}"))?;
  let mut templates = Vec::new();
  for row in rows {
    templates.push(row.map_err(|e| format!("Briefvorlage konnte nicht gelesen werden: {e}"))?);
  }
  Ok(templates)
}

#[tauri::command]
fn get_letter_template(state: State<'_, AppState>, id: String) -> Result<LetterTemplate, String> {
  let conn = open_db(&state.db_path)?;
  conn.query_row(
    "SELECT id, name, description, template_html, template_json, page_format, orientation, margins_json, is_default, created_at, updated_at FROM letter_templates WHERE id = ?1",
    params![id],
    |row| Ok(LetterTemplate {
      id: row.get("id")?,
      name: row.get("name")?,
      description: row.get("description")?,
      template_html: row.get("template_html")?,
      template_json: row.get("template_json")?,
      page_format: row.get("page_format")?,
      orientation: row.get("orientation")?,
      margins_json: row.get("margins_json")?,
      is_default: row.get::<_, i64>("is_default")? != 0,
      created_at: row.get("created_at")?,
      updated_at: row.get("updated_at")?,
    })
  ).map_err(|e| format!("Briefvorlage nicht gefunden: {e}"))
}

#[tauri::command]
fn create_letter_template(state: State<'_, AppState>, name: String) -> Result<LetterTemplate, String> {
  let conn = open_db(&state.db_path)?;
  let now = now_iso();
  let id = Uuid::new_v4().to_string();
  let default_margins = r#"{"top":25,"right":25,"bottom":20,"left":25}"#;
  conn.execute(
    "INSERT INTO letter_templates (id, name, template_html, page_format, orientation, margins_json, is_default, created_at, updated_at) VALUES (?1, ?2, '', 'A4', 'portrait', ?3, 0, ?4, ?4)",
    params![id, name.trim(), default_margins, now],
  ).map_err(|e| format!("Briefvorlage konnte nicht erstellt werden: {e}"))?;
  Ok(LetterTemplate {
    id, name: name.trim().to_string(), description: None, template_html: String::new(),
    template_json: "[]".to_string(),
    page_format: "A4".to_string(), orientation: "portrait".to_string(),
    margins_json: default_margins.to_string(),
    is_default: false, created_at: now.clone(), updated_at: now,
  })
}

#[tauri::command]
fn update_letter_template(state: State<'_, AppState>, id: String, name: String, description: Option<String>, template_html: String, template_json: String, margins_json: String) -> Result<LetterTemplate, String> {
  let conn = open_db(&state.db_path)?;
  let now = now_iso();
  conn.execute(
    "UPDATE letter_templates SET name = ?1, description = ?2, template_html = ?3, template_json = ?4, margins_json = ?5, updated_at = ?6 WHERE id = ?7",
    params![name.trim(), description, template_html, template_json, margins_json, now, id],
  ).map_err(|e| format!("Briefvorlage konnte nicht aktualisiert werden: {e}"))?;
  get_letter_template(state, id)
}

#[tauri::command]
fn delete_letter_template(state: State<'_, AppState>, id: String) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  conn.execute("DELETE FROM letter_templates WHERE id = ?1", params![id])
    .map_err(|e| format!("Briefvorlage konnte nicht gelöscht werden: {e}"))?;
  Ok(())
}

#[tauri::command]
fn duplicate_letter_template(state: State<'_, AppState>, id: String, new_name: String) -> Result<LetterTemplate, String> {
  let source = get_letter_template(State::clone(&state), id)?;
  let conn = open_db(&state.db_path)?;
  let now = now_iso();
  let new_id = Uuid::new_v4().to_string();
  conn.execute(
    "INSERT INTO letter_templates (id, name, description, template_html, template_json, page_format, orientation, margins_json, is_default, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, ?9, ?9)",
    params![new_id, new_name.trim(), source.description, source.template_html, source.template_json, source.page_format, source.orientation, source.margins_json, now],
  ).map_err(|e| format!("Briefvorlage konnte nicht dupliziert werden: {e}"))?;
  get_letter_template(state, new_id)
}

#[tauri::command]
fn resolve_letter_placeholders(template_html: String, contact: EnvelopeContact) -> Result<String, String> {
  let mut result = template_html;
  let pairs = [
    ("{{anrede}}", contact.anrede.as_deref().unwrap_or("")),
    ("{{titel}}", contact.titel.as_deref().unwrap_or("")),
    ("{{vorname}}", contact.vorname.as_deref().unwrap_or("")),
    ("{{nachname}}", contact.nachname.as_deref().unwrap_or("")),
    ("{{organisation}}", contact.organisation.as_deref().unwrap_or("")),
    ("{{strasse}}", contact.strasse.as_deref().unwrap_or("")),
    ("{{plz}}", contact.plz.as_deref().unwrap_or("")),
    ("{{ort}}", contact.ort.as_deref().unwrap_or("")),
    ("{{mitgliedsnummer}}", contact.mitgliedsnummer.as_deref().unwrap_or("")),
    ("{{eintrittsdatum}}", contact.eintrittsdatum.as_deref().unwrap_or("")),
  ];

  // Computed: name_komplett
  let name_parts: Vec<&str> = [
    contact.anrede.as_deref(),
    contact.titel.as_deref(),
    contact.vorname.as_deref(),
    contact.nachname.as_deref(),
  ].into_iter().flatten().filter(|s| !s.is_empty()).collect();
  result = result.replace("{{name_komplett}}", &html_escape(&name_parts.join(" ")));

  // Computed: plz_ort
  let plz_ort = match (contact.plz.as_deref(), contact.ort.as_deref()) {
    (Some(p), Some(o)) if !p.is_empty() && !o.is_empty() => format!("{p} {o}"),
    (Some(p), _) if !p.is_empty() => p.to_string(),
    (_, Some(o)) if !o.is_empty() => o.to_string(),
    _ => String::new(),
  };
  result = result.replace("{{plz_ort}}", &html_escape(&plz_ort));

  // Computed: datum_heute
  let today = chrono::Local::now().format("%d.%m.%Y").to_string();
  result = result.replace("{{datum_heute}}", &today);

  // Computed: anrede_formell ("Sehr geehrte Frau X" / "Sehr geehrter Herr X")
  let anrede_formell = match contact.anrede.as_deref() {
    Some("Frau") => format!("Sehr geehrte Frau {}", contact.nachname.as_deref().unwrap_or("")),
    Some("Herr") => format!("Sehr geehrter Herr {}", contact.nachname.as_deref().unwrap_or("")),
    _ => "Sehr geehrte Damen und Herren".to_string(),
  };
  result = result.replace("{{anrede_formell}}", &html_escape(&anrede_formell));

  for (placeholder, value) in pairs {
    // The template is HTML, so contact data must not be able to add markup.
    result = result.replace(placeholder, &html_escape(value));
  }
  Ok(result)
}

// ── SMTP settings commands ─────────────────────────────────────────────

#[tauri::command]
fn get_smtp_settings(state: State<'_, AppState>) -> Result<SmtpSettings, String> {
  let conn = open_db(&state.db_path)?;
  conn.query_row(
    "SELECT host, port, username, encryption, from_name, from_email, imap_host, imap_port FROM smtp_settings WHERE id = 'default'",
    [],
    |row| Ok(SmtpSettings {
      host: row.get("host")?,
      port: row.get("port")?,
      username: row.get("username")?,
      encryption: row.get("encryption")?,
      from_name: row.get("from_name")?,
      from_email: row.get("from_email")?,
      imap_host: row.get("imap_host")?,
      imap_port: row.get("imap_port")?,
    })
  ).or_else(|_| Ok(SmtpSettings { host: None, port: None, username: None, encryption: None, from_name: None, from_email: None, imap_host: None, imap_port: None }))
}

#[tauri::command]
fn save_smtp_settings(state: State<'_, AppState>, settings: SmtpSettings) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  conn.execute(
    "INSERT INTO smtp_settings (id, host, port, username, encryption, from_name, from_email, imap_host, imap_port) VALUES ('default', ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) ON CONFLICT(id) DO UPDATE SET host=?1, port=?2, username=?3, encryption=?4, from_name=?5, from_email=?6, imap_host=?7, imap_port=?8",
    params![settings.host, settings.port, settings.username, settings.encryption, settings.from_name, settings.from_email, settings.imap_host, settings.imap_port],
  ).map_err(|e| format!("SMTP-Einstellungen konnten nicht gespeichert werden: {e}"))?;
  Ok(())
}

// ── MJML compilation ───────────────────────────────────────────────────

#[tauri::command]
fn compile_mjml(mjml: String) -> Result<String, String> {
  let parsed = mrml::parse(&mjml)
    .map_err(|e| format!("MJML-Parsing fehlgeschlagen: {e:?}"))?;
  let opts = mrml::prelude::render::RenderOptions::default();
  parsed.element.render(&opts)
    .map_err(|e| format!("MJML-Rendering fehlgeschlagen: {e:?}"))
}

// ── Mail sending ───────────────────────────────────────────────────────

/// Custom List-Unsubscribe header for RFC 2369 compliance
#[derive(Clone)]
struct ListUnsubscribe(String);

impl lettre::message::header::Header for ListUnsubscribe {
  fn name() -> lettre::message::header::HeaderName {
    lettre::message::header::HeaderName::new_from_ascii_str("List-Unsubscribe")
  }

  fn parse(_: &str) -> Result<Self, Box<dyn std::error::Error + Send + Sync>> {
    Ok(ListUnsubscribe(String::new()))
  }

  fn display(&self) -> lettre::message::header::HeaderValue {
    lettre::message::header::HeaderValue::dangerous_new_pre_encoded(
      Self::name(),
      self.0.clone(),
      self.0.clone(),
    )
  }
}

/// HTML-escapes a value that is substituted into the MJML body, so that names
/// like "Müller & Söhne" or "<Atelier>" cannot break the markup.
fn html_escape(value: &str) -> String {
  let mut out = String::with_capacity(value.len());
  for ch in value.chars() {
    match ch {
      '&' => out.push_str("&amp;"),
      '<' => out.push_str("&lt;"),
      '>' => out.push_str("&gt;"),
      '"' => out.push_str("&quot;"),
      _ => out.push(ch),
    }
  }
  out
}

/// Replaces `{{platzhalter}}` with the recipient's data. With `escape_html` the
/// values are escaped for use inside markup (mail body); the subject is plain text.
fn resolve_placeholders(template: &str, recipient: &MailRecipient, escape_html: bool) -> String {
  let name_parts: Vec<&str> = [
    recipient.anrede.as_deref(),
    recipient.titel.as_deref(),
    recipient.vorname.as_deref(),
    recipient.nachname.as_deref(),
  ].into_iter().flatten().filter(|s| !s.is_empty()).collect();
  let name_komplett = name_parts.join(" ");

  let plz_ort = match (recipient.plz.as_deref(), recipient.ort.as_deref()) {
    (Some(p), Some(o)) if !p.is_empty() && !o.is_empty() => format!("{p} {o}"),
    (Some(p), _) if !p.is_empty() => p.to_string(),
    (_, Some(o)) if !o.is_empty() => o.to_string(),
    _ => String::new(),
  };

  let today = chrono::Local::now().format("%d.%m.%Y").to_string();

  let pairs = [
    ("{{name_komplett}}", name_komplett.as_str()),
    ("{{plz_ort}}", plz_ort.as_str()),
    ("{{datum_heute}}", today.as_str()),
    ("{{email}}", &recipient.email as &str),
    ("{{contact_id}}", recipient.contact_id.as_deref().unwrap_or("")),
    ("{{anrede}}", recipient.anrede.as_deref().unwrap_or("")),
    ("{{titel}}", recipient.titel.as_deref().unwrap_or("")),
    ("{{vorname}}", recipient.vorname.as_deref().unwrap_or("")),
    ("{{nachname}}", recipient.nachname.as_deref().unwrap_or("")),
    ("{{organisation}}", recipient.organisation.as_deref().unwrap_or("")),
    ("{{strasse}}", recipient.strasse.as_deref().unwrap_or("")),
    ("{{plz}}", recipient.plz.as_deref().unwrap_or("")),
    ("{{ort}}", recipient.ort.as_deref().unwrap_or("")),
    ("{{mitgliedsnummer}}", recipient.mitgliedsnummer.as_deref().unwrap_or("")),
    ("{{eintrittsdatum}}", recipient.eintrittsdatum.as_deref().unwrap_or("")),
    ("{{mitgliedsstatus}}", recipient.mitgliedsstatus.as_deref().unwrap_or("")),
  ];

  let mut result = template.to_string();
  for (placeholder, value) in pairs {
    if escape_html {
      result = result.replace(placeholder, &html_escape(value));
    } else {
      result = result.replace(placeholder, value);
    }
  }
  result
}

/// Connection data for the outgoing mail server, as sent by the frontend.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SmtpConfig {
  host: String,
  port: u16,
  username: String,
  password: String,
  encryption: String,
  from_name: String,
  from_email: String,
}

fn build_smtp_transport(host: &str, port: u16, username: &str, password: &str, encryption: &str) -> Result<lettre::SmtpTransport, String> {
  use lettre::SmtpTransport;
  use lettre::transport::smtp::authentication::Credentials;

  let creds = Credentials::new(username.to_string(), password.to_string());
  Ok(match encryption {
    "tls" => SmtpTransport::relay(host)
      .map_err(|e| format!("SMTP-Verbindung fehlgeschlagen: {e}"))?
      .port(port)
      .credentials(creds)
      .build(),
    "starttls" => SmtpTransport::starttls_relay(host)
      .map_err(|e| format!("SMTP-Verbindung fehlgeschlagen: {e}"))?
      .port(port)
      .credentials(creds)
      .build(),
    _ => SmtpTransport::builder_dangerous(host)
      .port(port)
      .credentials(creds)
      .build(),
  })
}

#[tauri::command]
async fn send_mail(
  host: String, port: u16, username: String, password: String,
  encryption: String, from_name: String, from_email: String,
  to: String, subject: String, html_body: String,
) -> Result<(), String> {
  tauri::async_runtime::spawn_blocking(move || {
    use lettre::{Message, Transport};
    use lettre::message::header::ContentType;

    let email = Message::builder()
      .from(format!("{from_name} <{from_email}>").parse().map_err(|e| format!("Ungültige Absender-Adresse: {e}"))?)
      .to(to.parse().map_err(|e| format!("Ungültige Empfänger-Adresse: {e}"))?)
      .subject(subject)
      .header(ContentType::TEXT_HTML)
      .body(html_body)
      .map_err(|e| format!("E-Mail konnte nicht erstellt werden: {e}"))?;

    let transport = build_smtp_transport(&host, port, &username, &password, &encryption)?;
    transport.send(&email).map_err(|e| format!("E-Mail konnte nicht gesendet werden: {e}"))?;
    Ok(())
  }).await.map_err(|e| format!("Versand abgebrochen: {e}"))?
}

#[tauri::command]
async fn send_test_mail(
  host: String, port: u16, username: String, password: String,
  encryption: String, from_name: String, from_email: String, to: String,
) -> Result<(), String> {
  send_mail(host, port, username, password, encryption, from_name, from_email, to,
    "Testmail von Mail Merge".to_string(),
    "<html><body><h2>Testmail</h2><p>Diese E-Mail wurde erfolgreich von Mail Merge gesendet.</p></body></html>".to_string(),
  ).await
}

/// An image that travels inside the mail and is referenced as `cid:<cid>`.
struct InlineImage {
  cid: String,
  /// Some mail clients only display an inline image that has a file name.
  file_name: String,
  content_type: String,
  data: Vec<u8>,
}

/// Mail clients such as Gmail and Outlook do not display `data:` images. This
/// moves every embedded base64 image out of the markup into an inline
/// attachment and points the `src` at it. Identical images are attached once.
fn extract_inline_images(markup: &str) -> (String, Vec<InlineImage>) {
  use base64::Engine;

  let re = regex_lite::Regex::new(r#"src="data:(image/[A-Za-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)""#).unwrap();
  let mut images: Vec<InlineImage> = Vec::new();
  let mut seen: HashMap<String, String> = HashMap::new();
  let mut out = String::with_capacity(markup.len());
  let mut last = 0usize;

  for cap in re.captures_iter(markup) {
    let whole = cap.get(0).unwrap();
    let content_type = &cap[1];
    let encoded: String = cap[2].chars().filter(|c| !c.is_whitespace()).collect();

    let cid = match seen.get(&encoded) {
      Some(cid) => Some(cid.clone()),
      None => match base64::engine::general_purpose::STANDARD.decode(&encoded) {
        Ok(data) => {
          let number = images.len() + 1;
          let cid = format!("bild{number}@adressmanager");
          let extension = match content_type {
            "image/jpeg" => "jpg",
            "image/svg+xml" => "svg",
            other => other.trim_start_matches("image/"),
          };
          images.push(InlineImage { cid: cid.clone(), file_name: format!("bild{number}.{extension}"), content_type: content_type.to_string(), data });
          seen.insert(encoded, cid.clone());
          Some(cid)
        }
        Err(_) => None,
      },
    };

    out.push_str(&markup[last..whole.start()]);
    match cid {
      Some(cid) => out.push_str(&format!(r#"src="cid:{cid}""#)),
      None => out.push_str(whole.as_str()),
    }
    last = whole.end();
  }
  out.push_str(&markup[last..]);
  (out, images)
}

// ── Plain-text alternative ─────────────────────────────────────────────

fn decode_html_entities(text: &str) -> String {
  if !text.contains('&') {
    return text.to_string();
  }
  let mut out = String::with_capacity(text.len());
  let mut rest = text;
  while let Some(pos) = rest.find('&') {
    out.push_str(&rest[..pos]);
    let tail = &rest[pos..];
    let decoded = tail[1..].find(';').filter(|end| *end <= 10).and_then(|end| {
      let name = &tail[1..=end];
      let ch = match name {
        "amp" => Some('&'), "lt" => Some('<'), "gt" => Some('>'), "quot" => Some('"'), "apos" => Some('\''),
        "nbsp" => Some(' '), "auml" => Some('ä'), "ouml" => Some('ö'), "uuml" => Some('ü'),
        "Auml" => Some('Ä'), "Ouml" => Some('Ö'), "Uuml" => Some('Ü'), "szlig" => Some('ß'),
        "euro" => Some('€'), "ndash" => Some('–'), "mdash" => Some('—'), "hellip" => Some('…'),
        "bdquo" => Some('„'), "ldquo" => Some('“'), "rdquo" => Some('”'), "laquo" => Some('«'), "raquo" => Some('»'),
        _ => {
          let number = name.strip_prefix("#x").or_else(|| name.strip_prefix("#X"))
            .map(|hex| u32::from_str_radix(hex, 16))
            .or_else(|| name.strip_prefix('#').map(|dec| dec.parse::<u32>()));
          number.and_then(|n| n.ok()).and_then(char::from_u32).map(|c| if c == '\u{a0}' { ' ' } else { c })
        }
      };
      ch.map(|c| (c, end + 2))
    });
    match decoded {
      Some((ch, consumed)) => {
        out.push(ch);
        rest = &tail[consumed..];
      }
      None => {
        out.push('&');
        rest = &tail[1..];
      }
    }
  }
  out.push_str(rest);
  out
}

fn html_attribute(tag: &str, name: &str) -> Option<String> {
  let re = regex_lite::Regex::new(&format!(r#"(?i)\s{name}\s*=\s*(?:"([^"]*)"|'([^']*)')"#)).ok()?;
  let cap = re.captures(tag)?;
  cap.get(1).or_else(|| cap.get(2)).map(|m| decode_html_entities(m.as_str()))
}

/// Turns the rendered HTML mail into the text version that is sent alongside
/// it. Mails with a text part are less likely to be treated as spam, and some
/// recipients read text only. Links keep their target in parentheses.
fn html_to_text(html: &str) -> String {
  let lower = html.to_ascii_lowercase();
  let mut out = String::new();
  // Open links: target and where their text starts in `out`.
  let mut links: Vec<(Option<String>, usize)> = Vec::new();
  let mut i = 0usize;

  while i < html.len() {
    let rest = &html[i..];
    if rest.starts_with("<!--") {
      i = rest.find("-->").map(|end| i + end + 3).unwrap_or(html.len());
      continue;
    }
    if rest.starts_with('<') {
      let Some(end) = rest.find('>') else { break };
      let tag = &rest[1..end];
      let closing = tag.starts_with('/');
      let name: String = tag.trim_start_matches('/').chars()
        .take_while(|c| c.is_ascii_alphanumeric()).collect::<String>().to_ascii_lowercase();
      i += end + 1;

      match name.as_str() {
        "head" | "style" | "script" | "title" if !closing => {
          let close = format!("</{name}");
          i = lower[i..].find(&close)
            .and_then(|start| lower[i + start..].find('>').map(|gt| i + start + gt + 1))
            .unwrap_or(html.len());
        }
        "br" => out.push('\n'),
        "hr" => out.push_str("\n----------\n"),
        "li" if !closing => out.push_str("\n- "),
        "p" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "table" | "ul" | "ol" => out.push_str("\n\n"),
        "div" | "tr" => out.push('\n'),
        "td" | "th" if closing => out.push(' '),
        "a" if !closing => links.push((html_attribute(tag, "href"), out.len())),
        "a" => {
          if let Some((Some(href), start)) = links.pop() {
            let text = out[start.min(out.len())..].trim().to_string();
            let href = href.trim();
            if !href.is_empty() && !href.starts_with('#') && href != text {
              if text.is_empty() { out.push_str(href) } else { out.push_str(&format!(" ({href})")) }
            }
          }
        }
        _ => {}
      }
      continue;
    }

    let end = rest.find('<').unwrap_or(rest.len());
    let text = decode_html_entities(&rest[..end]);
    let mut last_was_space = out.ends_with(|c: char| c.is_whitespace()) || out.is_empty();
    for ch in text.chars() {
      if ch.is_whitespace() {
        if !last_was_space { out.push(' '); }
        last_was_space = true;
      } else {
        out.push(ch);
        last_was_space = false;
      }
    }
    i += end;
  }

  // Tidy up: no trailing spaces, at most one blank line in a row.
  let mut result = String::with_capacity(out.len());
  let mut blank_lines = 0usize;
  for line in out.lines() {
    let line = line.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.is_empty() {
      blank_lines += 1;
      if blank_lines > 1 || result.is_empty() { continue; }
    } else {
      blank_lines = 0;
    }
    result.push_str(&line);
    result.push('\n');
  }
  result.trim().to_string()
}

/// First 8 hex characters of the contact id: the reference a recipient's
/// unsubscribe mail carries in its subject.
fn contact_ref_for(recipient: &MailRecipient) -> String {
  recipient.contact_id.as_deref().unwrap_or("").replace('-', "").chars().take(8).collect()
}

/// Builds the personalised newsletter mail for one recipient. `mjml_template`
/// must already have gone through `extract_inline_images`.
fn build_campaign_message(
  smtp: &SmtpConfig, recipient: &MailRecipient,
  subject_template: &str, mjml_template: &str, images: &[InlineImage],
) -> Result<lettre::Message, String> {
  use lettre::Message;
  use lettre::message::{Attachment, Mailbox, MultiPart, SinglePart};
  use lettre::message::header::ContentType;

  let from: Mailbox = format!("{} <{}>", smtp.from_name, smtp.from_email).parse()
    .map_err(|e| format!("Ungültige Absender-Adresse: {e}"))?;
  let to: Mailbox = recipient.email.trim().parse()
    .map_err(|e| format!("Ungültige E-Mail-Adresse: {e}"))?;

  let contact_ref = contact_ref_for(recipient);
  let subject = resolve_placeholders(subject_template, recipient, false);
  let mjml = resolve_placeholders(mjml_template, recipient, true)
    .replace("{{from_email}}", &smtp.from_email)
    .replace("{{contact_ref}}", &contact_ref);

  let parsed = mrml::parse(&mjml).map_err(|e| format!("MJML-Parse-Fehler: {e:?}"))?;
  let opts = mrml::prelude::render::RenderOptions::default();
  let html = parsed.element.render(&opts).map_err(|e| format!("MJML-Render-Fehler: {e:?}"))?;

  // The unsubscribe target is a mailto address, so no List-Unsubscribe-Post:
  // RFC 8058 one-click unsubscribe is only defined for HTTPS targets.
  let list_unsub = format!(
    "<mailto:{}?subject=Newsletter%20abmelden%20(Ref%20{contact_ref})&body=Ich%20m%C3%B6chte%20mich%20vom%20Newsletter%20abmelden.>",
    smtp.from_email
  );

  let builder = Message::builder()
    .from(from)
    .to(to)
    .subject(subject)
    .header(ListUnsubscribe(list_unsub));

  // Text and HTML versions side by side; the HTML one carries its images.
  let alternative = MultiPart::alternative().singlepart(SinglePart::plain(html_to_text(&html)));
  let alternative = if images.is_empty() {
    alternative.singlepart(SinglePart::html(html))
  } else {
    let mut related = MultiPart::related().singlepart(SinglePart::html(html));
    for image in images {
      let content_type = ContentType::parse(&image.content_type)
        .map_err(|e| format!("Unbekannter Bildtyp {}: {e}", image.content_type))?;
      related = related.singlepart(Attachment::new_inline_with_name(image.cid.clone(), image.file_name.clone()).body(image.data.clone(), content_type));
    }
    alternative.multipart(related)
  };
  builder.multipart(alternative).map_err(|e| format!("E-Mail konnte nicht erstellt werden: {e}"))
}

/// Sends one personalised newsletter mail without logging it as a campaign,
/// so a template can be checked exactly as recipients will receive it.
#[tauri::command]
async fn send_campaign_test_mail(
  smtp: SmtpConfig, to: String, sample: MailRecipient,
  subject_template: String, mjml_template: String,
) -> Result<(), String> {
  tauri::async_runtime::spawn_blocking(move || {
    use lettre::Transport;

    let recipient = MailRecipient { email: to, ..sample };
    let (mjml, images) = extract_inline_images(&mjml_template);
    let message = build_campaign_message(&smtp, &recipient, &subject_template, &mjml, &images)?;
    let transport = build_smtp_transport(&smtp.host, smtp.port, &smtp.username, &smtp.password, &smtp.encryption)?;
    transport.send(&message).map_err(|e| format!("E-Mail konnte nicht gesendet werden: {e}"))?;
    Ok(())
  }).await.map_err(|e| format!("Versand abgebrochen: {e}"))?
}

// ── Campaign log ───────────────────────────────────────────────────────

/// Creates the campaign row. It must exist before any recipient row is
/// written, because recipients reference it by foreign key.
fn insert_campaign(conn: &Connection, campaign_id: &str, meta: &CampaignMeta, subject: &str, total: usize) -> Result<(), String> {
  let list_ids_json = meta.list_ids.as_ref().map(|ids| serde_json::to_string(ids).unwrap_or_default());
  let list_names_json = meta.list_names.as_ref().map(|names| serde_json::to_string(names).unwrap_or_default());
  conn.execute(
    "INSERT INTO mail_campaigns (id, template_id, template_name, subject, list_ids, list_names, total_recipients, sent_ok, sent_failed, opted_out_count, errors, sent_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, 0, ?8, NULL, ?9)",
    params![campaign_id, meta.template_id, meta.template_name, subject, list_ids_json, list_names_json, total as i64, meta.opted_out_count.unwrap_or(0), now_iso()],
  ).map_err(|e| format!("Kampagne konnte nicht angelegt werden: {e}"))?;
  Ok(())
}

fn record_campaign_recipient(conn: &Connection, campaign_id: &str, recipient: &MailRecipient, error: Option<&str>) -> Result<(), String> {
  let status = if error.is_some() { "failed" } else { "sent" };
  conn.execute(
    "INSERT INTO mail_campaign_recipients (id, campaign_id, contact_id, email, status, error_message, sent_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    params![Uuid::new_v4().to_string(), campaign_id, recipient.contact_id, recipient.email, status, error, now_iso()],
  ).map_err(|e| format!("Versandprotokoll konnte nicht geschrieben werden: {e}"))?;
  Ok(())
}

/// Recomputes the campaign's counters from its recipient rows.
fn refresh_campaign_counts(conn: &Connection, campaign_id: &str) -> Result<(usize, usize, Vec<String>), String> {
  let mut stmt = conn.prepare(
    "SELECT status, error_message FROM mail_campaign_recipients WHERE campaign_id = ?1 ORDER BY sent_at"
  ).map_err(|e| format!("Versandprotokoll konnte nicht gelesen werden: {e}"))?;
  let rows = stmt.query_map(params![campaign_id], |row| Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?)))
    .map_err(|e| format!("Versandprotokoll konnte nicht gelesen werden: {e}"))?;
  let mut sent = 0usize;
  let mut failed = 0usize;
  let mut errors = Vec::new();
  for row in rows {
    let (status, error) = row.map_err(|e| format!("Versandprotokoll konnte nicht gelesen werden: {e}"))?;
    if status == "sent" {
      sent += 1;
    } else {
      failed += 1;
      if let Some(e) = error { errors.push(e); }
    }
  }
  let errors_json = if errors.is_empty() { None } else { Some(serde_json::to_string(&errors).unwrap_or_default()) };
  conn.execute(
    "UPDATE mail_campaigns SET sent_ok = ?1, sent_failed = ?2, errors = ?3 WHERE id = ?4",
    params![sent as i64, failed as i64, errors_json, campaign_id],
  ).map_err(|e| format!("Kampagne konnte nicht aktualisiert werden: {e}"))?;
  Ok((sent, failed, errors))
}

/// Prepares a campaign for being continued: earlier failures are dropped so
/// they are retried, and the addresses that already got the mail are returned.
fn prepare_campaign_resume(conn: &Connection, campaign_id: &str) -> Result<HashSet<String>, String> {
  let exists: bool = conn.query_row(
    "SELECT EXISTS(SELECT 1 FROM mail_campaigns WHERE id = ?1)", params![campaign_id], |row| row.get(0),
  ).map_err(|e| format!("Kampagne konnte nicht geladen werden: {e}"))?;
  if !exists {
    return Err("Die Kampagne, die fortgesetzt werden soll, wurde nicht gefunden.".to_string());
  }
  conn.execute(
    "DELETE FROM mail_campaign_recipients WHERE campaign_id = ?1 AND status = 'failed'", params![campaign_id],
  ).map_err(|e| format!("Versandprotokoll konnte nicht bereinigt werden: {e}"))?;
  let mut stmt = conn.prepare(
    "SELECT email FROM mail_campaign_recipients WHERE campaign_id = ?1 AND status = 'sent'"
  ).map_err(|e| format!("Versandprotokoll konnte nicht gelesen werden: {e}"))?;
  let rows = stmt.query_map(params![campaign_id], |row| row.get::<_, String>(0))
    .map_err(|e| format!("Versandprotokoll konnte nicht gelesen werden: {e}"))?;
  let mut done = HashSet::new();
  for row in rows {
    done.insert(row.map_err(|e| format!("Versandprotokoll konnte nicht gelesen werden: {e}"))?.trim().to_lowercase());
  }
  Ok(done)
}

// ── Batch sending ──────────────────────────────────────────────────────

const MAIL_BATCH_PROGRESS_EVENT: &str = "mail-batch-progress";
/// After this many SMTP errors in a row the batch stops: the server is most
/// likely refusing further mail (rate limit, lost connection, wrong login).
const MAX_CONSECUTIVE_SEND_ERRORS: usize = 5;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CampaignMeta {
  template_name: Option<String>,
  template_id: Option<String>,
  list_ids: Option<Vec<String>>,
  list_names: Option<Vec<String>>,
  opted_out_count: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct MailBatchProgress {
  campaign_id: String,
  total: usize,
  done: usize,
  sent: usize,
  failed: usize,
  current_email: String,
}

/// Sleeps for `ms`, waking up early when the batch is cancelled.
fn sleep_unless_cancelled(ms: u64, cancel: &AtomicBool) {
  let mut remaining = ms;
  while remaining > 0 && !cancel.load(Ordering::SeqCst) {
    let step = remaining.min(100);
    std::thread::sleep(std::time::Duration::from_millis(step));
    remaining -= step;
  }
}

#[allow(clippy::too_many_arguments)]
fn run_mail_batch(
  app: &AppHandle, db_path: &PathBuf, cancel: &AtomicBool,
  smtp: &SmtpConfig, recipients: &[MailRecipient],
  subject_template: &str, mjml_template: &str,
  meta: &CampaignMeta, delay_ms: u64, resume_campaign_id: Option<String>,
) -> Result<BatchResult, String> {
  use lettre::Transport;

  let transport = build_smtp_transport(&smtp.host, smtp.port, &smtp.username, &smtp.password, &smtp.encryption)?;
  // Fail before anything is logged when the server cannot be reached at all.
  transport.test_connection().map_err(|e| format!("SMTP-Verbindung fehlgeschlagen: {e}"))?;

  let (mjml, images) = extract_inline_images(mjml_template);
  let conn = open_db(db_path)?;

  let (campaign_id, already_sent) = match resume_campaign_id {
    Some(id) => {
      let done = prepare_campaign_resume(&conn, &id)?;
      (id, done)
    }
    None => {
      let id = Uuid::new_v4().to_string();
      let subject = recipients.first()
        .map(|r| resolve_placeholders(subject_template, r, false))
        .unwrap_or_else(|| subject_template.to_string());
      insert_campaign(&conn, &id, meta, &subject, recipients.len())?;
      (id, HashSet::new())
    }
  };

  let pending: Vec<&MailRecipient> = recipients.iter()
    .filter(|r| !already_sent.contains(&r.email.trim().to_lowercase()))
    .collect();
  let total = already_sent.len() + pending.len();
  let mut sent = already_sent.len();
  let mut failed = 0usize;
  let mut cancelled = false;
  let mut aborted_reason: Option<String> = None;
  let mut consecutive_send_errors = 0usize;

  for (index, recipient) in pending.iter().enumerate() {
    if cancel.load(Ordering::SeqCst) {
      cancelled = true;
      break;
    }

    let outcome = match build_campaign_message(smtp, recipient, subject_template, &mjml, &images) {
      Ok(message) => match transport.send(&message) {
        Ok(_) => {
          consecutive_send_errors = 0;
          Ok(())
        }
        Err(e) => {
          consecutive_send_errors += 1;
          Err(format!("{}: {e}", recipient.email))
        }
      },
      Err(e) => Err(format!("{}: {e}", recipient.email)),
    };

    match &outcome {
      Ok(()) => sent += 1,
      Err(_) => failed += 1,
    }
    record_campaign_recipient(&conn, &campaign_id, recipient, outcome.as_ref().err().map(|s| s.as_str()))?;
    conn.execute(
      "UPDATE mail_campaigns SET sent_ok = ?1, sent_failed = ?2 WHERE id = ?3",
      params![sent as i64, failed as i64, campaign_id],
    ).map_err(|e| format!("Kampagne konnte nicht aktualisiert werden: {e}"))?;

    let _ = app.emit(MAIL_BATCH_PROGRESS_EVENT, MailBatchProgress {
      campaign_id: campaign_id.clone(),
      total,
      done: sent + failed,
      sent,
      failed,
      current_email: recipient.email.clone(),
    });

    if consecutive_send_errors >= MAX_CONSECUTIVE_SEND_ERRORS {
      aborted_reason = Some(format!(
        "Versand nach {MAX_CONSECUTIVE_SEND_ERRORS} Fehlern in Folge angehalten. Der Mailserver nimmt vermutlich gerade keine weiteren E-Mails an."
      ));
      break;
    }

    if index + 1 < pending.len() {
      sleep_unless_cancelled(delay_ms, cancel);
    }
  }

  let (sent, failed, errors) = refresh_campaign_counts(&conn, &campaign_id)?;
  Ok(BatchResult {
    total,
    sent,
    failed,
    errors,
    campaign_id: Some(campaign_id),
    cancelled,
    aborted_reason,
  })
}

/// Sends a newsletter to all recipients in the background. Progress is
/// reported through `mail-batch-progress` events; `cancel_mail_batch` stops it
/// after the mail currently being sent. With `resume_campaign_id` only the
/// recipients who have not received that campaign yet are mailed.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn send_mail_batch(
  app: AppHandle,
  state: State<'_, AppState>,
  smtp: SmtpConfig,
  recipients: Vec<MailRecipient>, subject_template: String, mjml_template: String,
  meta: CampaignMeta, delay_ms: Option<u64>, resume_campaign_id: Option<String>,
) -> Result<BatchResult, String> {
  let sending = state.mail_sending.clone();
  if sending.swap(true, Ordering::SeqCst) {
    return Err("Es läuft bereits ein Versand.".to_string());
  }
  let cancel = state.mail_cancel.clone();
  cancel.store(false, Ordering::SeqCst);
  let db_path = state.db_path.clone();

  let result = tauri::async_runtime::spawn_blocking(move || {
    run_mail_batch(
      &app, &db_path, &cancel, &smtp, &recipients,
      &subject_template, &mjml_template, &meta,
      delay_ms.unwrap_or(0), resume_campaign_id,
    )
  }).await;

  sending.store(false, Ordering::SeqCst);
  result.map_err(|e| format!("Versand abgebrochen: {e}"))?
}

#[tauri::command]
fn cancel_mail_batch(state: State<'_, AppState>) {
  state.mail_cancel.store(true, Ordering::SeqCst);
}

/// Who a newsletter to the given lists goes to, and who is left out.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct MailAudience {
  recipients: Vec<MailRecipient>,
  /// Contacts left out because they unsubscribed.
  opted_out_count: i64,
  /// Contacts left out because their address bounced.
  bounced_count: i64,
  /// Contacts left out because another recipient has the same address.
  duplicate_count: i64,
}

/// Resolves the lists to recipients. Every address gets one mail: when
/// several contacts share an address, the contact created first is used for
/// personalisation.
fn load_mail_audience(conn: &Connection, list_ids: &[String]) -> Result<MailAudience, String> {
  let mut audience = MailAudience { recipients: Vec::new(), opted_out_count: 0, bounced_count: 0, duplicate_count: 0 };
  if list_ids.is_empty() {
    return Ok(audience);
  }
  let placeholders: Vec<String> = list_ids.iter().enumerate().map(|(i, _)| format!("?{}", i + 1)).collect();
  let sql = format!(
    "SELECT DISTINCT c.id, c.email, c.anrede, c.titel, c.vorname, c.nachname, c.organisation, c.strasse, c.plz, c.ort, c.mitgliedsnummer, c.eintrittsdatum, c.mitgliedsstatus,
            c.newsletter_opt_out AS opted_out, ({MAIL_ADDRESS_BOUNCED_SQL}) AS bounced, c.created_at
     FROM contacts c JOIN list_memberships lm ON c.id = lm.contact_id
     WHERE lm.list_id IN ({}) AND c.email IS NOT NULL AND trim(c.email) != ''
     ORDER BY c.created_at, c.id",
    placeholders.join(",")
  );
  let mut stmt = conn.prepare(&sql).map_err(|e| format!("Abfrage fehlgeschlagen: {e}"))?;
  let params: Vec<&dyn rusqlite::types::ToSql> = list_ids.iter().map(|s| s as &dyn rusqlite::types::ToSql).collect();
  let rows = stmt.query_map(params.as_slice(), |row| {
    Ok((
      MailRecipient {
        contact_id: row.get("id")?,
        email: row.get("email")?,
        anrede: row.get("anrede")?,
        titel: row.get("titel")?,
        vorname: row.get("vorname")?,
        nachname: row.get("nachname")?,
        organisation: row.get("organisation")?,
        strasse: row.get("strasse")?,
        plz: row.get("plz")?,
        ort: row.get("ort")?,
        mitgliedsnummer: row.get("mitgliedsnummer")?,
        eintrittsdatum: row.get("eintrittsdatum")?,
        mitgliedsstatus: row.get("mitgliedsstatus")?,
      },
      row.get::<_, i64>("opted_out")? != 0,
      row.get::<_, i64>("bounced")? != 0,
    ))
  }).map_err(|e| format!("Kontakte konnten nicht geladen werden: {e}"))?;

  let mut seen: HashSet<String> = HashSet::new();
  for row in rows {
    let (recipient, opted_out, bounced) = row.map_err(|e| format!("Kontakt konnte nicht gelesen werden: {e}"))?;
    if opted_out {
      audience.opted_out_count += 1;
    } else if bounced {
      audience.bounced_count += 1;
    } else if !seen.insert(recipient.email.trim().to_lowercase()) {
      audience.duplicate_count += 1;
    } else {
      audience.recipients.push(recipient);
    }
  }
  Ok(audience)
}

#[tauri::command]
fn get_mail_audience(state: State<'_, AppState>, list_ids: Vec<String>) -> Result<MailAudience, String> {
  let conn = open_db(&state.db_path)?;
  load_mail_audience(&conn, &list_ids)
}

#[tauri::command]
fn set_newsletter_opt_out(state: State<'_, AppState>, contact_id: String, opt_out: bool) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  let now = now_iso();
  conn.execute(
    "UPDATE contacts SET newsletter_opt_out = ?1, updated_at = ?2, seen_at = NULL WHERE id = ?3",
    params![opt_out as i32, now, contact_id],
  ).map_err(|e| format!("Newsletter-Abmeldung konnte nicht gespeichert werden: {e}"))?;
  Ok(())
}

#[tauri::command]
fn get_newsletter_opt_out(state: State<'_, AppState>, contact_id: String) -> Result<bool, String> {
  let conn = open_db(&state.db_path)?;
  let val: i32 = conn.query_row(
    "SELECT newsletter_opt_out FROM contacts WHERE id = ?1",
    params![contact_id],
    |row| row.get(0),
  ).map_err(|e| format!("Abfrage fehlgeschlagen: {e}"))?;
  Ok(val != 0)
}

#[tauri::command]
fn mark_contact_seen(state: State<'_, AppState>, contact_id: String) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  conn.execute(
    "UPDATE contacts SET seen_at = ?1 WHERE id = ?2",
    params![now_iso(), contact_id],
  ).map_err(|e| format!("Kontakt konnte nicht als gesehen markiert werden: {e}"))?;
  Ok(())
}

// ── Bounces ────────────────────────────────────────────────────────────

/// One undeliverable address reported by a bounce mail.
#[derive(Debug, Clone, PartialEq)]
struct Bounce {
  email: String,
  /// Enhanced status code such as "5.1.1", if the bounce names one.
  status: String,
  reason: String,
  /// The address itself is dead (unknown user or domain), as opposed to a
  /// temporary or content-related refusal.
  hard: bool,
}

/// How often an address may bounce softly (mailbox full, refused as spam, …)
/// before it is treated like a dead address.
const SOFT_BOUNCES_UNTIL_SUPPRESSED: i64 = 3;
/// How far back the inbox is searched for bounce mails.
const BOUNCE_LOOKBACK_DAYS: i64 = 30;

/// Permanent failures mean the address is dead, except for the cases where
/// the mailbox exists but refused this mail: full, message too large, system
/// trouble on the receiving side, or a policy/spam rejection.
fn is_hard_bounce(status: &str) -> bool {
  status.starts_with("5.")
    && !(status == "5.2.2" || status == "5.2.3" || status.starts_with("5.3.") || status.starts_with("5.7."))
}

fn clean_bounce_address(value: &str) -> String {
  let value = value.rsplit(';').next().unwrap_or(value);
  value.trim().trim_matches(|c| c == '<' || c == '>').trim().to_lowercase()
}

/// Reads the per-recipient blocks of a `message/delivery-status` part (RFC 3464).
fn parse_delivery_status(body: &str) -> Vec<Bounce> {
  // Unfold continuation lines first.
  let mut lines: Vec<String> = Vec::new();
  for line in body.lines() {
    if (line.starts_with(' ') || line.starts_with('\t')) && !lines.is_empty() && !lines.last().unwrap().is_empty() {
      let last = lines.last_mut().unwrap();
      last.push(' ');
      last.push_str(line.trim());
    } else {
      lines.push(line.trim_end().to_string());
    }
  }
  lines.push(String::new());

  let mut bounces = Vec::new();
  let (mut email, mut action, mut status, mut reason) = (String::new(), String::new(), String::new(), String::new());
  for line in &lines {
    if line.is_empty() {
      if !email.is_empty() {
        let failed = action == "failed" || (action.is_empty() && status.starts_with("5."));
        if failed {
          bounces.push(Bounce { hard: is_hard_bounce(&status), email: email.clone(), status: status.clone(), reason: reason.clone() });
        }
      }
      email.clear(); action.clear(); status.clear(); reason.clear();
      continue;
    }
    let Some((key, value)) = line.split_once(':') else { continue };
    let value = value.trim();
    match key.trim().to_ascii_lowercase().as_str() {
      "final-recipient" => email = clean_bounce_address(value),
      "original-recipient" if email.is_empty() => email = clean_bounce_address(value),
      "action" => action = value.to_ascii_lowercase(),
      "status" => status = value.split_whitespace().next().unwrap_or("").to_string(),
      "diagnostic-code" => reason = value.split_once(';').map(|(_, text)| text.trim()).unwrap_or(value).to_string(),
      _ => {}
    }
  }
  bounces
}

fn collect_delivery_status(part: &mailparse::ParsedMail, out: &mut Vec<Bounce>) {
  if part.ctype.mimetype.eq_ignore_ascii_case("message/delivery-status") {
    if let Ok(body) = part.get_body() {
      out.extend(parse_delivery_status(&body));
    }
  }
  for sub in &part.subparts {
    collect_delivery_status(sub, out);
  }
}

fn first_text_body(part: &mailparse::ParsedMail) -> Option<String> {
  if part.subparts.is_empty() {
    return part.ctype.mimetype.starts_with("text/").then(|| part.get_body().ok()).flatten();
  }
  part.subparts.iter().find_map(first_text_body)
}

/// Extracts the undeliverable addresses from a bounce mail. Understands
/// standard delivery status notifications and, as a fallback, the
/// `X-Failed-Recipients` header that Exim-based servers set. Returns nothing
/// for mails that are not bounces.
fn parse_bounce_mail(raw: &[u8]) -> Vec<Bounce> {
  use mailparse::MailHeaderMap;

  let Ok(mail) = mailparse::parse_mail(raw) else { return Vec::new() };
  let mut bounces = Vec::new();
  collect_delivery_status(&mail, &mut bounces);
  if !bounces.is_empty() {
    return bounces;
  }

  let Some(failed) = mail.headers.get_first_value("X-Failed-Recipients") else { return Vec::new() };
  let text = first_text_body(&mail).unwrap_or_default();
  let status = regex_lite::Regex::new(r"\b([45]\.\d{1,3}\.\d{1,3})\b").unwrap()
    .captures(&text).map(|cap| cap[1].to_string()).unwrap_or_default();
  let lower = text.to_lowercase();
  let mailbox_full = ["mailbox is full", "mailbox full", "quota", "postfach ist voll", "over quota"].iter().any(|p| lower.contains(p));
  let hard = if status.is_empty() { !mailbox_full } else { is_hard_bounce(&status) };
  let reason = text.lines().map(str::trim)
    .find(|l| { let l = l.to_lowercase(); l.contains("550") || l.contains("unknown") || l.contains("full") || l.contains("quota") || l.contains("rejected") })
    .unwrap_or("").to_string();

  failed.split(',')
    .map(clean_bounce_address)
    .filter(|email| email.contains('@'))
    .map(|email| Bounce { email, status: status.clone(), reason: reason.clone(), hard })
    .collect()
}

/// What recording a bounce led to.
#[derive(Debug, PartialEq)]
enum BounceOutcome {
  /// The address belongs to nobody we know or mailed; nothing was stored.
  Unknown,
  /// Stored, the address still receives newsletters.
  Soft,
  /// The address is now excluded from newsletters.
  Suppressed,
  /// The address was excluded before already.
  AlreadySuppressed,
}

/// Stores a bounce, marks the newsletter it belongs to as bounced, and says
/// whether the address is now excluded from further newsletters.
fn record_bounce(conn: &Connection, bounce: &Bounce) -> Result<BounceOutcome, String> {
  let err = |e: rusqlite::Error| format!("Unzustellbare Adresse konnte nicht gespeichert werden: {e}");

  let known: bool = conn.query_row(
    "SELECT EXISTS(SELECT 1 FROM contacts WHERE lower(trim(email)) = ?1)
         OR EXISTS(SELECT 1 FROM mail_campaign_recipients WHERE lower(trim(email)) = ?1)",
    params![bounce.email], |row| row.get(0),
  ).map_err(err)?;
  if !known {
    return Ok(BounceOutcome::Unknown);
  }

  let previous: Option<(String, i64)> = conn.query_row(
    "SELECT kind, bounce_count FROM email_bounces WHERE email = ?1", params![bounce.email],
    |row| Ok((row.get(0)?, row.get(1)?)),
  ).optional().map_err(err)?;
  let was_hard = matches!(&previous, Some((kind, _)) if kind == "hard");
  let count = previous.map(|(_, n)| n).unwrap_or(0) + 1;
  let hard = was_hard || bounce.hard || count >= SOFT_BOUNCES_UNTIL_SUPPRESSED;
  let now = now_iso();

  conn.execute(
    "INSERT INTO email_bounces (email, kind, status_code, reason, bounced_at, bounce_count) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT(email) DO UPDATE SET kind = ?2, status_code = ?3, reason = ?4, bounced_at = ?5, bounce_count = ?6",
    params![bounce.email, if hard { "hard" } else { "soft" }, bounce.status, bounce.reason, now, count],
  ).map_err(err)?;

  let reason = if bounce.status.is_empty() { bounce.reason.clone() } else { format!("{} {}", bounce.status, bounce.reason).trim().to_string() };
  conn.execute(
    "UPDATE mail_campaign_recipients SET bounced_at = ?1, bounce_reason = ?2
     WHERE id = (SELECT id FROM mail_campaign_recipients
                 WHERE lower(trim(email)) = ?3 AND status = 'sent' AND bounced_at IS NULL
                 ORDER BY sent_at DESC LIMIT 1)",
    params![now, reason, bounce.email],
  ).map_err(err)?;

  Ok(if was_hard { BounceOutcome::AlreadySuppressed } else if hard { BounceOutcome::Suppressed } else { BounceOutcome::Soft })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct EmailBounce {
  email: String,
  /// 'hard': excluded from newsletters. 'soft': bounced, still mailed.
  kind: String,
  status_code: Option<String>,
  reason: Option<String>,
  bounced_at: String,
  bounce_count: i64,
  /// Names of the contacts using this address, comma-separated.
  contact_names: Option<String>,
}

#[tauri::command]
fn get_email_bounces(state: State<'_, AppState>) -> Result<Vec<EmailBounce>, String> {
  let conn = open_db(&state.db_path)?;
  let mut stmt = conn.prepare(
    "SELECT b.email, b.kind, b.status_code, b.reason, b.bounced_at, b.bounce_count,
            (SELECT group_concat(n, ', ') FROM (
               SELECT COALESCE(NULLIF(trim(COALESCE(c.vorname, '') || ' ' || COALESCE(c.nachname, '')), ''), c.organisation) AS n
               FROM contacts c WHERE lower(trim(c.email)) = b.email
            )) AS contact_names
     FROM email_bounces b ORDER BY b.bounced_at DESC"
  ).map_err(|e| format!("Unzustellbare Adressen konnten nicht geladen werden: {e}"))?;
  let rows = stmt.query_map([], |row| {
    Ok(EmailBounce {
      email: row.get("email")?,
      kind: row.get("kind")?,
      status_code: row.get("status_code")?,
      reason: row.get("reason")?,
      bounced_at: row.get("bounced_at")?,
      bounce_count: row.get("bounce_count")?,
      contact_names: row.get("contact_names")?,
    })
  }).map_err(|e| format!("Unzustellbare Adressen konnten nicht geladen werden: {e}"))?;
  let mut bounces = Vec::new();
  for row in rows {
    bounces.push(row.map_err(|e| format!("Unzustellbare Adresse konnte nicht gelesen werden: {e}"))?);
  }
  Ok(bounces)
}

/// Forgets a bounce, so the address receives newsletters again.
#[tauri::command]
fn clear_email_bounce(state: State<'_, AppState>, email: String) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  conn.execute("DELETE FROM email_bounces WHERE email = ?1", params![email.trim().to_lowercase()])
    .map_err(|e| format!("Sperre konnte nicht aufgehoben werden: {e}"))?;
  Ok(())
}

/// SQL condition: contact `c` has an address that is excluded after bouncing.
const MAIL_ADDRESS_BOUNCED_SQL: &str = "lower(trim(c.email)) IN (SELECT email FROM email_bounces WHERE kind = 'hard')";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct InboxResult {
  /// Number of unsubscribe mails that led to an opt-out.
  processed: usize,
  contact_ids: Vec<String>,
  /// Addresses that are excluded from newsletters from now on.
  bounced: Vec<String>,
  /// Bounces that were noted without excluding the address.
  soft_bounced: usize,
  errors: Vec<String>,
}

/// How far back the inbox is searched for unsubscribe mails.
const UNSUBSCRIBE_LOOKBACK_DAYS: i64 = 180;

/// The contact reference ("Ref 1a2b3c4d") an unsubscribe mail carries in its subject.
fn extract_unsubscribe_ref(subject: &str) -> Option<String> {
  let re = regex_lite::Regex::new(r"(?i)Ref\s+([0-9a-f]{8})").unwrap();
  re.captures(subject).map(|cap| cap[1].to_lowercase())
}

fn inbox_mail_already_handled(conn: &Connection, key: &str) -> bool {
  conn.query_row(
    "SELECT EXISTS(SELECT 1 FROM processed_inbox_mails WHERE message_key = ?1)", params![key], |row| row.get(0),
  ).unwrap_or(false)
}

fn remember_inbox_mail(conn: &Connection, key: &str) {
  let _ = conn.execute(
    "INSERT OR IGNORE INTO processed_inbox_mails (message_key, processed_at) VALUES (?1, ?2)",
    params![key, now_iso()],
  );
}

/// Identifies a mail across polls: its Message-ID, or date and subject without one.
fn inbox_mail_key(headers: &[mailparse::MailHeader]) -> String {
  use mailparse::MailHeaderMap;
  headers.get_first_value("Message-ID")
    .map(|id| id.trim().to_string())
    .filter(|id| !id.is_empty())
    .unwrap_or_else(|| format!(
      "{}|{}",
      headers.get_first_value("Date").unwrap_or_default(),
      headers.get_first_value("Subject").unwrap_or_default(),
    ))
}

fn imap_since(days: i64) -> String {
  (chrono::Utc::now() - chrono::Duration::days(days)).format("%d-%b-%Y").to_string()
}

fn sequence_set(numbers: &[u32]) -> String {
  numbers.iter().map(|n| n.to_string()).collect::<Vec<_>>().join(",")
}

/// Sets the opt-out for the contact whose id starts with `contact_ref`.
/// Returns the contact id, or `None` when no contact matches.
fn opt_out_by_ref(conn: &Connection, contact_ref: &str) -> Option<String> {
  let contact_id: String = conn.query_row(
    "SELECT id FROM contacts WHERE REPLACE(id, '-', '') LIKE ?1 || '%' LIMIT 1",
    params![contact_ref],
    |row| row.get(0),
  ).ok()?;
  let _ = conn.execute(
    "UPDATE contacts SET newsletter_opt_out = 1, updated_at = ?1, seen_at = NULL WHERE id = ?2 AND newsletter_opt_out = 0",
    params![now_iso(), contact_id],
  );
  Some(contact_id)
}

type ImapSession = imap::Session<native_tls::TlsStream<std::net::TcpStream>>;

fn process_unsubscribe_mails(session: &mut ImapSession, conn: &Connection, result: &mut InboxResult) -> Result<(), String> {
  use mailparse::MailHeaderMap;

  // Read and unread mails alike: someone may have opened the unsubscribe mail
  // in the mailbox before the app saw it. Mails already handled are skipped
  // via the processed_inbox_mails table instead of the \Seen flag.
  let found = session.search(format!("SUBJECT \"abmelden\" SINCE {}", imap_since(UNSUBSCRIBE_LOOKBACK_DAYS)))
    .map_err(|e| format!("IMAP-Suche fehlgeschlagen: {e}"))?;
  if found.is_empty() {
    return Ok(());
  }
  let mut numbers: Vec<u32> = found.into_iter().collect();
  numbers.sort_unstable();

  // PEEK leaves the \Seen flag alone, so mails that need a human stay unread.
  let messages = session.fetch(sequence_set(&numbers), "BODY.PEEK[HEADER]")
    .map_err(|e| format!("Abmelde-E-Mails konnten nicht abgerufen werden: {e}"))?;

  let mut handled = Vec::new();
  for message in messages.iter() {
    let seq = message.message;
    let Some(raw) = message.header() else {
      result.errors.push(format!("Nachricht {seq}: Kopfzeilen fehlen"));
      continue;
    };
    let Ok((headers, _)) = mailparse::parse_headers(raw) else {
      result.errors.push(format!("Nachricht {seq}: Kopfzeilen nicht lesbar"));
      continue;
    };
    let subject = headers.get_first_value("Subject").unwrap_or_default();
    let key = inbox_mail_key(&headers);
    if inbox_mail_already_handled(conn, &key) {
      continue;
    }

    // Report a mail we cannot act on once, then leave it for a human.
    let Some(contact_ref) = extract_unsubscribe_ref(&subject) else {
      result.errors.push(format!("Abmelde-E-Mail ohne Ref im Betreff, bitte von Hand prüfen: „{subject}“"));
      remember_inbox_mail(conn, &key);
      continue;
    };

    match opt_out_by_ref(conn, &contact_ref) {
      Some(contact_id) => {
        result.contact_ids.push(contact_id);
        result.processed += 1;
        handled.push(seq);
      }
      None => result.errors.push(format!("Kein Kontakt für Ref {contact_ref} gefunden, bitte von Hand prüfen: „{subject}“")),
    }
    remember_inbox_mail(conn, &key);
  }

  if !handled.is_empty() {
    let _ = session.store(sequence_set(&handled), "+FLAGS (\\Seen)");
  }
  Ok(())
}

/// Finds bounce mails in the inbox and excludes dead addresses from further
/// newsletters. The mails themselves are left untouched.
fn process_bounce_mails(session: &mut ImapSession, conn: &Connection, result: &mut InboxResult) -> Result<(), String> {
  let since = imap_since(BOUNCE_LOOKBACK_DAYS);
  let criteria = [
    "FROM \"mailer-daemon\"", "FROM \"postmaster\"",
    "SUBJECT \"undeliver\"", "SUBJECT \"unzustellbar\"", "SUBJECT \"delivery status\"",
    "SUBJECT \"returned mail\"", "SUBJECT \"delivery failure\"", "SUBJECT \"nicht zugestellt\"",
  ];
  let mut found: HashSet<u32> = HashSet::new();
  for criterion in criteria {
    let hits = session.search(format!("{criterion} SINCE {since}"))
      .map_err(|e| format!("IMAP-Suche fehlgeschlagen: {e}"))?;
    found.extend(hits);
  }
  if found.is_empty() {
    return Ok(());
  }
  let mut numbers: Vec<u32> = found.into_iter().collect();
  numbers.sort_unstable();

  // Headers first, so bodies are only downloaded for mails not seen before.
  let mut fresh: Vec<(u32, String)> = Vec::new();
  {
    let messages = session.fetch(sequence_set(&numbers), "BODY.PEEK[HEADER]")
      .map_err(|e| format!("Unzustellbarkeitsmeldungen konnten nicht abgerufen werden: {e}"))?;
    for message in messages.iter() {
      let Some(raw) = message.header() else { continue };
      let Ok((headers, _)) = mailparse::parse_headers(raw) else { continue };
      let key = format!("bounce|{}", inbox_mail_key(&headers));
      if !inbox_mail_already_handled(conn, &key) {
        fresh.push((message.message, key));
      }
    }
  }

  for (seq, key) in fresh {
    let messages = match session.fetch(seq.to_string(), "BODY.PEEK[]") {
      Ok(m) => m,
      Err(e) => {
        result.errors.push(format!("Nachricht {seq}: Abruf fehlgeschlagen: {e}"));
        continue;
      }
    };
    for message in messages.iter() {
      let Some(raw) = message.body() else { continue };
      for bounce in parse_bounce_mail(raw) {
        match record_bounce(conn, &bounce)? {
          BounceOutcome::Suppressed => result.bounced.push(bounce.email.clone()),
          BounceOutcome::Soft => result.soft_bounced += 1,
          BounceOutcome::Unknown | BounceOutcome::AlreadySuppressed => {}
        }
      }
    }
    remember_inbox_mail(conn, &key);
  }
  Ok(())
}

fn process_inbox(
  db_path: &PathBuf, imap_host: &str, imap_port: u16, username: &str, password: &str,
) -> Result<InboxResult, String> {
  let tls = native_tls::TlsConnector::builder()
    .build()
    .map_err(|e| format!("TLS-Fehler: {e}"))?;
  let client = imap::connect((imap_host, imap_port), imap_host, &tls)
    .map_err(|e| format!("IMAP-Verbindung fehlgeschlagen: {e}"))?;
  let mut session = client.login(username, password)
    .map_err(|e| format!("IMAP-Login fehlgeschlagen: {}", e.0))?;

  session.select("INBOX")
    .map_err(|e| format!("INBOX konnte nicht geöffnet werden: {e}"))?;

  let conn = open_db(db_path)?;
  let mut result = InboxResult { processed: 0, contact_ids: Vec::new(), bounced: Vec::new(), soft_bounced: 0, errors: Vec::new() };
  let unsubscribes = process_unsubscribe_mails(&mut session, &conn, &mut result);
  let bounces = process_bounce_mails(&mut session, &conn, &mut result);
  let _ = session.logout();
  unsubscribes?;
  bounces?;
  Ok(result)
}

/// Checks the inbox for unsubscribe mails and bounces.
#[tauri::command]
async fn process_inbox_mails(
  state: State<'_, AppState>,
  imap_host: String, imap_port: u16, username: String, password: String,
) -> Result<InboxResult, String> {
  let db_path = state.db_path.clone();
  tauri::async_runtime::spawn_blocking(move || {
    process_inbox(&db_path, &imap_host, imap_port, &username, &password)
  }).await.map_err(|e| format!("Abruf abgebrochen: {e}"))?
}

// ── Scheduled sending ──────────────────────────────────────────────────

/// A scheduled newsletter that is overdue by more than this is not sent
/// automatically any more (the app was closed at the time): an invitation
/// for tonight should not go out three days late without anyone deciding so.
const SCHEDULE_GRACE_MINUTES: i64 = 60;

/// A newsletter that is to be sent at a later time. The content is fixed when
/// it is scheduled; the recipients are resolved from the lists when it is sent.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ScheduledMail {
  id: String,
  template_id: Option<String>,
  template_name: Option<String>,
  subject: String,
  list_ids: Vec<String>,
  list_names: Vec<String>,
  send_at: String,
  /// 'pending' | 'sending' | 'sent' | 'failed' | 'missed'
  status: String,
  campaign_id: Option<String>,
  error: Option<String>,
  created_at: String,
}

const SCHEDULED_MAIL_COLUMNS: &str = "id, template_id, template_name, subject, list_ids, list_names, send_at, status, campaign_id, error, created_at";

fn scheduled_mail_from_row(row: &rusqlite::Row) -> rusqlite::Result<ScheduledMail> {
  let list_ids: String = row.get("list_ids")?;
  let list_names: String = row.get("list_names")?;
  Ok(ScheduledMail {
    id: row.get("id")?,
    template_id: row.get("template_id")?,
    template_name: row.get("template_name")?,
    subject: row.get("subject")?,
    list_ids: serde_json::from_str(&list_ids).unwrap_or_default(),
    list_names: serde_json::from_str(&list_names).unwrap_or_default(),
    send_at: row.get("send_at")?,
    status: row.get("status")?,
    campaign_id: row.get("campaign_id")?,
    error: row.get("error")?,
    created_at: row.get("created_at")?,
  })
}

fn load_scheduled_mails(conn: &Connection, where_clause: &str) -> Result<Vec<ScheduledMail>, String> {
  let sql = format!("SELECT {SCHEDULED_MAIL_COLUMNS} FROM scheduled_mails {where_clause} ORDER BY send_at DESC");
  let mut stmt = conn.prepare(&sql).map_err(|e| format!("Geplante Sendungen konnten nicht geladen werden: {e}"))?;
  let rows = stmt.query_map([], scheduled_mail_from_row)
    .map_err(|e| format!("Geplante Sendungen konnten nicht geladen werden: {e}"))?;
  let mut mails = Vec::new();
  for row in rows {
    mails.push(row.map_err(|e| format!("Geplante Sendung konnte nicht gelesen werden: {e}"))?);
  }
  Ok(mails)
}

fn parse_send_at(value: &str) -> Result<chrono::DateTime<chrono::Utc>, String> {
  chrono::DateTime::parse_from_rfc3339(value)
    .map(|dt| dt.with_timezone(&chrono::Utc))
    .map_err(|e| format!("Ungültiger Zeitpunkt: {e}"))
}

#[allow(clippy::too_many_arguments)]
fn insert_scheduled_mail(
  conn: &Connection, template_id: Option<String>, template_name: Option<String>,
  subject: &str, mjml: &str, list_ids: &[String], list_names: &[String], delay_ms: u64,
  send_at: chrono::DateTime<chrono::Utc>,
) -> Result<String, String> {
  if list_ids.is_empty() {
    return Err("Bitte mindestens eine Liste auswählen.".to_string());
  }
  let id = Uuid::new_v4().to_string();
  conn.execute(
    "INSERT INTO scheduled_mails (id, template_id, template_name, subject, mjml, list_ids, list_names, delay_ms, send_at, status, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'pending', ?10)",
    params![
      id, template_id, template_name, subject, mjml,
      serde_json::to_string(list_ids).unwrap_or_default(), serde_json::to_string(list_names).unwrap_or_default(),
      delay_ms as i64, send_at.to_rfc3339(), now_iso(),
    ],
  ).map_err(|e| format!("Sendung konnte nicht geplant werden: {e}"))?;
  Ok(id)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn schedule_mail(
  state: State<'_, AppState>,
  template_id: Option<String>, template_name: Option<String>,
  subject: String, mjml: String, list_ids: Vec<String>, list_names: Vec<String>,
  delay_ms: Option<u64>, send_at: String,
) -> Result<ScheduledMail, String> {
  let send_at = parse_send_at(&send_at)?;
  if send_at <= chrono::Utc::now() {
    return Err("Der Zeitpunkt liegt in der Vergangenheit.".to_string());
  }
  let conn = open_db(&state.db_path)?;
  let id = insert_scheduled_mail(&conn, template_id, template_name, &subject, &mjml, &list_ids, &list_names, delay_ms.unwrap_or(0), send_at)?;
  conn.query_row(
    &format!("SELECT {SCHEDULED_MAIL_COLUMNS} FROM scheduled_mails WHERE id = ?1"), params![id], scheduled_mail_from_row,
  ).map_err(|e| format!("Geplante Sendung konnte nicht geladen werden: {e}"))
}

#[tauri::command]
fn get_scheduled_mails(state: State<'_, AppState>) -> Result<Vec<ScheduledMail>, String> {
  let conn = open_db(&state.db_path)?;
  load_scheduled_mails(&conn, "")
}

#[tauri::command]
fn delete_scheduled_mail(state: State<'_, AppState>, id: String) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  let deleted = conn.execute("DELETE FROM scheduled_mails WHERE id = ?1 AND status != 'sending'", params![id])
    .map_err(|e| format!("Geplante Sendung konnte nicht gelöscht werden: {e}"))?;
  if deleted == 0 {
    return Err("Diese Sendung wird gerade versendet und kann nicht gelöscht werden.".to_string());
  }
  Ok(())
}

/// Makes a waiting or missed newsletter due right away; the scheduler picks it up on its next check.
#[tauri::command]
fn send_scheduled_mail_now(state: State<'_, AppState>, id: String) -> Result<(), String> {
  let conn = open_db(&state.db_path)?;
  let updated = conn.execute(
    "UPDATE scheduled_mails SET status = 'pending', send_at = ?1, error = NULL WHERE id = ?2 AND status IN ('pending', 'missed')",
    params![chrono::Utc::now().to_rfc3339(), id],
  ).map_err(|e| format!("Geplante Sendung konnte nicht geändert werden: {e}"))?;
  if updated == 0 {
    return Err("Diese Sendung kann nicht mehr gesendet werden.".to_string());
  }
  Ok(())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DueScheduledMails {
  /// Ids of the newsletters that should be sent now.
  due: Vec<String>,
  /// Newsletters that have just been found to be too late to send automatically.
  missed: Vec<ScheduledMail>,
}

/// Sorts the waiting newsletters at time `now`: due ones are returned, those
/// overdue beyond the grace period are marked as missed.
fn collect_due_scheduled_mails(conn: &Connection, now: chrono::DateTime<chrono::Utc>) -> Result<DueScheduledMails, String> {
  let mut result = DueScheduledMails { due: Vec::new(), missed: Vec::new() };
  let mut pending = load_scheduled_mails(conn, "WHERE status = 'pending'")?;
  pending.reverse(); // earliest first
  for mut mail in pending {
    let Ok(send_at) = parse_send_at(&mail.send_at) else { continue };
    if send_at > now {
      continue;
    }
    if now - send_at > chrono::Duration::minutes(SCHEDULE_GRACE_MINUTES) {
      conn.execute("UPDATE scheduled_mails SET status = 'missed' WHERE id = ?1 AND status = 'pending'", params![mail.id])
        .map_err(|e| format!("Geplante Sendung konnte nicht geändert werden: {e}"))?;
      mail.status = "missed".to_string();
      result.missed.push(mail);
    } else {
      result.due.push(mail.id);
    }
  }
  Ok(result)
}

#[tauri::command]
fn get_due_scheduled_mails(state: State<'_, AppState>) -> Result<DueScheduledMails, String> {
  let conn = open_db(&state.db_path)?;
  collect_due_scheduled_mails(&conn, chrono::Utc::now())
}

/// A newsletter that was being sent when the app quit can never finish. It is
/// marked as failed; its campaign log shows who already received it.
fn recover_interrupted_scheduled_mails(conn: &Connection) -> Result<(), String> {
  conn.execute(
    "UPDATE scheduled_mails SET status = 'failed', error = 'Die App wurde während des Versands beendet.' WHERE status = 'sending'",
    [],
  ).map_err(|e| format!("Geplante Sendungen konnten nicht geprüft werden: {e}"))?;
  Ok(())
}

/// Takes a waiting newsletter for sending. Returns its content, or `None`
/// when it is not waiting any more (deleted, or already taken).
fn claim_scheduled_mail(conn: &Connection, id: &str) -> Result<Option<(ScheduledMail, String, u64)>, String> {
  let claimed = conn.execute("UPDATE scheduled_mails SET status = 'sending' WHERE id = ?1 AND status = 'pending'", params![id])
    .map_err(|e| format!("Geplante Sendung konnte nicht gestartet werden: {e}"))?;
  if claimed == 0 {
    return Ok(None);
  }
  conn.query_row(
    &format!("SELECT {SCHEDULED_MAIL_COLUMNS}, mjml, delay_ms FROM scheduled_mails WHERE id = ?1"), params![id],
    |row| Ok((scheduled_mail_from_row(row)?, row.get::<_, String>("mjml")?, row.get::<_, i64>("delay_ms")?.max(0) as u64)),
  ).map(Some).map_err(|e| format!("Geplante Sendung konnte nicht geladen werden: {e}"))
}

fn finish_scheduled_mail(conn: &Connection, id: &str, outcome: &Result<BatchResult, String>) {
  let (status, campaign_id, error) = match outcome {
    Ok(res) if res.cancelled => ("failed", res.campaign_id.clone(), Some("Der Versand wurde abgebrochen.".to_string())),
    Ok(res) if res.aborted_reason.is_some() => ("failed", res.campaign_id.clone(), res.aborted_reason.clone()),
    Ok(res) => ("sent", res.campaign_id.clone(), None),
    Err(e) => ("failed", None, Some(e.clone())),
  };
  let _ = conn.execute(
    "UPDATE scheduled_mails SET status = ?1, campaign_id = ?2, error = ?3 WHERE id = ?4",
    params![status, campaign_id, error, id],
  );
}

/// Sends a due scheduled newsletter. Returns `None` when there was nothing to
/// do because it is not waiting any more.
#[tauri::command]
async fn run_scheduled_mail(
  app: AppHandle,
  state: State<'_, AppState>,
  id: String, smtp: SmtpConfig,
) -> Result<Option<BatchResult>, String> {
  let sending = state.mail_sending.clone();
  if sending.swap(true, Ordering::SeqCst) {
    return Err("Es läuft bereits ein Versand.".to_string());
  }
  let cancel = state.mail_cancel.clone();
  cancel.store(false, Ordering::SeqCst);
  let db_path = state.db_path.clone();

  let result = tauri::async_runtime::spawn_blocking(move || -> Result<Option<BatchResult>, String> {
    let conn = open_db(&db_path)?;
    let Some((mail, mjml, delay_ms)) = claim_scheduled_mail(&conn, &id)? else { return Ok(None) };

    let outcome = load_mail_audience(&conn, &mail.list_ids).and_then(|audience| {
      if audience.recipients.is_empty() {
        return Err("Die ausgewählten Listen enthalten keine Empfänger.".to_string());
      }
      let meta = CampaignMeta {
        template_name: mail.template_name.clone(),
        template_id: mail.template_id.clone(),
        list_ids: Some(mail.list_ids.clone()),
        list_names: Some(mail.list_names.clone()),
        opted_out_count: Some(audience.opted_out_count),
      };
      run_mail_batch(&app, &db_path, &cancel, &smtp, &audience.recipients, &mail.subject, &mjml, &meta, delay_ms, None)
    });
    finish_scheduled_mail(&conn, &id, &outcome);
    outcome.map(Some)
  }).await;

  sending.store(false, Ordering::SeqCst);
  result.map_err(|e| format!("Versand abgebrochen: {e}"))?
}

#[tauri::command]
fn get_campaigns(state: State<'_, AppState>) -> Result<Vec<MailCampaign>, String> {
  let conn = open_db(&state.db_path)?;
  let mut stmt = conn.prepare(
    "SELECT id, template_id, template_name, subject, list_ids, list_names, total_recipients, sent_ok, sent_failed, opted_out_count, errors, sent_at,
            (SELECT COUNT(*) FROM mail_campaign_recipients r WHERE r.campaign_id = mail_campaigns.id AND r.bounced_at IS NOT NULL) AS bounced
     FROM mail_campaigns ORDER BY sent_at DESC"
  ).map_err(|e| format!("Kampagnen konnten nicht geladen werden: {e}"))?;
  let rows = stmt.query_map([], |row| {
    Ok(MailCampaign {
      id: row.get("id")?,
      template_id: row.get("template_id")?,
      template_name: row.get("template_name")?,
      subject: row.get("subject")?,
      list_ids: row.get("list_ids")?,
      list_names: row.get("list_names")?,
      total_recipients: row.get("total_recipients")?,
      sent_ok: row.get("sent_ok")?,
      sent_failed: row.get("sent_failed")?,
      opted_out_count: row.get("opted_out_count")?,
      errors: row.get("errors")?,
      sent_at: row.get("sent_at")?,
      bounced: row.get("bounced")?,
    })
  }).map_err(|e| format!("Kampagnen konnten nicht geladen werden: {e}"))?;
  let mut campaigns = Vec::new();
  for row in rows {
    campaigns.push(row.map_err(|e| format!("Kampagne konnte nicht gelesen werden: {e}"))?);
  }
  Ok(campaigns)
}

#[tauri::command]
fn get_campaign_detail(state: State<'_, AppState>, campaign_id: String) -> Result<Vec<MailCampaignRecipient>, String> {
  let conn = open_db(&state.db_path)?;
  let mut stmt = conn.prepare(
    "SELECT id, campaign_id, contact_id, email, status, error_message, sent_at, bounced_at, bounce_reason FROM mail_campaign_recipients WHERE campaign_id = ?1 ORDER BY email"
  ).map_err(|e| format!("Kampagnendetails konnten nicht geladen werden: {e}"))?;
  let rows = stmt.query_map(params![campaign_id], |row| {
    Ok(MailCampaignRecipient {
      id: row.get("id")?,
      campaign_id: row.get("campaign_id")?,
      contact_id: row.get("contact_id")?,
      email: row.get("email")?,
      status: row.get("status")?,
      error_message: row.get("error_message")?,
      sent_at: row.get("sent_at")?,
      bounced_at: row.get("bounced_at")?,
      bounce_reason: row.get("bounce_reason")?,
    })
  }).map_err(|e| format!("Kampagnendetails konnten nicht geladen werden: {e}"))?;
  let mut recipients = Vec::new();
  for row in rows {
    recipients.push(row.map_err(|e| format!("Empfänger konnte nicht gelesen werden: {e}"))?);
  }
  Ok(recipients)
}

#[tauri::command]
fn get_campaign_stats(state: State<'_, AppState>) -> Result<CampaignStats, String> {
  let conn = open_db(&state.db_path)?;
  let (total_campaigns, total_sent, total_failed): (i64, i64, i64) = conn.query_row(
    "SELECT COUNT(*), COALESCE(SUM(sent_ok), 0), COALESCE(SUM(sent_failed), 0) FROM mail_campaigns",
    [],
    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
  ).map_err(|e| format!("Statistiken konnten nicht geladen werden: {e}"))?;
  let total_opted_out: i64 = conn.query_row(
    "SELECT COUNT(*) FROM contacts WHERE newsletter_opt_out = 1",
    [],
    |row| row.get(0),
  ).map_err(|e| format!("Statistiken konnten nicht geladen werden: {e}"))?;
  let total_emails_bounced: i64 = conn.query_row(
    "SELECT COUNT(*) FROM mail_campaign_recipients WHERE bounced_at IS NOT NULL", [], |row| row.get(0),
  ).map_err(|e| format!("Statistiken konnten nicht geladen werden: {e}"))?;
  let total_suppressed_addresses: i64 = conn.query_row(
    "SELECT COUNT(*) FROM email_bounces WHERE kind = 'hard'", [], |row| row.get(0),
  ).map_err(|e| format!("Statistiken konnten nicht geladen werden: {e}"))?;
  Ok(CampaignStats { total_campaigns, total_emails_sent: total_sent, total_emails_failed: total_failed, total_opted_out, total_emails_bounced, total_suppressed_addresses })
}

#[tauri::command]
fn open_mail_compose(bcc: Vec<String>, subject: Option<String>) -> Result<(), String> {
    let subject_str = subject.unwrap_or_default().replace('\\', "\\\\").replace('"', "\\\"");
    let mut lines = vec![
        "tell application \"Mail\"".to_string(),
        format!("  set msg to make new outgoing message with properties {{visible:true, subject:\"{subject_str}\"}}"),
        "  tell msg".to_string(),
    ];
    for addr in &bcc {
        let escaped = addr.replace('\\', "\\\\").replace('"', "\\\"");
        lines.push(format!("    make new bcc recipient at end of bcc recipients with properties {{address:\"{escaped}\"}}"));
    }
    lines.push("  end tell".to_string());
    lines.push("  activate".to_string());
    lines.push("end tell".to_string());
    let script = lines.join("\n");
    let output = std::process::Command::new("osascript")
        .arg("-e")
        .arg(&script)
        .output()
        .map_err(|e| format!("osascript fehlgeschlagen: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("AppleScript-Fehler: {stderr}"));
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .setup(|app| {
      let app_dir = app.path().app_data_dir()
        .map_err(|e| format!("App-Datenverzeichnis nicht verfügbar: {e}"))?;
      fs::create_dir_all(&app_dir)
        .map_err(|e| format!("App-Datenverzeichnis konnte nicht erstellt werden: {e}"))?;
      let db_path = app_dir.join("adressmanager.sqlite");
      let db_existed = db_path.exists();

      let mut conn = open_db(&db_path).map_err(|e| e.to_string())?;
      init_schema(&conn).map_err(|e| e.to_string())?;

      // Before migrating, back up the database whenever the app version changed.
      // This protects existing user data across (auto-)updates: if a migration
      // fails or behaves unexpectedly, the pre-upgrade copy is still on disk.
      let current_version = app.package_info().version.to_string();
      let stored_version = get_meta(&conn, "app_version").map_err(|e| e.to_string())?;
      if db_existed && stored_version.as_deref() != Some(current_version.as_str()) {
        let from = stored_version.clone().unwrap_or_else(|| "vor-versionierung".to_string());
        backup_db(&db_path, &from).map_err(|e| e.to_string())?;
      }

      run_migrations(&mut conn).map_err(|e| e.to_string())?;
      set_meta(&conn, "app_version", &current_version).map_err(|e| e.to_string())?;
      default_lists(&conn).map_err(|e| e.to_string())?;
      recover_interrupted_scheduled_mails(&conn).map_err(|e| e.to_string())?;

      app.manage(AppState {
        db_path,
        mail_sending: Arc::new(AtomicBool::new(false)),
        mail_cancel: Arc::new(AtomicBool::new(false)),
      });

      app.handle().plugin(tauri_plugin_fs::init())?;
      app.handle().plugin(tauri_plugin_opener::init())?;
      app.handle().plugin(tauri_plugin_dialog::init())?;
      app.handle().plugin(tauri_plugin_keyring::init())?;
      app.handle().plugin(tauri_plugin_process::init())?;
      #[cfg(desktop)]
      app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;

      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }

      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      healthcheck,
      preview_csv,
      detect_import_conflicts,
      import_csv,
      find_duplicates,
      merge_duplicates,
      split_column_preview,
      preview_export_selection,
      get_contacts_for_envelope_export,
      get_contacts,
      create_contact,
      update_contact,
      delete_contact,
      get_lists,
      create_list,
      rename_list,
      delete_list,
      get_list_contacts,
      remove_contact_from_list,
      get_envelope_templates,
      get_envelope_template,
      create_envelope_template,
      update_envelope_template,
      delete_envelope_template,
      duplicate_envelope_template,
      list_system_fonts,
      get_font_data,
      get_font_data_variant,
      open_mail_compose,
      get_mail_templates,
      get_mail_template,
      create_mail_template,
      update_mail_template,
      delete_mail_template,
      duplicate_mail_template,
      get_smtp_settings,
      save_smtp_settings,
      compile_mjml,
      send_mail,
      send_test_mail,
      send_campaign_test_mail,
      send_mail_batch,
      cancel_mail_batch,
      get_mail_audience,
      schedule_mail,
      get_scheduled_mails,
      delete_scheduled_mail,
      send_scheduled_mail_now,
      get_due_scheduled_mails,
      run_scheduled_mail,
      set_newsletter_opt_out,
      get_newsletter_opt_out,
      mark_contact_seen,
      process_inbox_mails,
      get_email_bounces,
      clear_email_bounce,
      get_campaigns,
      get_campaign_detail,
      get_campaign_stats,
      get_letter_templates,
      get_letter_template,
      create_letter_template,
      update_letter_template,
      delete_letter_template,
      duplicate_letter_template,
      resolve_letter_placeholders,
      printing::list_printers,
      printing::get_printer_options,
      printing::print_envelope_pdf,
      printing::print_letter_pdf,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}

#[cfg(test)]
mod mail_tests {
  use super::*;

  fn db() -> Connection {
    let mut conn = Connection::open_in_memory().unwrap();
    conn.pragma_update(None, "foreign_keys", "ON").unwrap();
    init_schema(&conn).unwrap();
    run_migrations(&mut conn).unwrap();
    conn
  }

  fn recipient(email: &str) -> MailRecipient {
    MailRecipient {
      contact_id: Some("1a2b3c4d-0000-4000-8000-000000000000".to_string()),
      email: email.to_string(),
      anrede: Some("Frau".to_string()),
      titel: None,
      vorname: Some("Anna".to_string()),
      nachname: Some("Müller".to_string()),
      organisation: Some("Müller & Söhne <Atelier>".to_string()),
      strasse: None,
      plz: Some("10115".to_string()),
      ort: Some("Berlin".to_string()),
      mitgliedsnummer: None,
      eintrittsdatum: None,
      mitgliedsstatus: None,
    }
  }

  fn smtp() -> SmtpConfig {
    SmtpConfig {
      host: "smtp.example.org".to_string(),
      port: 465,
      username: "info@example.org".to_string(),
      password: "geheim".to_string(),
      encryption: "tls".to_string(),
      from_name: "Kunstverein e.V.".to_string(),
      from_email: "info@example.org".to_string(),
    }
  }

  fn meta() -> CampaignMeta {
    CampaignMeta { template_name: Some("Vorlage".to_string()), template_id: None, list_ids: None, list_names: None, opted_out_count: Some(2) }
  }

  fn mjml(body: &str) -> String {
    format!("<mjml><mj-body><mj-section><mj-column>{body}</mj-column></mj-section></mj-body></mjml>")
  }

  // 1x1 transparent PNG
  const PNG: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

  #[test]
  fn body_placeholders_are_escaped_but_the_subject_is_not() {
    let r = recipient("anna@example.org");
    assert_eq!(resolve_placeholders("{{organisation}}", &r, true), "Müller &amp; Söhne &lt;Atelier&gt;");
    assert_eq!(resolve_placeholders("{{organisation}}", &r, false), "Müller & Söhne <Atelier>");
    assert_eq!(resolve_placeholders("{{name_komplett}}, {{plz_ort}}", &r, true), "Frau Anna Müller, 10115 Berlin");
  }

  #[test]
  fn special_characters_in_contact_data_do_not_break_the_mail() {
    let template = mjml("<mj-text>Hallo {{vorname}}, {{organisation}}</mj-text>");
    let message = build_campaign_message(&smtp(), &recipient("anna@example.org"), "Für {{organisation}}", &template, &[]).unwrap();
    let raw = String::from_utf8_lossy(&message.formatted()).to_string();
    assert!(raw.contains("List-Unsubscribe: <mailto:info@example.org?subject=Newsletter%20abmelden%20(Ref%201a2b3c4d)"), "{raw}");
    assert!(!raw.contains("List-Unsubscribe-Post"), "one-click header needs an HTTPS target");
  }

  #[test]
  fn invalid_address_is_an_error_instead_of_a_mail_to_someone_else() {
    let template = mjml("<mj-text>Hallo</mj-text>");
    let err = build_campaign_message(&smtp(), &recipient("keine adresse"), "Betreff", &template, &[]).unwrap_err();
    assert!(err.contains("Ungültige E-Mail-Adresse"), "{err}");
  }

  #[test]
  fn embedded_images_become_inline_attachments() {
    let template = mjml(&format!(
      r#"<mj-image src="data:image/png;base64,{PNG}" /><mj-image src="data:image/png;base64,{PNG}" /><mj-image src="https://example.org/a.png" />"#
    ));
    let (rewritten, images) = extract_inline_images(&template);
    assert_eq!(images.len(), 1, "the same image is attached once");
    assert_eq!(images[0].content_type, "image/png");
    assert!(images[0].data.starts_with(&[0x89, b'P', b'N', b'G']));
    assert!(!rewritten.contains("data:image"));
    assert_eq!(rewritten.matches(r#"src="cid:bild1@adressmanager""#).count(), 2);
    assert!(rewritten.contains("https://example.org/a.png"));

    let message = build_campaign_message(&smtp(), &recipient("anna@example.org"), "Betreff", &rewritten, &images).unwrap();
    let raw = String::from_utf8_lossy(&message.formatted()).to_string();
    assert!(raw.contains("multipart/related"), "{raw}");
    assert!(raw.contains("Content-ID: <bild1@adressmanager>"), "{raw}");
    assert!(raw.contains("Content-Disposition: inline; filename=\"bild1.png\""), "{raw}");
    assert!(!raw.contains("data:image"), "no data URI may reach the recipient");
  }

  #[test]
  fn campaign_log_records_every_recipient() {
    let conn = db();
    insert_campaign(&conn, "c1", &meta(), "Betreff", 2).unwrap();
    record_campaign_recipient(&conn, "c1", &recipient("a@example.org"), None).unwrap();
    record_campaign_recipient(&conn, "c1", &recipient("b@example.org"), Some("b@example.org: abgelehnt")).unwrap();

    let (sent, failed, errors) = refresh_campaign_counts(&conn, "c1").unwrap();
    assert_eq!((sent, failed), (1, 1));
    assert_eq!(errors, vec!["b@example.org: abgelehnt".to_string()]);

    let rows: i64 = conn.query_row("SELECT COUNT(*) FROM mail_campaign_recipients WHERE campaign_id = 'c1'", [], |r| r.get(0)).unwrap();
    assert_eq!(rows, 2);
    let (ok, bad, opted_out): (i64, i64, i64) = conn.query_row(
      "SELECT sent_ok, sent_failed, opted_out_count FROM mail_campaigns WHERE id = 'c1'", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    ).unwrap();
    assert_eq!((ok, bad, opted_out), (1, 1, 2));
  }

  #[test]
  fn recipient_cannot_be_logged_without_its_campaign() {
    let conn = db();
    assert!(record_campaign_recipient(&conn, "fehlt", &recipient("a@example.org"), None).is_err());
  }

  #[test]
  fn resuming_retries_failures_and_skips_delivered_addresses() {
    let conn = db();
    insert_campaign(&conn, "c1", &meta(), "Betreff", 2).unwrap();
    record_campaign_recipient(&conn, "c1", &recipient("A@Example.org"), None).unwrap();
    record_campaign_recipient(&conn, "c1", &recipient("b@example.org"), Some("Fehler")).unwrap();

    let done = prepare_campaign_resume(&conn, "c1").unwrap();
    assert!(done.contains("a@example.org"));
    assert!(!done.contains("b@example.org"));
    let rows: i64 = conn.query_row("SELECT COUNT(*) FROM mail_campaign_recipients WHERE campaign_id = 'c1'", [], |r| r.get(0)).unwrap();
    assert_eq!(rows, 1, "the failed attempt is dropped so it can be retried");

    assert!(prepare_campaign_resume(&conn, "unbekannt").is_err());
  }

  #[test]
  fn unsubscribe_ref_is_read_from_the_subject() {
    assert_eq!(extract_unsubscribe_ref("Newsletter abmelden (Ref 1a2b3c4d)").as_deref(), Some("1a2b3c4d"));
    assert_eq!(extract_unsubscribe_ref("AW: Newsletter abmelden (REF 1A2B3C4D)").as_deref(), Some("1a2b3c4d"));
    assert_eq!(extract_unsubscribe_ref("Bitte abmelden"), None);
  }

  #[test]
  fn unsubscribe_mail_opts_the_contact_out_once() {
    let conn = db();
    conn.execute(
      "INSERT INTO contacts (id, contact_type, vorname, nachname, created_at, updated_at) VALUES ('1a2b3c4d-0000-4000-8000-000000000000', 'person', 'Anna', 'Müller', 'x', 'x')",
      [],
    ).unwrap();

    assert_eq!(opt_out_by_ref(&conn, "1a2b3c4d").as_deref(), Some("1a2b3c4d-0000-4000-8000-000000000000"));
    let opted_out: i32 = conn.query_row("SELECT newsletter_opt_out FROM contacts", [], |r| r.get(0)).unwrap();
    assert_eq!(opted_out, 1);
    assert_eq!(opt_out_by_ref(&conn, "ffffffff"), None);

    assert!(!inbox_mail_already_handled(&conn, "<id@example.org>"));
    remember_inbox_mail(&conn, "<id@example.org>");
    remember_inbox_mail(&conn, "<id@example.org>");
    assert!(inbox_mail_already_handled(&conn, "<id@example.org>"));
  }

  #[test]
  fn html_mail_gets_a_readable_text_version() {
    let html = r#"<html><head><title>x</title><style>p { color: red; }</style></head><body>
      <!--[if mso | IE]><table><tr><td><![endif]-->
      <div><h1>Einladung</h1><p>Liebe Frau M&uuml;ller,<br/>wir laden   Sie
      herzlich ein &amp; freuen uns.</p>
      <ul><li>Freitag</li><li>19&nbsp;Uhr</li></ul>
      <p><a href="https://example.org/a?x=1&amp;y=2">Zur Anmeldung</a> oder <a href="https://example.org">https://example.org</a></p></div>
      </body></html>"#;
    let text = html_to_text(html);
    assert_eq!(text, "Einladung\n\nLiebe Frau Müller,\nwir laden Sie herzlich ein & freuen uns.\n\n- Freitag\n- 19 Uhr\n\nZur Anmeldung (https://example.org/a?x=1&y=2) oder https://example.org");
  }

  #[test]
  fn newsletter_carries_text_and_html_versions() {
    let template = mjml("<mj-text><p>Hallo {{vorname}}</p></mj-text>");
    let message = build_campaign_message(&smtp(), &recipient("anna@example.org"), "Betreff", &template, &[]).unwrap();
    let raw = String::from_utf8_lossy(&message.formatted()).to_string();
    assert!(raw.contains("multipart/alternative"), "{raw}");
    let plain = raw.find("text/plain").expect("text part");
    let html = raw.find("text/html").expect("html part");
    assert!(plain < html, "the text version comes first, the HTML one is preferred");
    assert!(raw.contains("Hallo Anna"), "{raw}");
  }

  const DSN_USER_UNKNOWN: &str = "From: Mail Delivery System <MAILER-DAEMON@mx.example.org>\r\n\
Subject: Undelivered Mail Returned to Sender\r\n\
Message-ID: <b1@mx.example.org>\r\n\
MIME-Version: 1.0\r\n\
Content-Type: multipart/report; report-type=delivery-status; boundary=\"BOUND\"\r\n\
\r\n\
--BOUND\r\n\
Content-Type: text/plain; charset=us-ascii\r\n\
\r\n\
This is the mail system. Your message could not be delivered.\r\n\
\r\n\
--BOUND\r\n\
Content-Type: message/delivery-status\r\n\
\r\n\
Reporting-MTA: dns; mx.example.org\r\n\
Arrival-Date: Sat, 5 Dec 2026 10:00:00 +0100\r\n\
\r\n\
Final-Recipient: rfc822; Weg@Example.org\r\n\
Original-Recipient: rfc822;weg@example.org\r\n\
Action: failed\r\n\
Status: 5.1.1\r\n\
Remote-MTA: dns; mail.example.org\r\n\
Diagnostic-Code: smtp; 550 5.1.1 <weg@example.org>: Recipient address rejected:\r\n\
\x20   User unknown in virtual mailbox table\r\n\
\r\n\
Final-Recipient: rfc822; voll@example.org\r\n\
Action: failed\r\n\
Status: 5.2.2\r\n\
Diagnostic-Code: smtp; 552 5.2.2 Mailbox full\r\n\
\r\n\
Final-Recipient: rfc822; spaeter@example.org\r\n\
Action: delayed\r\n\
Status: 4.4.1\r\n\
\r\n\
--BOUND\r\n\
Content-Type: message/rfc822\r\n\
\r\n\
Subject: Newsletter\r\n\
\r\n\
Hallo\r\n\
--BOUND--\r\n";

  #[test]
  fn delivery_status_notification_is_understood() {
    let bounces = parse_bounce_mail(DSN_USER_UNKNOWN.as_bytes());
    assert_eq!(bounces.len(), 2, "a delayed delivery is not a bounce: {bounces:?}");
    assert_eq!(bounces[0].email, "weg@example.org");
    assert_eq!(bounces[0].status, "5.1.1");
    assert!(bounces[0].hard);
    assert!(bounces[0].reason.ends_with("User unknown in virtual mailbox table"), "{}", bounces[0].reason);
    assert_eq!(bounces[1].email, "voll@example.org");
    assert!(!bounces[1].hard, "a full mailbox still exists");
  }

  #[test]
  fn exim_style_bounce_and_ordinary_mail() {
    let exim = "From: Mail Delivery System <Mailer-Daemon@host.example.org>\r\n\
Subject: Mail delivery failed: returning message to sender\r\n\
X-Failed-Recipients: weg@example.org, auch.weg@example.org\r\n\
Content-Type: text/plain; charset=us-ascii\r\n\
\r\n\
A message that you sent could not be delivered to one or more of its recipients.\r\n\
  weg@example.org\r\n\
    550 5.1.1 User unknown\r\n";
    let bounces = parse_bounce_mail(exim.as_bytes());
    assert_eq!(bounces.iter().map(|b| b.email.as_str()).collect::<Vec<_>>(), vec!["weg@example.org", "auch.weg@example.org"]);
    assert!(bounces.iter().all(|b| b.hard && b.status == "5.1.1"));

    let ordinary = "From: postmaster@example.org\r\nSubject: Wartung\r\nContent-Type: text/plain\r\n\r\nHeute Nacht Wartung.\r\n";
    assert!(parse_bounce_mail(ordinary.as_bytes()).is_empty());
  }

  #[test]
  fn bounce_classification() {
    for hard in ["5.1.1", "5.1.2", "5.0.0", "5.4.4"] { assert!(is_hard_bounce(hard), "{hard}"); }
    for soft in ["5.2.2", "5.2.3", "5.3.0", "5.7.1", "4.4.7", ""] { assert!(!is_hard_bounce(soft), "{soft}"); }
  }

  fn bounce(email: &str, hard: bool) -> Bounce {
    Bounce { email: email.to_string(), status: if hard { "5.1.1" } else { "5.2.2" }.to_string(), reason: "Grund".to_string(), hard }
  }

  fn mailable(conn: &Connection) -> Vec<String> {
    let sql = format!("SELECT c.email FROM contacts c WHERE c.newsletter_opt_out = 0 AND NOT {MAIL_ADDRESS_BOUNCED_SQL} ORDER BY c.email");
    let mut stmt = conn.prepare(&sql).unwrap();
    let rows = stmt.query_map([], |r| r.get::<_, String>(0)).unwrap();
    rows.map(|r| r.unwrap()).collect()
  }

  #[test]
  fn hard_bounce_excludes_the_address_and_marks_the_newsletter() {
    let conn = db();
    for (id, email) in [("k1", "Weg@Example.org"), ("k2", "da@example.org")] {
      conn.execute(
        "INSERT INTO contacts (id, contact_type, vorname, nachname, email, created_at, updated_at) VALUES (?1, 'person', 'A', 'B', ?2, 'x', 'x')",
        params![id, email],
      ).unwrap();
    }
    insert_campaign(&conn, "c1", &meta(), "Betreff", 2).unwrap();
    record_campaign_recipient(&conn, "c1", &recipient("Weg@Example.org"), None).unwrap();
    record_campaign_recipient(&conn, "c1", &recipient("da@example.org"), None).unwrap();

    assert_eq!(record_bounce(&conn, &bounce("fremd@example.org", true)).unwrap(), BounceOutcome::Unknown);
    assert_eq!(record_bounce(&conn, &bounce("weg@example.org", true)).unwrap(), BounceOutcome::Suppressed);
    assert_eq!(record_bounce(&conn, &bounce("weg@example.org", true)).unwrap(), BounceOutcome::AlreadySuppressed);

    assert_eq!(mailable(&conn), vec!["da@example.org".to_string()]);
    let (bounced, reason): (i64, String) = conn.query_row(
      "SELECT COUNT(*), MAX(bounce_reason) FROM mail_campaign_recipients WHERE bounced_at IS NOT NULL", [], |r| Ok((r.get(0)?, r.get(1)?)),
    ).unwrap();
    assert_eq!((bounced, reason.as_str()), (1, "5.1.1 Grund"));

    // Lifting the block (what clear_email_bounce does) makes the address mailable again.
    conn.execute("DELETE FROM email_bounces WHERE email = 'weg@example.org'", []).unwrap();
    assert_eq!(mailable(&conn).len(), 2);
  }

  #[test]
  fn repeated_soft_bounces_end_in_exclusion() {
    let conn = db();
    conn.execute(
      "INSERT INTO contacts (id, contact_type, vorname, nachname, email, created_at, updated_at) VALUES ('k1', 'person', 'A', 'B', 'voll@example.org', 'x', 'x')",
      [],
    ).unwrap();
    assert_eq!(record_bounce(&conn, &bounce("voll@example.org", false)).unwrap(), BounceOutcome::Soft);
    assert_eq!(mailable(&conn).len(), 1);
    assert_eq!(record_bounce(&conn, &bounce("voll@example.org", false)).unwrap(), BounceOutcome::Soft);
    assert_eq!(record_bounce(&conn, &bounce("voll@example.org", false)).unwrap(), BounceOutcome::Suppressed);
    assert!(mailable(&conn).is_empty());
  }

  fn contact(conn: &Connection, id: &str, vorname: &str, email: &str, created: &str, opt_out: i32, list: &str) {
    conn.execute(
      "INSERT INTO contacts (id, contact_type, vorname, nachname, email, created_at, updated_at, newsletter_opt_out) VALUES (?1, 'person', ?2, 'Test', ?3, ?4, ?4, ?5)",
      params![id, vorname, email, created, opt_out],
    ).unwrap();
    conn.execute("INSERT OR IGNORE INTO lists (id, name, created_at) VALUES (?1, ?1, 'x')", params![list]).unwrap();
    conn.execute("INSERT INTO list_memberships (list_id, contact_id) VALUES (?1, ?2)", params![list, id]).unwrap();
  }

  #[test]
  fn audience_sends_one_mail_per_address_and_counts_who_is_left_out() {
    let conn = db();
    contact(&conn, "k1", "Zuerst", "paar@example.org", "2020", 0, "L1");
    contact(&conn, "k2", "Danach", " Paar@Example.org ", "2021", 0, "L1");
    contact(&conn, "k3", "Abgemeldet", "ab@example.org", "2020", 1, "L1");
    contact(&conn, "k4", "Weg", "weg@example.org", "2020", 0, "L2");
    contact(&conn, "k5", "Ohne", "", "2020", 0, "L1");
    contact(&conn, "k6", "Andere", "andere@example.org", "2020", 0, "L3");
    // In two lists, still one mail.
    conn.execute("INSERT INTO list_memberships (list_id, contact_id) VALUES ('L2', 'k1')", []).unwrap();
    record_bounce(&conn, &bounce("weg@example.org", true)).unwrap();

    let audience = load_mail_audience(&conn, &["L1".to_string(), "L2".to_string()]).unwrap();
    assert_eq!(audience.recipients.len(), 1);
    assert_eq!(audience.recipients[0].vorname.as_deref(), Some("Zuerst"), "the contact created first is addressed");
    assert_eq!((audience.opted_out_count, audience.bounced_count, audience.duplicate_count), (1, 1, 1));

    assert!(load_mail_audience(&conn, &[]).unwrap().recipients.is_empty());
  }

  fn schedule(conn: &Connection, send_at: chrono::DateTime<chrono::Utc>) -> String {
    insert_scheduled_mail(conn, None, Some("Vorlage".to_string()), "Betreff", "<mjml></mjml>", &["L1".to_string()], &["Liste".to_string()], 500, send_at).unwrap()
  }

  fn schedule_status(conn: &Connection, id: &str) -> String {
    conn.query_row("SELECT status FROM scheduled_mails WHERE id = ?1", params![id], |r| r.get(0)).unwrap()
  }

  #[test]
  fn scheduled_mails_become_due_or_missed() {
    let conn = db();
    let now = chrono::Utc::now();
    let future = schedule(&conn, now + chrono::Duration::hours(2));
    let due = schedule(&conn, now - chrono::Duration::minutes(5));
    let late = schedule(&conn, now - chrono::Duration::hours(3));

    let result = collect_due_scheduled_mails(&conn, now).unwrap();
    assert_eq!(result.due, vec![due.clone()]);
    assert_eq!(result.missed.iter().map(|m| m.id.clone()).collect::<Vec<_>>(), vec![late.clone()]);
    assert_eq!(schedule_status(&conn, &future), "pending");
    assert_eq!(schedule_status(&conn, &late), "missed");

    // A missed one is reported once only.
    assert!(collect_due_scheduled_mails(&conn, now).unwrap().missed.is_empty());

    assert!(insert_scheduled_mail(&conn, None, None, "Betreff", "<mjml></mjml>", &[], &[], 0, now).is_err(), "needs a list");
  }

  #[test]
  fn scheduled_mail_is_sent_only_once() {
    let conn = db();
    let id = schedule(&conn, chrono::Utc::now());
    let (mail, mjml, delay_ms) = claim_scheduled_mail(&conn, &id).unwrap().expect("first claim");
    assert_eq!((mail.subject.as_str(), mjml.as_str(), delay_ms), ("Betreff", "<mjml></mjml>", 500));
    assert_eq!(mail.list_ids, vec!["L1".to_string()]);
    assert!(claim_scheduled_mail(&conn, &id).unwrap().is_none(), "a second claim must not send it again");

    // The app quit mid-send: on the next start it shows as failed instead of hanging.
    recover_interrupted_scheduled_mails(&conn).unwrap();
    assert_eq!(schedule_status(&conn, &id), "failed");

    let other = schedule(&conn, chrono::Utc::now());
    claim_scheduled_mail(&conn, &other).unwrap();
    insert_campaign(&conn, "c9", &meta(), "Betreff", 1).unwrap();
    finish_scheduled_mail(&conn, &other, &Ok(BatchResult { total: 1, sent: 1, failed: 0, errors: vec![], campaign_id: Some("c9".to_string()), cancelled: false, aborted_reason: None }));
    assert_eq!(schedule_status(&conn, &other), "sent");
  }
}
