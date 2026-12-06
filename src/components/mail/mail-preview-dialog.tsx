import { useEffect, useState } from 'react'
import { Monitor, Smartphone, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { compileMjml } from '@/lib/api'
import type { MailBlock } from '@/lib/mail-blocks'
import { blocksToMjml } from '@/lib/mail-mjml'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  blocks: MailBlock[]
  emailBackgroundColor?: string
}

export function MailPreviewDialog({ open, onOpenChange, blocks, emailBackgroundColor }: Props) {
  const [html, setHtml] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop')

  useEffect(() => {
    if (!open) return
    const mjml = blocksToMjml(blocks, emailBackgroundColor)
    compileMjml(mjml)
      .then((h) => { setHtml(h); setError(null) })
      .catch((e) => setError(String(e)))
  }, [open, blocks, emailBackgroundColor])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl h-[90vh] flex flex-col gap-0 p-0 [&>button:last-child]:hidden">
        <DialogTitle className="sr-only">Vorschau</DialogTitle>
        <div className="flex items-center justify-between px-5 py-3 border-b">
          <span className="text-sm font-medium">Vorschau</span>
          <div className="flex items-center gap-3">
            <div className="flex gap-1 bg-muted rounded-md p-0.5">
              <button
                onClick={() => setViewport('desktop')}
                className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${viewport === 'desktop' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
              >
                <Monitor className="h-3.5 w-3.5" />
                Desktop
              </button>
              <button
                onClick={() => setViewport('mobile')}
                className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${viewport === 'mobile' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                Mobil
              </button>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full hover:bg-destructive/10 hover:text-destructive"
              onClick={() => onOpenChange(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="flex-1 overflow-auto flex justify-center bg-muted/30 p-6">
          {error ? (
            <div className="text-destructive text-sm p-4">{error}</div>
          ) : (
            <iframe
              srcDoc={html}
              sandbox="allow-same-origin"
              className="border rounded-md bg-white shadow-sm transition-all duration-200"
              style={{ width: viewport === 'mobile' ? 375 : 700, height: '100%' }}
              title="E-Mail-Vorschau"
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
