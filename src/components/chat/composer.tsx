import { ArrowUpIcon, ImagePlusIcon, XIcon } from "lucide-react"
import { useRef, useState, type DragEvent, type KeyboardEvent } from "react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { BlobImage } from "@/components/blob-image"
import { cn } from "@/lib/utils"
import type { MessageInput } from "@/lib/types"

interface ComposerProps {
  onSend: (inputs: MessageInput[]) => void
  disabled?: boolean
  placeholder?: string
}

function Thumb({ file, onRemove }: { file: File; onRemove: () => void }) {
  return (
    <div className="group/thumb relative size-16 shrink-0 overflow-hidden rounded-md border bg-muted">
      <BlobImage
        blob={file}
        alt={file.name}
        className="size-full object-cover"
      />
      <button
        type="button"
        onClick={onRemove}
        className="absolute top-0.5 right-0.5 rounded-full bg-background/80 p-0.5 opacity-0 transition-opacity group-hover/thumb:opacity-100 focus-visible:opacity-100"
        aria-label={`Remove ${file.name}`}
      >
        <XIcon className="size-3" />
      </button>
    </div>
  )
}

const isImage = (f: File) => f.type.startsWith("image/")

/**
 * Chat input. Text is sent as one text message; each attached image becomes
 * its own message so results stay one-input-per-row.
 */
export function Composer({ onSend, disabled, placeholder }: ComposerProps) {
  const [text, setText] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const addFiles = (list: Iterable<File>) => {
    const images = [...list].filter(isImage)
    if (images.length) setFiles((prev) => [...prev, ...images])
  }

  const canSend = !disabled && (text.trim().length > 0 || files.length > 0)

  const send = () => {
    if (!canSend) return
    const inputs: MessageInput[] = files.map((f) => ({
      kind: "image",
      blob: f,
      name: f.name,
    }))
    if (text.trim()) inputs.push({ kind: "text", text: text.trim() })
    onSend(inputs)
    setText("")
    setFiles([])
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    addFiles(e.dataTransfer.files)
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className="w-full"
    >
      <InputGroup
        className={cn(
          "rounded-2xl bg-background shadow-sm",
          dragging && "border-primary ring-3 ring-primary/30"
        )}
      >
        {files.length > 0 && (
          <InputGroupAddon
            align="block-start"
            className="gap-2 overflow-x-auto pt-3"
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
          </InputGroupAddon>
        )}
        <InputGroupTextarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={(e) => addFiles(e.clipboardData.files)}
          placeholder={
            placeholder ?? "Type text to classify, or drop / paste images…"
          }
          className="max-h-60 min-h-16 px-4 pt-3 text-base md:text-sm"
          aria-label="Message"
        />
        <InputGroupAddon align="block-end" className="px-3 pb-3">
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files)
              e.target.value = ""
            }}
          />
          <InputGroupButton
            variant="outline"
            size="icon-sm"
            className="rounded-full"
            onClick={() => fileInput.current?.click()}
            aria-label="Attach images"
          >
            <ImagePlusIcon />
          </InputGroupButton>
          <InputGroupText className="hidden text-xs sm:flex">
            <Kbd>Enter</Kbd> to send · <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> for a
            new line
          </InputGroupText>
          <InputGroupButton
            variant="default"
            size="icon-sm"
            className="ml-auto rounded-full"
            disabled={!canSend}
            onClick={send}
            aria-label="Send"
          >
            <ArrowUpIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </div>
  )
}
