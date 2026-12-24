import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
export async function launch() {
  const executablePath =
    process.env.BROWSER_PATH ||
    [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ].find(existsSync)
  const browser = await chromium.launch({ executablePath, headless: true })
  console.log(executablePath, browser.version())
  return browser
}
