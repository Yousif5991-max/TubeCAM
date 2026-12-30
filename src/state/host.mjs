/**
 * What the device provides. In the installed app these calls go to the Android
 * side through `TubeHost`; in a browser they fall back to what the page can do.
 * The API key only ever goes to Android's encrypted storage or stays in memory.
 */

/* global document */

const bridge = () => globalThis.TubeHost ?? null;
const memory = new Map();
const corruptKeys = new Set();
let storageFallback = false;

export const isInstalled = Boolean(bridge());
export const isStorageFallback = () => storageFallback;
export const getStorageStatus = () => ({ fallback: storageFallback, corruptKeys: [...corruptKeys] });

export function clearStorageNotice(key) {
  if (key === undefined) corruptKeys.clear();
  else corruptKeys.delete(key);
}

export function loadLocal(key, fallback) {
  let text;
  try {
    const host = bridge();
    text = host ? host.load(key) : globalThis.localStorage.getItem(`tubecam.${key}`);
  } catch {
    storageFallback = true;
    return memory.get(key) ?? fallback;
  }
  if (!text) {
    corruptKeys.delete(key);
    return fallback;
  }
  try {
    const parsed = JSON.parse(text);
    corruptKeys.delete(key);
    return parsed;
  } catch {
    corruptKeys.add(key);
    return memory.get(key) ?? fallback;
  }
}

/** Saves a value locally. Returns true if persisted, false if stored in memory fallback only. */
export function saveLocal(key, value) {
  memory.set(key, value);
  try {
    const host = bridge();
    const text = JSON.stringify(value);
    if (host) host.save(key, text);
    else globalThis.localStorage.setItem(`tubecam.${key}`, text);
    storageFallback = false;
    corruptKeys.delete(key);
    return true;
  } catch {
    storageFallback = true;
    return false;
  }
}

export const readSecret = name => {
  const host = bridge();
  return host ? host.readSecret(name) || '' : memory.get(`secret.${name}`) ?? '';
};

export function writeSecret(name, value) {
  const host = bridge();
  if (host) host.writeSecret(name, value);
  else memory.set(`secret.${name}`, value);
}

/** Resolves to 'saved', or 'unavailable' where the page may not write files. */
export async function saveFile(name, text) {
  const host = bridge();
  if (host) return host.saveFile(name, text) ? 'saved' : 'unavailable';
  // A page inside a sandboxed frame has no way to write a file.
  if (globalThis.origin === 'null' && globalThis.self !== globalThis.top) return 'unavailable';
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'saved';
}

export async function copyText(text) {
  const host = bridge();
  if (host?.copy) return host.copy(text);
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;opacity:0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

let pickSeq = 1;
const pendingPicks = new Map();

function ensurePickCallback() {
  if (globalThis.__tubecamPickBound) return;
  globalThis.__tubecamPickBound = true;
  globalThis.TubeHostFilePicked = (id, token, name, size, error) => {
    const resolve = pendingPicks.get(id);
    if (!resolve) return;
    pendingPicks.delete(id);
    resolve({ token, name, size, error });
  };
}

/**
 * Picks a local CAD/STL file natively on Android via ContentResolver (works on
 * Samsung My Files, Google Files, Downloads & USB OTG with setAllowContentAccess=false).
 * Returns `{ useInput: true }` on web/PC, `null` if cancelled, or `{ name, bytes, size }`.
 */
export async function pickLocalFile() {
  const host = bridge();
  if (!host || typeof host.pickFile !== 'function') return { useInput: true };
  ensurePickCallback();
  const id = pickSeq++;
  const meta = await new Promise(resolve => {
    pendingPicks.set(id, resolve);
    host.pickFile(id);
  });
  if (meta.error === 'cancelled') return null;
  if (meta.error || !meta.token) throw new Error(meta.error || 'Could not read selected file.');
  const res = await fetch(`https://appassets.androidplatform.net/__picked/${meta.token}`);
  if (!res.ok) throw new Error(`Could not load picked file bytes (HTTP ${res.status}).`);
  const buf = await res.arrayBuffer();
  return { name: meta.name || 'imported.step', bytes: new Uint8Array(buf), size: buf.byteLength };
}
