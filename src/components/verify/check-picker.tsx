import { useNavigate } from "@tanstack/react-router"
import {
  CheckIcon,
  ChevronDownIcon,
  ListChecksIcon,
  PlusIcon,
} from "lucide-react"
import { useState } from "react"

import { ModelStatusDot } from "@/components/models/model-status"
import { CATEGORY_META, CATEGORY_ORDER } from "@/components/verify/verdict"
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
import { categoryOf } from "@/lib/verdict"

interface CheckPickerProps {
  value: string[]
  onChange: (ids: string[]) => void
}

/** Pick which detectors (verification models) run on every image. */
export function CheckPicker({ value, onChange }: CheckPickerProps) {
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
          aria-label="Select detectors"
        >
          <ListChecksIcon className="text-muted-foreground" />
          <span className="truncate">
            {selected.length === 0
              ? "Select detectors"
              : selected.length === 1
                ? selected[0].name
                : `${selected.length} detectors`}
          </span>
          {selected.length > 1 && (
            <span className="hidden truncate text-sm font-normal text-muted-foreground sm:inline">
              {selected.map((m) => m.name).join(" · ")}
            </span>
          )}
          <ChevronDownIcon className="shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(28rem,calc(100vw-2rem))] p-0"
      >
        <Command>
          <CommandInput placeholder="Search detectors…" />
          <CommandList>
            <CommandEmpty>No models found.</CommandEmpty>
            {CATEGORY_ORDER.map((category) => {
              const items = models.filter((m) => categoryOf(m) === category)
              if (items.length === 0) return null
              const meta = CATEGORY_META[category]
              const Icon = meta.icon
              return (
                <CommandGroup key={category} heading={meta.label}>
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
                            {model.failLabels?.length
                              ? `fails on ${model.failLabels.join(", ")}`
                              : "failing labels: auto"}{" "}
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
                Add or import a verification model…
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** Compact summary of the selected detectors, grouped by category. */
export function CheckSummary({ ids }: { ids: string[] }) {
  const models = useModels().filter((m) => ids.includes(m.id))
  return (
    <div className="flex flex-wrap justify-center gap-1.5">
      {models.map((m) => {
        const Icon = CATEGORY_META[categoryOf(m)].icon
        return (
          <Badge key={m.id} variant="secondary" className="gap-1">
            <Icon />
            {m.name}
          </Badge>
        )
      })}
    </div>
  )
}
