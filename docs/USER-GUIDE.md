# GMB Planner · Quick start

Download **GMB-Planner.html** from the [latest release](https://github.com/premadhikari-dev/gbp-post-planner/releases/latest) and double-click it. The file contains a fictional example and works on its own. Keep the owner file, personal backups, test outputs and real workbooks private.

## Plan locally

1. Open the HTML file in Chrome or Edge. Keep it at a stable path. Select a saved plan or use **Add profile** to enter a business, location and services offline. Enter a true website address if available. Without one, the manual form uses a placeholder that you must replace before posting.
2. Use **Generate new month** for four Monday/Thursday pairs. Use **Renew unused posts** to keep the rows marked Used. Search, filter, copy or export the visible rows to CSV as before. The calendar contains planning briefs.
3. **Analyze a site** is optional and online. It may send public website URLs to Jina Reader and Microlink. Review extracted details before using them. Excel history stays local.

## Keep past posts in Excel

1. Choose **Excel history** and verify the business location. If a location is missing, use **Add profile** first. Each location keeps its own workbook in the open session.
2. Select **Open .xlsx** and choose the latest saved copy. Review the tab, totals, column mapping and any warnings. Choose **Use for this location**. For a new history file, select **Keyword** or **Compact** and click **Create workbook**.
3. Choose **Record published post** from history or a brief's **Full context + visual** view. Check the actual publication date, paste the final caption, and confirm publication. The targeted page is the page promoted. The public post link is the published Google post. You can enter both an image filename and its link. Choose **Add to history**.
4. **Save Excel copy** downloads a dated workbook. Check the file in Downloads, then click **I saved this copy**. Next time, reopen that latest copy. Keep your previous version until you have checked the new one. If you edit the sheet in Excel, reopen the changed file before saving more entries.

**If Excel reports duplicate comments** — Some verification tabs have two comment threads attached to A1, which can prevent Excel from opening the file. When prompted, allow one thread to move to blank D1 in the copy to retain both conversations. Declining leaves a separate log option. A separate log excludes the other tabs, comments and extra columns. Keep the original.

## Back up and recover

- **Back up plans** saves working plans, custom profiles and used marks in a JSON file. Use **Restore plans** in the same edition on another computer. Carry the latest Excel files and any local images separately. Browser storage can change when the file moves or browsing data is cleared.
- **Moving from the original HTML** — Open it in the original browser at the original path. In Developer Tools → Console, run the reviewed [one-time export script](../tools/export-original.js) on that page. It reads the two planner keys and downloads a local JSON backup. Import it into the **Owner** edition with **Restore plans**. Check the preview and counts. Conflicts block the import. The old planner stays intact.
- **If saving fails**, keep the page open. The pending posts remain in memory. Try saving again or use the clearly labeled separate log when offered. Closing or refreshing the page loses unsaved entries. “Used” and “published” are independent.
