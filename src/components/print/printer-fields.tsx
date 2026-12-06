import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { uiDe } from '@/lib/i18n_de'
import { slotLabel } from '@/lib/use-printer'
import type { PrinterInfo } from '@/lib/api'

type Props = {
  printers: PrinterInfo[]
  printer: string
  onPrinterChange: (name: string) => void
  inputSlots: string[]
  inputSlot: string
  onInputSlotChange: (slot: string) => void
}

/** Printer and paper tray selects of a print dialog. */
export function PrinterFields({ printers, printer, onPrinterChange, inputSlots, inputSlot, onInputSlotChange }: Props) {
  const t = uiDe.drucken
  return (
    <>
      <div className="space-y-2">
        <Label>{t.drucker}</Label>
        {printers.length === 0 ? (
          <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">{t.keinDrucker}</p>
        ) : (
          <Select value={printer} onValueChange={onPrinterChange}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {printers.map(p => (
                <SelectItem key={p.name} value={p.name}>{p.name.replace(/_/g, ' ')}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {printer && inputSlots.length > 0 && (
        <div className="space-y-2">
          <Label>{t.papierfach}</Label>
          <Select value={inputSlot} onValueChange={onInputSlotChange}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {inputSlots.map(s => (
                <SelectItem key={s} value={s}>{slotLabel(s)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </>
  )
}
