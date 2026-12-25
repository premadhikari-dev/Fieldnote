import type { PhotoAsset, PhotoMime, VisualComposition, VisualPlan } from '../../core/types'
import { aspectMeta, computeCropRect, exportFileName } from '../../core/photos/matching'
import type { PhotoFileInfo } from '../../core/photos/policy'

export interface InspectedPhoto {
  dataUrl: string
  mime: PhotoMime
  bytes: number
  width: number
  height: number
  name: string
}

export type InspectPhotoResult = { ok: true; photo: InspectedPhoto } | { ok: false; error: string }

export type ExportVisualResult =
  | {
      ok: true
      blob: Blob
      bytes: Uint8Array
      info: PhotoFileInfo
      fileName: string
    }
  | { ok: false; error: string }

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
const MAX_LOGO_BYTES = 1024 * 1024

export function sniffImageMime(bytes: Uint8Array): PhotoMime | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  )
    return 'image/png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg'
  return null
}

function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = []
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunk)))
  }
  return btoa(parts.join(''))
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('The image could not be decoded.'))
    img.src = src
  })
}

async function inspectFile(file: File, maxBytes: number, label: string): Promise<InspectPhotoResult> {
  if (!file || file.size <= 0) return { ok: false, error: 'Choose a ' + label + ' file to add.' }
  if (file.size > maxBytes)
    return {
      ok: false,
      error: 'This ' + label + ' is larger than ' + Math.round(maxBytes / (1024 * 1024)) + ' MB.',
    }
  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(await file.arrayBuffer())
  } catch (e) {
    return { ok: false, error: 'This file could not be read.' }
  }
  const mime = sniffImageMime(bytes)
  if (!mime) return { ok: false, error: 'Use a JPG or PNG file for this ' + label + '.' }
  const dataUrl = 'data:' + mime + ';base64,' + bytesToBase64(bytes)
  try {
    const img = await loadImage(dataUrl)
    if (!img.naturalWidth || !img.naturalHeight)
      return { ok: false, error: 'This ' + label + ' has no readable dimensions.' }
    return {
      ok: true,
      photo: {
        dataUrl,
        mime,
        bytes: file.size,
        width: img.naturalWidth,
        height: img.naturalHeight,
        name: file.name || label,
      },
    }
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'This ' + label + ' could not be decoded.',
    }
  }
}

export async function decodeImageDataUrl(dataUrl: string) {
  const img = await loadImage(dataUrl)
  return { width: img.naturalWidth, height: img.naturalHeight }
}

export function inspectPhotoFile(file: File): Promise<InspectPhotoResult> {
  return inspectFile(file, MAX_UPLOAD_BYTES, 'photo')
}

export function inspectLogoFile(file: File): Promise<InspectPhotoResult> {
  return inspectFile(file, MAX_LOGO_BYTES, 'logo')
}

async function decodedBlobDimensions(blob: Blob): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob)
    try {
      return { width: bitmap.width, height: bitmap.height }
    } finally {
      if (typeof bitmap.close === 'function') bitmap.close()
    }
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = await loadImage(url)
    return { width: img.naturalWidth, height: img.naturalHeight }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function inspectExportBlob(blob: Blob): Promise<PhotoFileInfo> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const mime = sniffImageMime(bytes)
  if (!mime) throw new Error('The exported image is not a readable JPG or PNG file.')
  const dims = await decodedBlobDimensions(blob)
  if (!dims.width || !dims.height) throw new Error('The exported image could not be decoded.')
  return { mime, bytes: bytes.length, width: dims.width, height: dims.height }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  start: number,
  min: number,
  weight = 800,
) {
  let size = start
  while (size > min) {
    ctx.font = weight + ' ' + size + 'px system-ui, -apple-system, Segoe UI, sans-serif'
    if (ctx.measureText(text).width <= maxWidth) break
    size -= 1
  }
  return size
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
  const words = String(text || '')
    .split(/\s+/)
    .filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? line + ' ' + word : word
    if (ctx.measureText(next).width <= maxWidth || !line) {
      line = next
    } else {
      lines.push(line)
      line = word
      if (lines.length === maxLines) break
    }
  }
  if (lines.length < maxLines && line) lines.push(line)
  if (lines.length === maxLines) {
    const used = lines.join(' ').split(/\s+/).length
    if (used < words.length) {
      let last = lines[maxLines - 1]
      while (last && ctx.measureText(last + '...').width > maxWidth) {
        const trimmed = last.replace(/\s*\S+$/, '')
        if (trimmed === last) break
        last = trimmed
      }
      lines[maxLines - 1] = last + '...'
    }
  }
  return lines
}

function drawComposition(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  comp: VisualComposition,
  logo: HTMLImageElement | null,
) {
  const pad = Math.round(Math.min(W, H) * 0.055)
  if (comp.frame) {
    const inset = Math.round(Math.min(W, H) * 0.03)
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,.86)'
    ctx.lineWidth = Math.max(2, Math.round(Math.min(W, H) * 0.012))
    roundRect(ctx, inset, inset, W - inset * 2, H - inset * 2, Math.round(W * 0.025))
    ctx.stroke()
    ctx.restore()
  }
  const headline = String(comp.headline || '').trim()
  const areaLabel = String(comp.areaLabel || '').trim()
  const textWidth = W - pad * 2
  if (headline) {
    const start = Math.max(18, Math.round(W * 0.07))
    const size = fitFontSize(ctx, headline, textWidth, start, 16)
    ctx.font = '800 ' + size + 'px system-ui, -apple-system, Segoe UI, sans-serif'
    const lines = wrapLines(ctx, headline, textWidth, 3)
    const lineHeight = Math.round(size * 1.18)
    const blockH = lineHeight * lines.length
    const bottom = H - pad
    if (comp.shape) {
      const panelH = blockH + pad
      ctx.save()
      ctx.fillStyle = 'rgba(9, 24, 42, .72)'
      roundRect(
        ctx,
        pad * 0.65,
        bottom - blockH - pad * 0.55,
        W - pad * 1.3,
        panelH,
        Math.round(W * 0.028),
      )
      ctx.fill()
      ctx.restore()
    } else {
      const gradient = ctx.createLinearGradient(0, bottom - blockH - pad * 1.8, 0, H)
      gradient.addColorStop(0, 'rgba(7, 18, 32, 0)')
      gradient.addColorStop(0.55, 'rgba(7, 18, 32, .62)')
      gradient.addColorStop(1, 'rgba(7, 18, 32, .86)')
      ctx.save()
      ctx.fillStyle = gradient
      ctx.fillRect(0, bottom - blockH - pad * 1.8, W, blockH + pad * 1.8)
      ctx.restore()
    }
    ctx.save()
    ctx.fillStyle = '#fff'
    ctx.textBaseline = 'alphabetic'
    ctx.shadowColor = 'rgba(0,0,0,.35)'
    ctx.shadowBlur = Math.max(2, Math.round(W * 0.008))
    lines.forEach((line, index) => {
      ctx.fillText(line, pad, bottom - blockH + lineHeight * (index + 1) - Math.round(size * 0.22))
    })
    ctx.restore()
  }
  if (areaLabel) {
    const fontSize = Math.max(14, Math.round(W * 0.033))
    ctx.font = '800 ' + fontSize + 'px system-ui, -apple-system, Segoe UI, sans-serif'
    const label = areaLabel.length > 44 ? areaLabel.slice(0, 41) + '...' : areaLabel
    const metrics = ctx.measureText(label)
    const tagW = metrics.width + fontSize * 1.3
    const tagH = fontSize * 1.95
    ctx.save()
    ctx.fillStyle = 'rgba(9, 24, 42, .78)'
    roundRect(ctx, pad, pad, tagW, tagH, tagH / 2)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, pad + fontSize * 0.65, pad + tagH / 2 + 1)
    ctx.restore()
  }
  if (logo) {
    const maxW = W * 0.2
    const maxH = H * 0.13
    const scale = Math.min(maxW / logo.naturalWidth, maxH / logo.naturalHeight, 1)
    const lw = Math.max(1, logo.naturalWidth * scale)
    const lh = Math.max(1, logo.naturalHeight * scale)
    const x = W - pad - lw
    const y = pad
    ctx.save()
    ctx.fillStyle = 'rgba(255,255,255,.9)'
    roundRect(
      ctx,
      x - pad * 0.28,
      y - pad * 0.28,
      lw + pad * 0.56,
      lh + pad * 0.56,
      Math.round(W * 0.018),
    )
    ctx.fill()
    ctx.drawImage(logo, x, y, lw, lh)
    ctx.restore()
  }
}

export async function drawVisual(
  canvas: HTMLCanvasElement,
  asset: Pick<PhotoAsset, 'dataUrl'>,
  visual: Pick<VisualPlan, 'aspect' | 'crop' | 'composition'>,
  width: number,
  height: number,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot prepare a canvas preview.')
  const img = await loadImage(asset.dataUrl)
  let logo: HTMLImageElement | null = null
  const comp = visual.composition
  if (comp && comp.logoDataUrl) {
    try {
      logo = await loadImage(comp.logoDataUrl)
    } catch (e) {
      logo = null
    }
  }
  const W = Math.max(1, Math.round(width))
  const H = Math.max(1, Math.round(height))
  canvas.width = W
  canvas.height = H
  ctx.clearRect(0, 0, W, H)
  const rect = computeCropRect(img.naturalWidth, img.naturalHeight, visual.aspect, visual.crop)
  ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, W, H)
  if (comp) drawComposition(ctx, W, H, comp, logo)
}

export async function renderVisualPreview(
  canvas: HTMLCanvasElement,
  asset: Pick<PhotoAsset, 'dataUrl'>,
  visual: Pick<VisualPlan, 'aspect' | 'crop' | 'composition'>,
  maxWidth = 420,
) {
  const meta = aspectMeta(visual.aspect)
  const width = Math.min(maxWidth, meta.width)
  const height = Math.max(1, Math.round(width * (meta.height / meta.width)))
  await drawVisual(canvas, asset, visual, width, height)
  return { width, height }
}

export async function exportVisualImage(
  asset: PhotoAsset,
  visual: VisualPlan,
  post: { id: string; title: string },
): Promise<ExportVisualResult> {
  const meta = aspectMeta(visual.aspect)
  const canvas = document.createElement('canvas')
  try {
    await drawVisual(canvas, asset, visual, meta.width, meta.height)
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'The crop could not be prepared.',
    }
  }
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob(
        (result) => resolve(result),
        visual.format,
        visual.format === 'image/jpeg' ? 0.9 : undefined,
      )
    } catch (e) {
      resolve(null)
    }
  })
  if (!blob) return { ok: false, error: 'The browser could not encode this image.' }
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const info = await inspectExportBlob(blob)
    if (info.mime !== visual.format)
      return { ok: false, error: 'The exported file format did not match the chosen format.' }
    if (info.width !== meta.width || info.height !== meta.height)
      return {
        ok: false,
        error:
          'The exported file was ' +
          info.width +
          ' by ' +
          info.height +
          ' instead of ' +
          meta.width +
          ' by ' +
          meta.height +
          '.',
      }
    return {
      ok: true,
      blob,
      bytes,
      info,
      fileName: exportFileName(post, meta.width, meta.height, visual.format),
    }
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'The exported image could not be checked.',
    }
  }
}
