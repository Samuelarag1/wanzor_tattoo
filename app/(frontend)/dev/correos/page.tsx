import { readdir, readFile } from "fs/promises"
import path from "path"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { FlaskConical, Mail } from "lucide-react"

import { DEV_OUTBOX_DIR } from "@/lib/integrations/email/send"

export const metadata: Metadata = { title: "Bandeja de desarrollo", robots: { index: false, follow: false } }
export const dynamic = "force-dynamic"

type StoredEmail = { id: string; to: string; subject: string; html: string; sentAt: string; tag: string }

async function readOutbox(): Promise<StoredEmail[]> {
  const files = await readdir(DEV_OUTBOX_DIR).catch(() => [] as string[])
  const emails = await Promise.all(
    files
      .filter((file) => file.endsWith(".json"))
      .map(async (file) => JSON.parse(await readFile(path.join(DEV_OUTBOX_DIR, file), "utf8")) as StoredEmail),
  )
  return emails.sort((a, b) => b.sentAt.localeCompare(a.sentAt))
}

type SearchParams = Promise<{ id?: string }>

// SOLO DESARROLLO: los emails que se enviarían por Resend quedan acá.
export default async function DevOutboxPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound()
  const { id } = await searchParams
  const emails = await readOutbox()
  const selected = emails.find((email) => email.id === id) ?? emails[0]

  return (
    <main className="mx-auto max-w-7xl px-6 py-12">
      <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.3em] text-sky-300">
        <FlaskConical className="h-3.5 w-3.5" /> Desarrollo · sin RESEND_API_KEY
      </p>
      <h1 className="mt-3 font-heading text-4xl font-bold uppercase tracking-tight text-foreground">Bandeja de emails</h1>
      <p className="mt-2 text-sm text-muted-foreground">Los emails transaccionales se guardan en .dev/outbox en lugar de enviarse.</p>

      {emails.length === 0 ? (
        <p className="mt-12 border border-border bg-card p-10 text-center text-sm text-muted-foreground">Todavía no se envió ningún email.</p>
      ) : (
        <div className="mt-10 grid gap-6 lg:grid-cols-[340px_1fr]">
          <ul className="max-h-[75vh] overflow-y-auto border border-border bg-card">
            {emails.map((email) => (
              <li key={email.id}>
                <Link
                  href={`/dev/correos?id=${email.id}`}
                  className={`block border-b border-border px-5 py-4 transition-colors last:border-b-0 ${
                    email.id === selected?.id ? "bg-accent/[0.08]" : "hover:bg-foreground/[0.03]"
                  }`}
                >
                  <p className="flex items-center gap-2 truncate text-sm text-foreground">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-accent" />
                    {email.subject}
                  </p>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {email.to} · {new Date(email.sentAt).toLocaleString("es-AR")}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          {selected && (
            <div className="border border-border bg-card">
              <div className="border-b border-border px-6 py-4 text-xs text-muted-foreground">
                <p className="text-sm text-foreground">{selected.subject}</p>
                <p className="mt-1">Para: {selected.to}</p>
              </div>
              {/* sandbox sin scripts; los links abren en la pestaña principal */}
              <iframe title={selected.subject} srcDoc={selected.html.replace("<head>", '<head><base target="_top">')} sandbox="allow-top-navigation-by-user-activation allow-popups" className="h-[70vh] w-full bg-[#0a0a0a]" />
            </div>
          )}
        </div>
      )}
    </main>
  )
}
