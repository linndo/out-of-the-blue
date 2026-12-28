// Fotos und Vorschaubilder neu kodieren. sharp übernimmt ohne ausdrückliche
// Anweisung keine Metadaten: EXIF (auch der Aufnahmeort), XMP, IPTC und
// Kommentare fallen weg. Die Ausrichtung aus EXIF wird vorher angewendet.
import { IMAGE_LIMITS } from '@psst/contract'
import sharp from 'sharp'
import { unprocessable } from './problem.ts'

export type ProcessedImage = { data: Buffer; width: number; height: number }

/** Mehr Pixel lehnt das Backend ab (Schutz vor „Dekompressionsbomben“). */
const MAX_INPUT_PIXELS = 60_000_000

export async function processImage(input: Uint8Array): Promise<ProcessedImage> {
  try {
    const { data, info } = await sharp(input, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: 'error',
      animated: false,
    })
      .rotate()
      .resize({
        width: IMAGE_LIMITS.maxEdge,
        height: IMAGE_LIMITS.maxEdge,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true })
    return { data, width: info.width, height: info.height }
  } catch {
    throw unprocessable('image_unreadable')
  }
}
