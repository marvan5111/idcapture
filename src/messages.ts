import type { CameraErrorCode, IssueCode } from './types'

export const issueMessages: Record<IssueCode, string> = {
  no_frame: 'Waiting for the camera...',
  too_dark: 'Too dark. Move to a brighter place.',
  not_in_frame: 'Place the ID inside the frame.',
  move_closer: 'Move closer so the ID fills the frame.',
  blurry: 'Hold still. The image is blurry.',
  glare: 'Reduce the glare. Tilt the ID slightly.',
}

export const cameraMessages: Record<CameraErrorCode, string> = {
  insecure_context: 'The camera only works on a secure (https) page.',
  unsupported: 'This browser cannot access the camera. Try Chrome or Safari.',
  permission_denied: 'Camera access was blocked. Allow the camera in your browser settings and try again.',
  no_camera: 'No camera was found on this device.',
  camera_in_use: 'The camera is being used by another app. Close it and try again.',
  in_app_browser: 'This in-app browser may block the camera. Open the link in Chrome or Safari.',
  unknown: 'Could not start the camera. Please try again.',
}
