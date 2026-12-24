import { currentPlan, isUsed } from '../../adapters/browser/plans'
export function renderDetails({
  modalId,
  planPostById,
  getProfile,
  CTA_META,
  esc,
  icon,
  fmtMonthDay,
  fmtDateLong,
  fmtUsedAt,
  destLabel,
  $,
}) {
  const r = modalId ? planPostById(modalId) : null
  const content = $('#modalContent')
  if (!r || !content) return
  const plan = currentPlan()
  const c = getProfile(r.profileId)
  const meta = CTA_META[r.cta] || { cls: 'learn', icon: 'arrow' }
  const used = isUsed(r.id)
  const usedAt = used ? plan.used[r.id] : ''
  const style = '--row-accent:' + c.color + ';--row-soft:' + c.soft + ';'
  const micro = r.cta === 'Call now' ? 'Reference page' : r.ctaUrl !== r.targetUrl ? 'Content page' : ''
  const targetRef = micro ? ' <span class="micro-tag">' + micro + '</span>' : ''
  const ctaDestHtml =
    r.cta === 'Call now'
      ? '<span class="muted">No link needed. It dials the verified phone on this profile: <strong>' +
        esc(c.phone) +
        '</strong></span>'
      : '<a href="' +
        esc(r.ctaUrl) +
        '" target="_blank" rel="noopener noreferrer">' +
        esc(destLabel(r.ctaUrl)) +
        ' &nearr;</a><br><span class="muted" style="font-size:11px;word-break:break-all">' +
        esc(r.ctaUrl) +
        '</span>'
  const step3 =
    r.cta === 'Call now'
      ? 'Choose the <strong>Call now</strong> button. It dials the verified phone on this profile, so no URL is needed.'
      : 'Choose the <strong>' +
        esc(r.cta) +
        '</strong> button and attach this CTA link: <span class="url-inline">' +
        esc(r.ctaUrl) +
        '</span>'
  const carriedNote = r.carriedOver
    ? '<div class="modal-note">' +
      icon('info', 15) +
      '<span>Carried over from ' +
      esc(r.carriedFromLabel || 'an earlier plan') +
      ' where it was scheduled for ' +
      esc(r.carriedFromDate ? fmtMonthDay(r.carriedFromDate) : 'an earlier date') +
      '. It was not marked Used and is a generic post, so it is being suggested again.</span></div>'
    : ''

  content.innerHTML =
    '' +
    '<div style="' +
    style +
    '">' +
    '<div class="modal-band"></div>' +
    '<div class="modal-eyebrow">' +
    esc(r.variation) +
    ' · ' +
    esc(r.intent) +
    ' · ' +
    esc(r.recurrence) +
    '</div>' +
    '<h2 class="modal-title" id="modalTitle">' +
    esc(r.title) +
    '</h2>' +
    '<div class="modal-meta">' +
    '<span class="meta-pill">' +
    icon('calendar', 13) +
    esc(fmtDateLong(r.date)) +
    '</span>' +
    '<span class="meta-pill">' +
    icon('pin', 13) +
    esc(c.tableName) +
    (c.badge ? ' · ' + esc(c.badge) : '') +
    '</span>' +
    '<span class="meta-pill">' +
    icon('grid', 13) +
    'Week ' +
    r.week +
    ' · ' +
    esc(r.day === 'Mon' ? 'Monday' : 'Thursday') +
    '</span>' +
    '</div>' +
    carriedNote +
    '<div class="modal-grid" style="margin-top:14px">' +
    '<div class="modal-card">' +
    '<h5>Focus keyword</h5>' +
    '<p><strong>' +
    esc(r.keyword) +
    '</strong></p>' +
    '<p class="muted" style="margin-top:4px">' +
    esc((r.secondary || []).join(' · ')) +
    '</p>' +
    '</div>' +
    '<div class="modal-card">' +
    '<h5>CTA button</h5>' +
    '<div class="cta-line">' +
    '<span class="cta-badge cta-' +
    meta.cls +
    '">' +
    icon(meta.icon, 13) +
    esc(r.cta) +
    '</span>' +
    '<p>' +
    ctaDestHtml +
    '</p>' +
    '</div>' +
    '</div>' +
    '<div class="modal-card wide">' +
    '<h5>Target page ' +
    targetRef +
    '</h5>' +
    '<a href="' +
    esc(r.targetUrl) +
    '" target="_blank" rel="noopener noreferrer">' +
    esc(r.targetLabel) +
    ' &nearr;</a>' +
    '<p class="muted" style="margin-top:3px;word-break:break-all">' +
    esc(r.targetUrl) +
    '</p>' +
    '<div class="modal-card-actions">' +
    '<button type="button" class="btn btn-soft btn-xs" data-modal-copy-url="' +
    esc(r.id) +
    '">' +
    icon('copy', 12) +
    'Copy target URL</button>' +
    '<button type="button" class="btn btn-xs" data-modal-copy-title="' +
    esc(r.id) +
    '">' +
    icon('copy', 12) +
    'Copy title</button>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '<div class="modal-section">' +
    '<h4>Focus of the post</h4>' +
    '<p>' +
    esc(r.focus) +
    '</p>' +
    '</div>' +
    '<div class="modal-section">' +
    '<h4>Local trust signal</h4>' +
    '<p>' +
    esc(r.trust) +
    '</p>' +
    '</div>' +
    '<div class="modal-section">' +
    '<h4>Secondary keywords</h4>' +
    '<div class="modal-kw-chips">' +
    (r.secondary || [])
      .map(function (s) {
        return '<span class="kw-chip">' + esc(s) + '</span>'
      })
      .join('') +
    '</div>' +
    '</div>' +
    '<div class="modal-section">' +
    '<h4>Context and angle</h4>' +
    '<p>' +
    esc(r.angle) +
    '</p>' +
    '</div>' +
    '<div class="modal-section">' +
    '<h4>Visual idea</h4>' +
    '<p>' +
    esc(r.visual) +
    '</p>' +
    '</div>' +
    '<div class="modal-section">' +
    '<h4>How to publish</h4>' +
    '<ol class="modal-steps">' +
    '<li>Open the target page and confirm the offer, price, or service details are current.</li>' +
    '<li>Write the GMB update using the focus, local trust signal, secondary keywords, and angle above.</li>' +
    '<li>' +
    step3 +
    '</li>' +
    '<li>Add the visual, publish, then mark this post as used here.</li>' +
    '</ol>' +
    '</div>' +
    '<div class="modal-foot">' +
    '<span class="modal-status' +
    (used ? ' is-used' : '') +
    '" id="modalStatus">' +
    (used ? 'Used ' + esc(fmtUsedAt(usedAt)) : 'Not used yet') +
    '</span>' +
    '<button type="button" class="btn" id="recordBrief">Record published post</button>' +
    '<button type="button" class="btn ' +
    (used ? '' : 'btn-primary') +
    '" id="modalToggleBtn" data-modal-toggle="' +
    esc(r.id) +
    '">' +
    icon(used ? 'reset' : 'check', 14) +
    (used ? 'Mark as unused' : 'Mark as used') +
    '</button>' +
    '</div>' +
    '</div>'
}
