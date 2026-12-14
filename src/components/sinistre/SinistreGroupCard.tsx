import { useEffect, useRef, useState, type FormEvent } from "react"
import { toast } from "sonner"
import {
  Check,
  CheckCheck,
  Copy,
  FileText,
  Film,
  Lock,
  Mic,
  Paperclip,
  Pencil,
  Reply,
  Send,
  SmilePlus,
  Trash2,
  Users,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useAuth } from "@/lib/auth-context"
import { cn, PRIMARY_CTA_CLASS } from "@/lib/utils"
import {
  closedNotice,
  deletedByCompany,
  deleteForEveryone,
  deleteForMe,
  EDIT_WINDOW_MS,
  editSinistreGroupMessage,
  markSinistreGroupRead,
  MEDIA_ACCEPT,
  previewOf,
  QUICK_REACTIONS,
  sendSinistreGroupMedia,
  sendSinistreGroupMessage,
  setPresence,
  setTyping,
  subscribeToSinistreGroup,
  subscribeToSinistreGroupMessages,
  toggleReaction,
  type ReplyPreview,
  type SinistreGroup,
  type SinistreGroupMessage,
} from "@/lib/sinistreGroup"
import { declarantName, useSinistreDeclarants } from "@/hooks/useSinistreDeclarants"
import type { ProMission } from "@/lib/proAccounts"
import { TEXTAREA_CLASS } from "@/components/sinistre/SinistreDialogs"

const stamp = (d: Date) =>
  `${d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`

const TOOL = "flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"

// « Échanges sur la mission » : la seule discussion d'une mission Konodal
// Pro, groupe de l'app résident créé par le serveur à l'acceptation
// (mission.groupId) avec les agents syndic de la gérance, le CS désigné, le
// bureau de l'entreprise et le technicien assigné : tout le monde lit tout.
// Seuls ses membres la lisent (un superAdmin voit seulement qu'elle
// existe). Mêmes actions que le chat de groupe de l'app Konodal et que
// Konodal Pro : réagir, répondre, copier, modifier (15 min), supprimer pour
// soi ou pour tout le monde, photos, vidéos et PDF, coches de lecture,
// « écrit… » et présence. Les non-lus sont remis à zéro à l'ouverture ; leur
// mise en avant disparaît dès que la carte a été vue, ou à la réponse.
// Discussion close par le serveur (closed, demande de l'utilisateur du
// 2026-12-14 : « Fermer la discussion d'un sinistre terminé pour tout le
// monde ») : un bandeau à la place de la saisie ; copier et supprimer ses
// messages restent possibles (firestore.rules).
export function SinistreGroupCard({
  residenceId,
  mission,
  csMemberIds,
}: {
  residenceId: string
  mission: ProMission
  csMemberIds: string[]
}) {
  const { user } = useAuth()
  const uid = user?.uid ?? ""
  const [group, setGroup] = useState<SinistreGroup | null>(null)
  const [messages, setMessages] = useState<SinistreGroupMessage[]>([])
  const [denied, setDenied] = useState(false)
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const [replyTo, setReplyTo] = useState<ReplyPreview | null>(null)
  const [editing, setEditing] = useState<SinistreGroupMessage | null>(null)
  const [deleting, setDeleting] = useState<SinistreGroupMessage | null>(null)
  const [zoom, setZoom] = useState<string | null>(null)
  const [opened] = useState(() => ({ at: Date.now() }))
  const [unreadAtOpen, setUnreadAtOpen] = useState<number | null>(null)
  // Carte vue (à l'écran 1,5 s) ou réponse envoyée : plus de mise en avant.
  const [seen, setSeen] = useState(false)
  const sectionRef = useRef<HTMLElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const typingRef = useRef<{ on: boolean; timer?: ReturnType<typeof setTimeout> }>({ on: false })
  const names = useSinistreDeclarants(residenceId, group?.members ?? [])
  const groupId = mission.groupId
  const member = !!group && !!uid && group.members.includes(uid)
  const closed = !!group?.closed

  useEffect(() => {
    const onError = () => setDenied(true)
    const unsubscribers = [
      subscribeToSinistreGroup(residenceId, groupId, setGroup, onError),
      subscribeToSinistreGroupMessages(residenceId, groupId, setMessages, onError),
    ]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [residenceId, groupId])

  // Non-lus d'origine gardés pour la mise en avant.
  const myUnread = group?.msgNum[uid] ?? 0
  useEffect(() => {
    if (member) setUnreadAtOpen((current) => current ?? myUnread)
  }, [member, myUnread])

  // Lu : à l'ouverture et à chaque message reçu pendant que la fiche est
  // ouverte (compteur à zéro, readBy daté).
  const needsRead =
    member && (myUnread > 0 || messages.some((m) => m.userIdFrom !== uid && m.readBy[uid] === null))
  useEffect(() => {
    if (needsRead) void markSinistreGroupRead(residenceId, groupId, uid).catch(() => undefined)
  }, [needsRead, residenceId, groupId, uid, messages.length])

  // Présence (pas de notification pendant que la fiche est ouverte), puis
  // fin de présence et de saisie en quittant.
  useEffect(() => {
    if (!member) return
    const typing = typingRef.current
    const ping = () => void setPresence(residenceId, groupId, uid, true).catch(() => undefined)
    ping()
    const interval = setInterval(ping, 20000)
    return () => {
      clearInterval(interval)
      clearTimeout(typing.timer)
      void setPresence(residenceId, groupId, uid, false).catch(() => undefined)
      if (typing.on) void setTyping(residenceId, groupId, uid, false).catch(() => undefined)
    }
  }, [member, residenceId, groupId, uid])

  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages.length])

  useEffect(() => {
    const section = sectionRef.current
    if (!section || seen) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const observer = new IntersectionObserver(
      ([entry]) => {
        clearTimeout(timer)
        if (entry?.isIntersecting) timer = setTimeout(() => setSeen(true), 1500)
      },
      { threshold: 0.4 }
    )
    observer.observe(section)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [seen])

  const visible = messages.filter((m) => !m.deletedFor.includes(uid))
  const others = visible.filter((m) => m.userIdFrom !== uid)
  const freshIds = seen
    ? new Set<string>()
    : new Set([
        ...others.slice(Math.max(others.length - (unreadAtOpen ?? 0), 0)).map((m) => m.id),
        ...others.filter((m) => (m.timestamp?.getTime() ?? 0) > opened.at).map((m) => m.id),
      ])

  // Technicien assigné, CS désigné, syndic (compte agence ou agent), sinon
  // le bureau de l'entreprise.
  const role = (memberUid: string) => {
    if (memberUid === mission.assigneeUid) return "Technicien"
    if (csMemberIds.includes(memberUid)) return "CS"
    const accountType = names[memberUid]?.user?.accountType
    return accountType === "agent" || accountType === "agence" || memberUid === uid ? "Syndic" : "Entreprise"
  }
  const nameOf = (memberUid: string) => declarantName(names[memberUid]) || role(memberUid)
  const typingNames = Object.entries(group?.typingBy ?? {})
    .filter(([memberUid, on]) => on && memberUid !== uid)
    .map(([memberUid]) => nameOf(memberUid))

  function onType(value: string) {
    setText(value)
    if (!member || editing) return
    const typing = typingRef.current
    if (!typing.on) {
      typing.on = true
      void setTyping(residenceId, groupId, uid, true).catch(() => undefined)
    }
    clearTimeout(typing.timer)
    typing.timer = setTimeout(() => {
      typing.on = false
      void setTyping(residenceId, groupId, uid, false).catch(() => undefined)
    }, 3000)
  }

  function stopTyping() {
    const typing = typingRef.current
    clearTimeout(typing.timer)
    if (typing.on) {
      typing.on = false
      void setTyping(residenceId, groupId, uid, false).catch(() => undefined)
    }
  }

  async function handleSend(e: FormEvent) {
    e.preventDefault()
    if (!group || !uid || !text.trim()) return
    setSending(true)
    setSeen(true)
    stopTyping()
    try {
      if (editing) {
        await editSinistreGroupMessage(residenceId, groupId, editing.id, text)
        setEditing(null)
      } else {
        await sendSinistreGroupMessage(residenceId, group, uid, text, replyTo)
        setReplyTo(null)
      }
      setText("")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  async function handleFile(file: File | undefined) {
    if (!file || !group || !uid) return
    setSending(true)
    setSeen(true)
    try {
      await sendSinistreGroupMedia(residenceId, group, uid, file, replyTo)
      setReplyTo(null)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSending(false)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  function startReply(msg: SinistreGroupMessage) {
    setEditing(null)
    setReplyTo({
      messageId: msg.id,
      senderId: msg.userIdFrom,
      senderName: nameOf(msg.userIdFrom),
      preview: previewOf(msg),
      type: msg.type,
    })
  }

  function startEdit(msg: SinistreGroupMessage) {
    setReplyTo(null)
    setEditing(msg)
    setText(msg.message)
  }

  async function confirmDelete(everyone: boolean) {
    if (!deleting) return
    try {
      if (everyone) await deleteForEveryone(residenceId, groupId, deleting.id)
      else await deleteForMe(residenceId, groupId, deleting.id, uid)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setDeleting(null)
    }
  }

  return (
    <section
      ref={sectionRef}
      className={cn(
        "overflow-hidden rounded-[24px] border bg-card shadow-[0_1px_2px_oklch(20%_0_0/0.03),0_14px_34px_-22px_oklch(20%_0_0/0.12)]",
        freshIds.size ? "border-amber-300" : "border-[oklch(93%_0.005_100)]"
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="flex items-center gap-2 p-0 text-base font-bold">
            <Users className="size-4 text-muted-foreground" />
            Échanges sur la mission
          </h2>
          <span className="text-xs text-muted-foreground">
            {group && !denied
              ? group.members.map((m) => `${nameOf(m)} (${role(m)})`).join(" · ")
              : "Syndic, CS désigné, entreprise et technicien"}
          </span>
        </div>
        {freshIds.size > 0 && (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            {freshIds.size} nouveau{freshIds.size > 1 ? "x" : ""} message{freshIds.size > 1 ? "s" : ""}
          </span>
        )}
      </header>

      {denied ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">
          Seuls les membres de la discussion la lisent : les agents syndic de la résidence, les membres du CS désignés,
          le bureau de l'entreprise et le technicien assigné.
        </p>
      ) : (
        <>
          <div ref={listRef} className="flex max-h-[460px] flex-col gap-4 overflow-y-auto px-5 py-4">
            {visible.length === 0 && <p className="text-sm text-muted-foreground">Aucun message.</p>}
            {visible.map((msg) => (
              <Bubble
                key={msg.id}
                msg={msg}
                mine={msg.userIdFrom === uid}
                uid={uid}
                fresh={freshIds.has(msg.id)}
                author={nameOf(msg.userIdFrom)}
                authorRole={role(msg.userIdFrom)}
                canAct={member}
                closed={closed}
                onReact={(emoji) =>
                  void toggleReaction(residenceId, groupId, msg, uid, emoji).catch((err: Error) => toast.error(err.message))
                }
                onReply={() => startReply(msg)}
                onEdit={() => startEdit(msg)}
                onDelete={() => setDeleting(msg)}
                onZoom={setZoom}
              />
            ))}
          </div>
          {typingNames.length > 0 && (
            <p className="px-5 pb-2 text-xs text-muted-foreground italic">
              {typingNames.join(", ")} {typingNames.length > 1 ? "écrivent" : "écrit"}
              <span className="ml-0.5 inline-block animate-pulse">…</span>
            </p>
          )}
          {member && closed && group && (
            <p className="flex items-center gap-2 border-t px-5 py-4 text-sm font-medium text-muted-foreground">
              <Lock className="size-4 shrink-0" />
              {closedNotice(group)}
            </p>
          )}
          {member && !closed && (
            <form onSubmit={handleSend} className="flex flex-col gap-2 border-t px-5 py-4">
              {(replyTo || editing) && (
                <div className="flex items-start justify-between gap-3 rounded-lg border-l-4 border-[oklch(45%_0.1_155)] bg-muted/60 px-3 py-2 text-xs">
                  <div className="flex min-w-0 flex-col">
                    <span className="font-semibold">
                      {editing
                        ? "Modification du message"
                        : `Réponse à ${replyTo!.senderId === uid ? "vous" : replyTo!.senderName}`}
                    </span>
                    <span className="truncate text-muted-foreground">{editing ? editing.message : replyTo!.preview}</span>
                  </div>
                  <button
                    type="button"
                    className={TOOL}
                    title="Annuler"
                    onClick={() => {
                      if (editing) setText("")
                      setEditing(null)
                      setReplyTo(null)
                    }}
                  >
                    <X className="size-4" />
                  </button>
                </div>
              )}
              <div className="flex items-end gap-2">
                {!editing && (
                  <>
                    <input
                      ref={fileRef}
                      type="file"
                      accept={MEDIA_ACCEPT}
                      className="hidden"
                      onChange={(e) => void handleFile(e.target.files?.[0])}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={sending}
                      title="Joindre une photo, une vidéo ou un PDF"
                      onClick={() => fileRef.current?.click()}
                    >
                      <Paperclip />
                    </Button>
                  </>
                )}
                <textarea
                  rows={2}
                  value={text}
                  onChange={(e) => onType(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault()
                      e.currentTarget.form?.requestSubmit()
                    }
                  }}
                  placeholder={`Écrire à ${mission.contactName || "l'entreprise"} et au CS…`}
                  className={cn(TEXTAREA_CLASS, "min-h-14 flex-1 rounded-xl px-3 py-2")}
                />
                <Button type="submit" disabled={sending || !text.trim()} className={PRIMARY_CTA_CLASS}>
                  {editing ? <Check /> : <Send />}
                  {editing ? "Enregistrer" : "Envoyer"}
                </Button>
              </div>
            </form>
          )}
        </>
      )}

      <Dialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="pb-2">
            <DialogTitle>Supprimer ce message ?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            « Pour moi » le masque seulement chez vous ; « Pour tout le monde » le remplace par « Message supprimé » chez
            tous les membres.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Annuler
            </Button>
            <Button variant="outline" onClick={() => void confirmDelete(false)}>
              Pour moi
            </Button>
            <Button variant="destructive" onClick={() => void confirmDelete(true)}>
              Pour tout le monde
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!zoom} onOpenChange={(open) => !open && setZoom(null)}>
        <DialogContent className="max-h-[92vh] overflow-hidden bg-black p-0 sm:max-w-5xl">
          <DialogTitle className="sr-only">Photo</DialogTitle>
          {zoom && <img src={zoom} alt="" className="max-h-[88vh] w-full object-contain" />}
        </DialogContent>
      </Dialog>
    </section>
  )
}

const MEDIA_ICONS = { video: Film, pdf: FileText, audio: Mic }

function Bubble({
  msg,
  mine,
  uid,
  fresh,
  author,
  authorRole,
  canAct,
  closed,
  onReact,
  onReply,
  onEdit,
  onDelete,
  onZoom,
}: {
  msg: SinistreGroupMessage
  mine: boolean
  uid: string
  fresh: boolean
  author: string
  authorRole: string
  canAct: boolean
  // Discussion close : ni réaction, ni réponse, ni modification.
  closed: boolean
  onReact: (emoji: string) => void
  onReply: () => void
  onEdit: () => void
  onDelete: () => void
  onZoom: (url: string) => void
}) {
  const deleted = msg.deletedForEveryone
  const editable =
    mine &&
    !closed &&
    msg.type === "text" &&
    !deleted &&
    !!msg.timestamp &&
    Date.now() - msg.timestamp.getTime() < EDIT_WINDOW_MS
  const readers = Object.values(msg.readBy)
  const readByAll = readers.length > 0 && readers.every(Boolean)
  const reactions = Object.values(msg.reactions)
  const distinct = [...new Set(reactions)]

  async function copy() {
    try {
      await navigator.clipboard.writeText(msg.message)
      toast.success("Message copié")
    } catch {
      toast.error("Copie impossible depuis ce navigateur")
    }
  }

  const MediaIcon = msg.type !== "text" && msg.type !== "image" ? MEDIA_ICONS[msg.type] : null

  return (
    <div className={cn("group/bubble flex flex-col gap-1", mine ? "items-end" : "items-start")}>
      <span className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">{mine ? "Vous" : author}</span>
        {!mine && <span>{authorRole}</span>}
        {msg.timestamp && <span>· {stamp(msg.timestamp)}</span>}
        {msg.editedAt && !deleted && <span className="italic">modifié</span>}
        {mine && !deleted && (readByAll ? <CheckCheck className="size-3.5 text-emerald-600" /> : <Check className="size-3.5" />)}
        {fresh && (
          <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">Nouveau</span>
        )}
      </span>
      <div className={cn("flex max-w-[85%] items-center gap-1", mine ? "flex-row-reverse" : "flex-row")}>
        <div
          className={cn(
            "relative rounded-2xl px-3.5 py-2 text-sm whitespace-pre-line",
            deleted
              ? "bg-muted text-muted-foreground italic"
              : mine
                ? "rounded-br-md bg-emerald-50 text-emerald-950"
                : "rounded-bl-md bg-muted",
            fresh && "ring-2 ring-amber-300",
            distinct.length > 0 && !deleted && "mb-3"
          )}
        >
          {deleted ? (
            // Retiré par l'administrateur de l'entreprise (message de son
            // technicien, 2026-12-14).
            deletedByCompany(msg) ? (
              "🚫 Message supprimé par l'entreprise"
            ) : (
              "🚫 Message supprimé"
            )
          ) : (
            <>
              {msg.replyTo && (
                <div className="mb-1.5 rounded-md border-l-4 border-[oklch(45%_0.1_155)] bg-white/70 px-2 py-1 text-xs">
                  <span className="font-semibold">{msg.replyTo.senderId === uid ? "Vous" : msg.replyTo.senderName}</span>
                  <span className="block truncate text-muted-foreground">{msg.replyTo.preview}</span>
                </div>
              )}
              {msg.type === "image" && msg.mediaUrl && (
                <button type="button" onClick={() => onZoom(msg.mediaUrl)} className="block cursor-zoom-in">
                  <img src={msg.mediaUrl} alt="" className="max-h-56 max-w-60 rounded-lg object-cover" />
                </button>
              )}
              {MediaIcon && msg.mediaUrl && (
                <a
                  href={msg.mediaUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 rounded-lg bg-white/70 px-3 py-2 font-medium hover:underline"
                >
                  <MediaIcon className="size-4 shrink-0" />
                  <span className="truncate">{msg.fileName || previewOf(msg)}</span>
                </a>
              )}
              {msg.message && <p>{msg.message}</p>}
            </>
          )}
          {distinct.length > 0 && !deleted && (
            <span
              className={cn(
                "absolute -bottom-3 flex items-center gap-0.5 rounded-full border bg-white px-1.5 py-0.5 text-xs shadow-sm",
                mine ? "right-2" : "left-2"
              )}
            >
              {distinct.join("")}
              {reactions.length > 1 && <span className="text-muted-foreground">{reactions.length}</span>}
            </span>
          )}
        </div>
        {canAct && !deleted && (
          <div className="flex items-center opacity-0 transition group-hover/bubble:opacity-100 focus-within:opacity-100">
            {!closed && (
              <DropdownMenu>
                <DropdownMenuTrigger className={TOOL} title="Réagir">
                  <SmilePlus className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align={mine ? "end" : "start"} className="flex w-auto gap-1 p-1.5">
                  {QUICK_REACTIONS.map((emoji) => (
                    <DropdownMenuItem
                      key={emoji}
                      onClick={() => onReact(emoji)}
                      className={cn(
                        "flex size-8 items-center justify-center rounded-md p-0 text-lg",
                        msg.reactions[uid] === emoji && "bg-emerald-100"
                      )}
                    >
                      {emoji}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {!closed && (
              <button type="button" className={TOOL} title="Répondre" onClick={onReply}>
                <Reply className="size-4" />
              </button>
            )}
            {msg.type === "text" && (
              <button type="button" className={TOOL} title="Copier" onClick={() => void copy()}>
                <Copy className="size-4" />
              </button>
            )}
            {editable && (
              <button type="button" className={TOOL} title="Modifier" onClick={onEdit}>
                <Pencil className="size-4" />
              </button>
            )}
            {mine && (
              <button type="button" className={TOOL} title="Supprimer" onClick={onDelete}>
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
