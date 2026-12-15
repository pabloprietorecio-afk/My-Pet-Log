import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

/** Reúne las celdas que se imprimen a la misma altura, aunque el PDF las almacene por columnas. */
export async function invoicePdfText(data: ArrayBuffer): Promise<string> {
  const task = getDocument({ data, useSystemFonts: false })
  try {
    const pdf = await task.promise
    const text: string[] = []
    const pages = Array.from({ length: Math.min(pdf.numPages, 8) }, (_, i) => i + 1)
    if (pdf.numPages > pages.length) pages[pages.length - 1] = pdf.numPages
    for (const number of pages) {
      const page = await pdf.getPage(number)
      const viewport = page.getViewport({ scale: 1 })
      const content = await page.getTextContent()
      const cells = content.items.flatMap(item => {
        if (!('str' in item) || !item.str.trim()) return []
        const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5])
        return [{ x, y, height: item.height, text: item.str.trim() }]
      }).sort((a, b) => a.y - b.y || a.x - b.x)
      let row: typeof cells = []
      const flush = () => {
        if (row.length) text.push(row.sort((a, b) => a.x - b.x).map(cell => cell.text).join('  '))
        row = []
      }
      for (const cell of cells) {
        if (row.length && cell.y - row[0].y > Math.max(1.5, Math.min(row[0].height, cell.height) * 0.45)) flush()
        row.push(cell)
      }
      flush()
      page.cleanup()
    }
    return text.join('\n')
  } finally {
    await task.destroy()
  }
}
