import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { DocumentFormat, DocumentZone, FoldMark } from '@/lib/editor-types'
import type { TemplateElement } from '@/lib/api'
import type { ValidationIssue } from '@/lib/envelope-validation'
import { ZoneOverlay } from './zone-overlay'
import { ElementRenderer } from './element-renderer'
import { GroupRenderer } from './group-renderer'

type Props = {
  format: DocumentFormat
  zones: DocumentZone[]
  foldMarks?: FoldMark[]
  elements: TemplateElement[]
  selectedId: string | null
  showZones: boolean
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

function clampZoom(z: number) {
  return Math.round(Math.min(Math.max(z, 25), 500))
}

export function EditorCanvas({ format, zones, foldMarks, elements, selectedId, showZones, showGrid, zoom, snapToGrid, autoFit, snapToZones, onSelectElement, onCanvasClick, onMoveElement, onMoveGroup, onResizeElement, onDropElement, onZoomChange, onManualZoom, validationIssues = [] }: Props) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const scale = zoom / 100
  const scaledW = format.width * scale
  const scaledH = format.height * scale

  const zoneSnapLines = useMemo(() => {
    const xSet = new Set<number>()
    const ySet = new Set<number>()
    for (const zone of zones) {
      const r = zone.getRect(format)
      xSet.add(r.x)
      xSet.add(r.x + r.width)
      ySet.add(r.y)
      ySet.add(r.y + r.height)
    }
    xSet.delete(0); xSet.delete(format.width)
    ySet.delete(0); ySet.delete(format.height)
    return { x: [...xSet], y: [...ySet] }
  }, [format, zones])

  const computeFitZoom = useCallback(() => {
    const el = containerRef.current
    if (!el) return null
    const pad = 38
    const availW = el.clientWidth - 2 * pad
    const availH = el.clientHeight - 2 * pad
    if (availW <= 0 || availH <= 0) return null
    return Math.min(availW / format.width, availH / format.height) * 100
  }, [format.width, format.height])

  useEffect(() => {
    const el = containerRef.current
    if (!el || !autoFit) return
    const observer = new ResizeObserver(() => {
      const fit = computeFitZoom()
      if (fit != null) onZoomChange(clampZoom(fit))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [autoFit, computeFitZoom, onZoomChange])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const handler = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const delta = -e.deltaY * 0.5
      onManualZoom(clampZoom(zoom + delta))
    }
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [zoom, onManualZoom])

  const handleClick = (e: React.MouseEvent) => {
    if (e.target === canvasRef.current) onCanvasClick()
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    if (!canvasRef.current) return
    const rect = canvasRef.current.getBoundingClientRect()
    const x = Math.round((e.clientX - rect.left) / scale)
    const y = Math.round((e.clientY - rect.top) / scale)
    const type = e.dataTransfer.getData('element-type')
    const field = e.dataTransfer.getData('placeholder-field') || undefined
    if (type) onDropElement(type, field, x, y)
  }

  return (
    <div ref={containerRef} className="flex-1 min-w-0 overflow-auto bg-muted/30 flex items-start justify-center p-8">
      <div style={{ width: scaledW, height: scaledH }}>
        <div
          ref={canvasRef}
          className="relative bg-white shadow-lg border border-border touch-none"
          style={{
            width: format.width,
            height: format.height,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            ...(showGrid ? {
              backgroundImage: [
                'repeating-linear-gradient(90deg, rgba(0,0,0,0.04) 0 0.2px, transparent 0.2px 5px)',
                'repeating-linear-gradient(0deg, rgba(0,0,0,0.04) 0 0.2px, transparent 0.2px 5px)',
                'repeating-linear-gradient(90deg, rgba(0,0,0,0.10) 0 0.2px, transparent 0.2px 10px)',
                'repeating-linear-gradient(0deg, rgba(0,0,0,0.10) 0 0.2px, transparent 0.2px 10px)',
              ].join(', '),
              backgroundSize: '5px 5px, 5px 5px, 10px 10px, 10px 10px',
            } : {}),
          }}
          onClick={handleClick}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          {showZones && <ZoneOverlay format={format} zones={zones} foldMarks={foldMarks} />}
          {snapToZones && zoneSnapLines.x.map((x) => (
            <div key={`sx-${x}`} className="absolute top-0 bottom-0 pointer-events-none" style={{ left: x, width: 0, borderLeft: '0.5px dashed rgba(59,130,246,0.25)' }} />
          ))}
          {snapToZones && zoneSnapLines.y.map((y) => (
            <div key={`sy-${y}`} className="absolute left-0 right-0 pointer-events-none" style={{ top: y, height: 0, borderTop: '0.5px dashed rgba(59,130,246,0.25)' }} />
          ))}
          {(() => {
            const grouped = new Map<string, TemplateElement[]>()
            const ungrouped: TemplateElement[] = []
            for (const el of elements) {
              if (el.groupId) {
                const arr = grouped.get(el.groupId) ?? []
                arr.push(el)
                grouped.set(el.groupId, arr)
              } else {
                ungrouped.push(el)
              }
            }
            return (
              <>
                {[...grouped.entries()].map(([gid, members]) => (
                  <GroupRenderer
                    key={gid}
                    groupId={gid}
                    elements={members}
                    selectedId={selectedId}
                    scale={scale}
                    snapToGrid={snapToGrid}
                    zoneSnapLines={snapToZones ? zoneSnapLines : undefined}
                    onSelect={onSelectElement}
                    onMoveGroup={onMoveGroup}
                    validationIssues={validationIssues}
                  />
                ))}
                {ungrouped.map((el) => (
                  <ElementRenderer
                    key={el.id}
                    element={el}
                    isSelected={el.id === selectedId}
                    scale={scale}
                    snapToGrid={snapToGrid}
                    zoneSnapLines={snapToZones ? zoneSnapLines : undefined}
                    onSelect={() => onSelectElement(el.id)}
                    onMove={onMoveElement}
                    onResize={onResizeElement}
                    validationIssues={validationIssues.filter((i) => i.elementId === el.id)}
                  />
                ))}
              </>
            )
          })()}
        </div>
      </div>
    </div>
  )
}
