import * as XLSX from 'xlsx'

function sanitizeCsvValue(value: string): string {
  return /^[=+\-@|%]/.test(value) ? '\t' + value : value
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 100)
}

export function buildCsv(headers: string[], rows: (string | number)[][]): string {
  const BOM = '﻿'
  return (
    BOM +
    [headers, ...rows]
      .map(row => row.map(cell => `"${sanitizeCsvValue(String(cell)).replace(/"/g, '""')}"`).join(','))
      .join('\n')
  )
}

export function exportToCsv(headers: string[], rows: (string | number)[][], filenameBase: string) {
  const blob = new Blob([buildCsv(headers, rows)], { type: 'text/csv;charset=utf-8;' })
  triggerDownload(blob, `${filenameBase}.csv`)
}

export function exportToExcel(headers: string[], rows: (string | number)[][], filenameBase: string, sheetName = 'Feuille1') {
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sheetName)
  XLSX.writeFile(wb, `${filenameBase}.xlsx`)
}

export function exportToText(content: string, filenameBase: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' })
  triggerDownload(blob, `${filenameBase}.txt`)
}

export function exportToExcelFeuilles(
  feuilles: { nom: string; headers: string[]; rows: (string | number)[][] }[],
  filenameBase: string,
) {
  const wb = XLSX.utils.book_new()
  for (const f of feuilles) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([f.headers, ...f.rows]), f.nom)
  }
  XLSX.writeFile(wb, `${filenameBase}.xlsx`)
}
