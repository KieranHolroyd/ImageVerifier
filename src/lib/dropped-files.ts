import { isImageFile } from "@/lib/batch-input"

/** Whether a drag carries files (as opposed to text or links). */
export const dragHasFiles = (dt: DataTransfer | null) =>
  !!dt && [...dt.types].includes("Files")

function readEntries(reader: FileSystemDirectoryReader) {
  return new Promise<FileSystemEntry[]>((resolve, reject) =>
    reader.readEntries(resolve, reject)
  )
}

async function walk(entry: FileSystemEntry, out: File[]): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject)
    )
    out.push(file)
  } else if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    // readEntries returns at most ~100 entries per call.
    for (;;) {
      const batch = await readEntries(reader)
      if (batch.length === 0) break
      for (const child of batch) await walk(child, out)
    }
  }
}

/**
 * Image files from a drop, descending into dropped folders. Entries must be
 * grabbed synchronously, before the drop event handler yields.
 */
export async function droppedImages(dt: DataTransfer): Promise<File[]> {
  const entries = [...dt.items]
    .filter((item) => item.kind === "file")
    .map((item) => item.webkitGetAsEntry?.() ?? null)
  if (entries.length === 0 || entries.some((e) => e === null))
    return [...dt.files].filter(isImageFile)
  const files: File[] = []
  for (const entry of entries) await walk(entry!, files)
  return files.filter(isImageFile).sort((a, b) => a.name.localeCompare(b.name))
}
