function csvCell(value) {
  return '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"'
}

export function exportCsv({ currentPlan, filteredPosts, getProfile, toast }) {
  const plan = currentPlan()
  const rows = filteredPosts()
  const headers = [
    'Plan',
    'Plan ID',
    'ID',
    'Week',
    'Date',
    'Day',
    'Client',
    'Profile',
    'Post Title',
    'Variation',
    'Intent',
    'Recurrence',
    'Season Hook',
    'Focus Keyword',
    'Secondary Keywords',
    'Focus Of Post',
    'Local Trust Signal',
    'Context Angle',
    'Visual Idea',
    'Target Page Label',
    'Target Page URL',
    'CTA Button',
    'CTA Link / Destination',
    'Used',
    'Used At',
    'Carried Over',
  ]
  const lines = [headers.map(csvCell).join(',')]
  rows.forEach(function (r) {
    const c = getProfile(r.profileId)
    const usedAt = plan.used[r.id] ? new Date(plan.used[r.id]) : null
    const ctaDest = r.cta === 'Call now' ? 'Profile phone: ' + c.phone : r.ctaUrl
    lines.push(
      [
        plan.label,
        plan.id,
        r.id,
        r.week,
        r.date,
        r.day === 'Mon' ? 'Monday' : 'Thursday',
        c.name,
        (c.badge ? c.badge + ' / ' : '') + c.location,
        r.title,
        r.variation,
        r.intent,
        r.recurrence,
        r.tag || '',
        r.keyword,
        (r.secondary || []).join(' | '),
        r.focus,
        r.trust,
        r.angle,
        r.visual,
        r.targetLabel,
        r.targetUrl,
        r.cta,
        ctaDest,
        usedAt ? 'Yes' : 'No',
        usedAt ? usedAt.toLocaleString('en-US') : '',
        r.carriedOver ? 'Yes, from ' + (r.carriedFromLabel || 'earlier plan') : 'No',
      ]
        .map(csvCell)
        .join(','),
    )
  })
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const d = new Date()
  const stamp =
    d.getFullYear() +
    '-' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getDate()).padStart(2, '0')
  a.href = url
  a.download = 'GMB-Content-Plan_' + plan.id + '_' + stamp + '.csv'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(function () {
    URL.revokeObjectURL(url)
  }, 1200)
  toast('CSV exported with ' + rows.length + ' post' + (rows.length === 1 ? '' : 's') + '.')
}
