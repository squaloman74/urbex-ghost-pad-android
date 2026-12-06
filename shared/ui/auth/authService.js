import { notifyAdminVerificationRequest } from '../notify/notifyService.js';
import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  serverTimestamp
} from 'firebase/firestore';

let appInstance = null;
let authInstance = null;
let dbInstance = null;

function withTimeout(promise, ms = 6000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))
  ]);
}

export function getMissingFirebaseConfigKeys(firebaseConfig) {
  const requiredKeys = ['apiKey', 'authDomain', 'projectId', 'messagingSenderId', 'appId'];
  if (!firebaseConfig || typeof firebaseConfig !== 'object') {
    return requiredKeys;
  }
  return requiredKeys.filter((key) => {
    const val = firebaseConfig[key];
    return typeof val !== 'string' || !val.trim() || val.trim().startsWith('INSERISCI_');
  });
}

export function isFirebaseConfigValid(firebaseConfig) {
  return getMissingFirebaseConfigKeys(firebaseConfig).length === 0;
}

export function formatFirebaseAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Questa email è già registrata. Usa il tab "Accedi".';
    case 'auth/invalid-email':
      return 'Indirizzo email non valido.';
    case 'auth/weak-password':
      return 'La password deve avere almeno 6 caratteri.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email o password non corretti.';
    case 'auth/api-key-not-valid':
    case 'auth/invalid-api-key':
      return 'API Key Firebase non valida: controlla firebase.config.js.';
    case 'auth/network-request-failed':
      return 'Errore di rete durante la connessione a Firebase.';
    case 'permission-denied':
      return 'Permessi Firestore insufficienti (account non ancora verificato o regole Firestore non aggiornate).';
    default:
      return err?.message || 'Errore imprevisto durante l\'autenticazione.';
  }
}

export function initClientFirebase(firebaseConfig) {
  const missing = getMissingFirebaseConfigKeys(firebaseConfig);
  if (missing.length > 0) {
    throw new Error(`Configurazione Firebase incompleta (campi mancanti o segnaposto: ${missing.join(', ')}).`);
  }

  if (!getApps().length) {
    appInstance = initializeApp(firebaseConfig);
  } else {
    appInstance = getApps()[0];
  }
  try {
    authInstance = initializeAuth(appInstance, {
      persistence: browserLocalPersistence
    });
  } catch {
    authInstance = getAuth(appInstance);
  }
  dbInstance = getFirestore(appInstance);
  return { app: appInstance, auth: authInstance, db: dbInstance };
}

export function getClientDb() {
  return dbInstance;
}

export function getClientAuth() {
  return authInstance;
}

export function isClientFirebaseReady() {
  return Boolean(appInstance && authInstance && dbInstance);
}

export async function registerUrbexAccount({ email, password, codename, platform, channelUrl, wantsVerified = true }) {
  if (!authInstance || !dbInstance) {
    throw new Error('Firebase non configurato: inserisci le chiavi reali in firebase.config.js.');
  }
  if (!codename || !codename.trim() || !channelUrl || !channelUrl.trim()) {
    throw new Error('Nomignolo e link al canale (YouTube/TikTok/IG) sono obbligatori.');
  }

  const normalizedEmail = email.trim().toLowerCase();
  const cleanCodename = codename.trim();
  const cleanPlatform = (platform || 'Social / Video').trim();
  const cleanChannelUrl = channelUrl.trim();
  const requestedVerified = Boolean(wantsVerified);
  const strongPassRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
  if (!strongPassRegex.test(password || '')) {
    throw new Error('Password troppo debole: usa almeno 8 caratteri con maiuscola, minuscola, numero e carattere speciale.');
  }

  let cred;
  try {
    cred = await createUserWithEmailAndPassword(authInstance, email.trim(), password);
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }

  const uid = cred.user.uid;

  try {
    await setDoc(doc(dbInstance, 'users', uid), {
      uid,
      email: normalizedEmail,
      codename: cleanCodename,
      platform: cleanPlatform,
      channelUrl: cleanChannelUrl,
      wantsVerified: requestedVerified,
      verified: false,
      banned: false,
      createdAt: serverTimestamp()
    });
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }

  await notifyAdminVerificationRequest({
    codename: cleanCodename,
    email: normalizedEmail,
    platform: cleanPlatform,
    channelUrl: cleanChannelUrl,
    wantsVerified: requestedVerified
  }).catch(() => {});

  return uid;
}

export async function loginUrbexAccount(email, password) {
  if (!authInstance) {
    throw new Error('Firebase non configurato: inserisci le chiavi reali in firebase.config.js.');
  }
  try {
    const cred = await signInWithEmailAndPassword(authInstance, email.trim(), password);
    return cred.user;
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function logoutUrbexAccount() {
  if (!authInstance) return;
  await signOut(authInstance);
}

export function watchUrbexSession(onSessionChange, onError) {
  if (!authInstance || !dbInstance) {
    throw new Error('Firebase non inizializzato.');
  }

  let unsubProfile = null;
  let claimRetryTimer = null;

  const clearTimersAndProfile = () => {
    if (claimRetryTimer) {
      clearTimeout(claimRetryTimer);
      claimRetryTimer = null;
    }
    if (unsubProfile) {
      unsubProfile();
      unsubProfile = null;
    }
  };

  return onAuthStateChanged(authInstance, async (user) => {
    clearTimersAndProfile();

    if (!user) {
      onSessionChange({ state: 'SIGNED_OUT', user: null, profile: null });
      return;
    }

    try {
      await withTimeout(user.getIdToken(true), 6000);
    } catch (_) {
      // Continua comunque col listener profilo
    }

    const profileRef = doc(dbInstance, 'users', user.uid);

    unsubProfile = onSnapshot(
      profileRef,
      async (snap) => {
        if (!snap.exists()) {
          onSessionChange({ state: 'NO_PROFILE', user, profile: null });
          return;
        }
        const profile = snap.data();
        if (profile.banned === true) {
          onSessionChange({ state: 'BANNED', user, profile });
          return;
        }
        if (claimRetryTimer) {
          clearTimeout(claimRetryTimer);
          claimRetryTimer = null;
        }

        if (profile.verified === true) {
          try {
            const tokenRes = await withTimeout(user.getIdTokenResult(true), 5000);
            if (tokenRes?.claims?.verified === true) {
              onSessionChange({ state: 'VERIFIED', user, profile });
            } else {
              // Ritenta breve refresh nel caso il custom claim sia appena stato applicato
              onSessionChange({ state: 'PENDING', user, profile, waitingClaims: true });
              claimRetryTimer = setTimeout(async () => {
                claimRetryTimer = null;
                try {
                  const retryRes = await withTimeout(user.getIdTokenResult(true), 5000);
                  if (retryRes?.claims?.verified === true) {
                    onSessionChange({ state: 'VERIFIED', user, profile });
                  } else {
                    onSessionChange({ state: 'PENDING', user, profile, waitingClaims: false });
                  }
                } catch (_) {
                  onSessionChange({ state: 'PENDING', user, profile, waitingClaims: false });
                }
              }, 1500);
            }
          } catch (_) {
            onSessionChange({ state: 'VERIFIED', user, profile });
          }
          return;
        }
        onSessionChange({ state: 'PENDING', user, profile });
      },
      (err) => {
        if (onError) onError(formatFirebaseAuthError(err));
      }
    );
  });
}

export async function fetchUserProfile(uid) {
  if (!dbInstance) return null;
  const snap = await getDoc(doc(dbInstance, 'users', uid));
  return snap.exists() ? snap.data() : null;
}



