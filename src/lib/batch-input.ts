import type { MessageInput } from "@/lib/types"

export interface BatchItem {
  id: string
  /** Display path, relative to the picked folder. */
  name: string
  input: MessageInput
  /** Explicit label (from .jsonl); otherwise derived from the folder name. */
  label?: string
}

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|avif)$/i

export function imageItems(files: File[]): BatchItem[] {
  return files
    .filter((f) => f.type.startsWith("image/") || IMAGE_EXT.test(f.name))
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

/**
 * Text datasets: `.jsonl` with `{"text": "...", "label": "..."}` per line, or
 * any other text file with one sample per line.
 */
export function parseTextDataset(
  fileName: string,
  content: string
): BatchItem[] {
  const lines = content.split(/\r?\n/).filter((l) => l.trim())
  const jsonl = /\.jsonl$/i.test(fileName)
  return lines.flatMap((line, i): BatchItem[] => {
    if (jsonl) {
      try {
        const row = JSON.parse(line) as { text?: unknown; label?: unknown }
        if (typeof row.text !== "string") return []
        return [
          {
            id: String(i),
            name: `#${i + 1}`,
            input: { kind: "text", text: row.text },
            label: row.label === undefined ? undefined : String(row.label),
          },
        ]
      } catch {
        return []
      }
    }
    return [
      {
        id: String(i),
        name: `#${i + 1}`,
        input: { kind: "text", text: line.trim() },
      },
    ]
  })
}
