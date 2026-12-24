import { strToU8, type Unzipped } from 'fflate'
import { nodes, attr, xml, rel, letters } from './read'

// Some Sheets exports anchor two independent threads at A1. Excel rejects the
// duplicate note records. Only handle the exact layout verified in Excel.
export function commentFix(files: Unzipped): { message: string; parts?: Unzipped } | undefined {
  const path = 'xl/comments1.xml'
  if (!files[path]) return
  const comments = xml(files[path])
  const notes = nodes(comments, 'comment')
  const roots = notes.filter((note) => attr(note, 'ref') === 'A1')
  if (roots.length < 2) return
  const threadsPath = 'xl/threadedComments/threadedComment1.xml'
  const drawingPath = 'xl/drawings/vmlDrawing1.vml'
  const blocked = {
    message: 'Multiple comments share A1. A separate log is required for this workbook.',
  }
  if (roots.length !== 2 || !files[threadsPath] || !files[drawingPath]) return blocked
  const threadDoc = xml(files[threadsPath]),
    drawing = xml(files[drawingPath])
  const firstSheet = nodes(xml(files['xl/workbook.xml']), 'sheet')[0]
  const refs = nodes(xml(files['xl/_rels/workbook.xml.rels']), 'Relationship')
  const rid = firstSheet.getAttributeNS(rel, 'id')
  if (
    attr(firstSheet, 'name') !== 'For Verification' ||
    !refs.some((r) => attr(r, 'Id') === rid && attr(r, 'Target').endsWith('worksheets/sheet1.xml'))
  )
    return blocked
  const sheet = xml(files['xl/worksheets/sheet1.xml'])
  const refs1 = nodes(xml(files['xl/worksheets/_rels/sheet1.xml.rels']), 'Relationship')
  if (
    ![path, threadsPath, drawingPath].every((p) =>
      refs1.some((r) => attr(r, 'Target').endsWith(p.slice(3))),
    )
  )
    return blocked
  const empty = nodes(sheet, 'c').find((c) => attr(c, 'r') === 'D1')
  if (
    !empty ||
    empty.childElementCount ||
    notes.some((n) => attr(n, 'ref') === 'D1') ||
    nodes(sheet, 'mergeCell').length
  )
    return blocked
  const note = roots[1]
  const id = note.getAttributeNS(
    'http://schemas.microsoft.com/office/spreadsheetml/2014/revision',
    'uid',
  )
  const threads = nodes(threadDoc, 'threadedComment')
  const thread = threads.find((t) => id && attr(t, 'id') === id && attr(t, 'ref') === 'A1')
  const shapes = nodes(drawing, 'ClientData').filter(
    (t) =>
      attr(t, 'ObjectType') === 'Note' &&
      nodes(t, 'Row')[0]?.textContent === '0' &&
      nodes(t, 'Column')[0]?.textContent === '0',
  )
  if (!thread || shapes.length !== 2) return blocked
  const encode = (doc: Document) => strToU8(new XMLSerializer().serializeToString(doc))
  note.setAttribute('ref', 'D1')
  for (const t of threads) if (t === thread || attr(t, 'parentId') === id) t.setAttribute('ref', 'D1')
  nodes(shapes[1], 'Column')[0].textContent = String(letters.indexOf('D'))
  const anchor = nodes(shapes[1], 'Anchor')[0]
  if (anchor?.textContent)
    anchor.textContent = anchor.textContent
      .split(',')
      .map((x, i) => (i === 0 || i === 4 ? String(Number(x) + 3) : x))
      .join(',')
  return {
    message:
      'Excel cannot open two comment threads at For Verification!A1. In the downloaded copy only, move one thread to empty D1 and preserve both conversations?',
    parts: {
      [path]: encode(comments),
      [threadsPath]: encode(threadDoc),
      [drawingPath]: encode(drawing),
    },
  }
}
