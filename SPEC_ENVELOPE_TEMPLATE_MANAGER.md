# Feature Spec: Envelope Template Manager & Batch Print

## Overview

Add an Envelope Template Manager to the Kunstverein member management app (Tauri v2 + React + TypeScript) that replaces the current Numbers → Pages → Mail Merge workflow. Users design envelope templates visually (drag-and-drop), map member data fields as placeholders, and batch-export to a multi-page PDF for printing.

**Current pain:** Export Numbers → Pages → Mail Merge setup → Column mapping → Print
**Target:** Select template → Select members → Export PDF → Print

---

## 1. Architecture

### Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Frontend | React + TypeScript | Template editor UI, drag-and-drop canvas |
| Canvas Rendering | HTML/CSS with mm-based units | WYSIWYG envelope preview at exact physical dimensions |
| Drag & Drop | `@dnd-kit/core` | Positioning elements on the envelope canvas |
| System Fonts | `font-kit` crate (Rust) | Query installed system fonts, serve font data to frontend |
| PDF Generation | `headless_chrome` or `html2pdf` crate (Rust) | Render HTML templates to PDF with exact dimensions |
| Template Storage | SQLite (existing DB) | Persist template definitions as JSON |
| Asset Storage | App data directory | Store uploaded logos/images (SVG, PNG) |

### Data Flow

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Template Editor │────▶│  Template JSON   │────▶│  SQLite Storage │
│  (React Canvas)  │     │  (schema below)  │     │                 │
└─────────────────┘     └──────────────────┘     └─────────────────┘
                                │
                                ▼
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Member Data     │────▶│  HTML Renderer   │────▶│  PDF Export      │
│  (from DB)       │     │  (per envelope)  │     │  (Rust backend)  │
└─────────────────┘     └──────────────────┘     └─────────────────┘
                                                         │
                                                         ▼
                                                  ┌─────────────────┐
                                                  │  Multi-page PDF │
                                                  │  (user prints)  │
                                                  └─────────────────┘
```

---

## 2. Envelope Formats

### Supported DIN Formats

All dimensions in mm. These are the standard formats used in Germany (DACH region).

```typescript
interface EnvelopeFormat {
  id: string;
  name: string;
  width: number;   // mm
  height: number;  // mm
  description: string;
  category: 'standard' | 'compact' | 'large';
}

const ENVELOPE_FORMATS: EnvelopeFormat[] = [
  // Standard business formats
  { id: 'din_lang',   name: 'DIN Lang (DL)',    width: 220, height: 110, description: 'Standard-Geschäftsbrief (A4 gedrittelt)', category: 'standard' },
  { id: 'din_c6c5',   name: 'DIN C6/C5 (DL+)', width: 229, height: 114, description: 'Geschäftsbrief, maschinenfreundlich', category: 'standard' },
  { id: 'din_c65',    name: 'DIN C6/5',         width: 229, height: 114, description: 'Alternativbezeichnung für DL+', category: 'standard' },

  // Smaller formats
  { id: 'din_c6',     name: 'DIN C6',           width: 162, height: 114, description: 'Einladungen, Grußkarten (A6)', category: 'compact' },
  { id: 'din_c7',     name: 'DIN C7',           width: 114, height: 81,  description: 'Visitenkarten', category: 'compact' },

  // Larger formats
  { id: 'din_c5',     name: 'DIN C5',           width: 229, height: 162, description: 'A5 / A4 gefaltet', category: 'large' },
  { id: 'din_c4',     name: 'DIN C4',           width: 324, height: 229, description: 'A4 ungefaltet (Versandtasche)', category: 'large' },
  { id: 'din_b6',     name: 'DIN B6',           width: 176, height: 125, description: 'Einladungen, Grußkarten', category: 'compact' },
  { id: 'din_b5',     name: 'DIN B5',           width: 250, height: 176, description: 'Größere Einladungen', category: 'large' },
];
```

---

## 3. Deutsche Post Zones (Automationsfähige Briefsendungen)

Every envelope has regulated zones that must be respected for machine processing by Deutsche Post. The template editor MUST visualize these zones as non-printable overlays.

### Zone Definitions

```typescript
interface PostalZone {
  id: string;
  name: string;
  description: string;
  // Position relative to envelope edges (mm)
  fromRight?: number;
  fromTop?: number;
  fromBottom?: number;
  fromLeft?: number;
  width: number;
  height: number;
  color: string;        // Overlay color in editor
  restrictionLevel: 'forbidden' | 'restricted' | 'free';
}

const POSTAL_ZONES: PostalZone[] = [
  {
    id: 'frankierzone',
    name: 'Frankierzone',
    description: 'Bereich für Briefmarken/Frankiervermerk. Keine Gestaltungselemente erlaubt.',
    fromRight: 0, fromTop: 0,
    width: 74, height: 40,
    color: 'rgba(255, 0, 0, 0.1)',
    restrictionLevel: 'restricted'  // Only Frankierwelle/Briefmarke allowed
  },
  {
    id: 'codierzone',
    name: 'Codierzone',
    description: 'Wird von Deutsche Post für Strichcode verwendet. MUSS komplett frei bleiben.',
    fromRight: 0, fromBottom: 0,
    width: 140, height: 15,
    color: 'rgba(255, 165, 0, 0.1)',
    restrictionLevel: 'forbidden'
  },
  {
    id: 'lesezone',
    name: 'Lesezone / Anschriftzone',
    description: 'Bereich für die Empfänger-Anschrift. Wird maschinell gescannt.',
    // Positioned between Frankierzone (top 40mm) and Codierzone (bottom 15mm),
    // with 15mm margin on each side
    fromRight: 15, fromTop: 40, fromBottom: 15,
    width: -1, // calculated: envelope_width - 15 - 15
    height: -1, // calculated: envelope_height - 40 - 15
    color: 'rgba(0, 0, 255, 0.05)',
    restrictionLevel: 'restricted'  // Only address text
  },
  {
    id: 'absenderzone',
    name: 'Absenderzone',
    description: 'Platz für Absender, Logo, Gestaltung. Frei gestaltbar.',
    fromLeft: 0, fromTop: 0,
    width: -1, // calculated: envelope_width - 74 (Frankierzone width)
    height: 40,
    color: 'rgba(0, 255, 0, 0.05)',
    restrictionLevel: 'free'
  }
];
```

### Frankierwelle Integration

The Frankierwelle is an optional decorative franking mark placed in the Frankierzone for bulk mail (DV-Freimachung with Matrixcode). The app should ship bundled Frankierwelle SVG assets.

```typescript
interface FrankierwelleVariant {
  id: string;
  name: string;
  product: string;
  national: boolean;
  svgPath: string;  // Bundled asset path
}

const FRANKIERWELLE_VARIANTS: FrankierwelleVariant[] = [
  { id: 'dialogpost_nat',   name: 'Dialogpost National',       product: 'DIALOGPOST', national: true,  svgPath: 'assets/frankierwelle/dialogpost_national.svg' },
  { id: 'dialogpost_int',   name: 'Dialogpost International',  product: 'DIALOGPOST', national: false, svgPath: 'assets/frankierwelle/dialogpost_international.svg' },
  { id: 'brief_int',        name: 'Brief International',       product: 'BRIEF',      national: false, svgPath: 'assets/frankierwelle/brief_international.svg' },
  { id: 'postwurf',         name: 'Postwurfspezial',           product: 'POSTWURF',   national: true,  svgPath: 'assets/frankierwelle/postwurfspezial.svg' },
];
// NOTE: Since 01.01.2026 Dialogpost (nat./int.) and Postwurfspezial need a franking method
// with a DataMatrix code. The Frankierwelle alone no longer franks these products and the
// shortened Frankiervermerk is discontinued. The Verein uses the Frankierservice: Deutsche
// Post prints the matrix code into the Frankierzone, so that zone must stay EMPTY. These
// variants are flagged `standalone: false`, are no longer offered in the toolbar, and raise
// a validation warning in existing templates. Postaktuell/Pressepost waves remain valid.
// Deutsche Post publishes new wave graphics valid from 01.01.2027 (see downloads page).
// Download official templates from: https://www.deutschepost.de/de/f/frankierwelle/downloads.html

// Placement rules:
// - Top-right corner of envelope (within Frankierzone 74x40mm)
// - Min 3mm from top and right edges, recommended 5-15mm
// - Must NOT be rotated or mirrored
// - Must be dark on light background (never light on dark)
// - Cannot be combined with physical stamps
```

**Important:** The official Frankierwelle graphics must be downloaded from Deutsche Post and bundled. They cannot be freely recreated — the official vector files must be used. Link: https://www.deutschepost.de/de/f/frankierwelle/downloads.html

---

## 4. Template Editor (Frontend)

### Canvas Component

The editor renders the envelope at a scaled size using mm-based CSS units. The canvas must be a WYSIWYG representation of the physical envelope.

```typescript
interface TemplateEditorProps {
  template: EnvelopeTemplate;
  format: EnvelopeFormat;
  onChange: (template: EnvelopeTemplate) => void;
  showPostalZones: boolean;  // Toggle zone overlay visibility
  previewMember?: Member;    // Live preview with real data
}

// Canvas scaling: use CSS transform to fit the envelope in the viewport
// Internal coordinates: always in mm (matching physical dimensions)
// Render at 1mm = 1px internally, then scale with CSS transform
```

### Draggable Elements

```typescript
type TemplateElementType = 'text' | 'placeholder' | 'image' | 'frankierwelle' | 'line' | 'return_address';

interface TemplateElement {
  id: string;
  type: TemplateElementType;
  x: number;           // mm from left
  y: number;           // mm from top
  width: number;       // mm
  height: number;      // mm (auto for text)
  rotation: number;    // degrees (0 for most elements)
  locked: boolean;     // Prevent accidental moves
  zIndex: number;

  // Type-specific properties
  textContent?: string;          // For 'text' type
  placeholderField?: string;     // For 'placeholder' type, e.g. '{{vorname}}'
  fontFamily?: string;
  fontSize?: number;             // pt
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  color?: string;                // hex
  textAlign?: 'left' | 'center' | 'right';
  lineHeight?: number;

  imageSrc?: string;             // For 'image' type - relative path in app data
  imageFormat?: 'svg' | 'png' | 'jpg';
  objectFit?: 'contain' | 'cover' | 'fill';

  frankierwelleVariant?: string; // For 'frankierwelle' type

  lineDirection?: 'horizontal' | 'vertical'; // For 'line' type
  lineColor?: string;
  lineWidth?: number;            // pt
}
```

### Available Placeholder Fields

These map to the member database columns:

```typescript
const PLACEHOLDER_FIELDS = [
  // Name
  { field: '{{anrede}}',      label: 'Anrede',           example: 'Herr' },
  { field: '{{titel}}',       label: 'Titel',            example: 'Dr.' },
  { field: '{{vorname}}',     label: 'Vorname',          example: 'Max' },
  { field: '{{nachname}}',    label: 'Nachname',         example: 'Mustermann' },
  { field: '{{name_komplett}}', label: 'Voller Name',    example: 'Herr Dr. Max Mustermann' },

  // Address
  { field: '{{strasse}}',     label: 'Straße + Nr.',     example: 'Musterstraße 42' },
  { field: '{{adresszusatz}}', label: 'Adresszusatz',    example: 'c/o Firma XY' },
  { field: '{{plz}}',         label: 'PLZ',              example: '76131' },
  { field: '{{ort}}',         label: 'Ort',              example: 'Karlsruhe' },
  { field: '{{plz_ort}}',     label: 'PLZ + Ort',        example: '76131 Karlsruhe' },
  { field: '{{land}}',        label: 'Land',             example: 'Deutschland' },

  // Membership
  { field: '{{mitgliedsnummer}}', label: 'Mitgliedsnummer', example: 'KV-2024-042' },
  { field: '{{mitglied_seit}}',   label: 'Mitglied seit',   example: '01.01.2020' },

  // Dynamic
  { field: '{{datum_heute}}',     label: 'Heutiges Datum',  example: '13.02.2026' },
  { field: '{{vereinsname}}',     label: 'Vereinsname',     example: 'Kunstverein Wilhelmshöhe' },
] as const;
```

### Editor Toolbar

The editor should provide:

1. **Format Selector** — Dropdown to choose envelope format (DIN Lang, C6, C5, C4, etc.)
2. **Add Elements** — Buttons/drag sources for: Text Block, Placeholder Field, Image/Logo, Frankierwelle, Horizontal Line, Return Address Block
3. **Font Picker** — Dropdown populated from system fonts (via `font-kit` Tauri command)
4. **Font Size** — Number input (pt)
5. **Font Style** — Bold, Italic, Color
6. **Alignment** — Left, Center, Right
7. **Zoom** — Slider to zoom the canvas (25% – 200%)
8. **Toggle Postal Zones** — Show/hide the Deutsche Post zone overlay
9. **Preview Mode** — Toggle between editor and print preview with sample/real member data
10. **Snap to Grid** — Optional 1mm grid snapping

---

## 5. System Font Access (Rust Backend)

Use `font-kit` to enumerate installed system fonts and serve font data to the frontend.

### Tauri Commands

```rust
// Cargo.toml
// [dependencies]
// font-kit = "0.14"

use font_kit::source::SystemSource;

#[tauri::command]
async fn list_system_fonts() -> Result<Vec<FontInfo>, String> {
    let source = SystemSource::new();
    let families = source.all_families().map_err(|e| e.to_string())?;

    let mut fonts: Vec<FontInfo> = families
        .into_iter()
        .map(|name| FontInfo {
            family: name,
            // Could expand to include weight/style variants
        })
        .collect();

    fonts.sort_by(|a, b| a.family.to_lowercase().cmp(&b.family.to_lowercase()));
    fonts.dedup_by(|a, b| a.family == b.family);

    Ok(fonts)
}

#[derive(serde::Serialize)]
struct FontInfo {
    family: String,
}

// Optional: Load font binary data for canvas/PDF embedding
#[tauri::command]
async fn get_font_data(family: String) -> Result<Vec<u8>, String> {
    let source = SystemSource::new();
    let font = source
        .select_family_by_name(&family)
        .map_err(|e| e.to_string())?;
    let handle = font.fonts().first().ok_or("No font found")?;
    let font = handle.load().map_err(|e| e.to_string())?;
    // Return the raw font bytes for @font-face injection or PDF embedding
    Ok(font.copy_font_data().ok_or("Could not copy font data")?.to_vec())
}
```

### Frontend Font Loading

```typescript
// On editor mount, fetch all system fonts
const fonts = await invoke<FontInfo[]>('list_system_fonts');

// For the canvas preview, system fonts are generally available to the webview.
// For PDF generation (Rust-side), the font data needs to be embedded.
// The get_font_data command provides raw TTF/OTF bytes for embedding.
```

---

## 6. Template Storage (SQLite)

### Schema

```sql
CREATE TABLE envelope_templates (
  id TEXT PRIMARY KEY,              -- UUID
  name TEXT NOT NULL,
  description TEXT,
  format_id TEXT NOT NULL,           -- References ENVELOPE_FORMATS
  template_json TEXT NOT NULL,       -- JSON: array of TemplateElement
  thumbnail_png BLOB,               -- Auto-generated preview thumbnail
  is_default BOOLEAN DEFAULT FALSE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE template_assets (
  id TEXT PRIMARY KEY,              -- UUID
  template_id TEXT NOT NULL REFERENCES envelope_templates(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,           -- 'image/svg+xml', 'image/png', 'image/jpeg'
  data BLOB NOT NULL,               -- Binary image data
  created_at TEXT NOT NULL
);
```

### Template JSON Schema

```typescript
interface EnvelopeTemplate {
  id: string;
  name: string;
  description?: string;
  formatId: string;                  // Key into ENVELOPE_FORMATS
  elements: TemplateElement[];       // All draggable elements
  backgroundColor?: string;          // Default: '#FFFFFF'
  showFrankierwelle: boolean;
  frankierwelleVariant?: string;     // Key into FRANKIERWELLE_VARIANTS
  metadata: {
    version: number;                 // Schema version for migrations
    createdAt: string;
    updatedAt: string;
  };
}
```

---

## 7. PDF Export / Batch Rendering (Rust Backend)

### Strategy: HTML → PDF via Headless Chrome

Generate one HTML page per member, each page sized exactly to the envelope dimensions. Use the `headless_chrome` crate to render to a multi-page PDF.

### Tauri Command

```rust
#[tauri::command]
async fn export_envelopes_pdf(
    template_id: String,
    member_ids: Vec<String>,
    output_path: String,
) -> Result<String, String> {
    // 1. Load template from SQLite
    // 2. Load member data for given IDs
    // 3. For each member:
    //    a. Clone template HTML
    //    b. Replace all {{placeholder}} with member data
    //    c. Append as a page to the HTML document
    // 4. Render combined HTML → PDF with headless_chrome
    //    - Set paper size to envelope dimensions
    //    - Set margins to 0
    //    - Enable printBackground for colors/images
    // 5. Save PDF to output_path
    // 6. Return output_path
    Ok(output_path)
}
```

### HTML Template for PDF Rendering

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    @page {
      size: {{width_mm}}mm {{height_mm}}mm;
      margin: 0;
    }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { margin: 0; }
    .envelope-page {
      width: {{width_mm}}mm;
      height: {{height_mm}}mm;
      position: relative;
      overflow: hidden;
      page-break-after: always;
      /* Background must be white or light pastel for Deutsche Post */
    }
    .envelope-page:last-child {
      page-break-after: auto;
    }
    .element {
      position: absolute;
      /* x, y, width, height set via inline styles in mm */
    }

    /* Embedded system fonts via @font-face */
    {{font_face_declarations}}
  </style>
</head>
<body>
  <!-- One .envelope-page per member -->
  {{pages}}
</body>
</html>
```

### Headless Chrome PDF Settings

```rust
use headless_chrome::{Browser, LaunchOptions};
use headless_chrome::protocol::cdp::Page::PrintToPDF;

let browser = Browser::new(LaunchOptions {
    headless: true,
    ..Default::default()
})?;

let tab = browser.new_tab()?;
tab.navigate_to(&format!("file://{}", html_path))?;
tab.wait_until_navigated()?;

let pdf_data = tab.print_to_pdf(Some(PrintToPDF {
    landscape: Some(is_landscape),
    display_header_footer: Some(false),
    print_background: Some(true),
    scale: Some(1.0),
    paper_width: Some(width_mm / 25.4),   // Convert mm to inches
    paper_height: Some(height_mm / 25.4),
    margin_top: Some(0.0),
    margin_bottom: Some(0.0),
    margin_left: Some(0.0),
    margin_right: Some(0.0),
    page_ranges: None,
    prefer_css_page_size: Some(true),
    ..Default::default()
}))?;

std::fs::write(&output_path, &pdf_data)?;
```

### Alternative: `printpdf` crate (no Chrome dependency)

If avoiding Chromium dependency is preferred, use `printpdf` crate for pure-Rust PDF generation. This requires manually calculating text positions and rendering, but has zero external dependencies. Trade-off: more work for complex layouts, but much smaller binary.

---

## 8. UI Flow

### Template Management Page

```
┌──────────────────────────────────────────────────────────────┐
│  Briefumschlag-Vorlagen                          [+ Neu]     │
├──────────────────────────────────────────────────────────────┤
│  ┌──────────┐  ┌──────────┐  ┌──────────┐                   │
│  │ Thumbnail │  │ Thumbnail │  │ Thumbnail │                 │
│  │           │  │           │  │           │                  │
│  │ Standard  │  │ Einladung │  │ Rundbrief │                 │
│  │ DIN Lang  │  │ DIN C6    │  │ DIN C5    │                 │
│  │ ⭐ Default│  │           │  │           │                 │
│  │ [✎] [🗑] │  │ [✎] [🗑] │  │ [✎] [🗑] │                 │
│  └──────────┘  └──────────┘  └──────────┘                   │
└──────────────────────────────────────────────────────────────┘
```

### Template Editor

```
┌────────────────────────────────────────────────────────────────────┐
│  ◄ Zurück  │  Vorlage: Standard-Rundbrief  │  [Speichern] [PDF]   │
├──────────┬─────────────────────────────────────────┬───────────────┤
│ ELEMENTE │                                         │ EIGENSCHAFTEN │
│          │   ┌─────────────────────────────────┐   │               │
│ [T] Text │   │  Absenderzone    │ Frankierzone │   │ Font: Arial   │
│ [P] Feld │   │  ┌────────────┐  │  ┌─────────┐│   │ Size: 10pt    │
│ [I] Bild │   │  │ Vereinslogo│  │  │Frankier- ││   │ Bold: ☐       │
│ [F] Frank│   │  │            │  │  │ welle    ││   │ Color: #000   │
│ [L] Linie│   │  └────────────┘  │  └─────────┘│   │ Align: Left   │
│ [A] Abs. │   │──────────────────┴──────────────│   │               │
│          │   │                                  │   │ Position:     │
│ ──────── │   │   {{anrede}} {{titel}}           │   │  X: 20mm      │
│ FELDER   │   │   {{vorname}} {{nachname}}       │   │  Y: 55mm      │
│          │   │   {{strasse}}                    │   │  W: 80mm      │
│ Anrede   │   │   {{plz}} {{ort}}               │   │  H: auto      │
│ Vorname  │   │                                  │   │               │
│ Nachname │   │                                  │   │ ☐ Gesperrt    │
│ Straße   │   │──────────────────────────────────│   │               │
│ PLZ      │   │  Codierzone (frei lassen!)       │   │ [Zone-Overlay]│
│ Ort      │   └──────────────────────────────────┘   │ ☑ Anzeigen    │
│ ...      │          [Zoom: 100%] [Vorschau]         │               │
└──────────┴─────────────────────────────────────────┴───────────────┘
```

### Batch Print Dialog

```
┌──────────────────────────────────────────────────┐
│  Briefumschläge drucken                          │
├──────────────────────────────────────────────────┤
│                                                  │
│  Vorlage:  [Standard-Rundbrief     ▾]            │
│  Format:   DIN Lang (220 × 110 mm)              │
│                                                  │
│  Mitglieder:                                     │
│  ○ Alle aktiven Mitglieder (127)                 │
│  ○ Aktuelle Auswahl (15)                         │
│  ○ Filter: [________________]                    │
│                                                  │
│  Vorschau:  Seite 1 von 127  [◄] [►]            │
│  ┌────────────────────────────────┐              │
│  │  Mini-Preview des Umschlags   │              │
│  │  mit echten Daten             │              │
│  └────────────────────────────────┘              │
│                                                  │
│  [Abbrechen]              [PDF exportieren]      │
└──────────────────────────────────────────────────┘
```

---

## 9. Deutsche Post Compliance Checklist

The editor should validate and warn users about these rules:

- [ ] **Frankierzone** (74 × 40mm, top-right): No custom elements except Frankierwelle/stamps
- [ ] **Codierzone** (140 × 15mm, bottom-right): Must remain completely empty
- [ ] **Lesezone** margins: 15mm from left and right edges, address max 100mm wide
- [ ] **Address position**: Not more than 140mm from right edge (for envelopes without window)
- [ ] **Background color**: White or light pastel only (for machine readability)
- [ ] **Paper weight**: Note in UI that minimum 70 g/m² is required
- [ ] **Envelope aspect ratio**: Min 1:1.414 for standard rates (flag non-standard)
- [ ] **Address font**: Machine-readable fonts recommended (Helvetica, Frutiger, Arial)
- [ ] **Frankierwelle rules** (if used):
  - [ ] Not rotated or mirrored
  - [ ] Dark on light background only
  - [ ] Not combined with physical stamps
  - [ ] Min 3mm from top/right edge

### Zone Validation

```typescript
function validateTemplate(template: EnvelopeTemplate): ValidationResult[] {
  const warnings: ValidationResult[] = [];
  const format = ENVELOPE_FORMATS.find(f => f.id === template.formatId);

  for (const element of template.elements) {
    // Check if element overlaps Codierzone (FORBIDDEN)
    if (overlapsZone(element, 'codierzone', format)) {
      warnings.push({
        severity: 'error',
        elementId: element.id,
        message: 'Element überlappt die Codierzone. Diese muss komplett frei bleiben.',
      });
    }
    // Check Frankierzone (RESTRICTED)
    if (overlapsZone(element, 'frankierzone', format) && element.type !== 'frankierwelle') {
      warnings.push({
        severity: 'warning',
        elementId: element.id,
        message: 'Element liegt in der Frankierzone. Nur Frankierwelle/Briefmarken erlaubt.',
      });
    }
  }
  return warnings;
}
```

---

## 10. Default Templates

Ship with 2-3 pre-built templates:

### "Standard Vereinsbrief" (DIN Lang)
- Return address (small, top-left): `{{vereinsname}} · {{vereinsstrasse}} · {{vereinsplz}} {{vereinsort}}`
- Frankierwelle Dialogpost (top-right, if applicable)
- Address block (centered in Lesezone): Anrede, Name, Straße, PLZ Ort

### "Einladungskarte" (DIN C6)
- Vereinslogo (top-left)
- Clean address block
- No Frankierwelle (use stamps)

### "Versandtasche" (DIN C4)
- Large format for A4 documents
- Address block positioned for window or direct print

---

## 11. Implementation Phases

### Phase 1: Foundation
- [x] Envelope format definitions with all DIN sizes
- [x] Template data model + SQLite schema + CRUD
- [x] Basic canvas rendering (HTML/CSS with mm units)
- [x] Postal zone overlay visualization
- [x] Text element placement (static, no drag yet)

### Phase 2: Editor
- [x] Drag-and-drop (native pointer events instead of `@dnd-kit/core`)
- [x] System font enumeration via `font-kit`
- [x] Font picker, size, style, color controls
- [x] Image/Logo upload (SVG + PNG) and placement
- [x] Placeholder field insertion (drag from sidebar)
- [x] Element resize handles
- [x] Snap-to-grid (1mm)
- [x] Undo/Redo

### Phase 3: Deutsche Post Integration
- [x] Frankierwelle assets bundled (JPG/PDF from official Deutsche Post downloads)
- [x] Frankierwelle element type with variant selector
- [x] Zone validation with warnings/errors
- [ ] Compliance checklist in export dialog

### Phase 4: PDF Export & Batch Print
- [ ] HTML template renderer (replace placeholders with member data)
- [ ] `headless_chrome` or `html2pdf` PDF generation in Rust
- [ ] Multi-page PDF combining all members
- [ ] Font embedding in PDF (from `font-kit` data)
- [ ] Batch print dialog with member selection + filter
- [ ] Single-member preview with page navigation
- [ ] Progress indicator for large batches
- [ ] File save dialog → open system PDF viewer

### Phase 5: Polish
- [ ] Template thumbnail generation
- [ ] Default template set
- [ ] Template import/export (JSON)
- [ ] Duplicate template
- [ ] Print preview mode in editor with real member data
- [ ] Keyboard shortcuts (Delete, Ctrl+Z, arrow keys for nudge)

---

## 12. Dependencies Summary

### Rust (Cargo.toml)
```toml
font-kit = "0.14"          # System font enumeration
headless_chrome = "1.0"    # HTML → PDF rendering (OR html2pdf alternative)
serde = { version = "1", features = ["derive"] }
serde_json = "1"
uuid = { version = "1", features = ["v4"] }
base64 = "0.22"            # For font data transfer
```

### Frontend (package.json)
```json
{
  "@dnd-kit/core": "^6.0",
  "@dnd-kit/sortable": "^8.0",
  "@dnd-kit/utilities": "^3.0"
}
```

### Bundled Assets
- Official Deutsche Post Frankierwelle SVGs (download from deutschepost.de)
- Default template definitions (JSON)

---

## 13. Open Questions / Decisions Needed

1. **Chrome dependency:** `headless_chrome` requires Chromium installed or bundled. Consider:
   - Bundle Chromium (~150MB binary size increase)
   - Use system Chrome/Chromium if available
   - Fall back to `printpdf` for simpler pure-Rust approach (less layout fidelity)
   - Use `wkhtmltopdf` binary (smaller than Chromium, must be bundled)

2. **Font embedding:** System fonts must be embedded in PDF. Strategy:
   - Embed only used fonts (query from template)
   - Subset fonts to reduce PDF size
   - Or rely on headless Chrome's built-in font embedding

3. **Fenster-Umschläge:** Should the editor support window envelope positioning?
   - Standard window: 90 × 45mm (reducible to 85 × 30mm)
   - Position varies by envelope type
   - Would need additional zone definition

4. **Multi-language:** Template UI in German only, or also English?

5. **Rückseitenbedruckung:** Should envelope back printing be supported?
   - Klappe: 200 × 11mm area
   - Often used for logos/branding
