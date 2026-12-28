// Fotos hochladen und Link-Vorschauen holen.
import type { Idea, ImageInfo, LinkPreview } from '@psst/contract'
import { api, fetchWithSession, unwrap, unwrapRaw } from './client.ts'

export async function uploadImage(groupId: string, photo: Blob, id: string): Promise<ImageInfo> {
  const params = new URLSearchParams({ groupId, id })
  const res = await fetchWithSession(`/api/images?${params}`, {
    method: 'POST',
    headers: { 'content-type': photo.type || 'image/jpeg' },
    body: photo,
  })
  return unwrapRaw<ImageInfo>(res)
}

export function fetchLinkPreview(groupId: string, url: string): Promise<LinkPreview> {
  return unwrap(api['link-previews'].$post({ json: { groupId, url } }))
}

/** Adresse des Bilds einer Idee; die Bild-ID sorgt für frisches Laden nach einem Wechsel. */
export const ideaImageUrl = (idea: Pick<Idea, 'id' | 'image'>) =>
  idea.image ? `/api/ideas/${idea.id}/image?v=${idea.image.id}` : null

export const imageUrl = (image: ImageInfo) => `/api/images/${image.id}`
