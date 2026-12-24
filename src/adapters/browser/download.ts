export function download(content: string | Uint8Array, name: string, type: string) {
  const bytes = typeof content === 'string' ? content : new Uint8Array(content)
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.append(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}
export const localDate = () => {
  const now = new Date()
  return new Date(+now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
