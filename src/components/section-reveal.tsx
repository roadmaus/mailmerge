import { type ReactNode } from 'react'
import { cn } from '@/lib/utils'

type SectionRevealProps = {
  ready: boolean
  children: ReactNode
  className?: string
}

export function SectionReveal({ ready, children, className }: SectionRevealProps) {
  if (!ready) return null

  return (
    <div className={cn('animate-in fade-in-0 slide-in-from-bottom-2 duration-300', className)}>
      {children}
    </div>
  )
}
