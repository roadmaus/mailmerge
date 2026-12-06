import { useState } from 'react'
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { isSelectableCollectionDate } from '@/lib/sepa-validate'
import { cn } from '@/lib/utils'

const MONTH_NAMES = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
]

const DAY_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function formatIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function formatDisplay(s: string): string {
  const d = parseDate(s)
  return `${d.getDate()}. ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

/** Monday=0 offset for the 1st of given month */
function getStartDayOffset(year: number, month: number): number {
  const day = new Date(year, month, 1).getDay()
  return (day + 6) % 7 // shift so Monday=0
}

type Props = {
  value: string       // YYYY-MM-DD
  onChange: (v: string) => void
}

export function SepaDatePicker({ value, onChange }: Props) {
  const selected = parseDate(value)
  const [viewYear, setViewYear] = useState(selected.getFullYear())
  const [viewMonth, setViewMonth] = useState(selected.getMonth())
  const [open, setOpen] = useState(false)

  const daysInMonth = getDaysInMonth(viewYear, viewMonth)
  const startOffset = getStartDayOffset(viewYear, viewMonth)

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(viewYear - 1) }
    else setViewMonth(viewMonth - 1)
  }

  const nextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(viewYear + 1) }
    else setViewMonth(viewMonth + 1)
  }

  const selectDay = (day: number) => {
    onChange(formatIso(new Date(viewYear, viewMonth, day)))
    setOpen(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) { setViewYear(selected.getFullYear()); setViewMonth(selected.getMonth()) }
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="w-56 justify-start gap-2 font-normal">
          <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
          {formatDisplay(value)}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <div className="p-3">
          {/* Month/Year nav */}
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={prevMonth}
              className="grid h-7 w-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-medium">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              className="grid h-7 w-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Day-of-week headers */}
          <div className="grid grid-cols-7 gap-0">
            {DAY_LABELS.map((d) => (
              <div key={d} className="grid h-8 w-8 place-items-center text-[11px] font-medium text-muted-foreground/60">
                {d}
              </div>
            ))}

            {/* Empty cells before 1st */}
            {Array.from({ length: startOffset }).map((_, i) => (
              <div key={`e${i}`} className="h-8 w-8" />
            ))}

            {/* Day cells */}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const day = i + 1
              const thisDate = new Date(viewYear, viewMonth, day)
              const isSelected = thisDate.getTime() === selected.getTime()
              const isPast = !isSelectableCollectionDate(thisDate, today)
              const isToday = thisDate.getTime() === today.getTime()

              return (
                <button
                  key={day}
                  type="button"
                  disabled={isPast}
                  onClick={() => selectDay(day)}
                  className={cn(
                    'grid h-8 w-8 place-items-center rounded-lg text-sm transition-all',
                    isSelected
                      ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                      : isPast
                        ? 'text-muted-foreground/30 cursor-not-allowed'
                        : 'text-foreground hover:bg-accent',
                    isToday && !isSelected && 'ring-1 ring-primary/30',
                  )}
                >
                  {day}
                </button>
              )
            })}
          </div>
          <p className="mt-2 max-w-56 text-[11px] leading-snug text-muted-foreground">
            Nur Bankarbeitstage, frühestens der nächste.
          </p>
        </div>
      </PopoverContent>
    </Popover>
  )
}
