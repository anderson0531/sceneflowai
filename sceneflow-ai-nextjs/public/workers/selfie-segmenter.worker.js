/**
 * Dedicated Off-Thread AI Selfie Segmentation Web Worker
 *
 * Runs MediaPipe Tasks Vision (`ImageSegmenter` + `selfie_segmenter_landscape.tflite` 256x144 float16)
 * completely off the browser's main UI & MediaRecorder thread so live camera preview and 30fps
 * video recording never stall or drop frames.
 *
 * Protocol:
 *  Main -> Worker:
 *    { type: 'init' }
 *    { type: 'frame', bitmap: ImageBitmap, timestampMs: number }
 *    { type: 'close' }
 *  Worker -> Main:
 *    { type: 'ready', delegate: 'GPU' | 'CPU' }
 *    { type: 'mask', width: number, height: number, buffer: ArrayBuffer, inferenceMs: number, delegate: string }
 *    { type: 'error', message: string }
 */

const TASKS_VISION_VERSION = '0.10.18'
const VISION_ESM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/vision_bundle.mjs`
const VISION_WASM_DIR = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`
const SELFIE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter_landscape/float16/latest/selfie_segmenter_landscape.tflite'

let segmenter = null
let activeDelegate = 'CPU'
let lastTimestampMs = 0
let emaBuffer = null
let invertSingleMask = false
let preferredMaskIndex = 0
let isInitializing = false

async function initSegmenter() {
  if (segmenter || isInitializing) return
  isInitializing = true
  try {
    const visionMod = await import(VISION_ESM_URL)
    const FilesetResolver = visionMod.FilesetResolver
    const ImageSegmenter = visionMod.ImageSegmenter
    if (!FilesetResolver || !ImageSegmenter) {
      throw new Error('MediaPipe Tasks Vision exports unavailable')
    }

    const vision = await FilesetResolver.forVisionTasks(VISION_WASM_DIR)

    // Prefer GPU delegate inside worker when supported (Chrome/Edge OffscreenCanvas WebGL2),
    // cleanly falling back to WASM XNNPACK SIMD CPU delegate (still 100% off main thread!).
    try {
      segmenter = await ImageSegmenter.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: SELFIE_MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      })
      activeDelegate = 'GPU'
    } catch {
      segmenter = await ImageSegmenter.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: SELFIE_MODEL_URL,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      })
      activeDelegate = 'CPU'
    }

    // Detect mask polarity from model labels so person is always 1.0 and background is always 0.0
    try {
      const labels = typeof segmenter.getLabels === 'function' ? segmenter.getLabels() : []
      if (Array.isArray(labels) && labels.length >= 2) {
        const personIdx = labels.findIndex((l) => String(l || '').toLowerCase() !== 'background')
        preferredMaskIndex = personIdx >= 0 ? personIdx : 1
        invertSingleMask = false
      } else if (Array.isArray(labels) && labels.length === 1) {
        preferredMaskIndex = 0
        invertSingleMask = String(labels[0] || '').toLowerCase() === 'background'
      }
    } catch {
      preferredMaskIndex = 0
      invertSingleMask = false
    }

    self.postMessage({ type: 'ready', delegate: activeDelegate })
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err && err.message ? String(err.message) : 'Failed to initialize AI background worker',
    })
  } finally {
    isInitializing = false
  }
}

function handleFrame(bitmap, timestampMs) {
  if (!segmenter || !bitmap) {
    try {
      if (bitmap && typeof bitmap.close === 'function') bitmap.close()
    } catch {
      // Ignore
    }
    return
  }

  const start = performance.now()
  let result = null
  try {
    // MediaPipe VIDEO mode requires strictly monotonically increasing integer timestamps
    const rawTs = Math.floor(typeof timestampMs === 'number' && Number.isFinite(timestampMs) ? timestampMs : start)
    const safeTs = rawTs > lastTimestampMs ? rawTs : lastTimestampMs + 1
    lastTimestampMs = safeTs

    result = segmenter.segmentForVideo(bitmap, safeTs)
    const masks = result && result.confidenceMasks
    if (!masks || masks.length === 0) return

    const idx = masks.length > 1 ? Math.min(preferredMaskIndex || 1, masks.length - 1) : 0
    const maskObj = masks[idx]
    const w = maskObj.width
    const h = maskObj.height
    const floats = maskObj.getAsFloat32Array()
    const total = w * h

    if (!emaBuffer || emaBuffer.length !== total) {
      emaBuffer = new Float32Array(total)
      for (let i = 0; i < total; i++) {
        const raw = floats[i]
        emaBuffer[i] = masks.length === 1 && invertSingleMask ? 1 - raw : raw
      }
    } else {
      // Responsive temporal EMA (78% current / 22% previous): eliminates edge flicker with <1 frame lag
      const shouldInvert = masks.length === 1 && invertSingleMask
      for (let i = 0; i < total; i++) {
        const raw = floats[i]
        const v = shouldInvert ? 1 - raw : raw
        emaBuffer[i] = emaBuffer[i] * 0.22 + v * 0.78
      }
    }

    const packed = new Uint8Array(total)
    for (let i = 0; i < total; i++) {
      const clamped = emaBuffer[i] < 0 ? 0 : emaBuffer[i] > 1 ? 1 : emaBuffer[i]
      packed[i] = (clamped * 255 + 0.5) | 0
    }

    const inferenceMs = performance.now() - start
    self.postMessage(
      {
        type: 'mask',
        width: w,
        height: h,
        buffer: packed.buffer,
        inferenceMs,
        delegate: activeDelegate,
      },
      [packed.buffer]
    )
  } catch (err) {
    self.postMessage({
      type: 'frame_error',
      message: err && err.message ? String(err.message) : 'Segmentation frame error',
    })
  } finally {
    // CRITICAL: Explicitly close MediaPipe masks, result, and transferred ImageBitmap to prevent WASM/GPU leaks
    try {
      if (result && Array.isArray(result.confidenceMasks)) {
        for (let i = 0; i < result.confidenceMasks.length; i++) {
          if (typeof result.confidenceMasks[i].close === 'function') {
            result.confidenceMasks[i].close()
          }
        }
      }
      if (result && typeof result.close === 'function') {
        result.close()
      }
    } catch {
      // Ignore cleanup errors
    }
    try {
      if (bitmap && typeof bitmap.close === 'function') {
        bitmap.close()
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}

self.onmessage = (event) => {
  const data = event && event.data
  if (!data || typeof data !== 'object') return

  if (data.type === 'init') {
    void initSegmenter()
  } else if (data.type === 'frame') {
    handleFrame(data.bitmap, data.timestampMs)
  } else if (data.type === 'reset') {
    emaBuffer = null
  } else if (data.type === 'close') {
    try {
      if (segmenter && typeof segmenter.close === 'function') {
        segmenter.close()
      }
    } catch {
      // Ignore
    }
    segmenter = null
    emaBuffer = null
    self.close()
  }
}
