import { useNavigate } from "@tanstack/react-router"
import {
  CheckIcon,
  ChevronDownIcon,
  ImageIcon,
  PlusIcon,
  TypeIcon,
} from "lucide-react"
import { useState } from "react"

import { ModelStatusDot } from "@/components/models/model-status"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useModels } from "@/hooks/use-data"
import { cn } from "@/lib/utils"
import type { ModelTask } from "@/lib/types"

const TASK_GROUPS: {
  task: ModelTask
  label: string
  icon: typeof ImageIcon
}[] = [
  { task: "image-classification", label: "Image classifiers", icon: ImageIcon },
  { task: "text-classification", label: "Text classifiers", icon: TypeIcon },
]

interface ModelPickerProps {
  value: string[]
  onChange: (ids: string[]) => void
}

/** OpenWebUI-style model selector: pick one or more models to compare side by side. */
export function ModelPicker({ value, onChange }: ModelPickerProps) {
  const models = useModels()
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const selected = models.filter((m) => value.includes(m.id))

  const toggle = (id: string) =>
    onChange(
      value.includes(id) ? value.filter((v) => v !== id) : [...value, id]
    )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="lg"
          className="max-w-full justify-start gap-2 px-2 text-base font-medium"
          aria-label="Select models"
        >
          <span className="truncate">
            {selected.length === 0
              ? "Select a model"
              : selected.length === 1
                ? selected[0].name
                : `${selected[0].name} +${selected.length - 1}`}
          </span>
          {selected.length > 1 && (
            <Badge variant="secondary" className="shrink-0">
              Compare {selected.length}
            </Badge>
          )}
          <ChevronDownIcon className="shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(26rem,calc(100vw-2rem))] p-0"
      >
        <Command>
          <CommandInput placeholder="Search models…" />
          <CommandList>
            <CommandEmpty>No models found.</CommandEmpty>
            {TASK_GROUPS.map(({ task, label, icon: Icon }) => {
              const items = models.filter((m) => m.task === task)
              if (items.length === 0) return null
              return (
                <CommandGroup key={task} heading={label}>
                  {items.map((model) => {
                    const active = value.includes(model.id)
                    return (
                      <CommandItem
                        key={model.id}
                        value={`${model.name} ${model.id}`}
                        onSelect={() => toggle(model.id)}
                        data-checked={active}
                      >
                        <Icon className="text-muted-foreground" />
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate">{model.name}</span>
                          <span className="truncate text-xs text-muted-foreground">
                            {model.source.kind === "hub"
                              ? model.source.repo
                              : `Local · ${model.source.folderName}`}{" "}
                            · {model.dtype} · {model.device}
                          </span>
                        </div>
                        <ModelStatusDot model={model} />
                        <CheckIcon
                          className={cn(
                            "size-4",
                            active ? "opacity-100" : "opacity-0"
                          )}
                        />
                      </CommandItem>
                    )
                  })}
                </CommandGroup>
              )
            })}
            <CommandSeparator />
            <CommandGroup>
              <CommandItem
                onSelect={() => {
                  setOpen(false)
                  void navigate({ to: "/models" })
                }}
              >
                <PlusIcon />
                Add or import a model…
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
