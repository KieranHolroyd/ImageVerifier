import { ImageUpIcon, ScanSearchIcon, XIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { BlobImage } from "@/components/blob-image"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { isImageFile as isImage } from "@/lib/batch-input"
import { cn } from "@/lib/utils"
import type { MessageInput } from "@/lib/types"

interface DropzoneProps {
  onVerify: (inputs: MessageInput[]) => void
  disabled?: boolean
  /** Shown instead of the prompt when verifying is disabled. */
  disabledReason?: string
  variant?: "hero" | "compact"
}

function Thumb({ file, onRemove }: { file: File; onRemove: () => void }) {
  return (
    <div className="group/thumb relative aspect-square overflow-hidden rounded-lg border bg-muted">
      <BlobImage
        blob={file}
        alt={file.name}
        className="size-full object-cover"
      />
      <button
        type="button"
        onClick={onRemove}
        className="absolute top-1 right-1 rounded-full bg-background/90 p-1 opacity-0 shadow-sm transition-opacity group-hover/thumb:opacity-100 focus-visible:opacity-100"
        aria-label={`Remove ${file.name}`}
      >
        <XIcon className="size-3" />
      </button>
      <span className="absolute inset-x-0 bottom-0 truncate bg-background/80 px-1.5 py-0.5 text-[10px]">
        {file.name}
      </span>
    </div>
  )
}

/**
 * Paste (anywhere on the page) or browse for images, review the staged set,
 * then verify them all. Dropping is handled by the whole window (WindowDrop).
 */
export function Dropzone({
  onVerify,
  disabled,
  disabledReason,
  variant = "hero",
}: DropzoneProps) {
  const [files, setFiles] = useState<File[]>([])
  const input = useRef<HTMLInputElement>(null)

  const add = (list: Iterable<File>) => {
    const images = [...list].filter(isImage)
    if (images.length) setFiles((prev) => [...prev, ...images])
  }

  // Paste images from anywhere on the page, unless typing in a field.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest("input, textarea, [contenteditable=true]")) return
      const pasted = [...(e.clipboardData?.files ?? [])].filter(isImage)
      if (!pasted.length) return
      e.preventDefault()
      setFiles((prev) => [...prev, ...pasted])
    }
    window.addEventListener("paste", onPaste)
    return () => window.removeEventListener("paste", onPaste)
  }, [])

  const verify = () => {
    if (disabled || files.length === 0) return
    onVerify(files.map((f) => ({ kind: "image", blob: f, name: f.name })))
    setFiles([])
  }

  const hero = variant === "hero"

  return (
    <div
      className={cn(
        "w-full rounded-2xl border-2 border-dashed border-border bg-background transition-colors",
        files.length > 0 && "border-solid"
      )}
    >
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) add(e.target.files)
          e.target.value = ""
        }}
      />

      {files.length === 0 ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className={cn(
            "flex w-full items-center rounded-2xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            hero
              ? "flex-col justify-center gap-3 px-6 py-14 text-center"
              : "gap-3 px-4 py-3"
          )}
        >
          <span
            className={cn(
              "flex shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground",
              hero ? "size-14" : "size-9"
            )}
          >
            <ImageUpIcon className={hero ? "size-7" : "size-4"} />
          </span>
          <span className="flex flex-col gap-1">
            <span className={cn("font-medium", hero && "text-base")}>
              {hero ? "Drop images anywhere to verify" : "Verify more images"}
            </span>
            <span className="text-sm text-muted-foreground">
              Drop files or folders anywhere in the window, <Kbd>Ctrl</Kbd>+
              <Kbd>V</Kbd> to paste, or{" "}
              <span className="text-foreground underline underline-offset-4">
                browse files
              </span>
            </span>
          </span>
        </button>
      ) : (
        <div className="flex flex-col gap-3 p-3">
          <div
            className={cn(
              "grid gap-2",
              hero
                ? "grid-cols-3 sm:grid-cols-5 md:grid-cols-6"
                : "grid-cols-5 sm:grid-cols-8 md:grid-cols-10"
            )}
          >
            {files.map((f, i) => (
              <Thumb
                key={`${f.name}-${i}`}
                file={f}
                onRemove={() =>
                  setFiles((prev) => prev.filter((_, j) => j !== i))
                }
              />
            ))}
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="flex aspect-square items-center justify-center rounded-lg border border-dashed text-muted-foreground hover:bg-muted"
              aria-label="Add more images"
            >
              <ImageUpIcon className="size-5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">
              {disabled && disabledReason
                ? disabledReason
                : `${files.length} image${files.length === 1 ? "" : "s"} ready`}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={() => setFiles([])}
            >
              Clear
            </Button>
            <Button size="sm" disabled={disabled} onClick={verify}>
              <ScanSearchIcon />
              Verify {files.length > 1 ? `${files.length} images` : "image"}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
