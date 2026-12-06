import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { EmailStyles } from '@/lib/mail-blocks'

const BG_PRESETS = [
  '#ffffff',  // Clean white
  '#f8f9fa',  // Soft gray
  '#f1f3f5',  // Cool gray
  '#1a1a2e',  // Deep navy
  '#16213e',  // Dark blue
  '#0f0f0f',  // Near black
  '#1b1b2f',  // Midnight
  '#fdf6e3',  // Warm cream
  '#f0f4f8',  // Ice blue
  '#faf5ff',  // Soft lavender
  '#f0fdf4',  // Mint
  '#2d2d2d',  // Charcoal
]

type Props = {
  styles: EmailStyles
  onChange: (styles: EmailStyles) => void
  onApplyBgToAll: () => void
  onClearBlockBgs: () => void
  hasBlockBgs: boolean
}

export function EmailStylesPanel({ styles, onChange, onApplyBgToAll, onClearBlockBgs, hasBlockBgs }: Props) {
  const set = <K extends keyof EmailStyles>(key: K, value: EmailStyles[K]) =>
    onChange({ ...styles, [key]: value })

  return (
    <div className="space-y-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Design</h3>

      <div className="grid gap-1.5">
        <Label className="text-xs">E-Mail-Hintergrundfarbe</Label>
        <div className="flex gap-2">
          <input
            type="color"
            value={styles.backgroundColor ?? '#ffffff'}
            onChange={(e) => set('backgroundColor', e.target.value)}
            className="h-8 w-8 cursor-pointer rounded border"
          />
          <Input
            value={styles.backgroundColor ?? '#ffffff'}
            onChange={(e) => set('backgroundColor', e.target.value)}
            className="h-8"
          />
        </div>
        <div className="flex flex-wrap gap-1 mt-1">
          {BG_PRESETS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => set('backgroundColor', c)}
              className={`h-5 w-5 rounded-sm border transition-transform hover:scale-110 ${styles.backgroundColor === c ? 'ring-2 ring-primary ring-offset-1' : ''}`}
              style={{ backgroundColor: c }}
              title={c}
            />
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">Auf Blöcke anwenden</Label>
        <div className="flex flex-col gap-1.5">
          <Button variant="outline" size="sm" className="w-full text-xs" onClick={onApplyBgToAll}>
            Farbe auf alle Blöcke setzen
          </Button>
          {hasBlockBgs && (
            <Button variant="ghost" size="sm" className="w-full text-xs" onClick={onClearBlockBgs}>
              Block-Hintergründe entfernen
            </Button>
          )}
        </div>
        <p className="text-[10px] text-muted-foreground">
          „Entfernen" macht Blöcke transparent, sodass die globale Farbe durchscheint.
        </p>
      </div>

      <p className="text-[10px] text-muted-foreground">Block auswählen um Block-Eigenschaften zu bearbeiten.</p>
    </div>
  )
}
