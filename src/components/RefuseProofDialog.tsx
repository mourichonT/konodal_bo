import { useEffect, useState } from "react"
import { FileX } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { PROOF_REFUSAL_REASONS, refuseLotProof } from "@/lib/users"

// Refus du justificatif d'une demande de lot (fiche résident, superAdmin) :
// motif + précision, mail au résident avec un bouton vers l'app pour
// transmettre un nouveau justificatif (functions_python/lot_proof_refusal.py).
// La demande reste en attente.
export function RefuseProofDialog({
  open,
  onOpenChange,
  uid,
  lotId,
  lotLabel,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  uid: string
  lotId: string
  lotLabel: string
}) {
  const [reason, setReason] = useState("")
  const [comment, setComment] = useState("")
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!open) return
    setReason("")
    setComment("")
  }, [open])

  const missingComment = reason === "autre" && !comment.trim()
  const canSend = !!reason && !missingComment && !sending

  async function handleSend() {
    setSending(true)
    try {
      await refuseLotProof(uid, lotId, reason, comment.trim())
      toast.success("Justificatif refusé, mail envoyé au résident")
      onOpenChange(false)
    } catch (err) {
      toast.error("Refus impossible : " + (err as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <div className="flex max-h-[calc(100vh-3rem)] min-w-0 flex-col gap-4">
          <DialogHeader className="border-b border-[oklch(95%_0.003_100)] pb-4">
            <span className="text-[11.5px] font-bold tracking-wide text-destructive uppercase">Justificatif</span>
            <DialogTitle>Refuser le justificatif</DialogTitle>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden pr-4 pl-[5px]">
            <p className="text-sm text-muted-foreground">
              {lotLabel ? `${lotLabel} : ` : ""}la demande reste en attente. Le résident reçoit un mail avec le motif et
              un bouton pour transmettre un nouveau justificatif depuis l'application.
            </p>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-sm font-medium">Motif</legend>
              {PROOF_REFUSAL_REASONS.map((option) => (
                <label
                  key={option.code}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-[10px] border px-3 py-2 text-sm",
                    reason === option.code ? "border-red-300 bg-red-50" : "border-[oklch(93%_0.005_100)]"
                  )}
                >
                  <input
                    type="radio"
                    name={`refusal-reason-${lotId}`}
                    value={option.code}
                    checked={reason === option.code}
                    onChange={() => setReason(option.code)}
                  />
                  {option.label}
                </label>
              ))}
            </fieldset>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`refusal-comment-${lotId}`}>
                Précision pour le résident{reason === "autre" ? "" : " (facultatif)"}
              </Label>
              <textarea
                id={`refusal-comment-${lotId}`}
                rows={3}
                maxLength={1000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Ex : la facture est au nom d'une autre personne, merci d'envoyer un document à votre nom."
                className="w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              <p className="text-xs text-muted-foreground">Reprise telle quelle dans le mail et dans l'application.</p>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button
              variant="destructive"
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={!canSend}
              onClick={handleSend}
            >
              <FileX />
              Refuser et envoyer le mail
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}
