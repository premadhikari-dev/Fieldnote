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
  draft,
  photo,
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
  const draftState = draft
    ? draft.status === 'approved'
      ? {
          label: 'Caption approved',
          text: 'The approved caption is locked and ready to copy into Google Business Profile.',
        }
      : {
          label: 'Caption draft started',
          text: 'Finish and approve the caption draft before copying it into Google Business Profile.',
        }
    : { label: 'No caption yet', text: 'Write a caption from the approved facts for this profile.' }
  const captionBar =
    '<div class="modal-caption-bar' +
    (draft ? (draft.status === 'approved' ? ' is-approved' : ' is-draft') : '') +
    '">' +
    '<div class="modal-caption-copy"><strong>' +
    esc(draftState.label) +
    '</strong><span>' +
    esc(draftState.text) +
    '</span></div>' +
    '<button type="button" class="btn btn-sm' +
    (draft ? '' : ' btn-primary') +
    '" data-caption-open="' +
    esc(r.id) +
    '">' +
    esc(draft ? 'Open caption' : 'Write caption') +
    ' &rarr;</button>' +
    '</div>'
  const captionStep = draft
    ? draft.status === 'approved'
      ? 'Copy the approved caption, paste it into the GMB update, and use the button above.'
      : 'Open the caption draft, finish the wording, and approve it before copying it into the GMB update.'
    : 'Write the GMB update from the approved facts, or open the caption editor to draft it.'
  const photoState = photo
    ? {
        label: photo.hasPhoto ? photo.label : photo.missing ? photo.label : 'No photo yet',
        text: photo.text,
        cls: photo.approved ? ' is-approved' : photo.hasPhoto ? ' is-draft' : '',
        action: photo.actionLabel,
        change: photo.hasPhoto,
      }
    : {
        label: 'No photo yet',
        text: 'Add an approved local photo or build a shot list from the visual idea.',
        cls: '',
        action: 'Add photo',
        change: false,
      }
  const photoBar =
    '<div class="modal-caption-bar modal-photo-bar' +
    photoState.cls +
    '">' +
    '<div class="modal-caption-copy"><strong>' +
    esc(photoState.label) +
    '</strong><span>' +
    esc(photoState.text) +
    '</span></div>' +
    '<button type="button" class="btn btn-sm" data-photo-open="' +
    esc(r.id) +
    '"' +
    (photoState.change ? ' data-photo-mode="change"' : '') +
    '>' +
    esc(photoState.action) +
    ' &rarr;</button>' +
    '</div>'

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
    captionBar +
    photoBar +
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
    '<li>' +
    esc(captionStep) +
    '</li>' +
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
