import { PLACEHOLDER_FIELDS, FRANKIERWELLE_VARIANTS } from '@/lib/envelope-formats'
import type { TemplateElement } from '@/lib/api'
import { EditorPropertiesPanel } from '@/components/editor/properties-panel'

type Props = {
  element: TemplateElement | null
  elements: TemplateElement[]
  systemFonts: string[]
  onChange: (updates: Partial<TemplateElement>) => void
  onDelete: () => void
  onDuplicate: () => void
  onRemoveFromGroup: (elementId: string) => void
  onRemoveTokenFromElement: (elementId: string, token: string) => void
  onAddToGroup: (field: string) => void
  onReorderGroup: (orderedIds: string[]) => void
  onUpdateSingle: (elementId: string, updates: Partial<TemplateElement>) => void
}

export function PropertiesPanel(props: Props) {
  return (
    <EditorPropertiesPanel
      {...props}
      placeholderFields={[...PLACEHOLDER_FIELDS]}
      frankierwelleVariants={[...FRANKIERWELLE_VARIANTS]}
    />
  )
}
