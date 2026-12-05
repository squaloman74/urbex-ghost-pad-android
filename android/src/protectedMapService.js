import { encryptVaultPayload, decryptVaultPayload } from '../../shared/crypto/vaultCrypto.js';

const STORAGE_KEY = 'urbex_ghost_vault_v1';
const memoryStorage = new Map();

const localStore = {
  async getItem(k) {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(k);
    return memoryStorage.get(k) || null;
  },
  async setItem(k, v) {
    if (typeof localStorage !== 'undefined') localStorage.setItem(k, v);
    else memoryStorage.set(k, v);
  },
  async removeItem(k) {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(k);
    else memoryStorage.delete(k);
  }
};

export function isValidCoord(lat, lng) {
  const nLat = Number(lat);
  const nLng = Number(lng);
  return !Number.isNaN(nLat) && !Number.isNaN(nLng) &&
    nLat >= -90 && nLat <= 90 && nLng >= -180 && nLng <= 180;
}

export async function saveEncryptedPlaces(places, pinOrPassword) {
  if (!pinOrPassword || pinOrPassword.length < 4) {
    throw new Error('Inserisci un PIN o password di almeno 4 caratteri.');
  }
  const envelope = await encryptVaultPayload(
    { places, savedAt: Date.now() },
    pinOrPassword
  );
  await localStore.setItem(STORAGE_KEY, JSON.stringify(envelope));
  return envelope;
}

export async function loadDecryptedPlaces(pinOrPassword) {
  const raw = await localStore.getItem(STORAGE_KEY);
  if (!raw) return [];
  const envelope = JSON.parse(raw);
  const decrypted = await decryptVaultPayload(envelope, pinOrPassword);
  return Array.isArray(decrypted.places) ? decrypted.places : [];
}

export async function exportEncryptedBackup(pinOrPassword) {
  const raw = await localStore.getItem(STORAGE_KEY);
  if (!raw) throw new Error('Nessun archivio cifrato da esportare.');
  // Verifica che il PIN corrisponda prima di esportare
  await loadDecryptedPlaces(pinOrPassword);
  return raw;
}

export async function importEncryptedBackup(rawJson, pinOrPassword) {
  const envelope = JSON.parse(rawJson);
  const decrypted = await decryptVaultPayload(envelope, pinOrPassword);
  if (!Array.isArray(decrypted.places)) {
    throw new Error('Backup cifrato non valido.');
  }
  await saveEncryptedPlaces(decrypted.places, pinOrPassword);
  return decrypted.places;
}

export async function wipeEncryptedVault() {
  await localStore.removeItem(STORAGE_KEY);
}

// Naviga su Google Maps usando il punto di approccio (approach) se presente, altrimenti il target
export function buildSafeGoogleMapsUrl(place, mode = 'pin') {
  const coords = place?.approach && isValidCoord(place.approach.lat, place.approach.lng)
    ? place.approach
    : place?.target;

  if (!coords || !isValidCoord(coords.lat, coords.lng)) {
    throw new Error('Coordinate non valide.');
  }

  const lat = Number(coords.lat);
  const lng = Number(coords.lng);

  if (mode === 'directions') {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

// Timer Auto-Lock su inattività
export function createAutoLockTimer(timeoutSeconds, onLock) {
  let timerId = null;
  const ms = Math.max(10, Number(timeoutSeconds) || 45) * 1000;

  function reset() {
    if (timerId) clearTimeout(timerId);
    timerId = setTimeout(() => {
      if (typeof onLock === 'function') onLock();
    }, ms);
  }

  function stop() {
    if (timerId) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  reset();
  return { reset, stop };
}
