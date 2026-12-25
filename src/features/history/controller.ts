import { commentFix } from '../../adapters/excel/comments'
import panel from './panel.html?raw'
import type { Brief, HistoryRow, Store, Profile } from '../../core/types'
import { readWorkbook, columns, type Sheet, type Workbook } from '../../adapters/excel/read'
import { blankWorkbook } from '../../adapters/excel/create'
import { makeCopy } from '../../adapters/excel/write'
import { download, localDate } from '../../adapters/browser/download'
import { approvedImageFor } from '../../core/photos/matching'
import {
  collision,
  confirmed,
  external,
  indexHistory,
  normalize,
  reconcile,
} from '../../core/history/matching'

interface Calendar {
  profiles: () => Record<string, Profile>
  selected: () => string
  render: (options?: object) => void
}
type FileState = { book: Workbook; sheet: Sheet; name: string }
interface Session extends FileState {
  pending: HistoryRow[]
  index: ReturnType<typeof indexHistory>
  exported?: FileState
  fresh: boolean
}
const all = (s: Session) => [...s.sheet.rows, ...s.pending]
const counts = (s: Sheet) => {
  const live = s.rows.filter(confirmed).length
  return s.rows.length + ' records · ' + live + ' published · ' + (s.rows.length - live) + ' unconfirmed'
}
function session(file: FileState, pending: HistoryRow[] = [], fresh = false): Session {
  return { ...file, pending, index: indexHistory([...file.sheet.rows, ...pending]), fresh }
}
const dirty = (s?: Session) => !!s && (s.pending.length > 0 || s.fresh)

export function mountHistory(plans: Store, calendar: Calendar) {
  const sessions = new Map<string, Session>()
  document.getElementById('workspace')!.innerHTML = panel
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
  const dialog = el<HTMLDialogElement>('history')
  // Keep the dialog outside the hidden Posting sheet view so it can open from Start a plan too.
  if (dialog && dialog.parentElement !== document.body) document.body.appendChild(dialog)
  const location = el<HTMLSelectElement>('location')
  const chooser = el<HTMLInputElement>('excelFile')
  const sheetChoice = el<HTMLSelectElement>('sheetChoice')
  const form = el<HTMLFormElement>('postForm')
  const choices = el<HTMLSelectElement>('briefChoice')
  const search = el<HTMLInputElement>('historySearch')
  const field = (key: string) => form.elements.namedItem(key) as HTMLInputElement
  const active = () => sessions.get(location.value)
  const briefs = () =>
    plans.plans[plans.currentPlanId].posts.filter((p) => p.profileId === location.value)
  const label = (id: string) => {
    const p = calendar.profiles()[id]
    return p.name + ' · ' + (p.badge || p.location || p.short)
  }
  let preview: FileState | undefined
  let selected: Brief | undefined
  let busy = false
  const notice = (message = '') => {
    const box = el('historyNotice')
    box.textContent = message
    box.hidden = !message
    if (message) box.scrollIntoView({ block: 'center' })
  }
  function report(e: unknown) {
    notice(e instanceof Error ? e.message : 'Could not process the file.')
  }
  function refresh() {
    const pending = [...sessions.values()].reduce((a, b) => a + b.pending.length, 0)
    el('historySummary').textContent = sessions.size
      ? sessions.size +
        ' workbook' +
        (sessions.size === 1 ? '' : 's') +
        ' loaded · ' +
        pending +
        ' unsaved posts'
      : 'History not loaded · Open a local workbook or start a new one'
  }
  function match(p: Brief) {
    const hits = sessions.get(p.profileId)?.index.titles.get(normalize(p.title))
    if (!hits?.length) return ''
    const dated = hits
      .map((x) => x.date)
      .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))
      .sort()
      .at(-1)
    return (
      '<span class="history-match">Title in Excel · ' +
      hits.length +
      (dated ? ' · ' + dated : '') +
      (hits.some(confirmed) ? '' : ' · unconfirmed') +
      '</span>'
    )
  }
  function list() {
    const s = active()
    const container = el('historyList')
    container.replaceChildren()
    if (!s) return
    const query = search.value.toLowerCase().trim()
    const rows = all(s)
      .reverse()
      .filter((r) => [r.title, r.caption, r.keyword].some((t) => t.toLowerCase().includes(query)))
    for (const r of rows) {
      const item = document.createElement('details')
      const summary = document.createElement('summary')
      summary.textContent =
        (r.source ? 'Row ' + r.source : 'Unsaved') +
        ' · ' +
        (r.date || 'No date') +
        ' · ' +
        (r.title || 'No title') +
        ' · ' +
        (r.status || 'Unconfirmed')
      const text = document.createElement('p')
      text.textContent = [
        r.caption,
        r.keyword,
        r.target,
        r.image,
        r.targets?.image,
        r.coordinates,
        r.link,
      ]
        .filter(Boolean)
        .join('\n\n')
      item.append(summary, text)
      if (!r.source) {
        const remove = document.createElement('button')
        remove.className = 'btn'
        remove.textContent = 'Remove unsaved entry'
        remove.onclick = () => {
          if (!confirm('Discard this pending record?')) return
          s.pending = s.pending.filter((v) => v !== r)
          changed(s)
        }
        item.append(remove)
      }
      container.append(item)
    }
    if (!rows.length) container.textContent = 'No records to show.'
  }
  function redraw() {
    const s = active()
    el('loaded').hidden = !s || !!preview
    el('preview').hidden = !preview
    location.disabled = !!preview || busy || !form.hidden
    el<HTMLButtonElement>('chooseFile').disabled = !!preview || busy || !form.hidden
    el<HTMLButtonElement>('newBook').disabled = !!preview || busy || !form.hidden
    refresh()
    el<HTMLSelectElement>('newLayout').disabled = !!preview || busy || !form.hidden
    if (!s || preview) return
    el('fileInfo').textContent = s.name + '  /  ' + s.sheet.name + ' · ' + s.sheet.layout
    el('totals').textContent =
      counts(s.sheet) + ' · ' + s.pending.length + ' unsaved' + (s.fresh ? ' · New workbook' : '')
    el('recordPost').hidden = !!s.sheet.blocker || !form.hidden
    el('saveBook').hidden = !!s.sheet.blocker || !form.hidden
    el('separate').hidden = !s.sheet.blocker || !form.hidden
    el('forget').hidden = !form.hidden
    el('saved').hidden = !s.exported || !form.hidden
    if (s.exported)
      el('savedName').textContent =
        'Download requested for ' +
        s.exported.name +
        '. Check the file, then confirm below. Open this latest copy next session.'
    if (s.sheet.blocker)
      notice(
        s.sheet.blocker +
          ' You can export the mapped records as a separate log. Other tabs and extra columns stay in the source.',
      )
    list()
  }
  function changed(s: Session) {
    s.exported = undefined
    s.index = indexHistory(all(s))
    calendar.render()
    redraw()
  }
  function assign(s: Session) {
    sessions.set(location.value, s)
    preview = undefined
    search.value = ''
    notice()
    calendar.render()
    redraw()
    if (selected && !s.sheet.blocker) record()
  }
  function promptSheet() {
    if (!preview) return
    const s = preview.book.sheets[Number(sheetChoice.value)]
    preview.sheet = s
    el('previewName').textContent = preview.name + ' → ' + label(location.value)
    el('mapping').textContent =
      counts(s) +
      '\n' +
      columns[s.layout].map((c, i) => String.fromCharCode(65 + i) + ' ' + c).join(' · ') +
      (s.blocker ? '\n' + s.blocker : '')
    const lines = [...s.issues.map((i) => i.address + ' · ' + i.message), ...preview.book.skipped]
    el('importDetails').querySelector('summary')!.textContent =
      lines.length + ' checks and excluded sheets'
    el('issues').textContent = lines.join('\n')
  }
  sheetChoice.onchange = promptSheet
  el('chooseFile').onclick = () => chooser.click()
  chooser.onchange = async () => {
    const file = chooser.files?.[0]
    chooser.value = ''
    if (!file) return
    busy = true
    redraw()
    notice('Reading local workbook…')
    try {
      if (!/\.xlsx$/i.test(file.name) || file.size > 32_000_000)
        throw Error('Choose a .xlsx file under 32 MB.')
      const book = readWorkbook(new Uint8Array(await file.arrayBuffer()))
      preview = { book, name: file.name, sheet: book.sheets[0] }
      sheetChoice.replaceChildren(
        ...book.sheets.map((s, i) => new Option(s.name + ' · ' + s.layout, String(i))),
      )
      promptSheet()
      notice()
    } catch (e) {
      report(e)
    } finally {
      busy = false
      redraw()
    }
  }
  el('useBook').onclick = () => {
    if (!preview) return
    try {
      const old = active()
      let pending: HistoryRow[] = []
      if (old?.pending.length) {
        if (preview.sheet.layout !== old.sheet.layout || preview.sheet.blocker)
          throw Error('Save your pending posts before changing the workbook layout.')
        pending = reconcile(preview.sheet.rows, old.pending)
        if (
          !confirm(
            'Recheck ' +
              old.pending.length +
              ' pending entries against this workbook? ' +
              pending.length +
              ' will remain pending. Matching entries already saved will not be duplicated.',
          )
        )
          return
      }
      assign(session(preview, pending))
    } catch (e) {
      report(e)
    }
  }
  el('cancelOpen').onclick = () => {
    preview = undefined
    notice()
    redraw()
  }
  el('newBook').onclick = () => {
    if (dirty(active()) && !confirm('Discard the unsaved workbook for this location?')) return
    const book = blankWorkbook(
      el<HTMLSelectElement>('newLayout').value === 'compact' ? 'compact' : 'keyword',
    )
    assign(session({ book, sheet: book.sheets[0], name: 'New workbook' }, [], true))
  }
  el('forget').onclick = () => {
    if (dirty(active()) && !confirm('Discard unsaved changes for this location?')) return
    sessions.delete(location.value)
    notice()
    redraw()
    calendar.render()
  }
  search.oninput = list
  function prefill() {
    const p = briefs().find((b) => b.id === choices.value)
    const plan = plans.plans[plans.currentPlanId]
    const draft = p ? plan.drafts?.[p.id] : undefined
    const approved = !!(draft && draft.status === 'approved' && draft.body.trim())
    const approvedImage = p ? approvedImageFor(plan, plans, p.id) : null
    field('title').value = approved ? draft!.title : (p?.title ?? '')
    field('caption').value = approved ? draft!.body : ''
    field('target').value = approved ? draft!.targetUrl : (p?.targetUrl ?? '')
    field('keyword').value = p?.keyword ?? ''
    field('image').value = approvedImage?.fileName ?? ''
    field('imageLink').value = ''
  }
  choices.onchange = prefill
  function record() {
    const s = active()
    if (!s || s.sheet.blocker) return
    notice()
    form.hidden = false
    form.reset()
    choices.replaceChildren(
      new Option('Manual entry', ''),
      ...briefs().map((p) => new Option(p.title, p.id)),
    )
    choices.value = selected?.id ?? ''
    selected = undefined
    prefill()
    field('status').value = s.sheet.layout === 'keyword' ? 'Live' : 'Implemented'
    field('date').max = localDate()
    field('date').value = localDate()
    el('keywordField').hidden = s.sheet.layout === 'compact'
    redraw()
    form.scrollIntoView({ block: 'nearest' })
    field('date').focus()
  }
  el('recordPost').onclick = record
  const cancel = () => {
    form.reset()
    form.hidden = true
    notice()
    redraw()
  }
  el('cancelRecord').onclick = cancel
  form.onsubmit = (e) => {
    e.preventDefault()
    const s = active()!
    const val = (key: string) => field(key).value.trim()
    if (!val('title') || !val('caption')) return notice('Enter a title and the final caption.')
    for (const k of ['target', 'imageLink', 'link'])
      if (val(k) && !external(val(k))) return notice('Use a complete HTTP or HTTPS link.')
    const r: HistoryRow = {
      date: val('date'),
      title: field('title').value,
      caption: field('caption').value,
      keyword: s.sheet.layout === 'keyword' ? val('keyword') : '',
      target: val('target'),
      coordinates: val('coordinates'),
      image: val('image') || val('imageLink'),
      link: val('link'),
      status: val('status'),
      targets: val('imageLink') ? { image: val('imageLink') } : {},
    }
    const conflict = collision(s.index, r)
    if (conflict)
      return notice(
        conflict.reason +
          (conflict.hit.source ? ' in row ' + conflict.hit.source : ' in pending additions') +
          '. Check this entry before continuing.',
      )
    s.pending.push(r)
    search.value = ''
    cancel()
    changed(s)
    notice('Added in memory. Save an Excel copy to keep this post.')
  }
  function save(separate: boolean) {
    const s = active()!
    notice('Verifying export…')
    try {
      let base = s.book,
        sheet = s.sheet,
        additions = s.pending
      if (separate) {
        if (
          !confirm(
            'Export mapped records only? This separate log excludes other tabs, extra columns and formatting. Keep the original.',
          )
        )
          return notice()
        base = blankWorkbook(sheet.layout === 'compact' ? 'compact' : 'keyword')
        sheet = base.sheets[0]
        additions = all(s)
      }
      const fix = commentFix(base.files)
      if (fix && (!fix.parts || !confirm(fix.message))) {
        el('separate').hidden = false
        return notice(
          'Full copy skipped. You can download the mapped records as a separate log. Your source workbook is unchanged.',
        )
      }
      const result = makeCopy(base, sheet, additions, !!fix)
      const stamp = localDate() + '-' + new Date().toTimeString().slice(0, 8).replaceAll(':', '')
      const name =
        (separate ? 'Separate log - ' : 'GMB Post - ') +
        label(location.value)
          .replace(/[<>:"/\\|?*]/g, '')
          .slice(0, 85) +
        ' - ' +
        stamp +
        '.xlsx'
      download(result.bytes, name, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      s.exported = { book: result.book, sheet: result.sheet, name }
      redraw()
      notice(
        separate
          ? 'This log contains only mapped posts. Confirming will switch to the separate log.'
          : '',
      )
    } catch (e) {
      report(e)
      el('separate').hidden = false
    }
  }
  el('saveBook').onclick = () => save(false)
  el('separate').onclick = () => save(true)
  el('ackSave').onclick = () => {
    const file = active()?.exported
    if (file) assign(session(file))
  }
  function show(brief?: Brief) {
    selected = brief
    const profiles = calendar.profiles()
    const available = plans.plans[plans.currentPlanId].posts.map((p) => p.profileId)
    const id =
      brief?.profileId ??
      (calendar.selected() !== 'all'
        ? calendar.selected()
        : available.includes(location.value)
          ? location.value
          : available[0])
    location.replaceChildren(...Object.keys(profiles).map((k) => new Option(label(k), k)))
    location.value = id
    previous = id
    search.value = ''
    notice()
    redraw()
    dialog.showModal()
    dialog.scrollTop = 0
    if (brief) {
      if (active()) record()
      else notice('Open or create a workbook for this location to record the selected brief.')
    }
  }
  let previous = ''
  location.addEventListener('focus', () => {
    previous = location.value
  })
  location.onchange = () => {
    if (
      dirty(sessions.get(previous)) &&
      !confirm('The previous location has unsaved changes. Keep them in memory and switch locations?')
    ) {
      location.value = previous
      return
    }
    previous = location.value
    selected = undefined
    search.value = ''
    notice()
    redraw()
  }
  function close() {
    if (busy) return
    if (!form.hidden && !confirm('Discard the unsubmitted form?')) return
    if (
      dirty(active()) &&
      !confirm(
        'This location has unsaved changes. Return to the planner and keep them in memory? Save before leaving the page.',
      )
    )
      return
    preview = undefined
    cancel()
    dialog.close()
  }
  el('historyClose').onclick = close
  dialog.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  document
    .querySelectorAll<HTMLElement>('#historyOpen, [data-open-history]')
    .forEach((button) => (button.onclick = () => show()))
  window.addEventListener('beforeunload', (e) => {
    if (!form.hidden || Array.from(sessions.values()).some(dirty)) {
      e.preventDefault()
      e.returnValue = true
    }
  })
  return {
    refresh,
    match,
    record: show,
    sessions: () =>
      Array.from(sessions.entries()).map(([profileId, s]) => ({ profileId, rows: all(s) })),
  }
}
