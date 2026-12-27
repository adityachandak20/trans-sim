export interface WebGPUInitResult {
  supported: boolean;
  device: GPUDevice | null;
  adapterInfo: string;
  reason?: string;
}

/**
 * Initializes the WebGPU adapter and device, with graceful fallback reporting
 * and device-loss handler registration.
 */
export async function initWebGPUDevice(
  onDeviceLost?: (reason: string) => void
): Promise<WebGPUInitResult> {
  if (typeof navigator === 'undefined' || !('gpu' in navigator) || !navigator.gpu) {
    return {
      supported: false,
      device: null,
      adapterInfo: 'Unavailable',
      reason: 'WebGPU API is not available in this browser.',
    };
  }

  try {
    const adapter = await navigator.gpu.requestAdapter({
      powerPreference: 'high-performance',
    });
    if (!adapter) {
      return {
        supported: false,
        device: null,
        adapterInfo: 'No GPU Adapter',
        reason: 'Could not acquire a WebGPU adapter.',
      };
    }

    const device = await adapter.requestDevice();
    device.lost.then((info) => {
      onDeviceLost?.(info.message || `WebGPU device lost (${info.reason})`);
    });

    const info = adapter.info;
    const label = [info?.vendor, info?.architecture, info?.description]
      .filter(Boolean)
      .join(' ')
      .trim();

    return {
      supported: true,
      device,
      adapterInfo: label || 'WebGPU Hardware Adapter',
    };
  } catch (err) {
    return {
      supported: false,
      device: null,
      adapterInfo: 'Initialization Failed',
      reason: err instanceof Error ? err.message : 'Unknown WebGPU error',
    };
  }
}
