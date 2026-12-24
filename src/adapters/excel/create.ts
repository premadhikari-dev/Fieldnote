import { strToU8, zipSync } from 'fflate'
import type { WorkbookLayout } from '../../core/types'
import { columns, letters, ns, pkg, rel, readWorkbook } from './read'

export function blankWorkbook(layout: Exclude<WorkbookLayout, 'legacy'>) {
  const compact = layout === 'compact'
  const header = compact ? 1 : 2
  const widths = compact
    ? [10.25, 24.38, 63.5, 10, 36.38, 26.75, 25.38, 22.88, 14.38]
    : [15, 50.13, 53.38, 11.5, 27.25, 37.13, 31.75, 11.38, 27.25, 27.25]
  const headers = columns[layout]
    .map(
      (v, i) => '<c r="' + letters[i] + header + '" s="1" t="inlineStr"><is><t>' + v + '</t></is></c>',
    )
    .join('')
  const empty = widths
    .map((_, i) => '<c r="' + letters[i] + (header + 1) + '" s="' + (i === 0 ? 3 : 2) + '"/>')
    .join('')
  const cols = widths
    .map(
      (w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>',
    )
    .join('')
  const content = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
  const style = (font: number, fill: number, num = 0) =>
    `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyAlignment="1" applyFont="1" applyFill="1" applyNumberFormat="1"><alignment vertical="center" wrapText="1"/></xf>`
  const files: Record<string, string> = {
    '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${content}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${content}styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${content}worksheet+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="GBP" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${ns}" xmlns:r="${rel}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${header}" topLeftCell="A${header + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData><row r="${header}" ht="34" customHeight="1">${headers}</row><row r="${header + 1}">${empty}</row></sheetData></worksheet>`,
    'xl/styles.xml': `<styleSheet xmlns="${ns}"><numFmts count="1"><numFmt numFmtId="164" formatCode="${compact ? 'mmm - d' : 'mmm d'}"/></numFmts>
    <fonts count="2"><font><sz val="11"/><name val="Lexend"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Lexend"/></font></fonts>
    <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="${compact ? 'FF4285F4' : 'FF4A86E8'}"/><bgColor indexed="64"/></patternFill></fill></fills>
    <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${style(1, 2)}${style(0, 0)}${style(0, 0, 164)}</cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  }
  return readWorkbook(
    zipSync(Object.fromEntries(Object.entries(files).map(([p, v]) => [p, strToU8(v)]))),
  )
}
