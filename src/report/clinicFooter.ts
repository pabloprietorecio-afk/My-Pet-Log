import QRCode from 'qrcode'
import type { jsPDF } from 'jspdf'
import { clinicWeb } from '../clinic/web'
import { tl } from '../i18n'
import { esc } from '../charts/svg'
import { pdfSafe } from './pdfText'

const message = () => tl('¿Eres veterinario? Consulta las fichas compartidas desde tu ordenador sin instalar nada.')
export const clinicText = () => [tl('Mimuko Profesional'), message(), clinicWeb].join('\n')

// El QR se genera sin red y solo contiene la portada pública, incluso en informes privados.
const matrix = QRCode.create(clinicWeb).modules
const side = matrix.size + 8
function drawCode(square: (x: number, y: number) => void) {
  for (let y = 0; y < matrix.size; y++)
    for (let x = 0; x < matrix.size; x++)
      if (matrix.get(y, x)) square(x + 4, y + 4)
}

export function clinicHtml() {
  let path = ''
  drawCode((x, y) => { path += `M${x} ${y}h1v1h-1z` })
  return `<footer style="break-inside:avoid;display:flex;align-items:center;gap:14px;padding:14px;background:#eff7f5;color:#164645;border-radius:12px;margin-top:18px">
    <div style="flex:1;overflow-wrap:anywhere"><strong>${esc(tl('Mimuko Profesional'))}</strong><br>${esc(message())}<br>
    <a href="${clinicWeb}" target="_blank" rel="noopener noreferrer" style="color:#005754">${clinicWeb}</a></div>
    <svg aria-hidden="true" width="100" height="100" viewBox="0 0 ${side} ${side}" style="flex:none" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="${path}" fill="black"/></svg>
  </footer>`
}

// Bloque de 32 mm en A4, fuera del texto clínico y de la firma.
export function clinicPdf(doc: jsPDF, y: number) {
  doc.setFillColor(239, 247, 245).roundedRect(16, y, 178, 32, 3, 3, 'F')
  doc.setTextColor(22, 70, 69).setFont('helvetica', 'bold').setFontSize(12)
  doc.text(pdfSafe(tl('Mimuko Profesional')), 21, y + 7)
  doc.setFont('helvetica', 'normal').setFontSize(9.5)
  doc.text(pdfSafe(message()), 21, y + 14, { maxWidth: 136 })
  doc.textWithLink(clinicWeb, 21, y + 26, { url: clinicWeb })
  doc.setFillColor(255, 255, 255).rect(163, y + 2, 28, 28, 'F')
  const unit = 28 / side
  doc.setFillColor(0, 0, 0)
  drawCode((x, row) => { doc.rect(163 + x * unit, y + 2 + row * unit, unit, unit, 'F') })
}
