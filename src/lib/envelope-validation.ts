import type { TemplateElement } from '@/lib/api'
import type { EnvelopeFormat } from '@/lib/envelope-formats'
import { FRANKIERWELLE_VARIANTS, POSTAL_ZONES, getZoneRect } from '@/lib/envelope-formats'

export type ValidationIssue = {
  severity: 'error' | 'warning'
  elementId: string
  zoneId: string
  message: string
}

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

export function validateTemplate(elements: TemplateElement[], format: EnvelopeFormat): ValidationIssue[] {
  const issues: ValidationIssue[] = []

  for (const el of elements) {
    if (el.type === 'frankierwelle') {
      const variant = FRANKIERWELLE_VARIANTS.find((v) => v.id === el.frankierwelleVariant)
      if (variant && !variant.standalone) {
        issues.push({
          severity: 'warning',
          elementId: el.id,
          zoneId: 'frankierzone',
          message: `Frankierwelle „${variant.name}“ ist seit 01.01.2026 keine gültige Frankierung mehr. Bitte entfernen — beim Frankierservice druckt die Post den Matrixcode in die Frankierzone.`,
        })
      }
    }

    const elRect = { x: el.x, y: el.y, width: el.width, height: el.height }

    for (const zone of POSTAL_ZONES) {
      const zoneRect = getZoneRect(zone, format)
      if (zoneRect.width <= 0 || zoneRect.height <= 0) continue
      if (!rectsOverlap(elRect, zoneRect)) continue

      if (zone.restrictionLevel === 'forbidden') {
        issues.push({
          severity: 'error',
          elementId: el.id,
          zoneId: zone.id,
          message: `Element überlappt mit ${zone.name} — dieser Bereich muss frei bleiben.`,
        })
      } else if (zone.restrictionLevel === 'restricted' && zone.id === 'frankierzone' && el.type !== 'frankierwelle') {
        issues.push({
          severity: 'warning',
          elementId: el.id,
          zoneId: zone.id,
          message: `Element überlappt mit ${zone.name} — dieser Bereich ist für die Frankierung reserviert.`,
        })
      }
    }
  }

  return issues
}
