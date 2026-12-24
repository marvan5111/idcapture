/** Pixel data in RGBA order, same layout as the browser's ImageData. */
export interface Frame { width: number; height: number; data: Uint8ClampedArray | Uint8Array }

export interface Rect { x: number; y: number; w: number; h: number }

export type IssueCode = 'no_frame' | 'too_dark' | 'not_in_frame' | 'move_closer' | 'blurry' | 'glare'

export interface Metrics {
  /** mean brightness 0-255 inside the guide */
  brightness: number
  /** variance of the Laplacian inside the guide (higher = sharper) */
  sharpness: number
  /** share of guide pixels that are nearly white (0-1) */
  glare: number
  /** share of all strong edges that lie inside the guide (0-1) */
  edgeInside: number
  /** share of the guide area covered by the box around the edges inside it (0-1) */
  coverage: number
  /** share of guide pixels that are strong edges (text and borders on a card) */
  edgeDensity: number
}

export interface Assessment { ok: boolean; issues: IssueCode[]; metrics: Metrics }

export type Mode = 'id' | 'selfie'

export type CameraErrorCode =
  | 'insecure_context' | 'unsupported' | 'permission_denied' | 'no_camera' | 'camera_in_use' | 'in_app_browser' | 'unknown'

export interface CaptureResult { blob: Blob; width: number; height: number; metrics: Metrics }
