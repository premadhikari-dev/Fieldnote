import type {
  Brief,
  PhotoAspect,
  PhotoAsset,
  PhotoMime,
  Plan,
  Profile,
  Store,
  VerifiedFact,
  VisualComposition,
  VisualCrop,
  VisualPlan,
} from '../types'
import { activeFacts, todayIso } from '../facts/facts'

export const PHOTO_ASPECTS: Record<
  PhotoAspect,
  { ratio: number; width: number; height: number; label: string; detail: string }
> = {
  '1:1': {
    ratio: 1,
    width: 1080,
    height: 1080,
    label: 'Square 1:1',
    detail: '1080 x 1080',
  },
  '4:3': {
    ratio: 4 / 3,
    width: 1200,
    height: 900,
    label: 'Landscape 4:3',
    detail: '1200 x 900 working canvas',
  },
  '4:5': {
    ratio: 4 / 5,
    width: 1080,
    height: 1350,
    label: 'Portrait 4:5',
    detail: '1080 x 1350',
  },
}

export const MAX_PHOTO_ZOOM = 4

const STOP_WORDS = new Set([
  'about',
  'after',
  'again',
  'also',
  'and',
  'are',
  'before',
  'book',
  'business',
  'call',
  'can',
  'for',
  'from',
  'have',
  'here',
  'how',
  'into',
  'local',
  'more',
  'near',
  'our',
  'post',
  'service',
  'services',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'those',
  'through',
  'tips',
  'today',
  'update',
  'use',
  'what',
  'when',
  'where',
  'which',
  'who',
  'with',
  'your',
])

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

export function defaultCrop(): VisualCrop {
  return { x: 0.5, y: 0.5, zoom: 1 }
}

export function defaultComposition(): VisualComposition {
  return { frame: false, shape: false, headline: '', areaLabel: '' }
}

export function clampCrop(crop?: Partial<VisualCrop> | null): VisualCrop {
  return {
    x: clampNumber(Number(crop && crop.x), 0, 1),
    y: clampNumber(Number(crop && crop.y), 0, 1),
    zoom: clampNumber(Number(crop && crop.zoom), 1, MAX_PHOTO_ZOOM),
  }
}

export function tokenizePhotoText(text: string | undefined | null): string[] {
  const words = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word))
  return Array.from(new Set(words))
}

export function parsePhotoTags(value: string | undefined | null): string[] {
  const tags: string[] = []
  String(value || '')
    .split(/[,\n]/)
    .map((tag) => tag.replace(/\s+/g, ' ').trim().slice(0, 60))
    .filter(Boolean)
    .forEach((tag) => {
      if (tags.length < 12 && !tags.some((existing) => existing.toLowerCase() === tag.toLowerCase()))
        tags.push(tag)
    })
  return tags
}

function assetTokens(asset: PhotoAsset) {
  const nameTokens = tokenizePhotoText(asset.name)
  const tagTokens = (asset.tags || []).flatMap((tag) => tokenizePhotoText(tag))
  const noteTokens = tokenizePhotoText(asset.notes || '')
  const weights = new Map<string, number>()
  tagTokens.forEach((token) => weights.set(token, (weights.get(token) || 0) + 3))
  nameTokens.forEach((token) => weights.set(token, (weights.get(token) || 0) + 2))
  noteTokens.forEach((token) => weights.set(token, (weights.get(token) || 0) + 1))
  return weights
}

export interface PhotoSuggestion {
  asset: PhotoAsset
  score: number
  matched: string[]
}

export function suggestPhotosForPost(
  post: Pick<Brief, 'profileId' | 'title' | 'keyword' | 'focus' | 'angle' | 'visual'>,
  assets: PhotoAsset[],
  facts: VerifiedFact[] = [],
  today: string = todayIso(),
): PhotoSuggestion[] {
  const approvedServices = activeFacts(facts, today)
    .filter((f) => f.kind === 'service' || f.kind === 'differentiator' || f.kind === 'process')
    .map((f) => f.value)
  const wanted = Array.from(
    new Set([
      ...tokenizePhotoText(post.title),
      ...tokenizePhotoText(post.keyword),
      ...tokenizePhotoText(post.focus),
      ...tokenizePhotoText(post.angle),
      ...tokenizePhotoText(post.visual),
      ...approvedServices.flatMap((value) => tokenizePhotoText(value)),
    ]),
  )
  const wantedSet = new Set(wanted)
  return assets
    .filter((asset) => !asset.profileId || asset.profileId === post.profileId)
    .map((asset) => {
      const weights = assetTokens(asset)
      let score = 0
      const matched: string[] = []
      weights.forEach((weight, token) => {
        if (!wantedSet.has(token)) return
        score += weight
        matched.push(token)
      })
      return { asset, score, matched: matched.sort() }
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      const created = String(b.asset.createdAt || '').localeCompare(String(a.asset.createdAt || ''))
      if (created) return created
      return String(a.asset.id).localeCompare(String(b.asset.id))
    })
}

export interface ShotIdea {
  id: string
  title: string
  direction: string
  avoid: string
}

export function shotListForPost(
  post: Pick<Brief, 'title' | 'keyword' | 'focus' | 'visual' | 'variation' | 'intent'>,
  profile: Pick<Profile, 'tableName' | 'name'> | null | undefined,
  facts: VerifiedFact[] = [],
  today: string = todayIso(),
): ShotIdea[] {
  const active = activeFacts(facts, today)
  const service =
    active.find((f) => f.kind === 'service')?.value || post.keyword || 'the service in this post'
  const area = active.find((f) => f.kind === 'service_area')?.value || ''
  const visual = String(post.visual || post.focus || post.keyword || post.title).replace(/[.\s]+$/, '')
  const business = (profile && (profile.tableName || profile.name)) || 'this business'
  const areaPhrase = area ? ' in ' + area : ''
  return [
    {
      id: 'main-action',
      title: 'Real work in progress',
      direction:
        'Use one original photo for ' +
        business +
        ' that shows ' +
        visual +
        '. Keep the main action and the tool visible in the focal crop.',
      avoid: 'Avoid staged repairs, stock scenes or generated people and worksites.',
    },
    {
      id: 'close-detail',
      title: 'Close detail for a headline',
      direction:
        'Take a close-up of ' +
        service +
        ' equipment or parts' +
        areaPhrase +
        ' with uncluttered space on one side for a short headline.',
      avoid: 'Keep addresses, license plates, documents and screen details out of the frame.',
    },
    {
      id: 'local-team',
      title: 'Local team or vehicle',
      direction:
        'Use an approved team, vehicle or workspace photo' +
        areaPhrase +
        ' that clearly relates to ' +
        service +
        '. Show a recognizable local setting without customer details.',
      avoid: 'Do not show customers, readable paperwork, phone numbers or private property details.',
    },
    {
      id: 'no-photo',
      title: 'When no original photo exists',
      direction:
        'Keep this list as the shot brief. Use optional concept mode only for a labeled, text-free sketch and keep it out of strict export.',
      avoid:
        'Never present a synthetic employee, customer, worksite or completed repair as evidence of actual work.',
    },
  ]
}

export interface CropRect {
  sx: number
  sy: number
  sw: number
  sh: number
}

export function aspectMeta(aspect: PhotoAspect | string | undefined | null) {
  return PHOTO_ASPECTS[aspect as PhotoAspect] || PHOTO_ASPECTS['1:1']
}

export function computeCropRect(
  sourceWidth: number,
  sourceHeight: number,
  aspect: PhotoAspect | string | undefined | null,
  crop?: Partial<VisualCrop> | null,
): CropRect {
  const sw = Math.max(1, Number(sourceWidth) || 1)
  const sh = Math.max(1, Number(sourceHeight) || 1)
  const ratio = aspectMeta(aspect).ratio
  const c = clampCrop(crop)
  let baseW: number
  let baseH: number
  if (sw / sh > ratio) {
    baseH = sh
    baseW = sh * ratio
  } else {
    baseW = sw
    baseH = sw / ratio
  }
  const cropW = baseW / c.zoom
  const cropH = baseH / c.zoom
  const cx = Math.min(Math.max(c.x * sw, cropW / 2), sw - cropW / 2)
  const cy = Math.min(Math.max(c.y * sh, cropH / 2), sh - cropH / 2)
  return {
    sx: cx - cropW / 2,
    sy: cy - cropH / 2,
    sw: cropW,
    sh: cropH,
  }
}

function slugifyFile(text: string) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

export function exportFileName(
  post: Pick<Brief, 'id' | 'title'>,
  width: number,
  height: number,
  mime: PhotoMime | string,
) {
  const base = slugifyFile(post.title) || slugifyFile(post.id) || 'gmb-post-image'
  const ext = mime === 'image/png' ? 'png' : 'jpg'
  return base + '-' + width + 'x' + height + '.' + ext
}

export function approvedImageFor(
  plan: Plan | null | undefined,
  store: Pick<Store, 'photos'>,
  postId: string,
): VisualPlan['exported'] | null {
  const visual = plan && plan.visuals ? plan.visuals[postId] : null
  if (!visual || visual.status !== 'approved' || !visual.exported) return null
  const assets = (store.photos && store.photos[visual.profileId]) || []
  const asset = assets.find((item) => item.id === visual.photoId)
  if (!asset) return null
  if (asset.source === 'concept' || asset.origin === 'synthetic') return null
  return { ...visual.exported }
}

export function photoOriginLabel(asset: Pick<PhotoAsset, 'origin' | 'source'> | null | undefined) {
  if (!asset) return 'No photo'
  if (asset.source === 'concept' || asset.origin === 'synthetic') return 'Synthetic concept'
  if (asset.origin === 'stock') return 'Stock image'
  return 'Original photo'
}
