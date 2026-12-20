import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Timestamp,
  type Unsubscribe,
} from "firebase/firestore"
import { httpsCallable } from "firebase/functions"
import { db, functions } from "@/firebase"
import { objetSimple, type MailBoite } from "@/lib/boiteMail"

// Page Messages (boîte de réception à la Outlook) : les mails écrits par les
// résidents à leur syndic depuis l'app et les réponses du syndic rapatriées
// par IMAP, tous dans residences/{id}/mail (cf. send_email_on_create et
// _store_emails_from_selected_folder, functions_python/main.py). Les mails
// envoyés depuis le BO (ordres d'intervention) n'y figurent pas : ni
// senderUid ni from. Filtre Nodo (nodo_mail.py) : statut nodo_pending /
// nodo_answered et champ nodo (décision, réponse, raison).

// Derniers mails lus par résidence : la page couvre l'activité récente.
export const MAILBOX_LIMIT = 150

export type MailStatus =
  | "nodo_pending"
  | "nodo_answered"
  | "nodo_forwarded"
  | "resident_forwarded"
  | "sent"
  | "sending"
  | "error"
  | "reply"
  | "outgoing"
  // Mail de la boîte reliée du syndic (boites_syndic.py), reçu ou envoyé.
  | "boite_recu"
  | "boite_envoye"

// Catégories du tri de Nodo (MAIL_CATEGORIES, functions_python/nodo_mail.py).
export const MAIL_CATEGORY_KEYS = [
  "travaux",
  "sinistre",
  "charges",
  "ag",
  "nuisances",
  "administratif",
  "autre",
] as const
export type MailCategory = (typeof MAIL_CATEGORY_KEYS)[number]

export type MailNodo = {
  decision: "answer" | "forward" | null
  // Classement du message par Nodo : simple information ou demande au syndic.
  nature: "information" | "demande" | null
  // Tri du message par Nodo (catégorie, urgence) : seulement quand Nodo l'a lu.
  category: MailCategory | null
  urgent: boolean
  answer: string
  reason: string
  at: Date | null
  forwardedByResidentAt: Date | null
}

export type ResidenceMail = {
  // `${residenceId}:${id}`
  key: string
  id: string
  residenceId: string
  // Message d'un résident au syndic, ou réponse du syndic (IMAP).
  kind: "resident" | "syndic"
  subject: string
  lotLabel: string | null
  lotId: string | null
  residentUid: string | null
  from: string | null
  to: string[]
  text: string
  html: string | null
  date: Date | null
  status: MailStatus
  nodo: MailNodo | null
  error: string | null
  // Réponse écrite depuis le BO (reply_to_resident_mail) : auteur, et copie
  // envoyée à la boîte mail du syndic.
  repliedBy: { uid: string; name: string } | null
  // Objet libre choisi par le résident (app), repris par les réponses.
  topic: string | null
  // Message du résident auquel une réponse se rattache (BO, relève IMAP).
  repliedTo: string | null
  // Nouveau message d'un résident pas encore ouvert par l'agence (posé par
  // send_email_on_create, repassé à false à l'ouverture dans le BO).
  unreadByAgency: boolean
  agencyCopy: { to: string; success: boolean; error: string | null } | null
  // Message de l'app (residences/{id}/mail), ou mail de la boîte reliée du
  // syndic (boitesSyndic/{geranceId}/mails, boite renseigné ; residenceId
  // vide : « Autres mails »).
  source: "app" | "boite"
  boite: MailBoite | null
}

function toDate(value: unknown): Date | null {
  return value && typeof (value as Timestamp).toDate === "function" ? (value as Timestamp).toDate() : null
}

// Texte saisi dans l'app (brut) ou réponse du syndic parfois en HTML.
function looksLikeHtml(value: string): boolean {
  return /<(html|table|body|div|p|br)[\s/>]/i.test(value)
}

// Objet technique « Vous avez un message pour la residence X - lot A 12 » :
// seul le lot sert à l'affichage.
function lotFromSubject(subject: string): string | null {
  const index = subject.lastIndexOf(" - lot ")
  return index >= 0 ? subject.slice(index + 7).trim() || null : null
}

function toMail(residenceId: string, snap: QueryDocumentSnapshot<DocumentData>): ResidenceMail | null {
  const d = snap.data()
  if (!d.senderUid && !d.from) return null
  const message = (d.message as Record<string, string> | undefined) ?? {}
  const content = message.html ?? message.text ?? ""
  const subject = message.subject ?? ""
  const rawNodo = d.nodo as Record<string, unknown> | undefined
  const nodo: MailNodo | null =
    rawNodo || d.status === "nodo_pending" || d.status === "nodo_answered"
      ? {
          decision: (rawNodo?.decision as MailNodo["decision"]) ?? null,
          nature: (rawNodo?.nature as MailNodo["nature"]) ?? null,
          answer: String(rawNodo?.answer ?? ""),
          reason: String(rawNodo?.reason ?? ""),
          at: toDate(rawNodo?.at),
          forwardedByResidentAt: toDate(rawNodo?.forwardedByResidentAt),
          category: (MAIL_CATEGORY_KEYS as readonly string[]).includes(String(rawNodo?.category))
            ? (rawNodo?.category as MailCategory)
            : null,
          urgent: rawNodo?.urgent === true,
        }
      : null
  const status: MailStatus = d.from
    ? d.startedBySyndic
      ? "outgoing"
      : "reply"
    : d.status === "nodo_pending"
      ? "nodo_pending"
      : d.status === "nodo_answered"
        ? "nodo_answered"
        : nodo?.forwardedByResidentAt
          ? "resident_forwarded"
          : d.status === "error"
            ? "error"
            : nodo?.decision === "forward"
              ? "nodo_forwarded"
              : d.status === "sent"
                ? "sent"
                : "sending"
  return {
    key: `${residenceId}:${snap.id}`,
    id: snap.id,
    residenceId,
    kind: d.from ? "syndic" : "resident",
    subject,
    lotLabel: lotFromSubject(subject),
    lotId: (d.lotId as string | undefined) ?? null,
    residentUid: (d.residentUid as string | undefined) ?? (d.senderUid as string | undefined) ?? null,
    from: (d.from as string | undefined) ?? null,
    to: Array.isArray(d.to) ? (d.to as string[]) : typeof d.to === "string" ? [d.to] : [],
    text: looksLikeHtml(content) ? "" : content,
    html: looksLikeHtml(content) ? content : null,
    date: toDate(d.startTime),
    status,
    nodo,
    error: (d.error as string | undefined) ?? null,
    repliedBy: (d.repliedBy as ResidenceMail["repliedBy"] | undefined) ?? null,
    topic: typeof d.topic === "string" && d.topic.trim() ? d.topic.trim() : null,
    repliedTo: (d.repliedTo as string | undefined) ?? null,
    unreadByAgency: d.unreadByAgency === true,
    agencyCopy: (d.agencyCopy as ResidenceMail["agencyCopy"] | undefined) ?? null,
    source: "app",
    boite: null,
  }
}

// Mail de la boîte reliée, présenté comme un message de la page Messages :
// envoyé par le syndic (kind « syndic ») ou reçu ; l'objet tient lieu de
// sujet de la conversation.
export function fromMailBoite(m: MailBoite): ResidenceMail {
  return {
    key: `boite:${m.id}`,
    id: m.id,
    residenceId: m.residenceId,
    kind: m.envoye ? "syndic" : "resident",
    subject: m.objet,
    lotLabel: null,
    lotId: null,
    residentUid: m.residentUid || null,
    from: m.de[0]?.email ?? null,
    to: m.a.map((c) => c.email),
    text: m.texte || m.extrait,
    html: null,
    date: m.date,
    status: m.envoye ? "boite_envoye" : "boite_recu",
    nodo: null,
    error: null,
    repliedBy: null,
    topic: objetSimple(m.objet) || "(sans objet)",
    repliedTo: null,
    unreadByAgency: !m.lu,
    agencyCopy: null,
    source: "boite",
    boite: m,
  }
}

// Un mail reçu dans deux boîtes de l'agence (gestionnaire en copie) n'est
// montré qu'une fois : le premier de la liste (le plus récent d'abord).
export function sansDoublons(mails: MailBoite[]): MailBoite[] {
  const vus = new Set<string>()
  return mails.filter((m) => !m.messageId || (!vus.has(m.messageId) && !!vus.add(m.messageId)))
}

export function subscribeToResidenceMailbox(
  residenceId: string,
  onData: (mails: ResidenceMail[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, "residences", residenceId, "mail"), orderBy("startTime", "desc"), limit(MAILBOX_LIMIT)),
    (snap) => onData(snap.docs.map((d) => toMail(residenceId, d)).filter((m): m is ResidenceMail => !!m)),
    onError
  )
}

// Conversation d'un mail - même règle que l'app et le serveur
// (_conversation_key, functions_python/main.py) : même résident, même fil de
// lot (message.subject), puis une réponse (repliedTo) suit son message
// d'origine ; sinon l'objet (topic, sans casse ni espaces en bord) ; sinon le
// mail seul (anciens mails). byKey : mails chargés, par `${residenceId}:${id}`.
export function conversationKey(mail: ResidenceMail, byKey: Map<string, ResidenceMail>): string {
  // Mail de la boîte : sa conversation de messagerie (References,
  // In-Reply-To, sinon l'objet ; boites_mail.fil).
  if (mail.boite) return `boite|${mail.boite.fil || mail.id}`
  const base = [mail.residenceId, mail.residentUid ?? "", mail.subject].join("|")
  if (mail.repliedTo) {
    const origin = byKey.get(`${mail.residenceId}:${mail.repliedTo}`)
    if (origin && !origin.repliedTo) return conversationKey(origin, byKey)
    return `${base}|id:${mail.repliedTo}`
  }
  const topic = mail.topic?.trim().toLowerCase()
  return topic ? `${base}|topic:${topic}` : `${base}|id:${mail.id}`
}

// Mail passé par le filtre de Nodo (onglet Nodo).
export function isNodoMail(mail: ResidenceMail): boolean {
  return mail.nodo !== null
}

// Corps lisible en texte (aperçu de la liste, recherche).
export function mailPlainText(mail: ResidenceMail): string {
  if (mail.text) return mail.text
  return (mail.html ?? "")
    .replace(/<(br|\/p|\/div)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .trim()
}

// Réponse au message d'un résident depuis le BO (reply_to_resident_mail) :
// affichée dans l'app du résident ; copie dans la boîte mail du syndic,
// rangée dans le fil du message (copied : envoi de la copie réussi).
export async function replyToResidentMail(
  mail: ResidenceMail,
  text: string
): Promise<{ mailId: string; copied: boolean; copyTo: string }> {
  const call = httpsCallable<
    { residenceId: string; mailId: string; text: string },
    { mailId: string; copied: boolean; copyTo: string }
  >(functions, "reply_to_resident_mail")
  return (await call({ residenceId: mail.residenceId, mailId: mail.id, text })).data
}

// « Nouveau message » : le syndic écrit le premier à un résident
// (write_to_resident) ; copie à l'adresse du compte qui écrit. devisAvis :
// devis Konodal Pro soumis à l'avis d'un membre du CS (« Transmettre au
// CS »), que l'app accompagne des boutons Favorable / Défavorable.
export async function writeToResident(input: {
  residenceId: string
  lotId: string
  residentUid: string
  topic: string
  text: string
  devisAvis?: { missionId: string; devisId: string }
}): Promise<{ mailId: string; copied: boolean; copyTo: string }> {
  const call = httpsCallable<typeof input, { mailId: string; copied: boolean; copyTo: string }>(
    functions,
    "write_to_resident"
  )
  return (await call(input)).data
}

// Avis d'un membre du CS sur un devis : la demande (message du syndic
// portant devisAvis) et sa réponse (answer_devis_avis), null tant qu'il n'a
// pas répondu dans l'app.
export type DevisAvis = {
  mailId: string
  uid: string
  missionId: string
  devisId: string
  numero: string
  sentAt: Date | null
  sentBy: string
  avis: "favorable" | "defavorable" | null
  comment: string
  answeredAt: Date | null
}

// Avis du CS sur les devis d'une mission, d'après les messages de la
// résidence (l'avis n'est pas écrit sur le devis, que l'entreprise lit).
export function subscribeToDevisAvis(
  residenceId: string,
  missionId: string,
  onData: (avis: DevisAvis[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, "residences", residenceId, "mail"), where("devisAvis.missionId", "==", missionId)),
    (snap) =>
      onData(
        snap.docs.map((d) => {
          const data = d.data()
          const request = (data.devisAvis ?? {}) as DocumentData
          const answer = (request.answer ?? null) as DocumentData | null
          return {
            mailId: d.id,
            uid: (data.residentUid as string) ?? "",
            missionId: (request.missionId as string) ?? "",
            devisId: (request.devisId as string) ?? "",
            numero: (request.numero as string) ?? "",
            sentAt: (data.startTime as Timestamp | undefined)?.toDate?.() ?? null,
            sentBy: (data.repliedBy?.name as string) ?? "",
            avis: answer?.avis === "favorable" || answer?.avis === "defavorable" ? answer.avis : null,
            comment: (answer?.comment as string) ?? "",
            answeredAt: (answer?.at as Timestamp | undefined)?.toDate?.() ?? null,
          }
        })
      ),
    onError
  )
}

// Dernière demande par membre du CS (un devis renvoyé remplace l'ancienne
// demande sans réponse ; une réponse déjà donnée reste la sienne).
export function latestAvisByMember(list: DevisAvis[]): DevisAvis[] {
  const byUid = new Map<string, DevisAvis>()
  for (const item of list) {
    const current = byUid.get(item.uid)
    const better =
      !current ||
      (!!item.avis && !current.avis) ||
      (!!item.avis === !!current.avis && (item.sentAt?.getTime() ?? 0) > (current.sentAt?.getTime() ?? 0))
    if (better) byUid.set(item.uid, item)
  }
  return [...byUid.values()]
}

// Pastille « Messages » du menu : nombre de messages de résidents non lus
// par l'agence dans une résidence.
export function subscribeToUnreadMailCount(
  residenceId: string,
  onCount: (count: number) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, "residences", residenceId, "mail"), where("unreadByAgency", "==", true)),
    (snap) => onCount(snap.size),
    onError
  )
}

// Ouverture par l'agence : lus pour toute l'agence (boîte partagée).
export async function markMailsRead(mails: ResidenceMail[]): Promise<void> {
  await Promise.all(
    mails
      .filter((mail) => mail.unreadByAgency && mail.source === "app")
      .map((mail) => updateDoc(doc(db, "residences", mail.residenceId, "mail", mail.id), { unreadByAgency: false }))
  )
}
