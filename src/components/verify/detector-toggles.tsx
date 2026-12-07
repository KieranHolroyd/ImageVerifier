import { Link } from "@tanstack/react-router"
import { SettingsIcon } from "lucide-react"

import { ModelStatusDot } from "@/components/models/model-status"
import { CATEGORY_META, CATEGORY_ORDER } from "@/components/verify/verdict"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { useModels } from "@/hooks/use-data"
import { cn } from "@/lib/utils"
import { toggleDetector } from "@/lib/detectors"
import { categoryOf } from "@/lib/verdict"

/**
 * Every installed detector, grouped by category, with a switch to enable or
 * disable it for new images.
 */
export function DetectorToggles({
  value,
  onChange,
  className,
}: {
  value: string[]
  onChange: (ids: string[]) => void
  className?: string
}) {
  const models = useModels()
  const enabled = models.filter((m) => value.includes(m.id)).length

  return (
    <section className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">
          Detectors{" "}
          <span className="font-normal text-muted-foreground">
            {enabled} of {models.length} enabled
          </span>
        </h2>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/models">
            <SettingsIcon />
            Manage
          </Link>
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {CATEGORY_ORDER.map((category) => {
          const items = models.filter((m) => categoryOf(m) === category)
          if (items.length === 0) return null
          const meta = CATEGORY_META[category]
          const Icon = meta.icon
          return (
            <div
              key={category}
              className="flex flex-col gap-3 rounded-xl border bg-card p-4"
            >
              <div className="flex gap-3">
                <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium">{meta.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {meta.description}
                  </span>
                </div>
              </div>
              <ul className="flex flex-col gap-2.5">
                {items.map((m) => {
                  const on = value.includes(m.id)
                  const id = `detector-${m.id}`
                  return (
                    <li key={m.id} className="flex items-center gap-3">
                      <label
                        htmlFor={id}
                        className={cn(
                          "flex min-w-0 flex-1 cursor-pointer flex-col",
                          !on && "text-muted-foreground"
                        )}
                      >
                        <span className="flex items-center gap-1.5 text-sm">
                          <span className="truncate">{m.name}</span>
                          <ModelStatusDot model={m} />
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {m.failLabels?.length
                            ? `fails on ${m.failLabels.join(", ")}`
                            : "failing labels: auto"}{" "}
                          · {m.dtype} · {m.device === "webgpu" ? "GPU" : "CPU"}
                        </span>
                      </label>
                      <Switch
                        id={id}
                        checked={on}
                        onCheckedChange={(v) =>
                          onChange(toggleDetector(value, m.id, v, models))
                        }
                        aria-label={`Enable ${m.name}`}
                      />
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </div>
    </section>
  )
}
