import type { EnvelopeFormat } from '@/lib/envelope-formats'
import { POSTAL_ZONES, getZoneRect } from '@/lib/envelope-formats'
import type { TemplateElement } from '@/lib/api'
import type { ValidationIssue } from '@/lib/envelope-validation'
import type { DocumentZone } from '@/lib/editor-types'
import { EditorCanvas } from '@/components/editor/canvas'

const ENVELOPE_ZONES: DocumentZone[] = POSTAL_ZONES.map((zone) => ({
  id: zone.id,
  name: zone.name,
  description: zone.description,
  color: zone.color,
  restrictionLevel: zone.restrictionLevel,
  getRect: (format) => getZoneRect(zone, format as EnvelopeFormat),
}))

type Props = {
  format: EnvelopeFormat
  elements: TemplateElement[]
  selectedId: string | null
  showPostalZones: boolean
  showGrid: boolean
  zoom: number
  snapToGrid: boolean
  autoFit: boolean
  snapToZones: boolean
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

export function EnvelopeCanvas({ format, elements, selectedId, showPostalZones, showGrid, zoom, snapToGrid, autoFit, snapToZones, onSelectElement, onCanvasClick, onMoveElement, onMoveGroup, onResizeElement, onDropElement, onZoomChange, onManualZoom, validationIssues }: Props) {
  return (
    <EditorCanvas
      format={format}
      zones={ENVELOPE_ZONES}
      elements={elements}
      selectedId={selectedId}
      showZones={showPostalZones}
      showGrid={showGrid}
      zoom={zoom}
      snapToGrid={snapToGrid}
      autoFit={autoFit}
      snapToZones={snapToZones}
      onSelectElement={onSelectElement}
      onCanvasClick={onCanvasClick}
      onMoveElement={onMoveElement}
      onMoveGroup={onMoveGroup}
      onResizeElement={onResizeElement}
      onDropElement={onDropElement}
      onZoomChange={onZoomChange}
      onManualZoom={onManualZoom}
      validationIssues={validationIssues}
    />
  )
}
