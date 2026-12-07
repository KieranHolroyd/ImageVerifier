import type { MessageInput } from "@/lib/types"

export interface BatchItem {
  id: string
  /** Display path, relative to the picked folder. */
  name: string
  input: MessageInput
}

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|avif)$/i

export const isImageFile = (f: File) =>
  f.type.startsWith("image/") || IMAGE_EXT.test(f.name)

export function imageItems(files: File[]): BatchItem[] {
  return files
    .filter(isImageFile)
    .map((f, i): BatchItem => {
      const name = f.webkitRelativePath || f.name
      return {
        id: `${i}:${name}`,
        name,
        input: { kind: "image", blob: f, name },
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}
