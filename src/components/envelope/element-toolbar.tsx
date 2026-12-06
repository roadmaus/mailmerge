import { SMART_BLOCKS, PLACEHOLDER_FIELDS, PLACEHOLDER_FIELD_GROUPS, FRANKIERWELLE_VARIANTS_ADDABLE } from '@/lib/envelope-formats'
import { EditorElementToolbar } from '@/components/editor/element-toolbar'

type Props = {
  onAddSmartBlock: (blockId: string) => void
  onAddText: () => void
  onAddPlaceholder: (field: string) => void
  onAddImage: (dataUri: string) => void
  onAddFrankierwelle: (variantId: string) => void
  onAddLine: () => void
}

export function ElementToolbar({ onAddSmartBlock, onAddText, onAddPlaceholder, onAddImage, onAddFrankierwelle, onAddLine }: Props) {
  return (
    <EditorElementToolbar
      smartBlocks={SMART_BLOCKS}
      placeholderFields={[...PLACEHOLDER_FIELDS]}
      placeholderFieldGroups={PLACEHOLDER_FIELD_GROUPS}
      frankierwelleVariants={[...FRANKIERWELLE_VARIANTS_ADDABLE]}
      showFrankierwelle
      onAddSmartBlock={onAddSmartBlock}
      onAddText={onAddText}
      onAddPlaceholder={onAddPlaceholder}
      onAddImage={onAddImage}
      onAddFrankierwelle={onAddFrankierwelle}
      onAddLine={onAddLine}
    />
  )
}
