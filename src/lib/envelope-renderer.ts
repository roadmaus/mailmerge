import type { TemplateElement, EnvelopeContact } from '@/lib/api'
import type { EnvelopeFormat } from '@/lib/envelope-formats'
import { renderElements } from '@/lib/template-html'

export function renderEnvelopesToHtml(
  elements: TemplateElement[],
  format: EnvelopeFormat,
  contacts: EnvelopeContact[],
): string {
  const pages = contacts.map((contact) => {
    const els = renderElements(elements, contact)
    return `<div class="page" style="position:relative;width:${format.width}mm;height:${format.height}mm;overflow:hidden;page-break-after:always">${els}</div>`
  }).join('\n')

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Umschläge drucken</title>
<style>
  @page {
    size: ${format.width}mm ${format.height}mm;
    margin: 0;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { margin: 0; padding: 0; }
  .page { position: relative; width: ${format.width}mm; height: ${format.height}mm; overflow: hidden; }
  .page:last-child { page-break-after: auto; }
  @media screen {
    body { background: #e5e5e5; display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 20px; }
    .page { background: white; box-shadow: 0 2px 8px rgba(0,0,0,0.15); }
  }
</style>
</head>
<body>${pages}</body>
</html>`
}

export function renderSinglePreviewHtml(
  elements: TemplateElement[],
  format: EnvelopeFormat,
  contact: EnvelopeContact,
): string {
  const els = renderElements(elements, contact)
  return `<div style="position:relative;width:${format.width}mm;height:${format.height}mm;overflow:hidden;background:white">${els}</div>`
}
