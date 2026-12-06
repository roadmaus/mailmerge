import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Eye, EyeOff, Grid3X3, Magnet, Maximize2, Printer, Redo2, Undo2, ZoomIn, ZoomOut, ChevronDown } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { EnvelopeCanvas } from '@/components/envelope/canvas'
import { ElementToolbar } from '@/components/envelope/element-toolbar'
import { PropertiesPanel } from '@/components/envelope/properties-panel'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ENVELOPE_FORMATS, SMART_BLOCKS, POSTAL_ZONES, getZoneRect } from '@/lib/envelope-formats'
import { validateTemplate, type ValidationIssue } from '@/lib/envelope-validation'
import { uiDe } from '@/lib/i18n_de'
import { BatchPrintDialog } from '@/components/envelope/batch-print-dialog'
import {
  getEnvelopeTemplate,
  updateEnvelopeTemplate,
  listSystemFonts,
  type EnvelopeTemplate,
  type TemplateElement,
} from '@/lib/api'
import { ensureFont, ensureFontsForElements } from '@/lib/font-loader'
import { useHistory } from '@/lib/use-history'

export default function UmschlagEditorPage() {
  const t = uiDe.umschlaege
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [template, setTemplate] = useState<EnvelopeTemplate | null>(null)
  const history = useHistory<TemplateElement>([])
  const elements = history.items
  const { push, undo, redo, reset } = history
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showZones, setShowZones] = useState(false)
  const [showGrid, setShowGrid] = useState(false)
  const [snapGrid, setSnapGrid] = useState(false)
  const [zoom, setZoom] = useState(() => {
    if (!id) return 300
    const stored = localStorage.getItem(`envelope-zoom-${id}`)
    return stored ? Number(stored) : 300
  })
  const [autoFit, setAutoFit] = useState(() => {
    if (!id) return true
    return !localStorage.getItem(`envelope-zoom-${id}`)
  })
  const [systemFonts, setSystemFonts] = useState<string[]>([])
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([])
  const [snapToZones, setSnapToZones] = useState(false)
  const [showPrintDialog, setShowPrintDialog] = useState(false)

  useEffect(() => {
    if (!id) return
    getEnvelopeTemplate(id)
      .then((tpl) => {
        setTemplate(tpl)
        try {
          const els = JSON.parse(tpl.templateJson) as TemplateElement[]
          reset(els)
          ensureFontsForElements(els)
        } catch { reset([]) }
      })
      .catch(() => toast.error('Vorlage konnte nicht geladen werden.'))
  }, [id, reset])

  useEffect(() => {
    listSystemFonts().then(setSystemFonts).catch(() => {})
  }, [])

  const handleZoomChange = useCallback((newZoom: number) => {
    setZoom(newZoom)
    if (id) localStorage.setItem(`envelope-zoom-${id}`, String(newZoom))
  }, [id])

  const handleManualZoom = useCallback((newZoom: number) => {
    setAutoFit(false)
    handleZoomChange(newZoom)
  }, [handleZoomChange])

  const handleFitZoom = useCallback(() => {
    setAutoFit(true)
    if (id) localStorage.removeItem(`envelope-zoom-${id}`)
  }, [id])

  const handleFormatChange = useCallback((newFormatId: string) => {
    if (!template || newFormatId === template.formatId) return
    const oldFormat = ENVELOPE_FORMATS.find((f) => f.id === template.formatId)
    const newFormat = ENVELOPE_FORMATS.find((f) => f.id === newFormatId)
    if (!oldFormat || !newFormat) return

    const scaleX = newFormat.width / oldFormat.width
    const scaleY = newFormat.height / oldFormat.height
    const repositioned = elements.map((el) => ({
      ...el,
      x: el.x * scaleX,
      y: el.y * scaleY,
    }))

    push(repositioned)
    setTemplate({ ...template, formatId: newFormatId })
    updateEnvelopeTemplate(template.id, template.name, template.description, newFormatId, JSON.stringify(repositioned))
      .catch(() => toast.error('Format konnte nicht gespeichert werden.'))
  }, [template, elements, push])

  const format = ENVELOPE_FORMATS.find((f) => f.id === template?.formatId) ?? ENVELOPE_FORMATS[0]
  const selectedElement = elements.find((e) => e.id === selectedId) ?? null

  useEffect(() => {
    setValidationIssues(validateTemplate(elements, format))
  }, [elements, format])

  const createElement = useCallback((type: TemplateElement['type'], x: number, y: number, extra?: Partial<TemplateElement>) => {
    const newEl: TemplateElement = {
      id: crypto.randomUUID(),
      type,
      x, y,
      width: type === 'image' ? 30 : 60,
      height: type === 'image' ? 30 : 10,
      fontFamily: 'Arial',
      fontSize: 10,
      fontWeight: 'normal',
      fontStyle: 'normal',
      color: '#000000',
      textAlign: 'left',
      ...(type === 'text' ? { textContent: 'Text' } : {}),
      ...extra,
    }
    push((prev) => [...prev, newEl])
    setSelectedId(newEl.id)
  }, [push])

  const handleCanvasClick = useCallback(() => {
    setSelectedId(null)
  }, [])

  const handleDropElement = useCallback((type: string, field: string | undefined, x: number, y: number) => {
    if (type === 'text') createElement('text', x, y)
    else if (type === 'placeholder' && field) createElement('placeholder', x, y, { placeholderField: field })
  }, [createElement])

  // Move a single ungrouped element
  const handleMoveElement = useCallback((elId: string, x: number, y: number) => {
    push((prev) => prev.map((e) => e.id === elId ? { ...e, x, y } : e))
  }, [push])

  // Move an entire group by delta
  const handleMoveGroup = useCallback((groupId: string, dx: number, dy: number) => {
    push((prev) => prev.map((e) => e.groupId === groupId
      ? { ...e, x: Math.max(0, e.x + dx), y: Math.max(0, e.y + dy) }
      : e
    ))
  }, [push])

  const handleResizeElement = useCallback((elId: string, updates: { x?: number; y?: number; width?: number; height?: number }) => {
    push((prev) => prev.map((e) => e.id === elId ? { ...e, ...updates } : e))
  }, [push])

  // Recompact group: set y-positions sequentially from the topmost element
  const recompactGroup = (els: TemplateElement[], groupId: string): TemplateElement[] => {
    const members = els.filter((e) => e.groupId === groupId).sort((a, b) => a.y - b.y)
    if (members.length === 0) return els
    const startY = members[0].y
    const h = members[0].height || 6
    const yMap = new Map(members.map((m, i) => [m.id, startY + i * h]))
    return els.map((e) => {
      const newY = yMap.get(e.id)
      return newY !== undefined ? { ...e, y: newY } : e
    })
  }

  const handleUpdateElement = (updates: Partial<TemplateElement>) => {
    if (!selectedId) return
    if (updates.fontFamily) ensureFont(updates.fontFamily)
    const sel = elements.find((e) => e.id === selectedId)
    if (sel?.groupId) {
      push((prev) => prev.map((e) => e.groupId === sel.groupId ? { ...e, ...updates } : e))
    } else {
      push((prev) => prev.map((e) => e.id === selectedId ? { ...e, ...updates } : e))
    }
  }

  const handleUpdateSingleElement = (elementId: string, updates: Partial<TemplateElement>) => {
    if (updates.fontFamily) ensureFont(updates.fontFamily)
    push((prev) => prev.map((e) => e.id === elementId ? { ...e, ...updates } : e))
  }

  const handleRemoveFromGroup = (elementId: string) => {
    const el = elements.find((e) => e.id === elementId)
    push((prev) => {
      let remaining = prev.filter((e) => e.id !== elementId)
      if (el?.groupId) {
        const groupMembers = remaining.filter((e) => e.groupId === el.groupId)
        if (groupMembers.length === 1) {
          remaining = remaining.map((e) => e.id === groupMembers[0].id ? { ...e, groupId: undefined } : e)
        } else if (groupMembers.length > 1) {
          remaining = recompactGroup(remaining, el.groupId)
        }
      }
      return remaining
    })
    if (selectedId === elementId) {
      const sibling = el?.groupId ? elements.find((e) => e.groupId === el.groupId && e.id !== elementId) : null
      setSelectedId(sibling?.id ?? null)
    }
  }

  const handleRemoveTokenFromElement = (elementId: string, token: string) => {
    const el = elements.find((e) => e.id === elementId)
    if (!el?.placeholderField) return
    const remaining = (el.placeholderField.match(/\{\{[^}]+\}\}/g) ?? []).filter((t) => t !== token)
    if (remaining.length === 0) {
      // No tokens left — remove the whole element
      handleRemoveFromGroup(elementId)
    } else {
      push((prev) => prev.map((e) => e.id === elementId ? { ...e, placeholderField: remaining.join(' ') } : e))
    }
  }

  const handleAddToGroup = (field: string) => {
    if (!selectedElement?.groupId) return
    const groupEls = elements.filter((e) => e.groupId === selectedElement.groupId).sort((a, b) => a.y - b.y)
    const lastEl = groupEls[groupEls.length - 1]
    const h = lastEl.height || 6
    const newEl: TemplateElement = {
      id: crypto.randomUUID(),
      type: 'placeholder',
      x: lastEl.x,
      y: lastEl.y + h,
      width: lastEl.width,
      height: lastEl.height,
      fontFamily: lastEl.fontFamily,
      fontSize: lastEl.fontSize,
      fontWeight: lastEl.fontWeight,
      fontStyle: lastEl.fontStyle,
      color: lastEl.color,
      textAlign: lastEl.textAlign,
      groupId: selectedElement.groupId,
      placeholderField: field,
    }
    push((prev) => [...prev, newEl])
  }

  const handleReorderGroup = (orderedIds: string[]) => {
    if (!selectedElement?.groupId) return
    push((prev) => {
      const groupEls = prev.filter((e) => e.groupId === selectedElement.groupId).sort((a, b) => a.y - b.y)
      const startY = groupEls[0].y
      const h = groupEls[0].height || 6
      const idToY = new Map(orderedIds.map((id, i) => [id, startY + i * h]))
      return prev.map((e) => {
        const newY = idToY.get(e.id)
        return newY !== undefined ? { ...e, y: newY } : e
      })
    })
  }

  const handleDeleteElement = useCallback(() => {
    if (!selectedId) return
    const el = elements.find((e) => e.id === selectedId)
    if (el?.groupId) {
      push((prev) => prev.filter((e) => e.groupId !== el.groupId))
    } else {
      push((prev) => prev.filter((e) => e.id !== selectedId))
    }
    setSelectedId(null)
  }, [selectedId, elements, push])

  const handleAddImage = useCallback((dataUri: string) => {
    createElement('image', 20, 20, { imageSrc: dataUri })
  }, [createElement])

  const handleAddLine = useCallback(() => {
    createElement('line', 20, 50, { width: 80, height: 0.5, lineDirection: 'horizontal', lineColor: '#000000', lineWidth: 1 })
  }, [createElement])

  const handleDuplicateElement = useCallback(() => {
    if (!selectedElement) return
    if (selectedElement.groupId) {
      const groupEls = elements.filter((e) => e.groupId === selectedElement.groupId)
      const newGroupId = crypto.randomUUID()
      const newEls = groupEls.map((e) => ({ ...e, id: crypto.randomUUID(), groupId: newGroupId, x: e.x + 2, y: e.y + 2 }))
      push((prev) => [...prev, ...newEls])
      setSelectedId(newEls[0].id)
    } else {
      const newEl: TemplateElement = { ...selectedElement, id: crypto.randomUUID(), x: selectedElement.x + 2, y: selectedElement.y + 2 }
      push((prev) => [...prev, newEl])
      setSelectedId(newEl.id)
    }
  }, [selectedElement, elements, push])

  const handleAddSmartBlock = useCallback((blockId: string) => {
    const block = SMART_BLOCKS.find((b) => b.id === blockId)
    if (!block) return
    const groupId = crypto.randomUUID()
    const newEls = block.createElements(format).map((el) => ({
      ...el,
      id: crypto.randomUUID(),
      groupId,
    })) as TemplateElement[]
    push((prev) => [...prev, ...newEls])
    if (newEls.length > 0) setSelectedId(newEls[0].id)
  }, [format, push])

  const handleAddText = useCallback(() => {
    createElement('text', format.width / 2 - 30, format.height / 2 - 5, { textContent: 'Text' })
  }, [createElement, format])

  const handleAddPlaceholder = useCallback((field: string) => {
    const zone = getZoneRect(POSTAL_ZONES.find((z) => z.id === 'lesezone')!, format)
    createElement('placeholder', zone.x + 5, zone.y + zone.height / 2, { placeholderField: field, width: 85, fontSize: 11 })
  }, [createElement, format])

  const handleAddFrankierwelle = useCallback((variantId: string) => {
    createElement('frankierwelle', format.width - 74, 0, { width: 65, height: 35, frankierwelleVariant: variantId })
  }, [createElement, format])

  // Autosave: debounce 500ms after any element change
  const initialLoadDone = useRef(false)
  useEffect(() => {
    if (!template) return
    if (!initialLoadDone.current) {
      initialLoadDone.current = true
      return
    }
    const timer = setTimeout(() => {
      updateEnvelopeTemplate(template.id, template.name, template.description, template.formatId, JSON.stringify(elements))
        .catch(() => toast.error('Automatisches Speichern fehlgeschlagen.'))
    }, 500)
    return () => clearTimeout(timer)
  }, [elements, template])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        const tag = (document.activeElement as HTMLElement)?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
        e.preventDefault()
        handleDeleteElement()
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [selectedId, handleDeleteElement, undo, redo])

  if (!template) return null

  return (
    <div className="fixed inset-0 top-[var(--header-height)] z-30 flex flex-col bg-background">
      {/* Header bar */}
      <div className="flex items-center gap-1.5 border-b border-border px-3 py-1.5 min-w-0">
        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => navigate('/umschlaege')} title={t.zurueck}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <span className="text-sm font-medium truncate">{template.name}</span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-6 px-2 text-xs text-muted-foreground shrink-0 gap-1">
              {format.name}
              <ChevronDown className="h-3 w-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {ENVELOPE_FORMATS.map((f) => (
              <DropdownMenuItem
                key={f.id}
                onClick={() => handleFormatChange(f.id)}
                className={f.id === format.id ? 'bg-accent' : ''}
              >
                <span className="font-medium">{f.name}</span>
                <span className="ml-2 text-xs text-muted-foreground">{f.width}×{f.height}mm</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="ml-auto flex items-center gap-1 shrink-0">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={undo} title={t.rueckgaengig}>
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={redo} title={t.wiederherstellen}>
            <Redo2 className="h-4 w-4" />
          </Button>
          <div className="w-px h-5 bg-border mx-1" />
          <Button variant={showGrid ? 'default' : 'ghost'} size="icon" className="h-8 w-8" onClick={() => { setShowGrid((v) => !v); setSnapGrid((v) => !v) }} title={t.raster}>
            <Grid3X3 className="h-4 w-4" />
          </Button>
          <Button variant={snapToZones ? 'default' : 'ghost'} size="icon" className="h-8 w-8" onClick={() => setSnapToZones((v) => !v)} title="An Postzonen einrasten">
            <Magnet className="h-4 w-4" />
          </Button>
          <Button variant={showZones ? 'default' : 'ghost'} size="icon" className="h-8 w-8" onClick={() => setShowZones((v) => !v)} title={t.postzonen}>
            {showZones ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </Button>
          <div className="w-px h-5 bg-border mx-1" />
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleManualZoom(Math.max(25, zoom - 25))} title="Verkleinern">
            <ZoomOut className="h-4 w-4" />
          </Button>
          <input type="range" min={25} max={500} step={25} value={zoom} className="zoom-slider w-20 h-6 cursor-pointer" onChange={(e) => handleManualZoom(+e.target.value)} />
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleManualZoom(Math.min(500, zoom + 25))} title="Vergrößern">
            <ZoomIn className="h-4 w-4" />
          </Button>
          <span className="text-xs w-8 text-right tabular-nums">{zoom}%</span>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={handleFitZoom} title="Einpassen">
            <Maximize2 className="h-4 w-4" />
          </Button>
          <div className="w-px h-5 bg-border mx-1" />
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setShowPrintDialog(true)} title={t.drucken}>
            <Printer className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Body: toolbar + canvas + properties */}
      <div className="flex flex-1 overflow-hidden min-w-0">
        <ElementToolbar
          onAddSmartBlock={handleAddSmartBlock}
          onAddText={handleAddText}
          onAddPlaceholder={handleAddPlaceholder}
          onAddImage={handleAddImage}
          onAddFrankierwelle={handleAddFrankierwelle}
          onAddLine={handleAddLine}
        />

        <EnvelopeCanvas
          format={format}
          elements={elements}
          selectedId={selectedId}
          showPostalZones={showZones}
          showGrid={showGrid}
          zoom={zoom}
          snapToGrid={snapGrid}
          snapToZones={snapToZones}
          onSelectElement={setSelectedId}
          onCanvasClick={handleCanvasClick}
          onMoveElement={handleMoveElement}
          onMoveGroup={handleMoveGroup}
          onResizeElement={handleResizeElement}
          onDropElement={handleDropElement}
          autoFit={autoFit}
          onZoomChange={handleZoomChange}
          onManualZoom={handleManualZoom}
          validationIssues={validationIssues}
        />

        <PropertiesPanel
          element={selectedElement}
          elements={elements}
          systemFonts={systemFonts}
          onChange={handleUpdateElement}
          onDelete={handleDeleteElement}
          onDuplicate={handleDuplicateElement}
          onRemoveFromGroup={handleRemoveFromGroup}
          onRemoveTokenFromElement={handleRemoveTokenFromElement}
          onAddToGroup={handleAddToGroup}
          onReorderGroup={handleReorderGroup}
          onUpdateSingle={handleUpdateSingleElement}
        />
      </div>

      <BatchPrintDialog
        open={showPrintDialog}
        onOpenChange={setShowPrintDialog}
        preselectedTemplateId={id}
        currentElements={elements}
        currentFormatId={format.id}
      />
    </div>
  )
}
