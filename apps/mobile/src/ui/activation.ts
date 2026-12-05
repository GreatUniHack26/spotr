type DeviceIdStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

const deviceIdKey = 'spotr.activation-device.v1';

export function createActivationDeviceIdLoader(storage: DeviceIdStorage, generate: () => string) {
  let pending: Promise<string> | undefined;
  return () => pending ??= (async () => {
    const saved = await storage.getItem(deviceIdKey);
    if (saved) return saved;
    const deviceId = generate();
    await storage.setItem(deviceIdKey, deviceId);
    return deviceId;
  })().catch(error => {
    pending = undefined;
    throw error;
  });
}

export async function redeemActivationKey(
  baseUrl: string | undefined,
  input: string,
  getDeviceId: () => Promise<string>,
  allowHttp = false,
): Promise<string | null> {
  const key = input.trim().toUpperCase();
  if (!/^SPOTR(?:-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}){3}$/.test(key)) {
    return 'Enter the activation key from your signup. Keys look like SPOTR-XXXX-XXXX-XXXX.';
  }
  let endpoint: URL;
  try {
    endpoint = new URL('/api/activation/redeem', baseUrl);
    if (endpoint.protocol !== 'https:' && !(allowHttp && endpoint.protocol === 'http:')) throw new Error();
  } catch {
    return 'Activation isn’t configured in this build.';
  }

  let deviceId: string;
  try {
    deviceId = await getDeviceId();
  } catch {
    return 'Couldn’t save activation information on this device. Try again.';
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(endpoint.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, deviceId }),
      signal: controller.signal,
    });
    if (response.status === 429) return 'Too many attempts. Wait a minute and try again.';
    if (response.status === 400 || response.status === 404) return 'This key is invalid or has already been used.';
    if (response.ok) {
      const data: unknown = await response.json();
      if (data && typeof data === 'object' && 'ok' in data && data.ok === true) return null;
    }
    return 'Activation is temporarily unavailable. Try again.';
  } catch {
    return 'Couldn’t reach activation. Check your connection and try again.';
  } finally {
    clearTimeout(timeout);
  }
}
