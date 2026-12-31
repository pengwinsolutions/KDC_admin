// Pictures picked in the panel or taken out of a spreadsheet, made small enough for a phone's medicine list.

const MAX_SIDE = 1000

/** Any image the browser can open → a JPEG of at most 1000 px a side. */
export async function toJpeg(source: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(source).catch(() => {
    throw new Error('This picture couldn’t be opened. Use a JPG, PNG or WebP image.')
  })
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')!
  // A see-through background would turn black in a JPEG.
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('This picture couldn’t be read.'))), 'image/jpeg', 0.85))
}

export const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('This picture couldn’t be read.'))
    r.readAsDataURL(blob)
  })

/** Not fetch(): the panel's security policy blocks fetching data: URLs. */
export const fromDataUrl = (url: string) => new Blob([Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0))], { type: 'image/jpeg' })
