# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Local-first desktop address manager (Tauri + React) for a Kunstverein. German-language UI throughout. See `SPEC.md` for full product specification.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui (New York style), React Router, Sonner
- **Backend**: Tauri 2 (Rust), SQLite via rusqlite (bundled), serde for serialization
- **Path alias**: `@/*` maps to `src/*`

## Commands

```bash
npm run dev          # Vite dev server on :5173
npm run build        # TypeScript check + Vite production build
npm run lint         # ESLint
npm run tauri dev    # Full Tauri desktop app (Rust backend + Vite frontend)
npm run tauri build  # Package desktop app
```

No test framework is configured.

## Architecture

**Frontend** (`src/`) is a thin client — all business logic lives in Rust.

- `src/lib/api.ts` — Tauri `invoke()` wrappers and TypeScript types (must match Rust serde structs in `src-tauri/src/lib.rs`)
- `src/lib/i18n_de.ts` — All German UI strings/constants
- `src/lib/settings.ts` — App settings via localStorage
- `src/lib/format.ts` — Name/address formatting utilities
- `src/pages/` — Page components (kontakte, listen, import, export, settings)
- `src/components/ui/` — shadcn/ui primitives

**Backend** (`src-tauri/src/lib.rs`) — Single ~2100-line file containing:
- SQLite schema init, all Tauri command handlers (16 commands)
- CSV dialect detection, column inference, duplicate detection
- Data models: Contact (person | institution), Lists, ListMemberships, ContactIdentities

**Data flow**: React component → `api.ts` invoke wrapper → Tauri command (Rust) → SQLite

## Conventions

- German field names: `anrede`, `titel_norm`, `vorname`, `nachname`, `strasse_hausnr`, `plz`, `ort`, `institutionsname`
- Contact types: `'person'` | `'institution'`
- Deduplication tiers: email_exact > person_addr_hash > name_city_hash
- UUIDs for all entity IDs
- Toast notifications via Sonner for user feedback
- Dark/light mode via `theme_mode` in localStorage
