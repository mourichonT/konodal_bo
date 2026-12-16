import logoMail from "@/assets/logo-mail.png?url&no-inline"

// Gabarit commun de tous les mails envoyés depuis le BO : celui du mail
// « Réinitialisez votre mot de passe » (demande de l'utilisateur,
// 2026-12-05). Bandeau vert foncé avec le logo blanc joint au mail par le
// serveur (cid:konodal-logo, _mime_message de functions_python) : il
// s'affiche sans « télécharger les images », contrairement à une image
// hébergée. Titre, corps, boutons, pied de page sans image. Même gabarit
// côté functions_python (_konodal_email_html, main.py) - garder les deux
// alignés.
//
// public/assets/logo-horizontal-black-EU9FPEil.png : logo du pied de page
// de l'ancien gabarit, gardé à la même adresse pour les mails déjà envoyés.

export const APP_URL = "https://app.konodal.com"
export const KIT_URL = "https://konodal.com/kit"
const LINKEDIN_URL = "https://www.linkedin.com/company/konodal/"
const INSTAGRAM_URL = "https://www.instagram.com/konodal_fr/"
const CONTACT_EMAIL = "contact@konodal.com"
export const EMAIL_GREEN = "#2c4d3d"
const LOGO_CID = "cid:konodal-logo"

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

// Texte saisi (message libre, motif de refus) : échappé, un paragraphe par
// bloc séparé d'une ligne vide, retours à la ligne conservés.
export function textToHtml(text: string): string {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((block) => `<p>${escapeHtml(block.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("\n")
}

export function emailButtonHtml(href: string, label: string): string {
  return `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:24px auto;"><tr><td align="center" bgcolor="${EMAIL_GREEN}" style="background-color:${EMAIL_GREEN}; border-radius:10px;"><a href="${href}" style="display:block; padding:14px 28px; font-family:Arial,Helvetica,sans-serif; font-size:15px; font-weight:bold; color:#ffffff; text-decoration:none;">${label}</a></td></tr></table>`
}

export const emailContactHtml = `
<p style="margin:24px 0 0; padding-top:20px; border-top:1px solid #ececec; font-size:13px; line-height:1.6; color:#7a8480;">
Pour toute question, répondez simplement à cet email ou écrivez-nous à
<a href="mailto:${CONTACT_EMAIL}" style="color:${EMAIL_GREEN};">${CONTACT_EMAIL}</a>.
</p>`

export function konodalEmailHtml({ title, bodyHtml }: { title: string; bodyHtml: string }): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
p, li, td { font-family: Arial, Helvetica, sans-serif; }
p { margin: 0 0 14px; }
</style>
</head>
<body style="margin:0; padding:0; background-color:#f0eee9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f0eee9;">
<tr>
<td align="center" style="padding:32px 16px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px; max-width:600px; background-color:#ffffff; border-radius:16px; overflow:hidden;">
<tr>
<td style="background-color:${EMAIL_GREEN}; padding:28px 40px;" bgcolor="${EMAIL_GREEN}">
<img src="${LOGO_CID}" alt="Konodal" width="140" height="29" style="display:block; border:0; width:140px; height:29px;">
</td>
</tr>
<tr>
<td style="padding:24px 40px 32px; font-family:Arial,Helvetica,sans-serif; font-size:15px; line-height:1.6; color:#454f49;">
<h1 style="margin:0 0 16px; font-size:22px; line-height:1.3; color:#1e2620; font-weight:bold;">${escapeHtml(title)}</h1>
${bodyHtml}
</td>
</tr>
<tr>
<td style="background-color:#f4f2ee; padding:24px 40px;" bgcolor="#f4f2ee">
<p style="margin:0; font-family:Arial,Helvetica,sans-serif; font-size:12px; line-height:1.6; color:#8a9490; text-align:center;">
Konodal — La gestion de résidence, simplifiée<br>
<a href="${INSTAGRAM_URL}" style="color:#8a9490;">Instagram</a> · <a href="${LINKEDIN_URL}" style="color:#8a9490;">LinkedIn</a>
</p>
</td>
</tr>
</table>
</td>
</tr>
</table>
</body>
</html>`
}

// Aperçu d'un mail dans le BO (boîte Messages, mails d'un résident) : le
// logo joint au mail (cid:) n'existe pas hors du mail, il est remplacé par
// le même fichier publié avec le BO.
export function emailPreviewHtml(html: string): string {
  return html.split(LOGO_CID).join(new URL(logoMail, window.location.origin).href)
}
