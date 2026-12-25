import type { PhotoAsset, VisualPlan } from '../types'
import type { FindingSeverity, PolicyFinding } from '../captions/policy'

export const PHOTO_RULES_REVIEWED = '2026-12-25'

export const PHOTO_LIMITS = {
  minBytes: 10 * 1024,
  maxBytes: 5 * 1024 * 1024,
  minSide: 250,
  recommendedSide: 720,
  allowedMime: ['image/jpeg', 'image/png'] as string[],
}

export const PHOTO_SOURCES = {
  files: 'https://support.google.com/business/answer/6103862?hl=en',
  accuracy: 'https://support.google.com/contributionpolicy/answer/7411351?hl=en',
  contact: 'https://support.google.com/business/answer/7213077?hl=en',
}

export interface PhotoFinding extends PolicyFinding {
  reviewed: string
}

export interface PhotoFileInfo {
  mime: string
  bytes: number
  width: number
  height: number
}

export interface PhotoCheckContext {
  strictMode?: boolean
  finalFile?: PhotoFileInfo
  targetWidth?: number
  targetHeight?: number
  cropWidth?: number
  cropHeight?: number
}

export interface PhotoCheckResult {
  status: 'Ready for editor' | 'Needs review' | 'Needs correction'
  findings: PhotoFinding[]
  counts: { correction: number; review: number }
  reviewed: string
}

function finding(
  ruleId: string,
  area: string,
  severity: FindingSeverity,
  message: string,
  fix: string,
  source: string,
): PhotoFinding {
  return { ruleId, area, severity, message, fix, source, reviewed: PHOTO_RULES_REVIEWED }
}

export function checkPhotoFile(file: PhotoFileInfo): PhotoFinding[] {
  const out: PhotoFinding[] = []
  if (!PHOTO_LIMITS.allowedMime.includes(file.mime)) {
    out.push(
      finding(
        'PHOTO-FILE-TYPE',
        'Photo files',
        'correction',
        'The image is not a JPG or PNG file.',
        'Export or upload a JPG or PNG image.',
        PHOTO_SOURCES.files,
      ),
    )
  }
  if (file.bytes < PHOTO_LIMITS.minBytes) {
    out.push(
      finding(
        'PHOTO-FILE-SIZE',
        'Photo files',
        'correction',
        'The file is ' + Math.round(file.bytes / 1024) + ' KB. Google guidance starts at 10 KB.',
        'Use a larger or less compressed JPG or PNG file.',
        PHOTO_SOURCES.files,
      ),
    )
  } else if (file.bytes > PHOTO_LIMITS.maxBytes) {
    out.push(
      finding(
        'PHOTO-FILE-SIZE',
        'Photo files',
        'correction',
        'The file is larger than 5 MB.',
        'Use a JPG or PNG file under 5 MB.',
        PHOTO_SOURCES.files,
      ),
    )
  }
  if (file.width < PHOTO_LIMITS.minSide || file.height < PHOTO_LIMITS.minSide) {
    out.push(
      finding(
        'PHOTO-FILE-DIMENSIONS',
        'Photo files',
        'correction',
        'The image is ' + file.width + ' by ' + file.height + ' pixels. The minimum is 250 by 250.',
        'Choose a larger photo or export a larger crop.',
        PHOTO_SOURCES.files,
      ),
    )
  }
  return out
}

export function checkPhoto(
  asset: PhotoAsset | null | undefined,
  visual: Partial<VisualPlan> | null | undefined,
  ctx: PhotoCheckContext = {},
): PhotoCheckResult {
  const findings: PhotoFinding[] = []
  const strict = ctx.strictMode !== false
  if (!asset) {
    findings.push(
      finding(
        'PHOTO-MISSING',
        'Photo files',
        'correction',
        'No photo is selected for this post.',
        'Add a photo to the library and choose it for this post.',
        PHOTO_SOURCES.files,
      ),
    )
  } else {
    findings.push(
      ...checkPhotoFile({
        mime: asset.mime,
        bytes: asset.originalBytes || asset.bytes,
        width: asset.originalWidth || asset.width,
        height: asset.originalHeight || asset.height,
      }),
    )
    if (ctx.finalFile) {
      findings.push(...checkPhotoFile(ctx.finalFile))
      if (
        (ctx.targetWidth && ctx.finalFile.width !== ctx.targetWidth) ||
        (ctx.targetHeight && ctx.finalFile.height !== ctx.targetHeight)
      ) {
        findings.push(
          finding(
            'PHOTO-FILE-DIMENSIONS',
            'Photo files',
            'correction',
            'The exported file is ' +
              ctx.finalFile.width +
              ' by ' +
              ctx.finalFile.height +
              ' instead of the chosen ' +
              (ctx.targetWidth || 'target') +
              ' by ' +
              (ctx.targetHeight || 'target') +
              ' size.',
            'Export the image again at the chosen aspect size.',
            PHOTO_SOURCES.files,
          ),
        )
      }
    }
    const cropMin = Math.min(ctx.cropWidth || asset.width, ctx.cropHeight || asset.height)
    if (cropMin < PHOTO_LIMITS.recommendedSide) {
      findings.push(
        finding(
          'PHOTO-RESOLUTION-LOW',
          'Photo files',
          'review',
          'This crop uses about ' +
            Math.round(ctx.cropWidth || asset.width) +
            ' by ' +
            Math.round(ctx.cropHeight || asset.height) +
            ' source pixels. Google recommends 720 by 720 or more.',
          'Choose a larger photo or reduce the zoom before export.',
          PHOTO_SOURCES.files,
        ),
      )
    }
    if (!asset.rightsConfirmed) {
      findings.push(
        finding(
          'PHOTO-RIGHTS',
          'Visual accuracy',
          'correction',
          'Rights are not confirmed for this photo.',
          'Confirm that you own the photo or have permission to use it.',
          PHOTO_SOURCES.accuracy,
        ),
      )
    }
    if (!asset.reviewed) {
      findings.push(
        finding(
          'PHOTO-REVIEW',
          'Visual accuracy',
          'correction',
          'The photo has not been reviewed for faces, addresses, plates, documents, contact details, edits and overlays.',
          'Review the photo in Photo details and mark the review complete.',
          PHOTO_SOURCES.accuracy,
        ),
      )
    }
    if (asset.source !== 'upload' && asset.source !== 'concept')
      findings.push(
        finding(
          'PHOTO-SOURCE-UNKNOWN',
          'Photo files',
          'correction',
          'The photo source is not recognized.',
          'Add the photo again from a local JPG or PNG file.',
          PHOTO_SOURCES.files,
        ),
      )
    if (asset.origin === 'synthetic' || asset.source === 'concept') {
      findings.push(
        finding(
          'PHOTO-SYNTHETIC-NOTICE',
          'Visual accuracy',
          'review',
          'This is a synthetic concept image. It is illustrative only and is not evidence of real staff, customers, worksites or completed repairs.',
          'Keep it labeled as a concept and never present it as a real photo. Strict mode blocks synthetic images from export.',
          PHOTO_SOURCES.accuracy,
        ),
      )
    }
    if (strict && (asset.origin === 'stock' || asset.origin === 'synthetic')) {
      findings.push(
        finding(
          'PHOTO-STRICT-ORIGIN',
          'Visual accuracy',
          'correction',
          'Strict mode holds stock imagery and synthetic scenes out of the export.',
          'Use an original photo with confirmed rights or turn off strict mode after review.',
          PHOTO_SOURCES.accuracy,
        ),
      )
    }
    if (strict && asset.heavilyAltered) {
      findings.push(
        finding(
          'PHOTO-STRICT-ALTERED',
          'Visual accuracy',
          'correction',
          'Strict mode holds heavily altered or composited photos out of the export.',
          'Use an unaltered original photo or turn off strict mode after review.',
          PHOTO_SOURCES.accuracy,
        ),
      )
    } else if (!strict && asset.heavilyAltered) {
      findings.push(
        finding(
          'PHOTO-ALTERED-REVIEW',
          'Visual accuracy',
          'review',
          'This photo has heavy edits or compositing.',
          'Confirm the edits stay truthful and do not imply work, staff or results that did not happen.',
          PHOTO_SOURCES.accuracy,
        ),
      )
    }
    if (strict && asset.contactInfo) {
      findings.push(
        finding(
          'PHOTO-CONTACT-STRICT',
          'Visual accuracy',
          'correction',
          'Strict mode keeps visible phone numbers, email addresses, handles and URLs out of graphics.',
          'Crop out the contact detail or replace the photo. Only turn off strict mode after review.',
          PHOTO_SOURCES.contact,
        ),
      )
    } else if (!strict && asset.contactInfo) {
      findings.push(
        finding(
          'PHOTO-CONTACT-REVIEW',
          'Visual accuracy',
          'review',
          'A phone number, email address, handle or URL is visible in this photo.',
          'Crop out the contact detail or confirm it is intended and accurate before use.',
          PHOTO_SOURCES.contact,
        ),
      )
    }
    if (!strict && asset.origin === 'stock') {
      findings.push(
        finding(
          'PHOTO-ORIGIN-REVIEW',
          'Visual accuracy',
          'review',
          'This is stock imagery. Confirm it accurately represents this business and location.',
          'Prefer an original photo of the real team, equipment or worksite.',
          PHOTO_SOURCES.accuracy,
        ),
      )
    }
    if (asset.people) {
      findings.push(
        finding(
          'PHOTO-VISUAL-PEOPLE',
          'Visual accuracy',
          'review',
          'Recognizable people appear in this photo.',
          'Confirm you have permission or a release for this use, or choose a photo without faces.',
          PHOTO_SOURCES.accuracy,
        ),
      )
    }
    if (asset.sensitiveDetails) {
      findings.push(
        finding(
          'PHOTO-VISUAL-DETAILS',
          'Visual accuracy',
          'review',
          'Addresses, license plates or documents may be visible.',
          'Crop out sensitive details or confirm they are appropriate and permitted to show.',
          PHOTO_SOURCES.accuracy,
        ),
      )
    }
    if (asset.overlay) {
      findings.push(
        finding(
          'PHOTO-VISUAL-OVERLAY',
          'Visual accuracy',
          'review',
          'The photo has text, a watermark or graphic overlays.',
          'Confirm the overlay is not distracting or misleading and that any claim in it matches approved facts.',
          PHOTO_SOURCES.accuracy,
        ),
      )
    }
    const comp = visual && visual.composition
    if (comp) {
      const text = [String(comp.headline || '').trim(), String(comp.areaLabel || '').trim()]
        .filter(Boolean)
        .join(' ')
      if (
        strict &&
        /(?:\+?\d[\d\s().-]{7,}\d|[\w.+-]+@[\w.-]+\.[a-z]{2,}|https?:\/\/|www\.)/i.test(text)
      ) {
        findings.push(
          finding(
            'PHOTO-CONTACT-COMPOSITION',
            'Visual accuracy',
            'correction',
            'Strict mode keeps phone numbers, emails and web addresses out of added image text.',
            'Remove the contact detail from the headline or area label and keep it in the post caption or CTA.',
            PHOTO_SOURCES.contact,
          ),
        )
      } else if (
        !strict &&
        /(?:\+?\d[\d\s().-]{7,}\d|[\w.+-]+@[\w.-]+\.[a-z]{2,}|https?:\/\/|www\.)/i.test(text)
      ) {
        findings.push(
          finding(
            'PHOTO-CONTACT-REVIEW',
            'Visual accuracy',
            'review',
            'A phone number, email address, handle or URL is added to the image text.',
            'Confirm it is accurate and intended, or keep contact details in the post caption or CTA.',
            PHOTO_SOURCES.contact,
          ),
        )
      }
      if (text || comp.logoDataUrl) {
        findings.push(
          finding(
            'PHOTO-COMPOSITION-REVIEW',
            'Visual accuracy',
            'review',
            'This export adds a headline, area label or logo over the photo.',
            'Confirm the added text matches approved facts, stays readable and does not cover the main subject.',
            PHOTO_SOURCES.accuracy,
          ),
        )
      }
    }
  }
  const seen = new Set<string>()
  const unique = findings.filter((f) => {
    const key = f.ruleId + '|' + f.message
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const counts = {
    correction: unique.filter((f) => f.severity === 'correction').length,
    review: unique.filter((f) => f.severity === 'review').length,
  }
  const status = counts.correction
    ? 'Needs correction'
    : counts.review
      ? 'Needs review'
      : 'Ready for editor'
  return { status, findings: unique, counts, reviewed: PHOTO_RULES_REVIEWED }
}
