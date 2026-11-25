import { Check } from "lucide-react"
import { cn } from "@/lib/utils"
import type { ProgressStep, StageTone } from "@/lib/sinistreProgress"

// Frise des six étapes du sinistre : déclaré, pris en charge, prestataire
// mandaté, intervention réalisée, facture reçue, payé.
export function SinistreStepper({ steps }: { steps: ProgressStep[] }) {
  return (
    <div className="overflow-x-auto rounded-[24px] border border-[oklch(93%_0.005_100)] bg-card px-5 py-4 shadow-[0_1px_2px_oklch(20%_0_0/0.03),0_14px_34px_-22px_oklch(20%_0_0/0.12)]">
      <ol className="grid min-w-[640px] grid-cols-6">
        {steps.map((step, i) => {
          const next = steps[i + 1]
          return (
            <li key={step.label} className="flex flex-col gap-2">
              <div className="flex items-center">
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full border-2",
                    step.state === "done" && "border-[oklch(45%_0.1_155)] bg-[oklch(45%_0.1_155)] text-white",
                    step.state === "current" && "border-[oklch(45%_0.1_155)] bg-white",
                    (step.state === "todo" || step.state === "skipped") && "border-[oklch(85%_0.005_100)] bg-white"
                  )}
                >
                  {step.state === "done" && <Check className="size-4" strokeWidth={3} />}
                </span>
                {next && (
                  <span
                    className={cn(
                      "mx-2 h-0.5 flex-1 rounded-full",
                      step.state === "done" && next.state === "done"
                        ? "bg-[oklch(45%_0.1_155)]"
                        : "bg-[oklch(90%_0.005_100)]"
                    )}
                  />
                )}
              </div>
              <div className="flex flex-col pr-3">
                <span
                  className={cn(
                    "text-sm font-semibold",
                    step.state === "todo" || step.state === "skipped" ? "text-muted-foreground" : "text-foreground"
                  )}
                >
                  {step.label}
                </span>
                <span className="text-xs text-muted-foreground">{step.detail || " "}</span>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

const TONES: Record<StageTone, string> = {
  slate: "bg-slate-100 text-slate-700",
  blue: "bg-sky-100 text-sky-800",
  amber: "bg-amber-100 text-amber-800",
  green: "bg-emerald-100 text-emerald-800",
}

const DOTS: Record<StageTone, string> = {
  slate: "bg-slate-500",
  blue: "bg-sky-600",
  amber: "bg-amber-600",
  green: "bg-emerald-600",
}

// Pastille d'état à côté du titre (« Nouveau », « En cours · devis à valider »…).
export function SinistreStageBadge({ label, tone }: { label: string; tone: StageTone }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", TONES[tone])}>
      <span className={cn("size-1.5 rounded-full", DOTS[tone])} />
      {label}
    </span>
  )
}
