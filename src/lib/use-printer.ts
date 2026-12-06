import { useEffect, useState } from 'react'
import { uiDe } from '@/lib/i18n_de'
import { usePersistedState } from '@/lib/use-persisted-state'
import { getPrinterOptions, listPrinters, type PrinterInfo, type PrinterOptions } from '@/lib/api'

/** The chosen printer plus per-printer choices, remembered because trays differ by device. */
type PrinterPrefs<P> = {
  printer: string
  perPrinter: Record<string, P>
}

export function slotLabel(slot: string): string {
  const t = uiDe.drucken
  if (slot === 'auto') return t.fachAuto
  if (slot === 'manual') return t.fachManuell
  if (slot === 'by-pass-tray' || slot === 'multi-purpose' || slot === 'bypass') return t.fachMehrzweck
  const tray = /^tray-(\d+)$/.exec(slot)
  return tray ? `${t.fach} ${tray[1]}` : slot
}

/**
 * Printer and tray selection for a print dialog, remembered under `storageKey`.
 * `preferredSlots` are trays to pick before the printer's default one (e.g. the manual
 * feed for envelopes) as long as the user has not chosen a tray for that printer.
 */
export function usePrinter<P extends { inputSlot?: string }>(open: boolean, storageKey: string, preferredSlots: readonly string[] = []) {
  const [printers, setPrinters] = useState<PrinterInfo[]>([])
  const [loadedOptions, setLoadedOptions] = useState<{ printer: string; options: PrinterOptions } | null>(null)
  const [prefs, setPrefs] = usePersistedState<PrinterPrefs<P>>(storageKey, { printer: '', perPrinter: {} })

  useEffect(() => {
    if (!open) return
    listPrinters().then(setPrinters).catch(() => setPrinters([]))
  }, [open])

  // Remembered printer if it still exists, otherwise the system default.
  const printer = printers.find(p => p.name === prefs.printer)?.name
    ?? printers.find(p => p.isDefault)?.name
    ?? printers[0]?.name
    ?? ''

  useEffect(() => {
    if (!printer) return
    let cancelled = false
    getPrinterOptions(printer)
      .catch((): PrinterOptions => ({ inputSlots: [], defaultInputSlot: null }))
      .then(options => { if (!cancelled) setLoadedOptions({ printer, options }) })
    return () => { cancelled = true }
  }, [printer])

  // Options of another printer are stale until this one's have arrived.
  const printerOptions = loadedOptions?.printer === printer ? loadedOptions.options : null

  const printerPrefs: Partial<P> = prefs.perPrinter[printer] ?? {}
  const inputSlots = printerOptions?.inputSlots ?? []
  const inputSlot = (printerPrefs.inputSlot && inputSlots.includes(printerPrefs.inputSlot) ? printerPrefs.inputSlot : undefined)
    ?? preferredSlots.find(s => inputSlots.includes(s))
    ?? printerOptions?.defaultInputSlot
    ?? inputSlots[0]
    ?? ''

  const selectPrinter = (name: string) => setPrefs(prev => ({ ...prev, printer: name }))

  const updatePrinterPrefs = (patch: Partial<P>) => {
    if (!printer) return
    setPrefs(prev => ({
      ...prev,
      perPrinter: { ...prev.perPrinter, [printer]: { ...prev.perPrinter[printer], ...patch } },
    }))
  }

  return { printers, printer, selectPrinter, inputSlots, inputSlot, printerPrefs, updatePrinterPrefs }
}
