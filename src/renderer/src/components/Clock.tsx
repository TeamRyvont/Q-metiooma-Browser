import { useEffect, useRef } from 'react'

/**
 * A live, round, iOS-style clock. The hands are moved straight on the DOM on
 * every animation frame (no React re-render), so the second hand sweeps
 * smoothly; the browser pauses the loop while the tab is hidden.
 */
export function AnalogClock({ size = 176 }: { size?: number }): React.JSX.Element {
  const hour = useRef<SVGGElement>(null)
  const minute = useRef<SVGGElement>(null)
  const second = useRef<SVGGElement>(null)

  useEffect(() => {
    let raf = 0
    const tick = (): void => {
      const d = new Date()
      const s = d.getSeconds() + d.getMilliseconds() / 1000
      const m = d.getMinutes() + s / 60
      const h = (d.getHours() % 12) + m / 60
      hour.current?.setAttribute('transform', `rotate(${h * 30} 50 50)`)
      minute.current?.setAttribute('transform', `rotate(${m * 6} 50 50)`)
      second.current?.setAttribute('transform', `rotate(${s * 6} 50 50)`)
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [])

  const ticks = Array.from({ length: 60 }, (_, i) => {
    const major = i % 5 === 0
    return (
      <line key={i} x1="50" y1={major ? 6.5 : 6.5} x2="50" y2={major ? 12 : 9} className={major ? 'ck-major' : 'ck-minor'} transform={`rotate(${i * 6} 50 50)`} />
    )
  })
  const numbers = Array.from({ length: 12 }, (_, i) => {
    const n = i + 1
    const a = (n * 30 * Math.PI) / 180
    return (
      <text key={n} x={50 + Math.sin(a) * 31} y={50 - Math.cos(a) * 31} className="ck-num" textAnchor="middle" dominantBaseline="central">
        {n}
      </text>
    )
  })

  return (
    <svg className="analog-clock" width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Clock">
      <circle cx="50" cy="50" r="48" className="ck-face" />
      {ticks}
      {numbers}
      <g ref={hour}>
        <line x1="50" y1="50" x2="50" y2="47" className="ck-hand ck-hour-stub" />
        <line x1="50" y1="47" x2="50" y2="27" className="ck-hand ck-hour" />
      </g>
      <g ref={minute}>
        <line x1="50" y1="50" x2="50" y2="47" className="ck-hand ck-hour-stub" />
        <line x1="50" y1="47" x2="50" y2="12" className="ck-hand ck-minute" />
      </g>
      <circle cx="50" cy="50" r="2.4" className="ck-cap" />
      <g ref={second}>
        <line x1="50" y1="60" x2="50" y2="9" className="ck-second" />
      </g>
      <circle cx="50" cy="50" r="1.4" className="ck-second-cap" />
      <circle cx="50" cy="50" r="0.6" className="ck-pin" />
    </svg>
  )
}
