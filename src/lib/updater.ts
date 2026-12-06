import { check, type Update } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'
import { toast } from 'sonner'

/** Check the configured endpoint for a newer release. Returns null when up to date. */
export async function checkForUpdate(): Promise<Update | null> {
  return await check()
}

/**
 * Download and install an update, driving user feedback via toasts, then
 * relaunch into the new version. The SQLite database lives outside the app
 * bundle and is never touched by the installer; schema migrations run on the
 * next launch and back up the database beforehand.
 */
export async function installUpdate(update: Update): Promise<void> {
  const toastId = toast.loading(`Update ${update.version} wird heruntergeladen…`)
  try {
    let downloaded = 0
    let total = 0
    await update.downloadAndInstall((event) => {
      switch (event.event) {
        case 'Started':
          total = event.data.contentLength ?? 0
          break
        case 'Progress': {
          downloaded += event.data.chunkLength
          const pct = total > 0 ? Math.round((downloaded / total) * 100) : 0
          toast.loading(`Update ${update.version} wird heruntergeladen… ${pct}%`, { id: toastId })
          break
        }
        case 'Finished':
          toast.loading('Update wird installiert…', { id: toastId })
          break
      }
    })
    toast.success('Update installiert. Die Anwendung wird neu gestartet…', { id: toastId })
    await relaunch()
  } catch (err) {
    toast.error(`Update fehlgeschlagen: ${err}`, { id: toastId })
    throw err
  }
}

/**
 * Silent startup check: if an update exists, prompt the user with a persistent
 * toast offering to install now or later. Never interrupts work automatically.
 */
export async function checkForUpdateOnStartup(): Promise<void> {
  let update: Update | null = null
  try {
    update = await checkForUpdate()
  } catch {
    // Offline or endpoint unreachable — stay silent on startup.
    return
  }
  if (!update) return

  toast.info(`Neue Version verfügbar: ${update.version}`, {
    description: update.body || 'Eine Aktualisierung steht bereit.',
    duration: Infinity,
    action: {
      label: 'Installieren',
      onClick: () => { void installUpdate(update as Update) },
    },
    cancel: {
      label: 'Später',
      onClick: () => {},
    },
  })
}
