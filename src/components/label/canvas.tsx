import type { DocumentFormat } from '@/lib/editor-types'
import type { TemplateElement } from '@/lib/api'
import type { ValidationIssue } from '@/lib/envelope-validation'
import { EditorCanvas } from '@/components/editor/canvas'

type Props = {
  format: DocumentFormat
  elements: TemplateElement[]
  selectedId: string | null
  showGrid: boolean
  zoom: number
  snapToGrid: boolean
  autoFit: boolean
  onSelectElement: (id: string | null) => void
  onCanvasClick: () => void
  onMoveElement: (id: string, x: number, y: number) => void
  onMoveGroup: (groupId: string, dx: number, dy: number) => void
  onResizeElement: (id: string, updates: { x?: number; y?: number; width?: number; height?: number }) => void
  onDropElement: (type: string, field: string | undefined, x: number, y: number) => void
  onZoomChange: (zoom: number) => void
  onManualZoom: (zoom: number) => void
  validationIssues?: ValidationIssue[]
}

/** Label cell editor canvas — the generic editor with no postal zones. */
export function LabelCanvas(props: Props) {
  return (
    <EditorCanvas
      {...props}
      zones={[]}
      showZones={false}
      snapToZones={false}
    />
  )
}
