import type { CameraErrorCode } from './types'

export class CameraError extends Error {
  constructor(public code: CameraErrorCode, public cause?: unknown) {
    super(code)
    this.name = 'CameraError'
  }
}

export interface Env {
  isSecureContext: boolean
  mediaDevices?: { getUserMedia?: (c: MediaStreamConstraints) => Promise<MediaStream> }
  userAgent: string
}

export function browserEnv(): Env {
  return { isSecureContext: window.isSecureContext, mediaDevices: navigator.mediaDevices, userAgent: navigator.userAgent }
}

/** Names of common in-app browsers that often restrict camera access. Based on their user-agent tokens. */
const IN_APP: Array<[RegExp, string]> = [
  [/FBAN|FBAV|FB_IAB/i, 'Facebook'], [/Instagram/i, 'Instagram'], [/Line\//i, 'Line'],
  [/MicroMessenger/i, 'WeChat'], [/Snapchat/i, 'Snapchat'], [/LinkedInApp/i, 'LinkedIn'], [/Twitter/i, 'Twitter'],
]

export function detectInAppBrowser(userAgent: string): string | null {
  for (const [re, name] of IN_APP) if (re.test(userAgent)) return name
  return null
}

export function classifyCameraError(err: unknown, env: Env): CameraErrorCode {
  const name = (err as { name?: string } | null)?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return detectInAppBrowser(env.userAgent) ? 'in_app_browser' : 'permission_denied'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'no_camera'
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'camera_in_use'
  return 'unknown'
}

export interface OpenOptions { facing?: 'environment' | 'user'; idealWidth?: number; idealHeight?: number }

/**
 * Opens the camera. If the ideal constraints cannot be met it retries once with no constraints,
 * because some low-end Android phones reject facingMode or a resolution outright.
 */
export async function openCamera(opts: OpenOptions = {}, env: Env = browserEnv()): Promise<MediaStream> {
  if (!env.isSecureContext) throw new CameraError('insecure_context')
  if (!env.mediaDevices?.getUserMedia) throw new CameraError('unsupported')
  const get = env.mediaDevices.getUserMedia.bind(env.mediaDevices)
  const strict: MediaStreamConstraints = {
    audio: false,
    video: { facingMode: { ideal: opts.facing ?? 'environment' }, width: { ideal: opts.idealWidth ?? 1280 }, height: { ideal: opts.idealHeight ?? 720 } },
  }
  try {
    return await get(strict)
  } catch (e) {
    if ((e as { name?: string })?.name === 'OverconstrainedError' || (e as { name?: string })?.name === 'ConstraintNotSatisfiedError') {
      try { return await get({ audio: false, video: true }) } catch (e2) { throw new CameraError(classifyCameraError(e2, env), e2) }
    }
    throw new CameraError(classifyCameraError(e, env), e)
  }
}

export function stopStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((t) => t.stop())
}
