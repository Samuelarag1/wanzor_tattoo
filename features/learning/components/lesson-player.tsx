"use client"

import { useCallback, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { Stream, type StreamPlayerApi } from "@cloudflare/stream-react"
import { Clock } from "lucide-react"

import type { PlaybackDTO } from "@/features/learning/playback"

import { DevVideoPlayer } from "./dev-video-player"

const PROGRESS_URL = "/api/aula/progreso"
const SEND_EVERY_SECONDS = 15

/**
 * Reproductor de la lección + registro de progreso. Cloudflare Stream con
 * token firmado (lo emite el servidor tras verificar la inscripción) o, en
 * desarrollo sin credenciales, el reproductor simulado.
 */
export function LessonPlayer({
  lessonId,
  playback,
  startAt,
  completed,
  poster,
  posterPosition,
  label,
}: {
  lessonId: string
  playback: PlaybackDTO
  startAt: number
  completed: boolean
  poster: string | null
  posterPosition: string
  label: string
}) {
  const router = useRouter()
  const streamRef = useRef<StreamPlayerApi | undefined>(undefined)
  const position = useRef(startAt)
  const lastSent = useRef(startAt)
  const completedRef = useRef(completed)
  const refreshedOnError = useRef(false)

  const send = useCallback(
    (seconds: number, { beacon = false } = {}) => {
      lastSent.current = seconds
      const body = JSON.stringify({ lessonId, position: Math.round(seconds) })
      if (beacon && "sendBeacon" in navigator) {
        navigator.sendBeacon(PROGRESS_URL, new Blob([body], { type: "application/json" }))
        return
      }
      fetch(PROGRESS_URL, { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true })
        .then((response) => (response.ok ? response.json() : null))
        .then((data: { completed?: boolean } | null) => {
          // Al completarse sola (90 %), se refresca el temario y el porcentaje.
          if (data?.completed && !completedRef.current) {
            completedRef.current = true
            router.refresh()
          }
        })
        .catch(() => undefined)
    },
    [lessonId, router],
  )

  const onTime = useCallback(
    (seconds: number) => {
      position.current = seconds
      if (Math.abs(seconds - lastSent.current) >= SEND_EVERY_SECONDS) send(seconds)
    },
    [send],
  )

  const flush = useCallback(
    (seconds = position.current, beacon = false) => {
      if (Math.round(seconds) !== Math.round(lastSent.current)) send(seconds, { beacon })
    },
    [send],
  )

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush(position.current, true)
    }
    const onPageHide = () => flush(position.current, true)
    document.addEventListener("visibilitychange", onHide)
    window.addEventListener("pagehide", onPageHide)
    return () => {
      document.removeEventListener("visibilitychange", onHide)
      window.removeEventListener("pagehide", onPageHide)
      flush(position.current, true)
    }
  }, [flush])

  if (playback.mode === "dev") {
    return (
      <DevVideoPlayer
        poster={poster}
        posterPosition={posterPosition}
        durationSeconds={playback.durationSeconds}
        startAt={startAt}
        label={label}
        onTime={onTime}
        onPause={(seconds) => {
          position.current = seconds
          flush(seconds)
        }}
      />
    )
  }

  if (playback.mode === "unavailable") {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 border border-border bg-card px-6 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full border border-accent/30 bg-accent/10">
          <Clock className="h-6 w-6 text-accent" />
        </span>
        <p className="font-heading text-2xl font-bold uppercase tracking-tight text-foreground">
          {playback.reason === "processing" ? "Video en procesamiento" : "Video próximamente"}
        </p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {playback.reason === "processing"
            ? "La clase se está preparando. Volvé a intentar en unos minutos."
            : "Esta clase todavía no tiene video disponible."}
        </p>
      </div>
    )
  }

  const thumbnail = `https://customer-${playback.customerCode}.cloudflarestream.com/${playback.token}/thumbnails/thumbnail.jpg?time=1s&height=720`

  return (
    <div className="relative aspect-video w-full overflow-hidden border border-border bg-black">
      <Stream
        src={playback.token}
        customerCode={playback.customerCode}
        streamRef={streamRef}
        controls
        responsive
        preload="metadata"
        poster={thumbnail}
        primaryColor="#d6b04c"
        letterboxColor="black"
        startTime={startAt > 5 ? startAt : undefined}
        title={label}
        onTimeUpdate={() => onTime(streamRef.current?.currentTime ?? 0)}
        onPause={() => flush(streamRef.current?.currentTime ?? position.current)}
        onEnded={() => flush(streamRef.current?.duration ?? position.current)}
        onError={() => {
          // Token vencido (pestaña abierta muchas horas): se pide uno nuevo una vez.
          if (refreshedOnError.current) return
          refreshedOnError.current = true
          router.refresh()
        }}
      />
    </div>
  )
}
