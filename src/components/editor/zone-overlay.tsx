import type { DocumentFormat, DocumentZone, FoldMark } from '@/lib/editor-types'

type Props = {
  format: DocumentFormat
  zones: DocumentZone[]
  foldMarks?: FoldMark[]
}

export function ZoneOverlay({ format, zones, foldMarks }: Props) {
  return (
    <>
      {zones.map((zone) => {
        const rect = zone.getRect(format)
        return (
          <div
            key={zone.id}
            className="absolute pointer-events-none"
            style={{
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
              backgroundColor: zone.color,
              border: '0.5px dashed rgba(0,0,0,0.12)',
            }}
          >
            <span className="absolute top-0.5 left-0.5 text-[5px] font-medium text-black/50 leading-none whitespace-nowrap">
              {zone.name}
            </span>
          </div>
        )
      })}
      {foldMarks?.map((mark) => (
        <div
          key={`fold-${mark.y}`}
          className="absolute left-0 pointer-events-none"
          style={{
            top: mark.y,
            width: 4,
            height: 0,
            borderTop: '0.5px solid rgba(0,0,0,0.3)',
          }}
        />
      ))}
    </>
  )
}
