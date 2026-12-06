import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { isoToDate, normalizeDate } from '@/lib/sepa-validate'
import { todayGerman } from '@/lib/member-defaults'
import { cn } from '@/lib/utils'

const MONTH_NAMES = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
]
const DAY_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

const navButton = 'grid h-7 w-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'

type Props = {
  id: string
  /** TT.MM.JJJJ; may hold anything while the user is typing. */
  value: string
  onChange: (v: string) => void
  invalid?: boolean
  /** Days after today cannot be picked. */
  disableFuture?: boolean
}

/** Date input that can be typed (TT.MM.JJJJ) or picked from a calendar. */
export function DateField({ id, value, onChange, invalid, disableFuture }: Props) {
  const [open, setOpen] = useState(false)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const iso = normalizeDate(value)
  const selected = iso ? isoToDate(iso) : null
  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() })

  const shiftMonth = (delta: number) => {
    const d = new Date(view.year, view.month + delta, 1)
    setView({ year: d.getFullYear(), month: d.getMonth() })
  }
  const pick = (date: Date) => {
    onChange(todayGerman(date))
    setOpen(false)
  }

  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate()
  const startOffset = (new Date(view.year, view.month, 1).getDay() + 6) % 7 // Monday first

  return (
    <div className="relative">
      <Input
        id={id}
        aria-invalid={invalid}
        className="pr-10"
        inputMode="numeric"
        onChange={(e) => onChange(e.target.value)}
        placeholder="TT.MM.JJJJ"
        value={value}
      />
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) {
            const start = selected ?? today
            setView({ year: start.getFullYear(), month: start.getMonth() })
          }
          setOpen(next)
        }}
      >
        <PopoverTrigger asChild>
          <button
            aria-label="Kalender öffnen"
            className={cn(navButton, 'absolute right-1.5 top-1/2 -translate-y-1/2')}
            type="button"
          >
            <CalendarDays className="h-4 w-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto rounded-xl p-3">
          <div className="mb-2 flex items-center justify-between gap-1">
            <div className="flex">
              <button aria-label="Ein Jahr zurück" className={navButton} onClick={() => shiftMonth(-12)} type="button">
                <ChevronsLeft className="h-4 w-4" />
              </button>
              <button aria-label="Einen Monat zurück" className={navButton} onClick={() => shiftMonth(-1)} type="button">
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
            <span className="text-sm font-medium tabular-nums">
              {MONTH_NAMES[view.month]} {view.year}
            </span>
            <div className="flex">
              <button aria-label="Einen Monat vor" className={navButton} onClick={() => shiftMonth(1)} type="button">
                <ChevronRight className="h-4 w-4" />
              </button>
              <button aria-label="Ein Jahr vor" className={navButton} onClick={() => shiftMonth(12)} type="button">
                <ChevronsRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7">
            {DAY_LABELS.map((d) => (
              <div key={d} className="grid h-8 w-8 place-items-center text-[11px] font-medium text-muted-foreground/60">
                {d}
              </div>
            ))}
            {Array.from({ length: startOffset }).map((_, i) => (
              <div key={`e${i}`} className="h-8 w-8" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const date = new Date(view.year, view.month, i + 1)
              const isSelected = selected?.getTime() === date.getTime()
              const isToday = date.getTime() === today.getTime()
              const disabled = !!disableFuture && date > today
              return (
                <button
                  key={i}
                  className={cn(
                    'grid h-8 w-8 place-items-center rounded-lg text-sm tabular-nums transition-colors',
                    isSelected
                      ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                      : disabled
                        ? 'cursor-not-allowed text-muted-foreground/30'
                        : 'text-foreground hover:bg-accent',
                    isToday && !isSelected && 'ring-1 ring-primary/40',
                  )}
                  disabled={disabled}
                  onClick={() => pick(date)}
                  type="button"
                >
                  {i + 1}
                </button>
              )
            })}
          </div>

          <div className="mt-2 flex items-center justify-between border-t pt-2">
            <button className="rounded-lg px-2 py-1 text-xs font-medium text-foreground hover:bg-accent" onClick={() => pick(today)} type="button">
              Heute
            </button>
            {value.trim() !== '' && (
              <button
                className="rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                onClick={() => { onChange(''); setOpen(false) }}
                type="button"
              >
                Leeren
              </button>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
