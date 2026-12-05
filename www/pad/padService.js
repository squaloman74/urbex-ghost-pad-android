import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp
} from 'firebase/firestore';
import { getClientDb, getClientAuth } from '../auth/authService.js';

export function watchSpots(onSpots, onError) {
  const db = getClientDb();
  const q = query(collection(db, 'spots'), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      onSpots(items);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function createSpot({ codename, zone, status, danger, note, authorCodename }) {
  const db = getClientDb();
  const auth = getClientAuth();
  const uid = auth?.currentUser?.uid;
  if (!uid) throw new Error('Utente non autenticato.');

  return addDoc(collection(db, 'spots'), {
    codename: codename.trim(),
    zone: (zone || '').trim(),
    status: status || 'Libero',
    danger: (danger || '').trim(),
    note: (note || '').trim(),
    authorCodename: authorCodename || 'Ghost',
    authorUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

export async function setSpotStatus(spotId, status) {
  const db = getClientDb();
  await updateDoc(doc(db, 'spots', spotId), {
    status,
    updatedAt: serverTimestamp()
  });
}

export async function removeSpot(spotId) {
  const db = getClientDb();
  await deleteDoc(doc(db, 'spots', spotId));
}

export function watchSpotMessages(spotId, onMessages, onError) {
  const db = getClientDb();
  const q = query(collection(db, 'spots', spotId, 'messages'), orderBy('createdAt', 'asc'));
  return onSnapshot(
    q,
    (snap) => {
      onMessages(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function sendSpotMessage(spotId, text, senderCodename) {
  const db = getClientDb();
  const auth = getClientAuth();
  const uid = auth?.currentUser?.uid;
  if (!uid) throw new Error('Utente non autenticato.');
  if (!text || !text.trim()) return;

  return addDoc(collection(db, 'spots', spotId, 'messages'), {
    text: text.trim().slice(0, 500),
    senderCodename: senderCodename || 'Ghost',
    senderUid: uid,
    createdAt: serverTimestamp()
  });
}
