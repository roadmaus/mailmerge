import { useCallback } from 'react'
import { Rnd } from 'react-rnd'
import type { TemplateElement } from '@/lib/api'
import { PLACEHOLDER_FIELDS, FRANKIERWELLE_VARIANTS } from '@/lib/envelope-formats'
import type { ValidationIssue } from '@/lib/envelope-validation'

type ZoneSnapLines = { x: number[]; y: number[] }

type Props = {
  element: TemplateElement
  isSelected: boolean
  scale: number
  snapToGrid: boolean
  zoneSnapLines?: ZoneSnapLines
  onSelect: () => void
  onMove: (id: string, x: number, y: number) => void
  onResize: (id: string, updates: { x?: number; y?: number; width?: number; height?: number }) => void
  validationIssues?: ValidationIssue[]
}

const ZONE_SNAP_THRESHOLD = 2 // mm

function snap(v: number, gridEnabled: boolean, lines?: number[]): number {
  const result = gridEnabled ? Math.round(v) : v
  if (lines) {
    for (const line of lines) {
      if (Math.abs(result - line) <= ZONE_SNAP_THRESHOLD) {
        return line
      }
    }
  }
  return result
}

function getOutline(isSelected: boolean, worstSeverity: string | null, scale: number): string | undefined {
  const w = 1 / scale
  if (worstSeverity === 'error') return `${2 * w}px dashed #ef4444`
  if (worstSeverity === 'warning' && !isSelected) return `${2 * w}px dashed #eab308`
  if (isSelected) return `${w}px solid #3b82f6`
  return undefined
}

export function ElementRenderer({ element, isSelected, scale, snapToGrid, zoneSnapLines, onSelect, onMove, onResize, validationIssues = [] }: Props) {
  const frankierwelleImg = element.type === 'frankierwelle'
    ? FRANKIERWELLE_VARIANTS.find((v) => v.id === element.frankierwelleVariant)?.imgPath
    : undefined

  const worstSeverity = validationIssues.length > 0
    ? (validationIssues.some((i) => i.severity === 'error') ? 'error' : 'warning')
    : null

  const displayText = element.type === 'placeholder'
    ? (element.placeholderField ?? '...').replace(/\{\{[^}]+\}\}/g, (token) =>
        PLACEHOLDER_FIELDS.find((f) => f.field === token)?.example ?? token
      )
    : element.textContent ?? ''

  const handleDragStop = useCallback((_e: unknown, d: { x: number; y: number }) => {
    onMove(element.id, snap(Math.max(0, d.x), snapToGrid, zoneSnapLines?.x), snap(Math.max(0, d.y), snapToGrid, zoneSnapLines?.y))
  }, [element.id, snapToGrid, zoneSnapLines, onMove])

  const handleResizeStop = useCallback((_e: unknown, _dir: unknown, ref: HTMLElement, _delta: unknown, position: { x: number; y: number }) => {
    onResize(element.id, {
      x: snap(Math.max(0, position.x), snapToGrid, zoneSnapLines?.x),
      y: snap(Math.max(0, position.y), snapToGrid, zoneSnapLines?.y),
      width: snap(parseFloat(ref.style.width), snapToGrid),
      height: snap(parseFloat(ref.style.height), snapToGrid),
    })
  }, [element.id, snapToGrid, zoneSnapLines, onResize])

  const hSize = 8 / scale
  const hOffset = -(hSize / 2 + 1 / scale)
  const cornerHandle: React.CSSProperties = {
    width: hSize,
    height: hSize,
    background: '#3b82f6',
    border: `${1.5 / scale}px solid #1e3a5f`,
    borderRadius: '50%',
  }

  return (
    <Rnd
      position={{ x: element.x, y: element.y }}
      size={{ width: element.width, height: element.height }}
      scale={scale}
      onDragStart={(e) => { (e as MouseEvent).stopPropagation?.(); onSelect() }}
      onDragStop={handleDragStop}
      onResizeStart={() => onSelect()}
      onResizeStop={handleResizeStop}
      dragGrid={snapToGrid ? [1, 1] : undefined}
      resizeGrid={snapToGrid ? [1, 1] : undefined}
      bounds="parent"
      enableResizing={isSelected ? { topLeft: true, topRight: true, bottomLeft: true, bottomRight: true } : false}
      style={{
        outline: getOutline(isSelected, worstSeverity, scale),
        cursor: 'move',
      }}
      resizeHandleStyles={{
        topLeft: { ...cornerHandle, top: hOffset, left: hOffset },
        topRight: { ...cornerHandle, top: hOffset, right: hOffset },
        bottomLeft: { ...cornerHandle, bottom: hOffset, left: hOffset },
        bottomRight: { ...cornerHandle, bottom: hOffset, right: hOffset },
      }}
    >
      <div
        className="select-none w-full h-full"
        style={{
          fontFamily: element.fontFamily ?? 'Arial',
          fontSize: element.fontSize ? `${element.fontSize * 0.352778}px` : '3.5px',
          fontWeight: element.fontWeight ?? 'normal',
          fontStyle: element.fontStyle ?? 'normal',
          color: element.color ?? '#000000',
          textAlign: element.textAlign ?? 'left',
          lineHeight: 1.3,
          overflow: element.type === 'line' ? 'visible' : 'hidden',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {element.type === 'image' && element.imageSrc && (
          <img src={element.imageSrc} alt="" draggable={false} className="w-full h-full object-contain pointer-events-none" />
        )}
        {element.type === 'frankierwelle' && frankierwelleImg && (
          <img src={frankierwelleImg} alt="" draggable={false} className="w-full h-full object-contain pointer-events-none" />
        )}
        {element.type === 'line' && (
          <div className="w-full h-full pointer-events-none" style={
            element.lineDirection === 'vertical'
              ? { borderLeft: `${(element.lineWidth ?? 1) * 0.352778}px solid ${element.lineColor ?? '#000000'}` }
              : { borderTop: `${(element.lineWidth ?? 1) * 0.352778}px solid ${element.lineColor ?? '#000000'}` }
          } />
        )}
        {element.type === 'return_address' && <span>{displayText}</span>}
        {element.type === 'placeholder' && <span className="opacity-60">{displayText}</span>}
        {element.type === 'text' && displayText}
      </div>
    </Rnd>
  )
}
