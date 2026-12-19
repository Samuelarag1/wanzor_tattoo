import "server-only"

import { env, siteUrl } from "@/lib/env"
import { sendEmail } from "@/lib/integrations/email/send"
import { siteConfig } from "@/lib/site"

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!)

function layout({ preheader, body }: { preheader: string; body: string }) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#0a0a0a;font-family:Helvetica,Arial,sans-serif;color:#e8e4dc">
<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0a;padding:40px 16px">
<tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#141414;border:1px solid #2a2a2a">
<tr><td style="padding:36px 40px 8px"><p style="margin:0;font-size:22px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#f2efe8">${escapeHtml(siteConfig.brandName)}</p>
<div style="margin-top:10px;width:48px;height:2px;background:#d6b04c"></div></td></tr>
<tr><td style="padding:24px 40px 36px;font-size:15px;line-height:1.6;color:#b9b4aa">${body}</td></tr>
<tr><td style="padding:20px 40px;border-top:1px solid #2a2a2a;font-size:11px;line-height:1.6;color:#7d786f">Tu acceso es personal: no compartas tus credenciales. Si no reconocés este email, ignoralo.</td></tr>
</table></td></tr></table></body></html>`
}

const button = (href: string, label: string) =>
  `<p style="margin:28px 0"><a href="${href}" style="display:inline-block;background:#d6b04c;color:#0a0a0a;text-decoration:none;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;padding:14px 28px">${escapeHtml(label)}</a></p>`

const from = () => env().EMAIL_FROM ?? `${siteConfig.brandName} <no-reply@wanzortatt.com>`
const config = () => ({ resendApiKey: env().RESEND_API_KEY, from: from() })

/** Email que recibe quien compró: crear contraseña (o entrar con Google con el mismo email). */
export async function sendAccessEmail({
  to,
  name,
  productTitle,
  activationToken,
}: {
  to: string
  name: string
  productTitle: string
  activationToken: string | null
}) {
  const activateUrl = activationToken ? `${siteUrl()}/activar-cuenta?token=${encodeURIComponent(activationToken)}` : null
  const loginUrl = `${siteUrl()}/login?email=${encodeURIComponent(to)}`
  const firstName = name.split(" ")[0] || name
  const body = `
<p style="margin:0 0 16px;color:#f2efe8">Hola ${escapeHtml(firstName)},</p>
<p style="margin:0 0 16px">Tu compra de <strong style="color:#f2efe8">${escapeHtml(productTitle)}</strong> fue aprobada y ya tenés acceso a la Academia.</p>
${
  activateUrl
    ? `<p style="margin:0">Para entrar, creá tu contraseña desde este botón (el link vence en 48 horas):</p>${button(activateUrl, "Crear mi contraseña")}
<p style="margin:0">También podés ingresar con Google usando <strong style="color:#f2efe8">${escapeHtml(to)}</strong>.</p>`
    : `${button(loginUrl, "Ingresar a Mi Academia")}`
}`
  return sendEmail(config(), {
    to,
    tag: "access",
    subject: `Tu acceso a la Academia ${siteConfig.brandName}`,
    html: layout({ preheader: "Tu pago fue aprobado. Creá tu contraseña para empezar.", body }),
    text: `Hola ${firstName}. Tu compra de ${productTitle} fue aprobada.\n${
      activateUrl ? `Creá tu contraseña: ${activateUrl}\nO ingresá con Google usando ${to}.` : `Ingresá: ${loginUrl}`
    }`,
  })
}

/** "Recuperar contraseña" (también sirve para reenviar la activación). */
export async function sendPasswordResetEmail({ to, token }: { to: string; token: string }) {
  const url = `${siteUrl()}/activar-cuenta?token=${encodeURIComponent(token)}`
  const body = `
<p style="margin:0 0 16px;color:#f2efe8">Hola,</p>
<p style="margin:0">Recibimos un pedido para crear una contraseña nueva para tu cuenta. El link vence en 48 horas:</p>
${button(url, "Crear contraseña nueva")}
<p style="margin:0">Si no lo pediste, podés ignorar este email: tu contraseña actual sigue funcionando.</p>`
  return sendEmail(config(), {
    to,
    tag: "password_reset",
    subject: `Creá tu contraseña · ${siteConfig.brandName}`,
    html: layout({ preheader: "Link para crear una contraseña nueva.", body }),
    text: `Creá una contraseña nueva (vence en 48 h): ${url}`,
  })
}
