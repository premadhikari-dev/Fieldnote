import { todayIso } from '../../core/facts/facts'
import {
  PHOTO_ASPECTS,
  aspectMeta,
  computeCropRect,
  defaultComposition,
  defaultCrop,
  parsePhotoTags,
  photoOriginLabel,
  shotListForPost,
} from '../../core/photos/matching'
import { checkPhoto, PHOTO_RULES_REVIEWED } from '../../core/photos/policy'
import { buildConceptPrompt, conceptPromptText } from '../../core/photos/concept'
import { requestConceptImage } from '../../adapters/ai/image'
import { validateAiConfig } from '../../adapters/ai/writer'
import {
  decodeImageDataUrl,
  exportVisualImage,
  inspectLogoFile,
  inspectPhotoFile,
  renderVisualPreview,
} from '../../adapters/browser/image'
import { storageOk } from '../../adapters/browser/plans'
import { download } from '../../adapters/browser/download'

const STATUS_CLASS = {
  'Ready for editor': 'ok',
  'Needs review': 'warn',
  'Needs correction': 'bad',
}
const FORMAT_LABEL = {
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
}

function statusKey(status) {
  return STATUS_CLASS[status] || 'warn'
}

function rid(prefix) {
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

function formatBytes(value) {
  const bytes = Number(value) || 0
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB'
  if (bytes >= 1024) return Math.round(bytes / 1024) + ' KB'
  return bytes + ' bytes'
}

export function createPhotos(deps) {
  const {
    $,
    esc,
    icon,
    toast,
    store,
    saveStore,
    currentPlan,
    getProfile,
    onChange,
    closeDrawer,
    syncBodyLock,
    trapFocus,
    selected,
  } = deps

  let photoOpen = false
  let photoPlanId = null
  let photoPostId = null
  let photoLastFocus = null
  let libraryOpen = false
  let photoError = ''
  let exportBusy = false
  let conceptBusy = false
  let previewTimer = null
  let previewSeq = 0
  let saveTimer = null
  let conceptState = { endpoint: '', model: '', apiKey: '' }

  function planById(id) {
    return (id && store.plans[id]) || null
  }

  function activePlan() {
    return planById(photoPlanId) || currentPlan()
  }

  function photoPost() {
    const plan = activePlan()
    if (!plan || !photoPostId) return null
    return plan.posts.find((p) => p.id === photoPostId) || null
  }

  function factsFor(profileId) {
    if (!store.facts || typeof store.facts !== 'object' || Array.isArray(store.facts)) store.facts = {}
    if (!Array.isArray(store.facts[profileId])) store.facts[profileId] = []
    return store.facts[profileId]
  }

  function ensurePhotoStore() {
    if (!store.photos || typeof store.photos !== 'object' || Array.isArray(store.photos))
      store.photos = {}
    return store.photos
  }

  function photosFor(profileId) {
    const all = ensurePhotoStore()
    if (!Array.isArray(all[profileId])) all[profileId] = []
    return all[profileId]
  }

  function ensureVisualMap(plan) {
    if (!plan.visuals || typeof plan.visuals !== 'object' || Array.isArray(plan.visuals))
      plan.visuals = {}
    return plan.visuals
  }

  function visualFor(postId) {
    const plan = activePlan()
    return plan && plan.visuals && plan.visuals[postId] ? plan.visuals[postId] : null
  }

  function assetForVisual(visual) {
    if (!visual || !visual.photoId) return null
    return photosFor(visual.profileId).find((a) => a.id === visual.photoId) || null
  }

  function newVisual(post) {
    const now = new Date().toISOString()
    return {
      postId: post.id,
      profileId: post.profileId,
      photoId: '',
      aspect: '1:1',
      format: 'image/jpeg',
      crop: defaultCrop(),
      composition: defaultComposition(),
      strict: true,
      status: 'draft',
      createdAt: now,
      updatedAt: now,
    }
  }

  function compositionFor(visual) {
    if (!visual.composition || typeof visual.composition !== 'object')
      visual.composition = defaultComposition()
    return visual.composition
  }

  function touchVisual(visual) {
    visual.status = 'draft'
    delete visual.approvedAt
    delete visual.exported
    visual.updatedAt = new Date().toISOString()
  }

  function currentChecks(post, visual) {
    if (!post || !visual) return checkPhoto(null, null, { strictMode: true })
    const asset = assetForVisual(visual)
    if (!asset) return checkPhoto(null, null, { strictMode: visual.strict !== false })
    const meta = aspectMeta(visual.aspect)
    const rect = computeCropRect(asset.width, asset.height, visual.aspect, visual.crop)
    const finalFile = visual.exported
      ? {
          mime: visual.exported.mime,
          bytes: visual.exported.bytes,
          width: visual.exported.width,
          height: visual.exported.height,
        }
      : undefined
    return checkPhoto(asset, visual, {
      strictMode: visual.strict !== false,
      finalFile,
      targetWidth: meta.width,
      targetHeight: meta.height,
      cropWidth: rect.sw,
      cropHeight: rect.sh,
    })
  }

  function planProfileIds(plan) {
    const ids = []
    if (!plan) return ids
    plan.posts.forEach((p) => {
      if (p.profileId && !ids.includes(p.profileId)) ids.push(p.profileId)
    })
    return ids
  }

  function planSummary(plan) {
    const visuals = Object.values((plan && plan.visuals) || {})
    const total = visuals.filter((v) => v && v.photoId).length
    const approved = visuals.filter((v) => v && v.status === 'approved' && v.exported).length
    const pids = planProfileIds(plan)
    const assets = Object.values((store && store.photos) || {})
      .filter((list) => Array.isArray(list))
      .flat()
      .filter((a) => pids.includes(a.profileId)).length
    return { total, approved, pending: Math.max(0, total - approved), assets }
  }

  function summaryFor(postId, planId) {
    const plan = planById(planId) || activePlan()
    const post = plan ? plan.posts.find((p) => p.id === postId) : null
    const visual = post && plan.visuals ? plan.visuals[postId] : null
    if (!post || !visual)
      return {
        hasPhoto: false,
        approved: false,
        label: 'No photo yet',
        text: 'Add an approved local photo or build a shot list from the visual idea.',
        actionLabel: 'Add photo',
        tone: '',
      }
    const asset = assetForVisual(visual)
    if (!asset)
      return {
        hasPhoto: false,
        missing: true,
        approved: false,
        label: 'Photo missing',
        text: 'The photo chosen for this post is no longer in the library.',
        actionLabel: 'Choose photo',
        tone: ' is-draft',
      }
    const checks = currentChecks(post, visual)
    const origin = photoOriginLabel(asset)
    const synthetic = asset.source === 'concept' || asset.origin === 'synthetic'
    if (visual.status === 'approved' && visual.exported)
      return {
        hasPhoto: true,
        approved: true,
        label: synthetic ? 'Concept approved' : 'Photo approved',
        text:
          origin +
          ' · ' +
          visual.exported.fileName +
          (synthetic ? ' · not used for history prefill' : ''),
        actionLabel: 'Change photo',
        tone: ' is-approved',
      }
    return {
      hasPhoto: true,
      approved: false,
      label: checks.counts.correction
        ? 'Photo needs correction'
        : checks.counts.review
          ? 'Photo needs review'
          : visual.exported
            ? 'Image exported'
            : 'Photo draft',
      text: origin + ' · ' + checks.status,
      actionLabel: 'Change photo',
      tone: ' is-draft',
    }
  }

  function refreshIndicators() {
    const label = $('#photoOpenLabel')
    if (!label) return
    const summary = planSummary(currentPlan())
    label.textContent = summary.total ? 'Photos · ' + summary.approved + '/' + summary.total : 'Photos'
  }

  function persistSoon() {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      saveStore()
    }, 140)
  }

  function flushSave() {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    saveStore()
  }

  function setPhotoError(message) {
    photoError = message || ''
    const el = $('#photoError')
    if (el) {
      el.textContent = photoError
      el.hidden = !photoError
    }
  }

  function setConceptError(message) {
    const el = $('#conceptError')
    if (!el) return
    el.textContent = message || ''
    el.hidden = !message
  }

  function findingHtml(f) {
    return (
      '<li class="finding is-' +
      esc(f.severity) +
      '">' +
      '<div class="finding-head">' +
      '<code class="finding-rule">' +
      esc(f.ruleId) +
      '</code>' +
      '<span class="finding-area">' +
      esc(f.area) +
      '</span>' +
      '<span class="finding-sev">' +
      esc(f.severity === 'correction' ? 'Correction' : 'Review') +
      '</span>' +
      '</div>' +
      '<div class="finding-msg">' +
      esc(f.message) +
      '</div>' +
      '<div class="finding-fix"><strong>Fix:</strong> ' +
      esc(f.fix) +
      '</div>' +
      '<a class="finding-src" href="' +
      esc(f.source) +
      '" target="_blank" rel="noopener noreferrer">Source guidance</a>' +
      '<span class="finding-reviewed">Rules reviewed ' +
      esc(f.reviewed) +
      '</span>' +
      '</li>'
    )
  }

  function checksHtml(checks) {
    if (!checks.findings.length)
      return (
        '<div class="checks-clear">' +
        icon('check', 15) +
        '<span>No photo policy notes. Confirm the preview, then export and approve it.</span>' +
        '</div>'
      )
    return '<ul class="finding-list">' + checks.findings.map(findingHtml).join('') + '</ul>'
  }

  function shotListHtml(post, profile) {
    const ideas = shotListForPost(post, profile, factsFor(post.profileId), todayIso())
    return (
      '<div class="photo-shots">' +
      '<div class="photo-shots-head">' +
      '<strong>Shot list from the visual brief</strong>' +
      '<span>Use this when no original photo exists</span>' +
      '</div>' +
      '<ol class="photo-shot-list">' +
      ideas
        .map(function (idea) {
          return (
            '<li class="photo-shot-item">' +
            '<strong>' +
            esc(idea.title) +
            '</strong>' +
            '<p>' +
            esc(idea.direction) +
            '</p>' +
            '<span class="photo-shot-avoid">' +
            esc(idea.avoid) +
            '</span>' +
            '</li>'
          )
        })
        .join('') +
      '</ol>' +
      '<p class="photo-help">Optional concept mode can make a labeled synthetic sketch from this brief. Never present a generated scene as evidence of real work.</p>' +
      '</div>'
    )
  }

  function aspectOptions(selectedAspect) {
    return Object.keys(PHOTO_ASPECTS)
      .map(function (key) {
        const meta = PHOTO_ASPECTS[key]
        return (
          '<option value="' +
          esc(key) +
          '"' +
          (key === selectedAspect ? ' selected' : '') +
          '>' +
          esc(meta.label + ' · ' + meta.detail) +
          '</option>'
        )
      })
      .join('')
  }

  function originOptions(asset) {
    if (asset.source === 'concept' || asset.origin === 'synthetic')
      return '<div class="photo-static-value">Synthetic concept</div>'
    return (
      '<select id="photoOrigin">' +
      '<option value="original"' +
      (asset.origin === 'original' ? ' selected' : '') +
      '>Original photo</option>' +
      '<option value="stock"' +
      (asset.origin === 'stock' ? ' selected' : '') +
      '>Stock image</option>' +
      '</select>'
    )
  }

  function previewPanelHtml(post, profile, visual, asset, meta) {
    if (!asset || !visual)
      return (
        '<section class="photo-panel photo-empty-panel" aria-label="Photo preview and shot list">' +
        '<div class="photo-panel-kicker">No photo selected</div>' +
        '<h3>Choose an approved local photo</h3>' +
        '<p class="photo-help">Upload a JPG or PNG you have permission to use. Originals stay in this browser. Crop and export a separate copy for the post.</p>' +
        shotListHtml(post, profile) +
        '</section>'
      )
    const comp = compositionFor(visual)
    const crop = visual.crop || defaultCrop()
    return (
      '<section class="photo-panel photo-preview-panel" aria-label="Photo preview and crop">' +
      '<div class="photo-preview-top">' +
      '<div>' +
      '<div class="photo-panel-kicker">Preview</div>' +
      '<div class="photo-preview-meta" id="photoPreviewMeta">' +
      esc(meta.label) +
      ' · ' +
      meta.width +
      ' x ' +
      meta.height +
      ' export · ' +
      esc(asset.width + ' x ' + asset.height) +
      ' original</div>' +
      '</div>' +
      '<button type="button" class="btn btn-sm" data-photo-action="change">Change photo</button>' +
      '</div>' +
      '<div class="photo-preview-shell">' +
      '<canvas id="photoPreviewCanvas" width="420" height="420" aria-label="Cropped photo preview"></canvas>' +
      '</div>' +
      '<div class="photo-crop-grid">' +
      '<label class="photo-range"><span>Crop horizontal position <output id="photoCropXVal">' +
      Math.round(crop.x * 100) +
      '%</output></span>' +
      '<input type="range" id="photoCropX" min="0" max="100" step="1" value="' +
      Math.round(crop.x * 100) +
      '"></label>' +
      '<label class="photo-range"><span>Crop vertical position <output id="photoCropYVal">' +
      Math.round(crop.y * 100) +
      '%</output></span>' +
      '<input type="range" id="photoCropY" min="0" max="100" step="1" value="' +
      Math.round(crop.y * 100) +
      '"></label>' +
      '<label class="photo-range"><span>Zoom <output id="photoCropZoomVal">' +
      Number(crop.zoom).toFixed(2) +
      'x</output></span>' +
      '<input type="range" id="photoCropZoom" min="100" max="400" step="5" value="' +
      Math.round(crop.zoom * 100) +
      '"></label>' +
      '</div>' +
      '<div class="photo-option-grid">' +
      '<div class="site-field"><label for="photoAspect">Aspect</label><select id="photoAspect">' +
      aspectOptions(visual.aspect) +
      '</select><span class="photo-field-note">Square preview by default. The 4:3 option uses a 1200 x 900 working canvas.</span></div>' +
      '<div class="site-field"><label for="photoFormat">File format</label><select id="photoFormat">' +
      '<option value="image/jpeg"' +
      (visual.format === 'image/jpeg' ? ' selected' : '') +
      '>JPG · smaller file</option>' +
      '<option value="image/png"' +
      (visual.format === 'image/png' ? ' selected' : '') +
      '>PNG · sharp edges</option>' +
      '</select><span class="photo-field-note">Export happens in this browser from the original photo.</span></div>' +
      '</div>' +
      '<div class="photo-composition">' +
      '<div class="photo-composition-head"><strong>Composition options</strong><span>Optional. Use approved facts only.</span></div>' +
      '<div class="photo-comp-toggles">' +
      '<label class="photo-check"><input type="checkbox" id="photoFrame"' +
      (comp.frame ? ' checked' : '') +
      '> Photo frame</label>' +
      '<label class="photo-check"><input type="checkbox" id="photoShape"' +
      (comp.shape ? ' checked' : '') +
      '> Background shape</label>' +
      '</div>' +
      '<div class="site-fields">' +
      '<div class="site-field wide"><label for="photoHeadline">Short headline <span class="hint">optional</span></label>' +
      '<input type="text" id="photoHeadline" maxlength="90" value="' +
      esc(comp.headline || '') +
      '" placeholder="For example: What is in a tune-up?" autocomplete="off"></div>' +
      '<div class="site-field wide"><label for="photoAreaLabel">Area label <span class="hint">optional</span></label>' +
      '<input type="text" id="photoAreaLabel" maxlength="70" value="' +
      esc(comp.areaLabel || '') +
      '" placeholder="Use an approved service area" autocomplete="off"></div>' +
      '</div>' +
      '<div class="photo-logo-row">' +
      '<input type="file" id="photoLogoInput" accept="image/jpeg,image/png" aria-label="Upload a small logo">' +
      '<span class="photo-upload-note">' +
      (comp.logoDataUrl
        ? 'Logo added: ' + esc(comp.logoName || 'logo image')
        : 'Optional small logo, PNG or JPG up to 1 MB') +
      '</span>' +
      (comp.logoDataUrl
        ? '<button type="button" class="btn btn-sm" data-photo-action="remove-logo">Remove logo</button>'
        : '') +
      '</div>' +
      '</div>' +
      '<details class="photo-shots-details"><summary>Shot list from the visual brief</summary>' +
      shotListHtml(post, profile) +
      '</details>' +
      '</section>'
    )
  }

  function libraryCardHtml(asset, visual) {
    const isSelected = !!(visual && visual.photoId === asset.id)
    return (
      '<div class="photo-card' +
      (isSelected ? ' is-selected' : '') +
      '">' +
      '<button type="button" class="photo-pick" data-photo-pick="' +
      esc(asset.id) +
      '" aria-pressed="' +
      (isSelected ? 'true' : 'false') +
      '">' +
      '<img src="' +
      esc(asset.dataUrl) +
      '" alt="" loading="lazy">' +
      '<span class="photo-card-copy"><strong>' +
      esc(asset.name) +
      '</strong><span>' +
      esc(photoOriginLabel(asset)) +
      ' · ' +
      esc(asset.width + ' x ' + asset.height) +
      '</span></span>' +
      '</button>' +
      '<button type="button" class="photo-remove" data-photo-remove="' +
      esc(asset.id) +
      '" aria-label="Remove ' +
      esc(asset.name) +
      ' from the library">Remove</button>' +
      '</div>'
    )
  }

  function libraryPanelHtml(post, profile, visual, asset) {
    const assets = photosFor(post.profileId)
    const showList = libraryOpen || !asset
    return (
      '<section class="photo-panel photo-library-panel" aria-label="Photo library">' +
      '<div class="photo-library-head">' +
      '<div><div class="photo-panel-kicker">Photo library</div><div class="photo-panel-title">' +
      esc(profile.tableName || profile.name || 'Business profile') +
      '</div></div>' +
      '<div class="photo-library-tools">' +
      '<span class="photo-library-count">' +
      assets.length +
      ' photo' +
      (assets.length === 1 ? '' : 's') +
      '</span>' +
      (asset
        ? '<button type="button" class="btn btn-sm" data-photo-action="toggle-library">' +
          (libraryOpen ? 'Hide library' : 'Show library') +
          '</button>'
        : '') +
      '</div>' +
      '</div>' +
      (showList
        ? '<div class="photo-upload-row">' +
          '<input type="file" id="photoFileInput" accept="image/jpeg,image/png" aria-label="Upload a photo">' +
          '<span class="photo-upload-note">JPG or PNG up to 5 MB. Originals stay in this browser.</span>' +
          '</div>' +
          (assets.length
            ? '<div class="photo-library-list">' +
              assets
                .map(function (item) {
                  return libraryCardHtml(item, visual)
                })
                .join('') +
              '</div>'
            : '<div class="gen-empty">No photos in this profile library yet. Upload one, or use optional concept mode below.</div>') +
          '<p class="photo-help">Photo files save with this plan in browser storage. Use Back up plans to move them to another browser.</p>'
        : '<p class="photo-help">Use Change photo to pick another library photo, upload a new one or remove the current photo.</p>') +
      '</section>'
    )
  }

  function detailsPanelHtml(asset) {
    if (!asset) return ''
    const synthetic = asset.source === 'concept' || asset.origin === 'synthetic'
    return (
      '<section class="photo-panel photo-details-panel" aria-label="Photo details and visual review">' +
      '<div class="photo-panel-kicker">Photo details and visual review</div>' +
      (synthetic
        ? '<div class="photo-synthetic-note">' +
          icon('info', 15) +
          '<span>Illustrative concept only. This synthetic image is not evidence of real staff, customers, worksites or completed repairs.</span>' +
          '</div>'
        : '') +
      '<div class="site-fields">' +
      '<div class="site-field"><label for="photoOrigin">Photo origin</label>' +
      originOptions(asset) +
      '</div>' +
      '<div class="site-field"><label for="photoTags">Tags <span class="hint">comma separated</span></label>' +
      '<input type="text" id="photoTags" maxlength="500" value="' +
      esc((asset.tags || []).join(', ')) +
      '" placeholder="AC tune-up, team, van" autocomplete="off">' +
      '<span class="photo-field-note">Tags help match library photos to post briefs.</span></div>' +
      '<div class="site-field wide"><label for="photoNotes">Notes <span class="hint">optional</span></label>' +
      '<textarea id="photoNotes" rows="2" maxlength="1000" placeholder="Where this photo was taken, who took it or what to crop out.">' +
      esc(asset.notes || '') +
      '</textarea></div>' +
      '</div>' +
      '<div class="photo-check-grid">' +
      '<label class="photo-check"><input type="checkbox" id="photoRights"' +
      (asset.rightsConfirmed ? ' checked' : '') +
      '> I own this photo or have permission to use it</label>' +
      '<label class="photo-check"><input type="checkbox" id="photoReviewed"' +
      (asset.reviewed ? ' checked' : '') +
      '> I reviewed the full frame for faces, addresses, plates, documents, contact details, edits and overlays</label>' +
      '<label class="photo-check"><input type="checkbox" id="photoPeople"' +
      (asset.people ? ' checked' : '') +
      '> Recognizable people appear in this photo</label>' +
      '<label class="photo-check"><input type="checkbox" id="photoSensitive"' +
      (asset.sensitiveDetails ? ' checked' : '') +
      '> Addresses, plates or documents may be visible</label>' +
      '<label class="photo-check"><input type="checkbox" id="photoContact"' +
      (asset.contactInfo ? ' checked' : '') +
      '> A phone number, email, handle or URL is visible</label>' +
      '<label class="photo-check"><input type="checkbox" id="photoOverlay"' +
      (asset.overlay ? ' checked' : '') +
      '> The photo has text, a watermark or graphic overlays</label>' +
      '<label class="photo-check"><input type="checkbox" id="photoAltered"' +
      (asset.heavilyAltered ? ' checked' : '') +
      '> The photo is heavily altered or composited</label>' +
      '</div>' +
      '<p class="photo-help">Flag anything that remains after cropping so the policy check can explain the risk. Strict mode keeps stock images, synthetic scenes, heavy edits and visible contact details out of export.</p>' +
      '</section>'
    )
  }

  function actionButtonsHtml(post, visual, asset, checks) {
    if (!visual || !asset) return ''
    const approved = visual.status === 'approved'
    const corrections = checks.counts.correction > 0
    const exportDisabled = corrections || exportBusy
    const approveDisabled = approved || corrections || !visual.exported
    return (
      '<button type="button" class="btn btn-primary" data-photo-action="export"' +
      (exportDisabled ? ' disabled' : '') +
      '>' +
      (exportBusy
        ? 'Checking export...'
        : 'Export ' + FORMAT_LABEL[visual.format || 'image/jpeg'] + ' file') +
      '</button>' +
      (approved
        ? '<button type="button" class="btn" data-photo-action="reopen">Reopen image</button>'
        : '<button type="button" class="btn" id="photoApproveBtn" data-photo-action="approve"' +
          (approveDisabled ? ' disabled' : '') +
          '>' +
          icon('check', 14) +
          ' Approve image</button>')
    )
  }

  function approveHint(visual, checks, asset) {
    if (!visual || !asset) return 'Add a photo to run the checks.'
    if (visual.status === 'approved') {
      if (asset.source === 'concept' || asset.origin === 'synthetic')
        return 'Approved concept. It stays labeled illustrative only and is never used for post.json or Excel history prefill.'
      return 'Approved with the checked export. Changing the photo, crop, format or details reopens it for review.'
    }
    if (checks.counts.correction > 0) return 'Fix the correction notes before exporting or approving.'
    if (!visual.exported) return 'Export the image to check the final file, then approve it.'
    if (checks.counts.review > 0) return 'You can approve with review notes after confirming them.'
    return 'Final file checked. Ready for a person to approve.'
  }

  function exportInfoHtml(visual) {
    if (!visual) return ''
    if (!visual.exported) return 'No exported file checked yet.'
    const e = visual.exported
    return (
      '<strong>Final file checked:</strong> ' +
      esc(e.fileName) +
      ' · ' +
      esc(e.width + ' x ' + e.height) +
      ' · ' +
      esc(FORMAT_LABEL[e.mime] || e.mime) +
      ' · ' +
      esc(formatBytes(e.bytes))
    )
  }

  function policyPanelHtml(post, visual, asset, checks) {
    const strict = visual ? visual.strict !== false : true
    return (
      '<section class="photo-panel photo-policy-panel" aria-label="Photo policy checks">' +
      '<div class="photo-policy-head">' +
      '<div class="caption-editor-top">' +
      '<span class="caption-status-pill is-' +
      statusKey(checks.status) +
      '" id="photoStatusPill">' +
      esc(checks.status) +
      '</span>' +
      '<span class="photo-rule-date">Rules reviewed ' +
      esc(PHOTO_RULES_REVIEWED) +
      '</span>' +
      '</div>' +
      (visual
        ? '<label class="caption-strict"><input type="checkbox" id="photoStrict"' +
          (strict ? ' checked' : '') +
          '> Strict mode: keep stock images, synthetic scenes, heavy edits and visible contact details out of export</label>'
        : '<span class="photo-strict-note">Strict mode is on by default when you add a photo.</span>') +
      '</div>' +
      '<div class="caption-checks" id="photoChecks" aria-live="polite">' +
      checksHtml(checks) +
      '</div>' +
      '<p class="photo-help">Policy checks help review an image. They do not promise Google approval.</p>' +
      '</section>'
    )
  }

  function actionsPanelHtml(visual, asset, checks) {
    return (
      '<section class="photo-panel photo-actions-panel" aria-label="Photo approval and export">' +
      '<div class="photo-actions-row" id="photoActionButtons">' +
      actionButtonsHtml(photoPost(), visual, asset, checks) +
      '</div>' +
      '<p class="photo-approve-hint" id="photoApproveHint">' +
      esc(approveHint(visual, checks, asset)) +
      '</p>' +
      '<div class="photo-export-info" id="photoExportInfo">' +
      exportInfoHtml(visual) +
      '</div>' +
      '<p class="photo-error" id="photoError" role="alert"' +
      (photoError ? '' : ' hidden') +
      '>' +
      esc(photoError) +
      '</p>' +
      '</section>'
    )
  }

  function conceptPanelHtml() {
    return (
      '<details class="photo-concept caption-ai">' +
      '<summary>Optional concept image (off by default)</summary>' +
      '<p class="caption-ai-note">Concept mode is optional and off by default. When you choose Generate concept image, this browser sends the post visual brief, approved service names and approved service areas to the image provider you enter. It does not send the workbook, uploaded photos or unapproved facts. The API key stays in this tab only. The result is labeled synthetic, cannot pass strict mode and is never shown as evidence of real work.</p>' +
      '<div class="site-fields">' +
      '<div class="site-field"><label for="conceptEndpoint">Image provider endpoint</label><input type="url" id="conceptEndpoint" placeholder="https://api.example.com/v1/images/generations" value="' +
      esc(conceptState.endpoint) +
      '" autocomplete="off" spellcheck="false"></div>' +
      '<div class="site-field"><label for="conceptModel">Model</label><input type="text" id="conceptModel" placeholder="model name" value="' +
      esc(conceptState.model) +
      '" autocomplete="off" spellcheck="false"></div>' +
      '<div class="site-field wide"><label for="conceptKey">API key (this tab only)</label><input type="password" id="conceptKey" placeholder="Paste a key" value="' +
      esc(conceptState.apiKey) +
      '" autocomplete="off" spellcheck="false"></div>' +
      '</div>' +
      '<div class="caption-ai-actions">' +
      '<button type="button" class="btn btn-sm" id="conceptGenerateBtn" data-photo-action="concept"' +
      (conceptBusy ? ' disabled' : '') +
      '>' +
      (conceptBusy ? 'Generating concept...' : 'Generate concept image') +
      '</button>' +
      '<span class="caption-ai-error" id="conceptError" role="alert" hidden></span>' +
      '</div>' +
      '</details>'
    )
  }

  function renderPhoto() {
    const body = $('#photoBody')
    if (!body) return
    const post = photoPost()
    if (!post) {
      body.innerHTML = ''
      return
    }
    const profile = getProfile(post.profileId)
    const visual = visualFor(post.id)
    const asset = assetForVisual(visual)
    const checks = currentChecks(post, visual)
    const meta = visual ? aspectMeta(visual.aspect) : aspectMeta('1:1')
    const kicker = $('#photoKicker')
    const heading = $('#photoModalTitle')
    if (kicker)
      kicker.textContent =
        visual && visual.status === 'approved'
          ? asset && (asset.source === 'concept' || asset.origin === 'synthetic')
            ? 'Approved concept'
            : 'Approved photo'
          : 'Photo review'
    if (heading) heading.textContent = post.title
    body.innerHTML =
      '<div class="photo-grid">' +
      previewPanelHtml(post, profile, visual, asset, meta) +
      '<div class="photo-right-col">' +
      libraryPanelHtml(post, profile, visual, asset) +
      detailsPanelHtml(asset) +
      '</div>' +
      '</div>' +
      policyPanelHtml(post, visual, asset, checks) +
      actionsPanelHtml(visual, asset, checks) +
      conceptPanelHtml()
    setPhotoError(photoError)
    if (asset && visual) schedulePreview(0)
  }

  function refreshPhotoPolicyDom() {
    const post = photoPost()
    if (!post) return
    const visual = visualFor(post.id)
    const asset = assetForVisual(visual)
    const checks = currentChecks(post, visual)
    const pill = $('#photoStatusPill')
    if (pill) {
      pill.textContent = checks.status
      pill.className = 'caption-status-pill is-' + statusKey(checks.status)
    }
    const checksBox = $('#photoChecks')
    if (checksBox) checksBox.innerHTML = checksHtml(checks)
    const actions = $('#photoActionButtons')
    if (actions) actions.innerHTML = actionButtonsHtml(post, visual, asset, checks)
    const hint = $('#photoApproveHint')
    if (hint) hint.textContent = approveHint(visual, checks, asset)
    const exportInfo = $('#photoExportInfo')
    if (exportInfo) exportInfo.innerHTML = exportInfoHtml(visual)
    const err = $('#photoError')
    if (err) {
      err.textContent = photoError
      err.hidden = !photoError
    }
  }

  function schedulePreview(delay) {
    if (previewTimer) clearTimeout(previewTimer)
    previewSeq++
    const seq = previewSeq
    previewTimer = setTimeout(
      async function () {
        previewTimer = null
        const post = photoPost()
        if (!post) return
        const visual = visualFor(post.id)
        const asset = assetForVisual(visual)
        const canvas = $('#photoPreviewCanvas')
        if (!visual || !asset || !canvas) return
        try {
          await renderVisualPreview(canvas, asset, visual, 420)
          if (seq !== previewSeq) return
        } catch (e) {
          if (seq === previewSeq) setPhotoError('Preview could not be drawn for this photo.')
        }
      },
      delay == null ? 30 : delay,
    )
  }

  function openPhoto(postId, opts) {
    opts = opts || {}
    const plan = planById(opts.planId || store.currentPlanId) || currentPlan()
    if (!plan) return
    const post = plan.posts.find((p) => p.id === postId)
    if (!post) return
    if (!photoOpen) photoLastFocus = document.activeElement
    photoOpen = true
    photoPlanId = plan.id
    photoPostId = postId
    libraryOpen = !!opts.picker
    photoError = ''
    setConceptError('')
    const modal = $('#photoModal')
    if (!modal) return
    modal.classList.add('is-open')
    modal.setAttribute('aria-hidden', 'false')
    syncBodyLock()
    renderPhoto()
    window.setTimeout(function () {
      const closeBtn = $('#photoClose')
      if (closeBtn) closeBtn.focus()
    }, 50)
  }

  function closePhoto(opts) {
    opts = opts || {}
    if (!photoOpen) return
    if (previewTimer) {
      clearTimeout(previewTimer)
      previewTimer = null
    }
    previewSeq++
    flushSave()
    const modal = $('#photoModal')
    if (modal) {
      modal.classList.remove('is-open')
      modal.setAttribute('aria-hidden', 'true')
    }
    photoOpen = false
    photoPlanId = null
    photoPostId = null
    libraryOpen = false
    photoError = ''
    exportBusy = false
    syncBodyLock()
    if (!opts.silent) {
      onChange()
      if (photoLastFocus && document.contains(photoLastFocus))
        photoLastFocus.focus({ preventScroll: true })
    }
    photoLastFocus = null
  }

  function openForPlan(planId) {
    const plan = planById(planId)
    if (!plan || !plan.posts.length) return
    let post = plan.posts[0]
    if (plan.id === store.currentPlanId && selected && selected() !== 'all') {
      const chosen = plan.posts.find((p) => p.profileId === selected())
      if (chosen) post = chosen
    }
    openPhoto(post.id, { planId: plan.id, picker: true })
  }

  function openForCurrent() {
    openForPlan(store.currentPlanId)
  }

  function selectAsset(asset) {
    const post = photoPost()
    if (!post) return
    const plan = activePlan()
    const map = ensureVisualMap(plan)
    let visual = map[post.id]
    if (visual && visual.photoId === asset.id) {
      libraryOpen = false
      renderPhoto()
      return
    }
    if (!visual) visual = newVisual(post)
    else visual.crop = defaultCrop()
    visual.photoId = asset.id
    touchVisual(visual)
    map[post.id] = visual
    photoError = ''
    libraryOpen = false
    saveStore()
    renderPhoto()
    onChange()
    toast('Photo selected. Confirm rights and visual review before export.')
  }

  async function handleUpload(file) {
    const post = photoPost()
    if (!post || !file) return
    setPhotoError('')
    const result = await inspectPhotoFile(file)
    if (!result.ok) {
      setPhotoError(result.error)
      toast(result.error)
      return
    }
    const p = result.photo
    const now = new Date().toISOString()
    const asset = {
      id: rid('photo'),
      profileId: post.profileId,
      name: p.name,
      dataUrl: p.dataUrl,
      mime: p.mime,
      width: p.width,
      height: p.height,
      bytes: p.bytes,
      originalBytes: p.bytes,
      originalWidth: p.width,
      originalHeight: p.height,
      optimized: false,
      tags: [],
      origin: 'original',
      rightsConfirmed: false,
      reviewed: false,
      people: false,
      sensitiveDetails: false,
      contactInfo: false,
      overlay: false,
      heavilyAltered: false,
      source: 'upload',
      notes: '',
      createdAt: now,
      updatedAt: now,
    }
    photosFor(post.profileId).push(asset)
    const plan = activePlan()
    const map = ensureVisualMap(plan)
    let visual = map[post.id]
    if (!visual) visual = newVisual(post)
    else visual.crop = defaultCrop()
    visual.photoId = asset.id
    touchVisual(visual)
    map[post.id] = visual
    libraryOpen = false
    saveStore()
    renderPhoto()
    onChange()
    toast(
      storageOk
        ? 'Photo added. Confirm rights and visual review.'
        : 'Photo added for this session only. Browser storage is full. Back up plans to keep it.',
    )
  }

  async function handleLogo(file) {
    const post = photoPost()
    if (!post || !file) return
    const result = await inspectLogoFile(file)
    if (!result.ok) {
      setPhotoError(result.error)
      toast(result.error)
      return
    }
    const visual = visualFor(post.id)
    if (!visual) return
    const comp = compositionFor(visual)
    comp.logoDataUrl = result.photo.dataUrl
    comp.logoName = result.photo.name
    touchVisual(visual)
    setPhotoError('')
    saveStore()
    renderPhoto()
    toast('Logo added to this composition.')
  }

  function removeLogo() {
    const post = photoPost()
    if (!post) return
    const visual = visualFor(post.id)
    if (!visual || !visual.composition) return
    delete visual.composition.logoDataUrl
    delete visual.composition.logoName
    touchVisual(visual)
    saveStore()
    renderPhoto()
    toast('Logo removed.')
  }

  function removeAsset(assetId) {
    const post = photoPost()
    if (!post) return
    const assets = photosFor(post.profileId)
    const asset = assets.find((a) => a.id === assetId)
    if (!asset) return
    if (!window.confirm('Remove this photo from the library? Any post using it will need a new photo.'))
      return
    const pid = post.profileId
    store.photos[pid] = assets.filter((a) => a.id !== assetId)
    Object.keys(store.plans).forEach(function (planId) {
      const plan = store.plans[planId]
      if (!plan.visuals) return
      Object.keys(plan.visuals).forEach(function (postId) {
        const v = plan.visuals[postId]
        if (v && v.profileId === pid && v.photoId === assetId) delete plan.visuals[postId]
      })
    })
    photoError = ''
    saveStore()
    renderPhoto()
    onChange()
    toast('Photo removed from the library.')
  }

  function handleCropInput(target) {
    const post = photoPost()
    if (!post) return
    const visual = visualFor(post.id)
    if (!visual) return
    if (!visual.crop) visual.crop = defaultCrop()
    if (target.id === 'photoCropX') {
      visual.crop.x = Math.min(1, Math.max(0, Number(target.value) / 100))
      const out = $('#photoCropXVal')
      if (out) out.textContent = Math.round(visual.crop.x * 100) + '%'
    } else if (target.id === 'photoCropY') {
      visual.crop.y = Math.min(1, Math.max(0, Number(target.value) / 100))
      const out = $('#photoCropYVal')
      if (out) out.textContent = Math.round(visual.crop.y * 100) + '%'
    } else if (target.id === 'photoCropZoom') {
      visual.crop.zoom = Math.min(4, Math.max(1, Number(target.value) / 100))
      const out = $('#photoCropZoomVal')
      if (out) out.textContent = visual.crop.zoom.toFixed(2) + 'x'
    } else return
    touchVisual(visual)
    setPhotoError('')
    persistSoon()
    schedulePreview()
    refreshPhotoPolicyDom()
  }

  function handleCompositionInput(target) {
    const post = photoPost()
    if (!post) return
    const visual = visualFor(post.id)
    if (!visual) return
    const comp = compositionFor(visual)
    if (target.id === 'photoHeadline') comp.headline = String(target.value).slice(0, 90)
    else if (target.id === 'photoAreaLabel') comp.areaLabel = String(target.value).slice(0, 70)
    else return
    touchVisual(visual)
    setPhotoError('')
    persistSoon()
    schedulePreview()
    refreshPhotoPolicyDom()
  }

  function handleAssetInput(target) {
    const post = photoPost()
    if (!post) return
    const visual = visualFor(post.id)
    const asset = assetForVisual(visual)
    if (!asset) return
    if (target.id === 'photoTags') asset.tags = parsePhotoTags(target.value)
    else if (target.id === 'photoNotes') asset.notes = String(target.value).slice(0, 1000)
    else return
    asset.updatedAt = new Date().toISOString()
    persistSoon()
  }

  function handleAssetFlag(target) {
    const post = photoPost()
    if (!post) return
    const visual = visualFor(post.id)
    const asset = assetForVisual(visual)
    if (!asset) return
    const map = {
      photoRights: 'rightsConfirmed',
      photoReviewed: 'reviewed',
      photoPeople: 'people',
      photoSensitive: 'sensitiveDetails',
      photoContact: 'contactInfo',
      photoOverlay: 'overlay',
      photoAltered: 'heavilyAltered',
    }
    const key = map[target.id]
    if (!key) return
    asset[key] = !!target.checked
    asset.updatedAt = new Date().toISOString()
    touchVisual(visual)
    setPhotoError('')
    persistSoon()
    refreshPhotoPolicyDom()
  }

  function handleCompositionToggle(target) {
    const post = photoPost()
    if (!post) return
    const visual = visualFor(post.id)
    if (!visual) return
    const comp = compositionFor(visual)
    if (target.id === 'photoFrame') comp.frame = !!target.checked
    else if (target.id === 'photoShape') comp.shape = !!target.checked
    else return
    touchVisual(visual)
    setPhotoError('')
    persistSoon()
    schedulePreview()
    refreshPhotoPolicyDom()
  }

  function handleStrictChange(target) {
    const post = photoPost()
    if (!post) return
    const visual = visualFor(post.id)
    if (!visual) return
    visual.strict = !!target.checked
    touchVisual(visual)
    setPhotoError('')
    saveStore()
    refreshPhotoPolicyDom()
  }

  function handleAspectOrFormat(target) {
    const post = photoPost()
    if (!post) return
    const visual = visualFor(post.id)
    if (!visual) return
    if (target.id === 'photoAspect' && PHOTO_ASPECTS[target.value]) visual.aspect = target.value
    else if (target.id === 'photoFormat' && FORMAT_LABEL[target.value]) visual.format = target.value
    else return
    touchVisual(visual)
    setPhotoError('')
    saveStore()
    renderPhoto()
  }

  function approveCurrent() {
    const post = photoPost()
    if (!post) return
    const visual = visualFor(post.id)
    const asset = assetForVisual(visual)
    if (!visual || !asset || visual.status === 'approved') return
    const checks = currentChecks(post, visual)
    if (checks.counts.correction > 0) {
      toast('Fix the correction notes before approving.')
      return
    }
    if (!visual.exported) {
      toast('Export the image first so the final file is checked.')
      return
    }
    if (checks.counts.review > 0) {
      if (
        !window.confirm('This image has ' + checks.counts.review + ' review note(s). Approve it anyway?')
      )
        return
    }
    const now = new Date().toISOString()
    visual.status = 'approved'
    visual.approvedAt = now
    visual.updatedAt = now
    setPhotoError('')
    saveStore()
    renderPhoto()
    onChange()
    toast('Image approved with its checked export file.')
  }

  function reopenCurrent() {
    const post = photoPost()
    if (!post) return
    const visual = visualFor(post.id)
    if (!visual || visual.status !== 'approved') return
    visual.status = 'draft'
    delete visual.approvedAt
    visual.updatedAt = new Date().toISOString()
    setPhotoError('')
    saveStore()
    renderPhoto()
    onChange()
    toast('Image reopened for editing.')
  }

  async function exportCurrent() {
    if (exportBusy) return
    const post = photoPost()
    if (!post) return
    const visual = visualFor(post.id)
    const asset = assetForVisual(visual)
    if (!visual || !asset) return
    const checks = currentChecks(post, visual)
    if (checks.counts.correction > 0) {
      toast('Fix the correction notes before exporting.')
      return
    }
    exportBusy = true
    setPhotoError('')
    refreshPhotoPolicyDom()
    try {
      const result = await exportVisualImage(asset, visual, post)
      if (!result.ok) {
        photoError = result.error
        refreshPhotoPolicyDom()
        toast(result.error)
        return
      }
      visual.exported = {
        fileName: result.fileName,
        mime: result.info.mime,
        width: result.info.width,
        height: result.info.height,
        bytes: result.info.bytes,
        exportedAt: new Date().toISOString(),
      }
      visual.updatedAt = new Date().toISOString()
      const finalChecks = currentChecks(post, visual)
      if (finalChecks.counts.correction > 0) {
        delete visual.exported
        const message =
          finalChecks.findings.find((f) => f.severity === 'correction')?.message ||
          'The exported file did not pass the file checks.'
        photoError = message
        saveStore()
        if (photoOpen) refreshPhotoPolicyDom()
        toast(message)
        return
      }
      saveStore()
      download(result.bytes, result.fileName, result.info.mime)
      if (photoOpen && photoPost()) {
        refreshPhotoPolicyDom()
        onChange()
      } else {
        onChange()
      }
      toast('Image exported. Filename saved for the Excel handoff.')
    } catch (e) {
      const message = e instanceof Error ? e.message : 'The image could not be exported in this browser.'
      photoError = message
      toast(message)
    } finally {
      exportBusy = false
      if (photoOpen && photoPost()) refreshPhotoPolicyDom()
    }
  }

  function updateConceptBusyDom() {
    const btn = $('#conceptGenerateBtn')
    if (!btn) return
    btn.disabled = conceptBusy
    btn.textContent = conceptBusy ? 'Generating concept...' : 'Generate concept image'
  }

  async function generateConcept() {
    if (conceptBusy) return
    const post = photoPost()
    if (!post) return
    const invalid = validateAiConfig(conceptState)
    if (invalid) {
      setConceptError(invalid)
      return
    }
    const endpoint = String(conceptState.endpoint).trim()
    let host = endpoint
    try {
      host = new URL(endpoint).host
    } catch (e) {}
    const payload = buildConceptPrompt({
      brief: post,
      profile: getProfile(post.profileId),
      facts: factsFor(post.profileId),
      today: todayIso(),
    })
    const ok = window.confirm(
      'Send this visual brief to ' +
        host +
        ' for one concept image? This sends the post visual brief, approved service names and approved service areas for this profile. It does not send the workbook, uploaded photos or unapproved facts. The concept is labeled synthetic and cannot pass strict mode.',
    )
    if (!ok) return
    setConceptError('')
    setPhotoError('')
    conceptBusy = true
    updateConceptBusyDom()
    let result
    try {
      result = await requestConceptImage(conceptState, conceptPromptText(payload))
    } catch (e) {
      result = {
        ok: false,
        error: 'Concept request failed.',
      }
    }
    conceptBusy = false
    updateConceptBusyDom()
    if (!result.ok) {
      setConceptError(result.error)
      toast(result.error)
      return
    }
    let dims
    try {
      dims = await decodeImageDataUrl(result.dataUrl)
    } catch (e) {
      setConceptError('Concept image could not be decoded.')
      toast('Concept image could not be decoded.')
      return
    }
    if (!dims.width || !dims.height) {
      setConceptError('Concept image has no readable dimensions.')
      return
    }
    const now = new Date().toISOString()
    const existingCount = photosFor(post.profileId).filter(
      (a) => a.source === 'concept' || a.origin === 'synthetic',
    ).length
    const asset = {
      id: rid('photo'),
      profileId: post.profileId,
      name: 'Synthetic concept image ' + (existingCount + 1),
      dataUrl: result.dataUrl,
      mime: result.mime,
      width: dims.width,
      height: dims.height,
      bytes: result.bytes,
      originalBytes: result.bytes,
      originalWidth: dims.width,
      originalHeight: dims.height,
      optimized: false,
      tags: [],
      origin: 'synthetic',
      rightsConfirmed: false,
      reviewed: false,
      people: false,
      sensitiveDetails: false,
      contactInfo: false,
      overlay: false,
      heavilyAltered: false,
      source: 'concept',
      notes:
        'Illustrative concept only. Not evidence of real staff, customers, worksites or completed repairs.',
      createdAt: now,
      updatedAt: now,
    }
    photosFor(post.profileId).push(asset)
    const plan = activePlan()
    const map = ensureVisualMap(plan)
    let visual = map[post.id]
    if (!visual) visual = newVisual(post)
    else visual.crop = defaultCrop()
    visual.photoId = asset.id
    touchVisual(visual)
    map[post.id] = visual
    libraryOpen = false
    saveStore()
    if (!photoOpen || !photoPost()) {
      onChange()
      return
    }
    renderPhoto()
    onChange()
    toast('Concept image added as labeled synthetic. It is excluded from strict export.')
  }

  function focusLibrary() {
    const panel = document.querySelector('.photo-library-panel')
    if (panel && typeof panel.scrollIntoView === 'function') panel.scrollIntoView({ block: 'nearest' })
    const input = $('#photoFileInput')
    if (input) input.focus({ preventScroll: true })
  }

  function handlePhotoClick(e) {
    const pick = e.target.closest('[data-photo-pick]')
    if (pick) {
      const post = photoPost()
      if (!post) return
      const asset = photosFor(post.profileId).find((a) => a.id === pick.getAttribute('data-photo-pick'))
      if (asset) selectAsset(asset)
      return
    }
    const remove = e.target.closest('[data-photo-remove]')
    if (remove) {
      removeAsset(remove.getAttribute('data-photo-remove'))
      return
    }
    const actionEl = e.target.closest('[data-photo-action]')
    if (!actionEl) return
    const action = actionEl.getAttribute('data-photo-action')
    if (action === 'change') {
      libraryOpen = true
      renderPhoto()
      window.setTimeout(focusLibrary, 30)
      return
    }
    if (action === 'toggle-library') {
      libraryOpen = !libraryOpen
      renderPhoto()
      return
    }
    if (action === 'remove-logo') {
      removeLogo()
      return
    }
    if (action === 'export') {
      exportCurrent()
      return
    }
    if (action === 'approve') {
      approveCurrent()
      return
    }
    if (action === 'reopen') {
      reopenCurrent()
      return
    }
    if (action === 'concept') {
      generateConcept()
    }
  }

  function handlePhotoInput(e) {
    const target = e.target
    if (!target || !target.id) return
    if (target.id === 'conceptEndpoint' || target.id === 'conceptModel' || target.id === 'conceptKey') {
      if (target.id === 'conceptEndpoint') conceptState.endpoint = target.value
      else if (target.id === 'conceptModel') conceptState.model = target.value
      else conceptState.apiKey = target.value
      return
    }
    if (target.id === 'photoCropX' || target.id === 'photoCropY' || target.id === 'photoCropZoom') {
      handleCropInput(target)
      return
    }
    if (target.id === 'photoHeadline' || target.id === 'photoAreaLabel') {
      handleCompositionInput(target)
      return
    }
    if (target.id === 'photoTags' || target.id === 'photoNotes') handleAssetInput(target)
  }

  function handlePhotoChange(e) {
    const target = e.target
    if (!target || !target.id) return
    if (target.id === 'photoFileInput') {
      const file = target.files && target.files[0]
      target.value = ''
      if (file) handleUpload(file)
      return
    }
    if (target.id === 'photoLogoInput') {
      const file = target.files && target.files[0]
      target.value = ''
      if (file) handleLogo(file)
      return
    }
    if (target.id === 'photoStrict') {
      handleStrictChange(target)
      return
    }
    if (target.id === 'photoAspect' || target.id === 'photoFormat') {
      handleAspectOrFormat(target)
      return
    }
    if (target.id === 'photoOrigin') {
      const post = photoPost()
      if (!post) return
      const visual = visualFor(post.id)
      const asset = assetForVisual(visual)
      if (!asset || asset.source === 'concept' || asset.origin === 'synthetic') return
      if (target.value !== 'original' && target.value !== 'stock') return
      asset.origin = target.value
      asset.updatedAt = new Date().toISOString()
      touchVisual(visual)
      saveStore()
      renderPhoto()
      return
    }
    if (target.id === 'photoFrame' || target.id === 'photoShape') {
      handleCompositionToggle(target)
      return
    }
    if (
      target.id === 'photoRights' ||
      target.id === 'photoReviewed' ||
      target.id === 'photoPeople' ||
      target.id === 'photoSensitive' ||
      target.id === 'photoContact' ||
      target.id === 'photoOverlay' ||
      target.id === 'photoAltered'
    ) {
      handleAssetFlag(target)
    }
  }

  function bind() {
    const modal = $('#photoModal')
    if (modal) {
      $('#photoClose').addEventListener('click', () => closePhoto())
      $('#photoBackdrop').addEventListener('click', () => closePhoto())
      $('#photoDialog').addEventListener('keydown', (e) => trapFocus(e, $('#photoDialog')))
      $('#photoBody').addEventListener('click', handlePhotoClick)
      $('#photoBody').addEventListener('input', handlePhotoInput)
      $('#photoBody').addEventListener('change', handlePhotoChange)
    }
    document.addEventListener('click', function (e) {
      const planBtn = e.target.closest('[data-photo-plan]')
      if (planBtn) {
        e.preventDefault()
        openForPlan(planBtn.getAttribute('data-photo-plan'))
        return
      }
      const openBtn = e.target.closest('[data-photo-open]')
      if (openBtn) {
        e.preventDefault()
        const mode = openBtn.getAttribute('data-photo-mode')
        closeDrawer()
        openPhoto(openBtn.getAttribute('data-photo-open'), { picker: mode === 'change' })
        return
      }
      if (e.target.closest('#photoLibraryOpen')) {
        e.preventDefault()
        openForCurrent()
      }
    })
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !photoOpen) return
      e.preventDefault()
      e.stopImmediatePropagation()
      closePhoto()
    })
  }

  bind()

  return {
    openPhoto,
    openForPlan,
    openForCurrent,
    closePhoto,
    isOpen: () => photoOpen,
    refreshIndicators,
    planSummary,
    summaryFor,
  }
}
