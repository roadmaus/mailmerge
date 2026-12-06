import type { TemplateElement } from '@/lib/api'

export type DocumentFormat = {
  id: string
  name: string
  width: number  // mm
  height: number // mm
  description: string
}

export type DocumentZone = {
  id: string
  name: string
  description: string
  color: string
  restrictionLevel: 'forbidden' | 'restricted' | 'free' | 'info'
  getRect: (format: DocumentFormat) => { x: number; y: number; width: number; height: number }
}

export type DocumentSmartBlock = {
  id: string
  name: string
  description: string
  icon: string
  createElements: (format: DocumentFormat) => Omit<TemplateElement, 'id'>[]
}

export type FoldMark = {
  y: number // mm from top
  label?: string
}

export type EditorConfig = {
  formats: DocumentFormat[]
  zones: DocumentZone[]
  smartBlocks: DocumentSmartBlock[]
  foldMarks?: FoldMark[]
  allowFrankierwelle: boolean
  allowFormatChange: boolean
  allowLineElements: boolean
  allowImageElements: boolean
}
