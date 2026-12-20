import { mkdir, writeFile } from "fs/promises"
import path from "path"
import { randomUUID } from "crypto"

// Envío de emails transaccionales. Con RESEND_API_KEY usa Resend (HTTP, sin SDK);
// sin clave (desarrollo) guarda el email en .dev/outbox para verlo en /dev/correos.

export type EmailMessage = {
  to: string
  subject: string
  html: string
  text: string
  /** Para identificarlo en la bandeja de desarrollo y en Resend. */
  tag: string
}

export type EmailConfig = { resendApiKey?: string; from: string }

export const DEV_OUTBOX_DIR = path.join(process.cwd(), ".dev", "outbox")

export async function sendEmail(config: EmailConfig, message: EmailMessage): Promise<{ id: string }> {
  if (config.resendApiKey) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: config.from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        tags: [{ name: "type", value: message.tag }],
      }),
    })
    if (!response.ok) throw new Error(`Resend ${response.status}: ${await response.text()}`)
    const body = (await response.json()) as { id: string }
    return { id: body.id }
  }

  const id = `${new Date().toISOString().replace(/[:.]/g, "-")}_${randomUUID().slice(0, 8)}`
  await mkdir(DEV_OUTBOX_DIR, { recursive: true })
  await writeFile(
    path.join(DEV_OUTBOX_DIR, `${id}.json`),
    JSON.stringify({ id, from: config.from, sentAt: new Date().toISOString(), ...message }, null, 2),
    "utf8",
  )
  console.info(`[email:dev] "${message.subject}" → ${message.to} (ver /dev/correos)`)
  return { id }
}
