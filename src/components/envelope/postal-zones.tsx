import type { EnvelopeFormat } from '@/lib/envelope-formats'
import { POSTAL_ZONES, getZoneRect } from '@/lib/envelope-formats'
import type { DocumentZone } from '@/lib/editor-types'
import { ZoneOverlay } from '@/components/editor/zone-overlay'

// Convert envelope PostalZones to DocumentZones for the shared overlay
const ENVELOPE_DOCUMENT_ZONES: DocumentZone[] = POSTAL_ZONES.map((zone) => ({
  id: zone.id,
  name: zone.name,
  description: zone.description,
  color: zone.color,
  restrictionLevel: zone.restrictionLevel,
  getRect: (format) => getZoneRect(zone, format as EnvelopeFormat),
}))

type Props = {
  format: EnvelopeFormat
}

export function PostalZoneOverlay({ format }: Props) {
  return <ZoneOverlay format={format} zones={ENVELOPE_DOCUMENT_ZONES} />
}

export { ENVELOPE_DOCUMENT_ZONES }
