import { useEffect, useId, useRef, useState } from 'react'

/** CSS pixels per millimetre (96 dpi), the size the preview HTML is laid out at. */
const PX_PER_MM = 96 / 25.4

type Props = {
  /** The printed piece at full size: a box of `widthMm` × `heightMm`. */
  html: string
  widthMm: number
  heightMm: number
  /** Tallest the paper is drawn, as a CSS length; wide formats are limited by the available width instead. */
  maxHeight: string
}

/** One printed piece, scaled to fit, lying on the dialog's stage as a piece of paper. */
export function PaperPreview({ html, widthMm, heightMm, maxHeight }: Props) {
  const frameRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  const grainId = useId()

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    const update = () => setScale(frame.clientWidth / (widthMm * PX_PER_MM))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [widthMm])

  return (
    <div
      ref={frameRef}
      className="relative overflow-hidden rounded-[2px] bg-white"
      style={{
        aspectRatio: `${widthMm}/${heightMm}`,
        width: `min(100%, calc(${maxHeight} * ${widthMm / heightMm}))`,
        // Paper edge, contact shadow, soft drop shadow.
        boxShadow: '0 0 0 1px rgba(0,0,0,0.05), 0 1.5px 0 0 #d9d7d2, 0 3px 0 0 rgba(0,0,0,0.18), 0 14px 22px -8px rgba(0,0,0,0.35), 0 34px 50px -18px rgba(0,0,0,0.40)',
      }}
    >
      {/* Absolutely positioned: the unscaled layout is full size in mm and must not widen the dialog. */}
      <div
        className="absolute left-0 top-0"
        style={{ transform: `scale(${scale})`, transformOrigin: 'top left', visibility: scale > 0 ? 'visible' : 'hidden' }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {/* Paper: warm off-white tint and a fine grain, multiplied over the print. */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full mix-blend-multiply" aria-hidden="true">
        <filter id={grainId} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" />
          <feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.42  0 0 0 0 0.38  0 0 0 0.16 0" />
        </filter>
        <rect width="100%" height="100%" fill="#fbf9f4" />
        <rect width="100%" height="100%" filter={`url(#${grainId})`} />
      </svg>
    </div>
  )
}
