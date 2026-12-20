"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import { Maximize, Pause, Play, Settings, Volume2 } from "lucide-react"

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = Math.floor(totalSeconds % 60)
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
}

/**
 * SOLO DESARROLLO: reemplaza al reproductor de Cloudflare cuando no hay
 * credenciales. Simula la reproducción y emite los mismos eventos de tiempo,
 * así el registro de progreso se prueba de punta a punta sin video real.
 */
export function DevVideoPlayer({
  poster,
  posterPosition,
  durationSeconds,
  startAt,
  label,
  onTime,
  onPause,
}: {
  poster: string | null
  posterPosition: string
  durationSeconds: number
  startAt: number
  label: string
  onTime: (seconds: number) => void
  onPause: (seconds: number) => void
}) {
  const total = Math.max(1, durationSeconds)
  const [playing, setPlaying] = useState(false)
  const [elapsed, setElapsed] = useState(Math.min(startAt, total))
  const [speed, setSpeed] = useState(1)
  const elapsedRef = useRef(elapsed)
  elapsedRef.current = elapsed

  useEffect(() => {
    if (!playing) return
    // El simulador avanza 1 s por tick × velocidad (8× para probar el 90 % rápido).
    const id = setInterval(() => setElapsed((value) => Math.min(total, value + speed)), 1000)
    return () => clearInterval(id)
  }, [playing, total, speed])

  useEffect(() => {
    onTime(elapsed)
    if (elapsed >= total && playing) {
      setPlaying(false)
      onPause(total)
    }
  }, [elapsed, total, playing, onTime, onPause])

  const percent = (elapsed / total) * 100
  const toggle = () => {
    if (playing) onPause(elapsedRef.current)
    setPlaying((value) => !value)
  }

  return (
    <div className="group relative aspect-video w-full overflow-hidden border border-border bg-black">
      {poster && (
        <Image
          src={poster}
          alt=""
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 70vw"
          className={`pointer-events-none object-cover transition-all duration-700 ${playing ? "scale-100 opacity-90" : "scale-105 opacity-50"}`}
          style={{ objectPosition: posterPosition }}
        />
      )}
      <div className={`absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40 transition-opacity ${playing ? "opacity-60" : "opacity-100"}`} />

      <p className={`absolute left-6 top-5 text-xs font-semibold uppercase tracking-[0.25em] text-white/80 transition-opacity ${playing ? "opacity-0 group-hover:opacity-100" : ""}`}>
        {label}
      </p>
      <span className="absolute right-5 top-5 border border-accent/40 bg-black/60 px-2.5 py-1 text-[10px] uppercase tracking-[0.2em] text-accent backdrop-blur">
        Reproductor de desarrollo · sin Cloudflare
      </span>

      {!playing && (
        <button
          type="button"
          onClick={toggle}
          aria-label="Reproducir"
          className="absolute left-1/2 top-1/2 flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-[0_0_80px_rgba(214,176,76,0.4)] transition-transform hover:scale-110"
        >
          <Play className="ml-1 h-8 w-8" fill="currentColor" />
        </button>
      )}

      <div className={`absolute inset-x-0 bottom-0 px-5 pb-4 pt-10 transition-opacity ${playing ? "opacity-0 group-hover:opacity-100" : "opacity-100"}`}>
        <div
          role="slider"
          aria-label="Progreso del video"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={Math.round(elapsed)}
          tabIndex={0}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            const next = Math.round(((event.clientX - rect.left) / rect.width) * total)
            setElapsed(next)
            onPause(next)
          }}
          className="group/bar relative h-1 w-full cursor-pointer bg-white/20 transition-all hover:h-1.5"
        >
          <div className="absolute inset-y-0 left-0 bg-accent" style={{ width: `${percent}%` }} />
          <div
            className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent opacity-0 transition-opacity group-hover/bar:opacity-100"
            style={{ left: `${percent}%` }}
          />
        </div>
        <div className="mt-3 flex items-center gap-5 text-white/85">
          <button type="button" onClick={toggle} aria-label={playing ? "Pausar" : "Reproducir"}>
            {playing ? <Pause className="h-5 w-5" fill="currentColor" /> : <Play className="h-5 w-5" fill="currentColor" />}
          </button>
          <Volume2 className="h-5 w-5" />
          <span className="text-xs tabular-nums">
            {formatTime(elapsed)} / {formatTime(total)}
          </span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => setSpeed((value) => (value === 1 ? 8 : value === 8 ? 32 : 1))}
            className="text-xs font-semibold tabular-nums"
            title="Velocidad de simulación"
          >
            {speed}x
          </button>
          <Settings className="h-5 w-5" />
          <Maximize className="h-5 w-5" />
        </div>
      </div>
    </div>
  )
}
