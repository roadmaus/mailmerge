import { Eye, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'

type BulkActionBarProps = {
  count: number
  onDelete: () => void
  onEdit: () => void
  onEmail?: () => void
  onMarkSeen?: () => void
  onCancel: () => void
}

export function BulkActionBar({ count, onDelete, onEdit, onEmail, onMarkSeen, onCancel }: BulkActionBarProps) {
  if (count === 0) return null

  return (
    <div className="fixed inset-x-0 bottom-6 z-50 mx-auto flex w-fit items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 shadow-lg">
      <span className="text-sm font-medium">{count} ausgewählt</span>
      <Button onClick={onEdit} size="sm" type="button">
        Bearbeiten
      </Button>
      {onEmail && (
        <Button onClick={onEmail} size="sm" type="button" variant="outline">
          <Mail className="mr-1.5 h-3.5 w-3.5" />
          E-Mail
        </Button>
      )}
      {onMarkSeen && (
        <Button onClick={onMarkSeen} size="sm" type="button" variant="outline">
          <Eye className="mr-1.5 h-3.5 w-3.5" />
          Gesehen
        </Button>
      )}
      <Button onClick={onDelete} size="sm" type="button" variant="destructive">
        Löschen
      </Button>
      <Button onClick={onCancel} size="sm" type="button" variant="outline">
        Abbrechen
      </Button>
    </div>
  )
}
