import {
  addDoc,
  arrayUnion,
  collection,
  deleteField,
  doc,
  getDocs,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore"
import { getDownloadURL, ref, uploadBytes } from "firebase/storage"
import { db, storage } from "@/firebase"

// Échanges sur la mission : groupe de l'app résident
// (residences/{rid}/groupChats/{gid}) créé par le serveur à l'acceptation,
// avec le syndic, le CS désigné, le bureau de l'entreprise et le technicien.
// Seuls ses membres le lisent (firestore.rules). Le BO y écrit comme l'app
// Konodal et Konodal Pro (spécification commune du 26/11/2026, d'après
// group_chat_page.dart et firestore_group_chat_repository.dart) : mêmes
// champs (Message.toMap), mêmes actions, mêmes règles.

export type MessageType = "text" | "image" | "video" | "pdf" | "audio"

export type SinistreGroup = {
  id: string
  name: string
  members: string[]
  msgNum: Record<string, number>
  typingBy: Record<string, boolean>
  // Discussion close pour tout le monde par le serveur quand la mission est
  // réalisée ou annulée (demande de l'utilisateur du 2026-12-14 : « Fermer
  // la discussion d'un sinistre terminé pour tout le monde ») : plus d'envoi,
  // de réaction ni de modification (firestore.rules).
  closed: boolean
  closedAt: Date | null
  closedReason: string
}

export type ReplyPreview = {
  messageId: string
  senderId: string
  senderName: string
  preview: string
  type: MessageType
}

export type SinistreGroupMessage = {
  id: string
  userIdFrom: string
  message: string
  type: MessageType
  mediaUrl: string
  mediaExtension: string
  fileName: string
  timestamp: Date | null
  readBy: Record<string, Date | null>
  reactions: Record<string, string>
  deletedFor: string[]
  deletedForEveryone: boolean
  // Qui l'a supprimé pour tous (Konodal Pro, depuis le 2026-12-14) : un autre
  // que l'auteur, c'est l'administrateur de l'entreprise sur le message de
  // son technicien.
  deletedBy: string
  editedAt: Date | null
  replyTo: ReplyPreview | null
}

// Libellé d'un média (dernier message du groupe, aperçu d'une réponse).
export const MEDIA_LABELS: Record<Exclude<MessageType, "text">, string> = {
  image: "📷 Photo",
  video: "🎥 Vidéo",
  pdf: "📄 Document",
  audio: "🎤 Message vocal",
}

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"]
// Modification de son propre message texte : 15 minutes (comme l'app).
export const EDIT_WINDOW_MS = 15 * 60 * 1000
export const MEDIA_MAX_BYTES = 50 * 1024 * 1024
export const MEDIA_ACCEPT = "image/*,video/mp4,video/quicktime,video/x-m4v,.mp4,.mov,.m4v,application/pdf,.pdf"

const TYPES: MessageType[] = ["text", "image", "video", "pdf", "audio"]
const groupRef = (residenceId: string, groupId: string) => doc(db, "residences", residenceId, "groupChats", groupId)
const messagesRef = (residenceId: string, groupId: string) => collection(groupRef(residenceId, groupId), "messages")
const toDate = (value: unknown) => (value instanceof Timestamp ? value.toDate() : null)
const capitalize = (text: string) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text)

export function previewOf(message: SinistreGroupMessage): string {
  return message.type === "text" ? message.message : MEDIA_LABELS[message.type]
}

// Bandeau d'une discussion close (2026-12-14) : « Discussion close : le
// sinistre est terminé depuis le 13/12/2026 » ; mission annulée :
// « l'intervention est annulée » (le sinistre peut rester ouvert).
export function closedNotice(group: Pick<SinistreGroup, "closedAt" | "closedReason">): string {
  const base =
    group.closedReason === "annulee"
      ? "Discussion close : l'intervention est annulée"
      : "Discussion close : le sinistre est terminé"
  return group.closedAt ? `${base} depuis le ${group.closedAt.toLocaleDateString("fr-FR")}` : base
}

// Supprimé pour tous par un autre que son auteur : l'entreprise
// (l'administrateur, sur le message de son technicien ; 2026-12-14).
export function deletedByCompany(message: SinistreGroupMessage): boolean {
  return message.deletedForEveryone && !!message.deletedBy && message.deletedBy !== message.userIdFrom
}

export function subscribeToSinistreGroup(
  residenceId: string,
  groupId: string,
  onData: (group: SinistreGroup) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    groupRef(residenceId, groupId),
    (snap) => {
      const data = snap.data() ?? {}
      onData({
        id: snap.id,
        name: (data.name as string) ?? "",
        members: (data.members as string[]) ?? [],
        msgNum: (data.msgNum as Record<string, number>) ?? {},
        typingBy: (data.typingBy as Record<string, boolean>) ?? {},
        closed: data.closed === true,
        closedAt: toDate(data.closedAt),
        closedReason: typeof data.closedReason === "string" ? data.closedReason : "",
      })
    },
    onError
  )
}

export function subscribeToSinistreGroupMessages(
  residenceId: string,
  groupId: string,
  onData: (messages: SinistreGroupMessage[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(messagesRef(residenceId, groupId), orderBy("timestamp")),
    (snap) =>
      onData(
        snap.docs.map((d) => {
          const data = d.data()
          const type = TYPES.includes(data.type as MessageType) ? (data.type as MessageType) : "text"
          const readBy = (data.readBy as Record<string, unknown>) ?? {}
          return {
            id: d.id,
            userIdFrom: (data.userIdFrom as string) ?? "",
            message: (data.message as string) ?? "",
            type,
            mediaUrl: (data.mediaUrl as string) ?? "",
            mediaExtension: (data.mediaExtension as string) ?? "",
            fileName: (data.fileName as string) ?? "",
            timestamp: toDate(data.timestamp),
            readBy: Object.fromEntries(Object.entries(readBy).map(([uid, at]) => [uid, toDate(at)])),
            reactions: (data.reactions as Record<string, string>) ?? {},
            deletedFor: (data.deletedFor as string[]) ?? [],
            deletedForEveryone: data.deletedForEveryone === true,
            deletedBy: typeof data.deletedBy === "string" ? data.deletedBy : "",
            editedAt: toDate(data.editedAt),
            replyTo: data.replyToId
              ? {
                  messageId: data.replyToId as string,
                  senderId: (data.replyToSenderId as string) ?? "",
                  senderName: (data.replyToSenderName as string) ?? "",
                  preview: (data.replyToPreview as string) ?? "",
                  type: TYPES.includes(data.replyToType as MessageType) ? (data.replyToType as MessageType) : "text",
                }
              : null,
          }
        })
      ),
    onError
  )
}

// Message puis résumé du groupe (dernier message, non-lus des autres).
async function addMessage(
  residenceId: string,
  group: SinistreGroup,
  uid: string,
  fields: Record<string, unknown>,
  lastMsg: string,
  replyTo: ReplyPreview | null
): Promise<void> {
  const others = group.members.filter((m) => m !== uid)
  const now = Timestamp.now()
  await addDoc(messagesRef(residenceId, group.id), {
    userIdFrom: uid,
    userIdTo: "",
    timestamp: now,
    deliveredAt: null,
    readAt: null,
    readBy: Object.fromEntries(others.map((m) => [m, null])),
    ...fields,
    ...(replyTo
      ? {
          replyToId: replyTo.messageId,
          replyToSenderId: replyTo.senderId,
          replyToSenderName: replyTo.senderName,
          replyToPreview: replyTo.preview,
          replyToType: replyTo.type,
        }
      : {}),
  })
  await updateDoc(groupRef(residenceId, group.id), {
    last_msg: lastMsg,
    last_time: now,
    ...Object.fromEntries(others.map((m) => [`msgNum.${m}`, increment(1)])),
  })
}

export function sendSinistreGroupMessage(
  residenceId: string,
  group: SinistreGroup,
  uid: string,
  text: string,
  replyTo: ReplyPreview | null = null
): Promise<void> {
  const message = capitalize(text.trim())
  return addMessage(residenceId, group, uid, { message, type: "text" }, message, replyTo)
}

export function mediaTypeOf(file: File): Exclude<MessageType, "text"> | null {
  const mime = file.type
  const extension = file.name.split(".").pop()?.toLowerCase() ?? ""
  if (mime.startsWith("image/")) return "image"
  if (mime.startsWith("video/") || ["mp4", "mov", "m4v"].includes(extension)) return "video"
  if (mime === "application/pdf" || extension === "pdf") return "pdf"
  if (mime.startsWith("audio/")) return "audio"
  return null
}

// Photo, vidéo ou PDF : fichier dans residences/{rid}/groupChats/{gid}/media
// (sans extension, type dans les métadonnées), puis le message du média.
export async function sendSinistreGroupMedia(
  residenceId: string,
  group: SinistreGroup,
  uid: string,
  file: File,
  replyTo: ReplyPreview | null = null
): Promise<void> {
  const type = mediaTypeOf(file)
  if (!type) throw new Error("Seuls les photos, les vidéos et les PDF peuvent être envoyés.")
  if (file.size > MEDIA_MAX_BYTES) throw new Error("Fichier trop lourd (50 Mo au plus).")
  const extension = file.name.includes(".") ? (file.name.split(".").pop() ?? "").toLowerCase() : ""
  const contentType =
    file.type || (type === "pdf" ? "application/pdf" : type === "video" ? "video/mp4" : "application/octet-stream")
  const fileRef = ref(storage, `residences/${residenceId}/groupChats/${group.id}/media/${crypto.randomUUID()}`)
  await uploadBytes(fileRef, file, { contentType })
  const mediaUrl = await getDownloadURL(fileRef)
  await addMessage(
    residenceId,
    group,
    uid,
    { message: "", type, mediaUrl, mediaExtension: extension, fileName: file.name },
    MEDIA_LABELS[type],
    replyTo
  )
}

// Une réaction par personne : la même la retire, une autre la remplace.
export function toggleReaction(
  residenceId: string,
  groupId: string,
  message: SinistreGroupMessage,
  uid: string,
  emoji: string
): Promise<void> {
  return updateDoc(doc(messagesRef(residenceId, groupId), message.id), {
    [`reactions.${uid}`]: message.reactions[uid] === emoji ? deleteField() : emoji,
  })
}

export function editSinistreGroupMessage(
  residenceId: string,
  groupId: string,
  messageId: string,
  text: string
): Promise<void> {
  return updateDoc(doc(messagesRef(residenceId, groupId), messageId), {
    message: capitalize(text.trim()),
    editedAt: serverTimestamp(),
  })
}

export function deleteForMe(residenceId: string, groupId: string, messageId: string, uid: string): Promise<void> {
  return updateDoc(doc(messagesRef(residenceId, groupId), messageId), { deletedFor: arrayUnion(uid) })
}

export function deleteForEveryone(residenceId: string, groupId: string, messageId: string): Promise<void> {
  return updateDoc(doc(messagesRef(residenceId, groupId), messageId), { deletedForEveryone: true })
}

export function setTyping(residenceId: string, groupId: string, uid: string, typing: boolean): Promise<void> {
  return updateDoc(groupRef(residenceId, groupId), { [`typingBy.${uid}`]: typing })
}

// Présence (notifyNewGroupMessage ne notifie pas un membre présent).
export function setPresence(residenceId: string, groupId: string, uid: string, present: boolean): Promise<void> {
  return updateDoc(groupRef(residenceId, groupId), {
    [`openByAt.${uid}`]: present ? serverTimestamp() : deleteField(),
  })
}

// Lu : compteur du membre à zéro et readBy daté sur ses messages non lus.
export async function markSinistreGroupRead(residenceId: string, groupId: string, uid: string): Promise<void> {
  await updateDoc(groupRef(residenceId, groupId), { [`msgNum.${uid}`]: 0 })
  const unread = await getDocs(query(messagesRef(residenceId, groupId), where(`readBy.${uid}`, "==", null)))
  if (unread.empty) return
  const batch = writeBatch(db)
  for (const d of unread.docs) batch.update(d.ref, { [`readBy.${uid}`]: serverTimestamp() })
  await batch.commit()
}
