import './styles/planner.css'
import './styles/history.css'
import { startPlanner, calendar, hooks } from './features/calendar/planner'
import { mountHistory } from './features/history/controller'
import { store, makeStarterPlan, saveStore, storageOk } from './adapters/browser/plans'
import { previewBackup } from './adapters/browser/backup'
import { download, localDate } from './adapters/browser/download'
import type { Store } from './core/types'
import catalog from '@catalog'

const plans: Store = store
const historyUI = mountHistory(plans, calendar)
Object.assign(hooks, historyUI)
startPlanner()
const backupFile = document.querySelector<HTMLInputElement>('#backupFile')!
function backUpPlans() {
  download(
    JSON.stringify({ workspace: plans }),
    'Planner backup ' + localDate() + '.json',
    'application/json',
  )
  calendar.toast('Plans only. Save post history separately in Excel.')
}
function pickRestoreFile() {
  backupFile.click()
}
document.querySelectorAll<HTMLElement>('#addProfile, [data-manual-profile]').forEach((button) => {
  button.onclick = calendar.manualProfile
})
document.querySelectorAll<HTMLElement>('#backup, [data-tools-action="backup"]').forEach((button) => {
  button.onclick = backUpPlans
})
document.querySelectorAll<HTMLElement>('#restore, [data-tools-action="restore"]').forEach((button) => {
  button.onclick = pickRestoreFile
})
backupFile.onchange = async () => {
  const file = backupFile.files?.[0]
  backupFile.value = ''
  if (!file) return
  try {
    if (file.size > 15_000_000) throw Error('Backup too large for this planner.')
    const result = previewBackup(
      await file.text(),
      plans,
      makeStarterPlan(),
      Object.keys(catalog.CLIENTS),
    )
    if (result.conflicts.length)
      throw Error(
        'Restore stopped. Conflicting records would be overwritten. ' + result.conflicts.join(', '),
      )
    if (!confirm(result.preview + '\nRestore these plans? Excel history is separate.')) return
    Object.assign(plans, result.next)
    saveStore()
    calendar.reset()
    calendar.toast(storageOk ? 'Plans restored.' : 'Restored for this session. Keep your backup.')
  } catch (e) {
    alert(e instanceof Error ? e.message : 'Could not read this backup.')
  }
}
