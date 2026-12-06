import { getLabelFormat } from '@/lib/label-formats'
import { TemplateCardPreview } from '@/components/editor/template-card-preview'

export function LabelCardPreview({ templateId, formatId }: { templateId: string; formatId: string }) {
  const format = getLabelFormat(formatId)
  if (!format) return null
  return <TemplateCardPreview templateId={templateId} width={format.labelWidth} height={format.labelHeight} />
}
