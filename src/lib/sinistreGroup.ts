import {
  addDoc,
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from "firebase/firestore"
import { db } from "@/firebase"

// Discussion de groupe d'un sinistre : groupe de l'app résident
// (residences/{rid}/groupChats) ouvert par le technicien assigné avec le CS
// désigné et le syndic (pro_cs_group_message). Seuls ses membres le lisent
// (firestore.rules) ; le syndic membre y écrit comme un résident, même
// forme de message que l'app (Message.toMap).

export type SinistreGroup = {
  id: string
  name: string
  members: string[]
  msgNum: Record<string, number>
}

export type SinistreGroupMessage = {
  id: string
  userIdFrom: string
  message: string
  type: string
  mediaUrl: string
  fileName: string
  timestamp: Date | null
}

const groupRef = (residenceId: string, groupId: string) => doc(db, "residences", residenceId, "groupChats", groupId)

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
    query(collection(groupRef(residenceId, groupId), "messages"), orderBy("timestamp")),
    (snap) =>
      onData(
        snap.docs.map((d) => {
          const data = d.data()
          return {
            id: d.id,
            userIdFrom: (data.userIdFrom as string) ?? "",
            message: (data.message as string) ?? "",
            type: (data.type as string) ?? "text",
            mediaUrl: (data.mediaUrl as string) ?? "",
            fileName: (data.fileName as string) ?? "",
            timestamp: (data.timestamp as Timestamp | undefined)?.toDate?.() ?? null,
          }
        })
      ),
    onError
  )
}

// Message du syndic : le message puis le résumé du groupe (dernier message,
// non-lus des autres membres), comme FirestoreGroupChatRepository.
export async function sendSinistreGroupMessage(
  residenceId: string,
  group: SinistreGroup,
  uid: string,
  text: string
): Promise<void> {
  const others = group.members.filter((m) => m !== uid)
  const now = Timestamp.now()
  const ref = groupRef(residenceId, group.id)
  await addDoc(collection(ref, "messages"), {
    message: text,
    userIdFrom: uid,
    userIdTo: "",
    timestamp: now,
    type: "text",
    deliveredAt: null,
    readAt: null,
    readBy: Object.fromEntries(others.map((m) => [m, null])),
  })
  await updateDoc(ref, {
    last_msg: text,
    last_time: now,
    ...Object.fromEntries(others.map((m) => [`msgNum.${m}`, increment(1)])),
  })
}

export function markSinistreGroupRead(residenceId: string, groupId: string, uid: string): Promise<void> {
  return updateDoc(groupRef(residenceId, groupId), { [`msgNum.${uid}`]: 0 })
}
