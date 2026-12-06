import { useCallback } from 'react'
import { Rnd } from 'react-rnd'
import type { TemplateElement } from '@/lib/api'
import { PLACEHOLDER_FIELDS } from '@/lib/envelope-formats'
import type { ValidationIssue } from '@/lib/envelope-validation'

type ZoneSnapLines = { x: number[]; y: number[] }

type Props = {
  groupId: string
  elements: TemplateElement[]
  selectedId: string | null
  scale: number
  snapToGrid: boolean
  zoneSnapLines?: ZoneSnapLines
  onSelect: (id: string) => void
  onMoveGroup: (groupId: string, dx: number, dy: number) => void
  validationIssues?: ValidationIssue[]
}

const ZONE_SNAP_THRESHOLD = 2

function snap(v: number, gridEnabled: boolean, lines?: number[]): number {
  const result = gridEnabled ? Math.round(v) : v
  if (lines) {
    for (const line of lines) {
      if (Math.abs(result - line) <= ZONE_SNAP_THRESHOLD) return line
    }
  }
  return result
}

function getDisplayText(element: TemplateElement): string {
  if (element.type === 'placeholder') {
    return (element.placeholderField ?? '...').replace(/\{\{[^}]+\}\}/g, (token) =>
      PLACEHOLDER_FIELDS.find((f) => f.field === token)?.example ?? token
    )
  }
  return element.textContent ?? ''
}

export function GroupRenderer({ groupId, elements, selectedId, scale, snapToGrid, zoneSnapLines, onSelect, onMoveGroup, validationIssues = [] }: Props) {
  const isGroupSelected = elements.some((e) => e.id === selectedId)

  // Compute bounding box
  const minX = Math.min(...elements.map((e) => e.x))
  const minY = Math.min(...elements.map((e) => e.y))
  const maxX = Math.max(...elements.map((e) => e.x + e.width))
  const maxY = Math.max(...elements.map((e) => e.y + e.height))
  const groupW = maxX - minX
  const groupH = maxY - minY

  const handleDragStop = useCallback((_e: unknown, d: { x: number; y: number }) => {
    const newX = snap(Math.max(0, d.x), snapToGrid, zoneSnapLines?.x)
    const newY = snap(Math.max(0, d.y), snapToGrid, zoneSnapLines?.y)
    const dx = newX - minX
    const dy = newY - minY
    if (dx !== 0 || dy !== 0) onMoveGroup(groupId, dx, dy)
  }, [groupId, minX, minY, snapToGrid, zoneSnapLines, onMoveGroup])

  const w = 1 / scale
  const outline = isGroupSelected ? `${w}px solid #3b82f6` : undefined

  // Check for validation errors on any member
  const hasError = elements.some((e) => validationIssues.some((i) => i.elementId === e.id && i.severity === 'error'))
  const hasWarning = !hasError && elements.some((e) => validationIssues.some((i) => i.elementId === e.id && i.severity === 'warning'))
  const validationOutline = hasError
    ? `${2 * w}px dashed #ef4444`
    : hasWarning && !isGroupSelected
      ? `${2 * w}px dashed #eab308`
      : outline

  return (
    <Rnd
      position={{ x: minX, y: minY }}
      size={{ width: groupW, height: groupH }}
      scale={scale}
      onDragStart={(e) => {
        (e as MouseEvent).stopPropagation?.()
        // Select first element if none in group is selected
        if (!isGroupSelected) onSelect(elements[0].id)
      }}
      onDragStop={handleDragStop}
      enableResizing={false}
      dragGrid={snapToGrid ? [1, 1] : undefined}
      bounds="parent"
      style={{
        outline: validationOutline,
        cursor: 'move',
      }}
    >
      <div className="relative w-full h-full">
        {elements.map((el) => {
          const isElSelected = el.id === selectedId
          const elW = 1 / scale

          return (
            <div
              key={el.id}
              className="absolute select-none"
              style={{
                left: el.x - minX,
                top: el.y - minY,
                width: el.width,
                height: el.height,
                outline: isElSelected ? `${elW}px solid #60a5fa` : undefined,
                fontFamily: el.fontFamily ?? 'Arial',
                fontSize: el.fontSize ? `${el.fontSize * 0.352778}px` : '3.5px',
                fontWeight: el.fontWeight ?? 'normal',
                fontStyle: el.fontStyle ?? 'normal',
                color: el.color ?? '#000000',
                textAlign: el.textAlign ?? 'left',
                lineHeight: 1.3,
                overflow: el.type === 'line' ? 'visible' : 'hidden',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
              onClick={(e) => {
                e.stopPropagation()
                onSelect(el.id)
              }}
            >
              {el.type === 'image' && el.imageSrc && (
                <img src={el.imageSrc} alt="" draggable={false} className="w-full h-full object-contain pointer-events-none" />
              )}
              {el.type === 'line' && (
                <div className="w-full h-full pointer-events-none" style={
                  el.lineDirection === 'vertical'
                    ? { borderLeft: `${(el.lineWidth ?? 1) * 0.352778}px solid ${el.lineColor ?? '#000000'}` }
                    : { borderTop: `${(el.lineWidth ?? 1) * 0.352778}px solid ${el.lineColor ?? '#000000'}` }
                } />
              )}
              {el.type === 'return_address' && <span>{getDisplayText(el)}</span>}
              {el.type === 'placeholder' && <span className="opacity-60">{getDisplayText(el)}</span>}
              {el.type === 'text' && getDisplayText(el)}
            </div>
          )
        })}
      </div>
    </Rnd>
  )
}
