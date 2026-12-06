import type { PropsWithChildren } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'sonner'
import { TooltipProvider } from '@/components/ui/tooltip'

export default function AppProviders({ children }: PropsWithChildren) {
  return (
    <BrowserRouter>
      <TooltipProvider delayDuration={300}>
        {children}
      </TooltipProvider>
      <Toaster richColors position="top-right" />
    </BrowserRouter>
  )
}
