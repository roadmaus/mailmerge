# Auto-Updates

The app ships with the Tauri updater. On startup it silently checks the GitHub
Releases endpoint and, if a newer signed release exists, prompts the user to
install it. Users can also trigger a check manually under **Einstellungen →
Darstellung → Aktualisierungen**.

## Why user data is safe

The SQLite database (`adressmanager.sqlite`) and SMTP/IMAP credentials live
**outside** the app bundle — in the OS app-data directory and the macOS
Keychain respectively. The updater replaces only the `.app`, never that data.

On the first launch of any new version, the backend (`src-tauri/src/lib.rs`):

1. Detects the app version changed (tracked in the `app_meta` table).
2. Copies the database to `adressmanager.backup-<oldversion>.sqlite` (keeps the
   2 most recent backups).
3. Runs schema migrations inside a single transaction (all-or-nothing).

So even a failed migration leaves a recoverable pre-upgrade copy on disk.

## Signing keys

The updater verifies every release against a public key embedded in
`tauri.conf.json` (`plugins.updater.pubkey`). The matching **private key** was
generated locally:

- Private: `~/.tauri/mailmerge.key` — **keep secret, back it up.**
- Public: `~/.tauri/mailmerge.key.pub`

⚠️ If the private key is lost, you can never publish updates to already-installed
apps again. Store it in a password manager.

## Required GitHub secrets

Set these in the repo (Settings → Secrets and variables → Actions):

| Secret | Value |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | Contents of `~/.tauri/mailmerge.key` |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | The password chosen when the key was generated (the key is password-protected) |
| `APPLE_CERTIFICATE` | Base64 of the Developer ID Application `.p12` |
| `APPLE_CERTIFICATE_PASSWORD` | Password for that `.p12` |
| `APPLE_SIGNING_IDENTITY` | e.g. `Developer ID Application: Name (TEAMID)` |
| `APPLE_ID` | Apple ID email |
| `APPLE_PASSWORD` | App-specific password for notarization |
| `APPLE_TEAM_ID` | Apple Developer Team ID |

The Apple secrets are required so macOS Gatekeeper accepts the relaunched,
auto-updated app. Without notarization, auto-update on macOS will fail.

## Cutting a release

1. Bump `version` in `src-tauri/tauri.conf.json` (e.g. `0.1.0` → `0.2.0`).
2. Commit, then tag and push:
   ```sh
   git tag v0.2.0 && git push origin v0.2.0
   ```
3. The `Release` workflow builds, signs, notarizes, generates `latest.json`,
   and creates a **draft** release.
4. Review and **publish** the draft. Publishing is what makes the update go
   live — the updater endpoint only resolves to the latest *published* release.

> Recommendation: ship the first release that merely contains the
> backup-on-migrate logic *before* relying on auto-update, so the very first
> auto-updated launch is already protected by a database backup.
