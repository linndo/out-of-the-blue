// Fotos verkleinert schon der Browser auf höchstens 1600 Pixel (Spezifikation 6).
// Das spart Datenvolumen; die neue JPEG-Datei enthält außerdem keine
// Metadaten mehr. Das Backend kodiert trotzdem noch einmal neu.
import { IMAGE_LIMITS } from '@psst/contract'

export class PhotoUnreadable extends Error {}

export async function resizePhoto(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new PhotoUnreadable()
  }
  const scale = Math.min(1, IMAGE_LIMITS.maxEdge / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new PhotoUnreadable()
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85),
  )
  if (!blob) throw new PhotoUnreadable()
  return blob
}
