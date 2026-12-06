import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'

type StatusVariant = 'error' | 'success' | 'warning' | 'info'

type StatusBannerProps = {
  variant?: StatusVariant
  message: string
  className?: string
}

const variantClasses: Record<StatusVariant, string> = {
  error: 'border-destructive/35 bg-destructive/12 text-destructive',
  success: 'border-primary/35 bg-primary/12 text-primary',
  warning: 'border-accent-foreground/35 bg-accent/40 text-accent-foreground',
  info: 'border-primary/35 bg-primary/12 text-foreground',
}

const variantIcon: Record<StatusVariant, typeof AlertCircle> = {
  error: AlertCircle,
  success: CheckCircle2,
  warning: TriangleAlert,
  info: Info,
}

export function StatusBanner({ variant = 'info', message, className }: StatusBannerProps) {
  const Icon = variantIcon[variant]

  return (
    <div className={cn('flex items-start gap-2 rounded-xl border px-3 py-2 text-sm', variantClasses[variant], className)} role="status">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <p>{message}</p>
    </div>
  )
}
