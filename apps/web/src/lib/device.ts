const KEY = "aarti-device-id";

/** A random id per browser profile. It identifies the host across reconnects and carries no personal data. */
export function deviceId(): string {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    // NOTE: Private browsing can block storage, so a per-load id keeps the app usable as a guest.
    return crypto.randomUUID();
  }
}
