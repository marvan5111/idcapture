import { useCallback, useEffect, useRef, useState } from 'react'
import { cameraMessages } from './messages'
import { CameraError, detectInAppBrowser } from './camera'
import { Capturer, type Feedback } from './capture'
import { defaultGuide } from './quality'
import type { CameraErrorCode, CaptureResult, Mode } from './types'

export interface UseIdCaptureOptions {
  mode?: Mode
  onCapture: (r: CaptureResult) => void
  /** show a manual "Take photo" button after this many ms without an automatic capture (default 12000) */
  manualAfterMs?: number
}

export function useIdCapture({ mode = 'id', onCapture, manualAfterMs = 12000 }: UseIdCaptureOptions) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const capturer = useRef<Capturer | null>(null)
  const cb = useRef(onCapture); cb.current = onCapture
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [error, setError] = useState<CameraErrorCode | null>(null)
  const [done, setDone] = useState(false)
  const [manual, setManual] = useState(false)

  const start = useCallback(async () => {
    if (!videoRef.current) return
    setError(null); setDone(false); setManual(false)
    const c = new Capturer({
      video: videoRef.current, mode,
      onFeedback: setFeedback,
      onCapture: (r) => { setDone(true); c.stop(); cb.current(r) },
    })
    capturer.current = c
    try { await c.start() } catch (e) { setError(e instanceof CameraError ? e.code : 'unknown') }
  }, [mode])

  const stop = useCallback(() => capturer.current?.stop(), [])

  const takePhoto = useCallback(async () => {
    const c = capturer.current
    if (!c) return
    const r = await c.captureNow()
    setDone(true); c.stop(); cb.current(r)
  }, [])

  useEffect(() => {
    void start()
    const t = setTimeout(() => setManual(true), manualAfterMs)
    return () => { clearTimeout(t); capturer.current?.stop() }
  }, [start, manualAfterMs])

  return { videoRef, feedback, error, done, manual: manual && !done && !error, start, stop, takePhoto }
}

export interface IdCaptureProps extends UseIdCaptureOptions { className?: string }

/** Camera view with a guide frame, live feedback text, an error panel with a retry button, and a manual fallback button. */
export function IdCapture(props: IdCaptureProps) {
  const { videoRef, feedback, error, manual, start, takePhoto } = useIdCapture(props)
  const guide = defaultGuide(1000, 1000, props.mode ?? 'id')
  const ok = feedback?.ok
  return (
    <div className={props.className} style={{ position: 'relative', background: '#000' }} data-testid="idcapture">
      <video ref={videoRef} playsInline muted style={{ width: '100%', display: 'block' }} />
      {!error && (
        <div aria-hidden style={{
          position: 'absolute', left: `${guide.x / 10}%`, top: `${guide.y / 10}%`, width: `${guide.w / 10}%`, height: `${guide.h / 10}%`,
          border: `3px solid ${ok ? '#22c55e' : '#fff'}`, borderRadius: 12, boxShadow: '0 0 0 9999px rgba(0,0,0,.45)', pointerEvents: 'none',
        }} />
      )}
      <div role="status" aria-live="polite" data-testid="idcapture-message"
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 12, color: '#fff', background: 'rgba(0,0,0,.6)', textAlign: 'center' }}>
        {error ? cameraMessages[error] : feedback?.message ?? 'Starting camera...'}
        {error && <div><button onClick={() => void start()}>Try again</button></div>}
        {manual && !error && <div><button onClick={() => void takePhoto()}>Take photo</button></div>}
      </div>
    </div>
  )
}

export { detectInAppBrowser }
