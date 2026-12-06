import { ENVELOPE_FORMATS } from '@/lib/envelope-formats'
import { TemplateCardPreview } from '@/components/editor/template-card-preview'

export function EnvelopeCardPreview({ templateId, formatId }: { templateId: string; formatId: string }) {
  const format = ENVELOPE_FORMATS.find(f => f.id === formatId)
  if (!format) return null
  return <TemplateCardPreview templateId={templateId} width={format.width} height={format.height} />
}
