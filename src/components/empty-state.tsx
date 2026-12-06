import { type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

type EmptyStateProps = {
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
  icon?: ReactNode
}

export function EmptyState({ title, description, actionLabel, onAction, icon }: EmptyStateProps) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-border/80 bg-muted/20 p-8 text-center">
      <div className="grid max-w-md gap-3">
        {icon ? <div className="mx-auto grid h-11 w-11 place-content-center rounded-full border border-border/70 bg-background/70">{icon}</div> : null}
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
        {actionLabel && onAction ? (
          <div className="pt-1">
            <Button onClick={onAction} type="button">
              {actionLabel}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
