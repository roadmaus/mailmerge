//! Duplicate recognition for contacts.
//!
//! Used in two places:
//! - CSV import: an incoming row is matched against existing contacts, so a
//!   re-import updates people instead of creating them a second time — even
//!   when the file has no (or differently formatted) Mitgliedsnummer.
//! - Cleanup: find groups of contacts that are the same person/institution
//!   and merge them into one.

use std::collections::HashMap;

use crate::Contact;

/// Normalize a name/place for comparison: lowercase, umlauts transliterated,
/// punctuation and hyphens treated as spaces, whitespace collapsed.
pub fn norm(value: &str) -> String {
  let mut out = String::with_capacity(value.len());
  for ch in value.trim().to_lowercase().chars() {
    match ch {
      'ä' => out.push_str("ae"),
      'ö' => out.push_str("oe"),
      'ü' => out.push_str("ue"),
      'ß' => out.push_str("ss"),
      '-' | '.' | ',' | '/' | '\'' | '"' => out.push(' '),
      c => out.push(c),
    }
  }
  out.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn non_empty(value: String) -> Option<String> {
  if value.is_empty() { None } else { Some(value) }
}

/// "00123", "123", " 123 " and "123.0" (Excel) all become "123".
pub fn norm_mitgliedsnummer(value: &str) -> Option<String> {
  let mut v = value.trim().to_string();
  if let Some(stripped) = v.strip_suffix(".0") {
    if !stripped.is_empty() && stripped.chars().all(|c| c.is_ascii_digit()) {
      v = stripped.to_string();
    }
  }
  if !v.is_empty() && v.chars().all(|c| c.is_ascii_digit()) {
    let trimmed = v.trim_start_matches('0');
    v = if trimmed.is_empty() { "0".to_string() } else { trimmed.to_string() };
  }
  non_empty(v.to_lowercase())
}

fn norm_email(value: &str) -> Option<String> {
  non_empty(value.trim().to_lowercase())
}

pub fn norm_plz(value: &str) -> Option<String> {
  non_empty(value.chars().filter(|c| c.is_ascii_digit()).collect())
}

/// "Hauptstraße 5", "Hauptstr. 5" and "Hauptstr.5" all become "hauptstr5".
pub fn norm_street(value: &str) -> Option<String> {
  let n = norm(value).replace("strasse", "str");
  non_empty(n.chars().filter(|c| !c.is_whitespace()).collect())
}

/// The fields of a contact that identify it.
#[derive(Debug, Clone)]
pub struct Ident {
  pub id: String,
  is_institution: bool,
  mnr: Option<String>,
  vorname: Option<String>,
  nachname: Option<String>,
  organisation: Option<String>,
  email: Option<String>,
  plz: Option<String>,
  ort: Option<String>,
  strasse: Option<String>,
}

fn opt<F: Fn(&str) -> Option<String>>(value: Option<&String>, f: F) -> Option<String> {
  value.and_then(|v| f(v))
}

fn norm_opt(value: &str) -> Option<String> {
  non_empty(norm(value))
}

impl Ident {
  pub fn from_contact(c: &Contact) -> Self {
    Self {
      id: c.id.clone(),
      is_institution: c.contact_type == "institution",
      mnr: opt(c.mitgliedsnummer.as_ref(), norm_mitgliedsnummer),
      vorname: opt(c.vorname.as_ref(), norm_opt),
      nachname: opt(c.nachname.as_ref(), norm_opt),
      organisation: opt(c.organisation.as_ref(), norm_opt),
      email: opt(c.email.as_ref(), norm_email),
      plz: opt(c.plz.as_ref(), norm_plz),
      ort: opt(c.ort.as_ref(), norm_opt),
      strasse: opt(c.strasse.as_ref(), norm_street),
    }
  }

  /// Build from the field map produced by `extract_row_fields` during import.
  pub fn from_import_fields(id: String, contact_type: &str, fields: &HashMap<String, Option<String>>) -> Self {
    let get = |k: &str| fields.get(k).cloned().flatten();
    Self {
      id,
      is_institution: contact_type == "institution",
      mnr: opt(get("mitgliedsnummer").as_ref(), norm_mitgliedsnummer),
      vorname: opt(get("vorname").as_ref(), norm_opt),
      nachname: opt(get("nachname").as_ref(), norm_opt),
      organisation: opt(get("organisation").as_ref(), norm_opt),
      email: opt(get("email").as_ref(), norm_email),
      plz: opt(get("plz").as_ref(), norm_plz),
      ort: opt(get("ort").as_ref(), norm_opt),
      strasse: opt(get("strasse").as_ref(), norm_street),
    }
  }

  fn name_key(&self) -> Option<String> {
    match (&self.vorname, &self.nachname) {
      (Some(v), Some(n)) if !self.is_institution => Some(format!("{v}|{n}")),
      _ => None,
    }
  }

  fn has_place(&self) -> bool {
    self.plz.is_some() || self.ort.is_some() || self.strasse.is_some()
  }
}

fn eq_some(a: &Option<String>, b: &Option<String>) -> bool {
  matches!((a, b), (Some(x), Some(y)) if x == y)
}

/// Both values present and equal, or at least one missing.
fn compatible(a: &Option<String>, b: &Option<String>) -> bool {
  match (a, b) {
    (Some(x), Some(y)) => x == y,
    _ => true,
  }
}

fn same_place(a: &Ident, b: &Ident) -> bool {
  eq_some(&a.plz, &b.plz) || eq_some(&a.ort, &b.ort) || eq_some(&a.strasse, &b.strasse)
}

/// Why two contacts are considered the same. Shown to the user.
pub fn match_reason(a: &Ident, b: &Ident) -> Option<&'static str> {
  // Different member numbers always mean different members.
  match (&a.mnr, &b.mnr) {
    (Some(x), Some(y)) if x == y => return Some("Mitgliedsnummer"),
    (Some(_), Some(_)) => return None,
    _ => {}
  }
  if a.is_institution != b.is_institution {
    return None;
  }

  if a.is_institution {
    if !eq_some(&a.organisation, &b.organisation) {
      return None;
    }
    if same_place(a, b) {
      return Some("Organisation + Ort");
    }
    if eq_some(&a.email, &b.email) {
      return Some("Organisation + E-Mail");
    }
    if !a.has_place() && !b.has_place() && (a.email.is_none() || b.email.is_none()) {
      return Some("Organisation");
    }
    return None;
  }

  // Persons
  let same_name = eq_some(&a.vorname, &b.vorname) && eq_some(&a.nachname, &b.nachname);
  if same_name {
    if same_place(a, b) {
      return Some("Name + Adresse");
    }
    if eq_some(&a.email, &b.email) {
      return Some("Name + E-Mail");
    }
    // Nothing else to tell them apart (e.g. a list with names only).
    if !a.has_place() && !b.has_place() && (a.email.is_none() || b.email.is_none()) {
      return Some("Name");
    }
    return None;
  }

  // Same e-mail, names don't contradict each other (one side may lack a first
  // name). Couples sharing an address have different first names → no match.
  if eq_some(&a.email, &b.email)
    && compatible(&a.vorname, &b.vorname)
    && eq_some(&a.nachname, &b.nachname)
  {
    return Some("E-Mail + Nachname");
  }
  None
}

/// Lookup structure over a set of contacts. Items keep their insertion order,
/// so the first match returned is the oldest contact when loaded by created_at.
#[derive(Default)]
pub struct ContactIndex {
  items: Vec<Ident>,
  by_mnr: HashMap<String, Vec<usize>>,
  by_name: HashMap<String, Vec<usize>>,
  by_email: HashMap<String, Vec<usize>>,
  by_org: HashMap<String, Vec<usize>>,
}

impl ContactIndex {
  pub fn add(&mut self, ident: Ident) -> usize {
    let idx = self.items.len();
    if let Some(k) = &ident.mnr { self.by_mnr.entry(k.clone()).or_default().push(idx); }
    if let Some(k) = ident.name_key() { self.by_name.entry(k).or_default().push(idx); }
    if let Some(k) = &ident.email { self.by_email.entry(k.clone()).or_default().push(idx); }
    if let Some(k) = &ident.organisation { self.by_org.entry(k.clone()).or_default().push(idx); }
    self.items.push(ident);
    idx
  }

  pub fn len(&self) -> usize {
    self.items.len()
  }

  pub fn get(&self, idx: usize) -> &Ident {
    &self.items[idx]
  }

  /// Indices of contacts that could match `ident` (not yet verified), ascending.
  fn candidates(&self, ident: &Ident) -> Vec<usize> {
    let mut out: Vec<usize> = Vec::new();
    let mut push = |v: Option<&Vec<usize>>| {
      if let Some(v) = v { out.extend_from_slice(v); }
    };
    if let Some(k) = &ident.mnr { push(self.by_mnr.get(k)); }
    if let Some(k) = ident.name_key() { push(self.by_name.get(&k)); }
    if let Some(k) = &ident.email { push(self.by_email.get(k)); }
    if let Some(k) = &ident.organisation { push(self.by_org.get(k)); }
    out.sort_unstable();
    out.dedup();
    out
  }

  /// Best existing match: a Mitgliedsnummer match wins, otherwise the oldest.
  pub fn find(&self, ident: &Ident) -> Option<(usize, &'static str)> {
    let mut best: Option<(usize, &'static str)> = None;
    for idx in self.candidates(ident) {
      let other = &self.items[idx];
      if other.id == ident.id {
        continue;
      }
      if let Some(reason) = match_reason(ident, other) {
        if reason == "Mitgliedsnummer" {
          return Some((idx, reason));
        }
        if best.is_none() {
          best = Some((idx, reason));
        }
      }
    }
    best
  }

  /// Group all indexed contacts into sets of duplicates (size ≥ 2).
  /// Returns, per group, the member indices (ascending) and the match reasons.
  pub fn duplicate_groups(&self) -> Vec<(Vec<usize>, Vec<&'static str>)> {
    let n = self.items.len();
    let mut parent: Vec<usize> = (0..n).collect();
    fn root(parent: &mut [usize], mut i: usize) -> usize {
      while parent[i] != i {
        parent[i] = parent[parent[i]];
        i = parent[i];
      }
      i
    }

    // Member number of each group (by root). Two groups carrying different
    // member numbers are never joined, even through a third contact.
    let mut group_mnr: Vec<Option<String>> = self.items.iter().map(|it| it.mnr.clone()).collect();

    let mut reasons: Vec<(usize, usize, &'static str)> = Vec::new();
    for i in 0..n {
      let ident = &self.items[i];
      for j in self.candidates(ident) {
        if j >= i {
          continue;
        }
        if let Some(reason) = match_reason(ident, &self.items[j]) {
          let (ri, rj) = (root(&mut parent, i), root(&mut parent, j));
          if ri != rj {
            if let (Some(x), Some(y)) = (&group_mnr[ri], &group_mnr[rj]) {
              if x != y {
                continue;
              }
            }
            // Keep the smaller (older) index as root.
            let (lo, hi) = if ri < rj { (ri, rj) } else { (rj, ri) };
            parent[hi] = lo;
            if group_mnr[lo].is_none() {
              group_mnr[lo] = group_mnr[hi].take();
            }
          }
          reasons.push((i, j, reason));
        }
      }
    }

    let mut groups: HashMap<usize, Vec<usize>> = HashMap::new();
    for i in 0..n {
      let r = root(&mut parent, i);
      groups.entry(r).or_default().push(i);
    }
    let mut group_reasons: HashMap<usize, Vec<&'static str>> = HashMap::new();
    for (i, _, reason) in reasons {
      let r = root(&mut parent, i);
      let entry = group_reasons.entry(r).or_default();
      if !entry.contains(&reason) {
        entry.push(reason);
      }
    }

    let mut out: Vec<(Vec<usize>, Vec<&'static str>)> = groups
      .into_iter()
      .filter(|(_, members)| members.len() > 1)
      .map(|(r, members)| (members, group_reasons.remove(&r).unwrap_or_default()))
      .collect();
    out.sort_by_key(|(members, _)| members[0]);
    out
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  fn person(id: &str, mnr: Option<&str>, vn: &str, nn: &str, email: Option<&str>, plz: Option<&str>) -> Ident {
    let mut f: HashMap<String, Option<String>> = HashMap::new();
    f.insert("mitgliedsnummer".into(), mnr.map(String::from));
    f.insert("vorname".into(), Some(vn.into()));
    f.insert("nachname".into(), Some(nn.into()));
    f.insert("email".into(), email.map(String::from));
    f.insert("plz".into(), plz.map(String::from));
    Ident::from_import_fields(id.into(), "person", &f)
  }

  #[test]
  fn member_number_formats_match() {
    assert_eq!(norm_mitgliedsnummer("00123"), Some("123".into()));
    assert_eq!(norm_mitgliedsnummer("123.0"), Some("123".into()));
    assert_eq!(norm_mitgliedsnummer(" 123 "), Some("123".into()));
    assert_eq!(norm_mitgliedsnummer("A-7"), Some("a-7".into()));
  }

  #[test]
  fn reimport_without_member_number_matches() {
    let a = person("a", Some("12"), "Jürgen", "Müller", None, Some("10115"));
    let b = person("b", None, "Juergen", "Mueller", None, Some("10115"));
    assert_eq!(match_reason(&a, &b), Some("Name + Adresse"));
  }

  #[test]
  fn different_member_numbers_never_match() {
    let a = person("a", Some("12"), "Anna", "Schmidt", None, Some("10115"));
    let b = person("b", Some("13"), "Anna", "Schmidt", None, Some("10115"));
    assert_eq!(match_reason(&a, &b), None);
  }

  #[test]
  fn couple_sharing_email_does_not_match() {
    let a = person("a", None, "Anna", "Müller", Some("mueller@example.org"), Some("10115"));
    let b = person("b", None, "Hans", "Müller", Some("mueller@example.org"), Some("10115"));
    assert_eq!(match_reason(&a, &b), None);
  }

  #[test]
  fn same_name_different_city_does_not_match() {
    let a = person("a", None, "Anna", "Schmidt", None, Some("10115"));
    let b = person("b", None, "Anna", "Schmidt", None, Some("80331"));
    assert_eq!(match_reason(&a, &b), None);
  }

  #[test]
  fn groups_transitive_duplicates() {
    let mut idx = ContactIndex::default();
    idx.add(person("a", Some("1"), "Anna", "Schmidt", None, Some("10115")));
    idx.add(person("b", None, "Anna", "Schmidt", None, Some("10115")));
    idx.add(person("c", Some("1"), "Anna", "Schmidt", None, None));
    idx.add(person("d", None, "Hans", "Meier", None, Some("10115")));
    let groups = idx.duplicate_groups();
    assert_eq!(groups.len(), 1);
    assert_eq!(groups[0].0, vec![0, 1, 2]);
  }

  #[test]
  fn never_groups_different_member_numbers_transitively() {
    let mut idx = ContactIndex::default();
    idx.add(person("a", Some("1"), "Anna", "Schmidt", None, Some("10115")));
    idx.add(person("b", None, "Anna", "Schmidt", None, Some("10115")));
    idx.add(person("c", Some("2"), "Anna", "Schmidt", None, Some("10115")));
    let groups = idx.duplicate_groups();
    assert_eq!(groups.len(), 1);
    assert_eq!(groups[0].0, vec![0, 1]);
  }
}
