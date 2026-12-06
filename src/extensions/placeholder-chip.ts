import { Node, mergeAttributes } from '@tiptap/core'

export type PlaceholderChipOptions = {
  /** Map of field key → display label, e.g. { vorname: 'Vorname' } */
  fieldLabels: Record<string, string>
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    placeholderChip: {
      insertPlaceholderChip: (field: string) => ReturnType
    }
  }
}

export const PlaceholderChip = Node.create<PlaceholderChipOptions>({
  name: 'placeholderChip',
  group: 'inline',
  inline: true,
  atom: true,

  addOptions() {
    return { fieldLabels: {} }
  },

  addAttributes() {
    return {
      field: { default: null, parseHTML: (el) => el.getAttribute('data-placeholder') },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-placeholder]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    const field = node.attrs.field as string
    const label = this.options.fieldLabels[field] ?? field
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-placeholder': field,
        class: 'placeholder-chip',
        contenteditable: 'false',
      }),
      label,
    ]
  },

  addCommands() {
    return {
      insertPlaceholderChip:
        (field: string) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { field } }),
    }
  },
})
