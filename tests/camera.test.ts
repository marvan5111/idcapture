import { describe, expect, it, vi } from 'vitest'
import { CameraError, classifyCameraError, detectInAppBrowser, openCamera, type Env } from '../src/camera'
import { StabilityGate } from '../src/capture'

const err = (name: string) => Object.assign(new Error(name), { name })
const env = (over: Partial<Env> = {}): Env => ({ isSecureContext: true, userAgent: 'Mozilla/5.0 Chrome', mediaDevices: { getUserMedia: vi.fn() }, ...over })

describe('classifyCameraError', () => {
  it.each([
    ['NotAllowedError', 'permission_denied'], ['SecurityError', 'permission_denied'], ['NotFoundError', 'no_camera'],
    ['NotReadableError', 'camera_in_use'], ['AbortError', 'camera_in_use'], ['SomethingElse', 'unknown'],
  ])('%s -> %s', (name, code) => expect(classifyCameraError(err(name), env())).toBe(code))

  it('a blocked camera inside an in-app browser gets its own message', () => {
    expect(classifyCameraError(err('NotAllowedError'), env({ userAgent: 'Mozilla/5.0 ... Instagram 300.0' }))).toBe('in_app_browser')
  })
})

describe('detectInAppBrowser', () => {
  it('recognizes common in-app browsers and ignores normal ones', () => {
    expect(detectInAppBrowser('Mozilla/5.0 (iPhone) [FBAN/FBIOS;FBAV/400]')).toBe('Facebook')
    expect(detectInAppBrowser('Mozilla/5.0 MicroMessenger/8.0')).toBe('WeChat')
    expect(detectInAppBrowser('Mozilla/5.0 (Linux; Android 12) Chrome/120 Mobile Safari/537.36')).toBeNull()
  })
})

describe('openCamera', () => {
  it('refuses on an insecure page before asking the browser', async () => {
    const e = env({ isSecureContext: false })
    await expect(openCamera({}, e)).rejects.toMatchObject({ code: 'insecure_context' })
    expect(e.mediaDevices!.getUserMedia).not.toHaveBeenCalled()
  })
  it('reports an unsupported browser when mediaDevices is missing', async () => {
    await expect(openCamera({}, env({ mediaDevices: undefined }))).rejects.toMatchObject({ code: 'unsupported' })
  })
  it('retries without constraints when the phone rejects the ideal ones', async () => {
    const stream = {} as MediaStream
    const getUserMedia = vi.fn().mockRejectedValueOnce(err('OverconstrainedError')).mockResolvedValueOnce(stream)
    await expect(openCamera({}, env({ mediaDevices: { getUserMedia } }))).resolves.toBe(stream)
    expect(getUserMedia).toHaveBeenCalledTimes(2)
    expect(getUserMedia.mock.calls[1][0]).toEqual({ audio: false, video: true })
  })
  it('does not retry on a permission refusal', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(err('NotAllowedError'))
    const p = openCamera({}, env({ mediaDevices: { getUserMedia } }))
    await expect(p).rejects.toBeInstanceOf(CameraError)
    await expect(p).rejects.toMatchObject({ code: 'permission_denied' })
    expect(getUserMedia).toHaveBeenCalledTimes(1)
  })
  it('classifies a failure of the retry too', async () => {
    const getUserMedia = vi.fn().mockRejectedValueOnce(err('OverconstrainedError')).mockRejectedValueOnce(err('NotFoundError'))
    await expect(openCamera({}, env({ mediaDevices: { getUserMedia } }))).rejects.toMatchObject({ code: 'no_camera' })
  })
  it('asks for the back camera by default and the front camera for selfies', async () => {
    const getUserMedia = vi.fn().mockResolvedValue({} as MediaStream)
    await openCamera({}, env({ mediaDevices: { getUserMedia } }))
    await openCamera({ facing: 'user' }, env({ mediaDevices: { getUserMedia } }))
    expect((getUserMedia.mock.calls[0][0].video as MediaTrackConstraints).facingMode).toEqual({ ideal: 'environment' })
    expect((getUserMedia.mock.calls[1][0].video as MediaTrackConstraints).facingMode).toEqual({ ideal: 'user' })
  })
})

describe('StabilityGate', () => {
  it('needs consecutive good frames and restarts the count after a bad one', () => {
    const g = new StabilityGate(3)
    expect([true, true, false, true, true, true].map((x) => g.push(x))).toEqual([false, false, false, false, false, true])
  })
})
