import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Eraser } from 'lucide-react'

export interface UnterschriftHandle {
  /** PNG als Data-URL, null wenn nichts gezeichnet wurde. */
  bild: () => string | null
}

const BREITE = 640
const HOEHE = 200

/** Unterschriftsfeld für Finger, Stift und Maus. */
export const Unterschrift = forwardRef<UnterschriftHandle, { onGeaendert?: (leer: boolean) => void }>(function Unterschrift({ onGeaendert }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const zeichnet = useRef(false)
  const [leer, setLeer] = useState(true)

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.lineWidth = 2.6
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#1B1D21'
  }, [])

  useImperativeHandle(ref, () => ({ bild: () => (leer ? null : (canvas.current?.toDataURL('image/png') ?? null)) }), [leer])

  const punkt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * BREITE, y: ((e.clientY - r.top) / r.height) * HOEHE }
  }

  const beginnen = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    e.currentTarget.setPointerCapture(e.pointerId)
    zeichnet.current = true
    const p = punkt(e)
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    // Ein Punkt ohne Bewegung soll sichtbar sein.
    ctx.lineTo(p.x + 0.1, p.y + 0.1)
    ctx.stroke()
    if (leer) {
      setLeer(false)
      onGeaendert?.(false)
    }
  }

  const ziehen = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!zeichnet.current) return
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const p = punkt(e)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
  }

  const loeschen = () => {
    canvas.current?.getContext('2d')?.clearRect(0, 0, BREITE, HOEHE)
    setLeer(true)
    onGeaendert?.(true)
  }

  return (
    <div>
      <div className="relative rounded-knopf border border-linie-stark bg-white">
        <canvas
          ref={canvas}
          width={BREITE}
          height={HOEHE}
          className="block h-40 w-full touch-none rounded-knopf"
          onPointerDown={beginnen}
          onPointerMove={ziehen}
          onPointerUp={() => (zeichnet.current = false)}
          onPointerCancel={() => (zeichnet.current = false)}
          aria-label="Unterschriftsfeld"
          role="img"
        />
        <div className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-dashed border-linie-stark" />
        {leer && <p className="pointer-events-none absolute inset-x-0 bottom-2.5 text-center text-sm text-grau-hell">Hier unterschreiben</p>}
      </div>
      {!leer && (
        <button type="button" onClick={loeschen} className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-grau hover:text-graphit">
          <Eraser className="h-4 w-4" strokeWidth={1.7} />
          Neu unterschreiben
        </button>
      )}
    </div>
  )
})
