import {
  initClientFirebase,
  registerUrbexAccount,
  loginUrbexAccount,
  logoutUrbexAccount,
  watchUrbexSession
} from '../../shared/auth/authService.js';
import {
  watchSpots,
  createSpot,
  setSpotStatus,
  removeSpot,
  watchSpotMessages,
  sendSpotMessage
} from '../../shared/pad/padService.js';
import {
  saveEncryptedPlaces,
  loadDecryptedPlaces,
  wipeEncryptedVault,
  buildSafeGoogleMapsUrl
} from './protectedMapService.js';
import { FIREBASE_CLIENT_CONFIG } from './firebase.config.js';

export const ANDROID_SECURITY = {
  preventScreenshots: true, // FLAG_SECURE lato nativo Android
  autoLockSeconds: 45
};

export class AndroidGhostPadController {
  constructor() {
    initClientFirebase(FIREBASE_CLIENT_CONFIG);
    this.session = { state: 'SIGNED_OUT', user: null, profile: null };
    this.unsubSession = null;
    this.unsubSpots = null;
    this.unsubMessages = null;
  }

  startSessionWatcher(onUpdate) {
    this.unsubSession = watchUrbexSession((nextSession) => {
      this.session = nextSession;
      if (nextSession.state !== 'VERIFIED' && this.unsubSpots) {
        this.unsubSpots();
        this.unsubSpots = null;
      }
      onUpdate(nextSession);
    });
  }

  register(payload) {
    return registerUrbexAccount(payload);
  }

  login(email, password) {
    return loginUrbexAccount(email, password);
  }

  logout() {
    if (this.unsubSpots) this.unsubSpots();
    if (this.unsubMessages) this.unsubMessages();
    return logoutUrbexAccount();
  }

  subscribePad(onSpots, onError) {
    if (this.session.state !== 'VERIFIED') {
      throw new Error('Account non ancora verificato dall amministratore.');
    }
    this.unsubSpots = watchSpots(onSpots, onError);
    return this.unsubSpots;
  }

  addSpot(spotData) {
    if (this.session.state !== 'VERIFIED') {
      throw new Error('Solo gli Urbex verificati possono scrivere sul Pad.');
    }
    return createSpot({
      ...spotData,
      authorCodename: this.session.profile?.codename || 'Ghost'
    });
  }

  updateStatus(spotId, status) {
    return setSpotStatus(spotId, status);
  }

  deleteSpot(spotId) {
    return removeSpot(spotId);
  }

  subscribeChat(spotId, onMessages) {
    if (this.unsubMessages) this.unsubMessages();
    this.unsubMessages = watchSpotMessages(spotId, onMessages);
    return this.unsubMessages;
  }

  sendChat(spotId, text) {
    return sendSpotMessage(spotId, text, this.session.profile?.codename || 'Ghost');
  }

  unlockMapVault(pin) {
    return loadDecryptedPlaces(pin);
  }

  saveMapVault(places, pin) {
    return saveEncryptedPlaces(places, pin);
  }

  wipeVault() {
    return wipeEncryptedVault();
  }

  getMapsLink(coords, mode = 'pin') {
    return buildSafeGoogleMapsUrl(coords, mode);
  }
}
