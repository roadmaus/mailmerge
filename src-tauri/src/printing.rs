//! Direct printing of envelopes and letters through the system print service (CUPS, macOS).
//!
//! Opening the PDF in a viewer leaves paper size and scaling to the print dialog, which
//! defaults to A4. Sending the job ourselves lets us request the exact paper size, the
//! tray, and (for letters) one sheet per recipient.

use serde::Serialize;
use std::process::Command;
use tauri::Manager;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrinterInfo {
  name: String,
  is_default: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrinterOptions {
  /// Paper trays the printer offers (values of the `InputSlot` option), may be empty.
  input_slots: Vec<String>,
  default_input_slot: Option<String>,
}

/// Envelope sizes in feed orientation (short edge × long edge, mm) and the names
/// printer drivers use for them.
const MEDIA_PRESETS: &[(u32, u32, &[&str])] = &[
  (110, 220, &["EnvDL"]),
  (114, 162, &["EnvC6"]),
  (114, 229, &["EnvC65"]),
  (81, 114, &["EnvC7"]),
  (162, 229, &["EnvC5"]),
  (229, 324, &["EnvC4"]),
  (125, 176, &["EnvISOB6", "ISOB6"]),
  (176, 250, &["EnvISOB5", "ISOB5"]),
];

fn run(program: &str, args: &[&str]) -> Result<String, String> {
  let output = Command::new(program)
    .args(args)
    .env("LC_ALL", "C")
    .output()
    .map_err(|e| format!("{program} konnte nicht gestartet werden: {e}"))?;
  if !output.status.success() {
    let stderr = String::from_utf8_lossy(&output.stderr);
    return Err(stderr.trim().to_string());
  }
  Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

fn printer_names() -> Result<Vec<String>, String> {
  let out = run("lpstat", &["-e"]).map_err(|e| format!("Drucker konnten nicht ermittelt werden: {e}"))?;
  Ok(out.lines().map(str::trim).filter(|l| !l.is_empty()).map(String::from).collect())
}

/// Parse `lpoptions -l` output: `Key/Label: value *default value`.
/// Returns (key, values, default) per line.
fn parse_lpoptions(out: &str) -> Vec<(String, Vec<String>, Option<String>)> {
  out
    .lines()
    .filter_map(|line| {
      let (head, values) = line.split_once(':')?;
      let key = head.split('/').next()?.trim().to_string();
      let mut default = None;
      let values = values
        .split_whitespace()
        .map(|v| match v.strip_prefix('*') {
          Some(d) => {
            default = Some(d.to_string());
            d.to_string()
          }
          None => v.to_string(),
        })
        .collect();
      Some((key, values, default))
    })
    .collect()
}

fn printer_ppd_options(printer: &str) -> Result<Vec<(String, Vec<String>, Option<String>)>, String> {
  let out = run("lpoptions", &["-p", printer, "-l"])
    .map_err(|e| format!("Druckeroptionen konnten nicht gelesen werden: {e}"))?;
  Ok(parse_lpoptions(&out))
}

/// Pick the driver's name for an envelope of the given size, or a custom size.
fn pick_media(page_sizes: &[String], short_mm: u32, long_mm: u32) -> Result<String, String> {
  let preset = MEDIA_PRESETS
    .iter()
    .find(|(s, l, _)| *s == short_mm && *l == long_mm)
    .and_then(|(_, _, names)| names.iter().find(|n| page_sizes.iter().any(|p| p == *n)));
  if let Some(name) = preset {
    return Ok((*name).to_string());
  }
  if page_sizes.iter().any(|p| p.starts_with("Custom.")) {
    return Ok(format!("Custom.{short_mm}x{long_mm}mm"));
  }
  Err(format!(
    "Der Drucker unterstützt das Format {short_mm} × {long_mm} mm nicht."
  ))
}

#[tauri::command]
pub async fn list_printers() -> Result<Vec<PrinterInfo>, String> {
  let names = printer_names()?;
  // "system default destination: NAME" — absent when no default is set.
  let default = run("lpstat", &["-d"])
    .ok()
    .and_then(|out| out.split_once(": ").map(|(_, name)| name.trim().to_string()));
  Ok(
    names
      .into_iter()
      .map(|name| PrinterInfo { is_default: default.as_deref() == Some(name.as_str()), name })
      .collect(),
  )
}

#[tauri::command]
pub async fn get_printer_options(printer: String) -> Result<PrinterOptions, String> {
  if !printer_names()?.contains(&printer) {
    return Err(format!("Unbekannter Drucker: {printer}"));
  }
  let options = printer_ppd_options(&printer)?;
  let slot = options.into_iter().find(|(key, _, _)| key == "InputSlot");
  Ok(match slot {
    Some((_, values, default)) => PrinterOptions { input_slots: values, default_input_slot: default },
    None => PrinterOptions { input_slots: vec![], default_input_slot: None },
  })
}

/// Resolve a PDF the frontend wrote into the app data directory.
fn app_data_pdf(app: &tauri::AppHandle, file_name: &str) -> Result<std::path::PathBuf, String> {
  if file_name.contains(['/', '\\']) || file_name.contains("..") || !file_name.ends_with(".pdf") {
    return Err("Ungültiger Dateiname.".to_string());
  }
  let path = app
    .path()
    .app_data_dir()
    .map_err(|e| format!("App-Datenverzeichnis nicht verfügbar: {e}"))?
    .join(file_name);
  if !path.is_file() {
    return Err("PDF-Datei nicht gefunden.".to_string());
  }
  Ok(path)
}

type PpdOptions = Vec<(String, Vec<String>, Option<String>)>;

fn option_values<'a>(options: &'a PpdOptions, key: &str) -> &'a [String] {
  options.iter().find(|(k, _, _)| k == key).map(|(_, v, _)| v.as_slice()).unwrap_or(&[])
}

/// Send `path` to `printer` with the given `-o` options, optionally from a specific tray.
fn send_job(
  printer: &str,
  options: &PpdOptions,
  mut job_options: Vec<String>,
  input_slot: Option<String>,
  path: &std::path::Path,
) -> Result<(), String> {
  if let Some(slot) = input_slot.filter(|s| !s.is_empty()) {
    if !option_values(options, "InputSlot").contains(&slot) {
      return Err(format!("Unbekanntes Papierfach: {slot}"));
    }
    job_options.push(format!("InputSlot={slot}"));
  }
  let mut args: Vec<String> = vec!["-d".into(), printer.to_string()];
  for option in job_options {
    args.push("-o".into());
    args.push(option);
  }
  args.push("--".into());
  args.push(path.to_string_lossy().into_owned());

  let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
  run("lp", &arg_refs).map_err(|e| format!("Druckauftrag fehlgeschlagen: {e}"))?;
  Ok(())
}

/// Print a PDF from the app data directory on envelopes of the given size.
/// The PDF pages must already be in feed orientation (`short_mm` wide, `long_mm` high).
/// Returns the driver's media name that was requested.
#[tauri::command]
pub async fn print_envelope_pdf(
  app: tauri::AppHandle,
  file_name: String,
  printer: String,
  short_mm: u32,
  long_mm: u32,
  input_slot: Option<String>,
) -> Result<String, String> {
  let path = app_data_pdf(&app, &file_name)?;
  if !printer_names()?.contains(&printer) {
    return Err(format!("Unbekannter Drucker: {printer}"));
  }

  let options = printer_ppd_options(&printer)?;
  let media = pick_media(option_values(&options, "PageSize"), short_mm, long_mm)?;
  let mut job_options = vec![
    format!("media={media}"),
    // Never scale: the PDF page is exactly the envelope.
    "print-scaling=none".to_string(),
  ];
  if option_values(&options, "MediaType").iter().any(|v| v == "envelope") {
    job_options.push("MediaType=envelope".to_string());
  }
  send_job(&printer, &options, job_options, input_slot, &path)?;
  Ok(media)
}

/// Print a PDF of A4 letters from the app data directory, unscaled and single-sided.
#[tauri::command]
pub async fn print_letter_pdf(
  app: tauri::AppHandle,
  file_name: String,
  printer: String,
  input_slot: Option<String>,
) -> Result<(), String> {
  let path = app_data_pdf(&app, &file_name)?;
  if !printer_names()?.contains(&printer) {
    return Err(format!("Unbekannter Drucker: {printer}"));
  }

  let options = printer_ppd_options(&printer)?;
  let job_options = vec![
    "media=A4".to_string(),
    "print-scaling=none".to_string(),
    // The PDF holds one letter after the other. On a printer that defaults to duplex,
    // one recipient's letter would otherwise end up on the back of another's.
    "sides=one-sided".to_string(),
  ];
  send_job(&printer, &options, job_options, input_slot, &path)
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn parses_lpoptions_lines() {
    let parsed = parse_lpoptions(
      "PageSize/Media Size: *A4 A5 EnvDL Custom.WIDTHxHEIGHT\nInputSlot/Media Source: auto manual tray-1\n",
    );
    assert_eq!(parsed[0].0, "PageSize");
    assert_eq!(parsed[0].1, vec!["A4", "A5", "EnvDL", "Custom.WIDTHxHEIGHT"]);
    assert_eq!(parsed[0].2.as_deref(), Some("A4"));
    assert_eq!(parsed[1].0, "InputSlot");
    assert_eq!(parsed[1].2, None);
  }

  #[test]
  fn picks_preset_then_custom() {
    let sizes: Vec<String> = ["A4", "EnvDL", "Custom.WIDTHxHEIGHT"].iter().map(|s| s.to_string()).collect();
    assert_eq!(pick_media(&sizes, 110, 220).unwrap(), "EnvDL");
    assert_eq!(pick_media(&sizes, 114, 162).unwrap(), "Custom.114x162mm");
    let no_custom = vec!["A4".to_string()];
    assert!(pick_media(&no_custom, 114, 162).is_err());
  }
}
