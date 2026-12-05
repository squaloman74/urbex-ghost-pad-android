import {
  initClientFirebase,
  isClientFirebaseReady,
  getMissingFirebaseConfigKeys,
  registerUrbexAccount,
  loginUrbexAccount,
  logoutUrbexAccount,
  watchUrbexSession
} from './auth/authService.js';
import {
  watchSpots,
  createSpot,
  setSpotStatus,
  removeSpot,
  watchSpotMessages,
  sendSpotMessage
} from './pad/padService.js';
import {
  encryptVaultPayload,
  decryptVaultPayload
} from './crypto/vaultCrypto.js';

const STORAGE_KEY = 'urbex_ghost_vault_v1';
const cfg = window.URBEX_FIREBASE_CONFIG || {
  apiKey: 'INSERISCI_API_KEY',
  authDomain: 'urbexghostpad.firebaseapp.com',
  projectId: 'urbexghostpad',
  storageBucket: 'urbexghostpad.firebasestorage.app',
  messagingSenderId: 'INSERISCI_SENDER_ID',
  appId: 'INSERISCI_APP_ID'
};

let currentSession = { state: 'SIGNED_OUT', user: null, profile: null };
let unsubSpots = null;
let unsubChat = null;
let activeChatSpotId = null;
let currentVaultPin = null;
let decryptedPlaces = [];
let autoLockTimer = null;

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[m]));
}

function showOnlyView(viewId) {
  ['view-auth', 'view-pending', 'view-banned', 'view-pad', 'view-map', 'view-profile'].forEach((v) => {
    const el = $(v);
    if (el) el.classList.add('hidden');
  });
  const target = $(viewId);
  if (target) target.classList.remove('hidden');
}

function resetAutoLock() {
  if (autoLockTimer) clearTimeout(autoLockTimer);
  if (!currentVaultPin) return;
  autoLockTimer = setTimeout(() => {
    lockVaultNow();
  }, 45000);
}

function lockVaultNow() {
  currentVaultPin = null;
  decryptedPlaces = [];
  if (autoLockTimer) {
    clearTimeout(autoLockTimer);
    autoLockTimer = null;
  }
  $('vault-unlocked-area')?.classList.add('hidden');
  $('vault-lock-box')?.classList.remove('hidden');
  $('gmaps-embed')?.classList.add('hidden');
}

function updateVerifiedBadgePreview() {
  const checkbox = $('reg-wants-verified');
  const preview = $('verified-badge-preview');
  if (!checkbox || !preview) return;
  if (checkbox.checked) {
    preview.classList.remove('inactive');
    preview.innerHTML = '&#10003; Verificato';
  } else {
    preview.classList.add('inactive');
    preview.textContent = 'Senza spunta';
  }
}

function showAuthMode(mode) {
  const isLogin = mode === 'login';
  $('form-login')?.classList.toggle('hidden', !isLogin);
  $('form-register')?.classList.toggle('hidden', isLogin);
  $('tab-login')?.classList.toggle('btn-ghost', !isLogin);
  $('tab-register')?.classList.toggle('btn-ghost', isLogin);
  if ($('auth-error')) $('auth-error').textContent = '';
  if ($('auth-success')) $('auth-success').textContent = '';
}

function renderSpots(spots) {
  const list = $('spots-list');
  if (!list) return;
  if ($('spots-error')) $('spots-error').textContent = '';

  if (!spots.length) {
    list.innerHTML = '<div class="card"><p class="muted">Pad pulito. Nessuno spot attivo.</p></div>';
    return;
  }

  list.innerHTML = spots.map((s) => `
    <div class="card">
      <div class="between">
        <div>
          <strong>${escapeHtml(s.codename)}</strong>
          <span class="badge-verified">&#10004; ${escapeHtml(s.authorCodename || 'Verificato')}</span>
        </div>
        <span class="status-pill st-${escapeHtml(s.status)}">${escapeHtml(s.status)}</span>
      </div>
      <p class="muted" style="margin-top:6px;">Zona: ${escapeHtml(s.zone || '-')} ${s.danger ? '• Pericolo: ' + escapeHtml(s.danger) : ''}</p>
      <p style="font-size:13px;margin-top:6px;">${escapeHtml(s.note || '')}</p>
      <div class="row" style="margin-top:10px;">
        <button class="btn btn-sm btn-ok" type="button" data-st="Libero" data-id="${escapeHtml(s.id)}">Libero</button>
        <button class="btn btn-sm btn-warn" type="button" data-st="Attenzione" data-id="${escapeHtml(s.id)}">Attenzione</button>
        <button class="btn btn-sm btn-danger" type="button" data-st="Occupato" data-id="${escapeHtml(s.id)}">Occupato</button>
        <button class="btn btn-sm btn-ghost" type="button" data-chat="${escapeHtml(s.id)}" data-title="${escapeHtml(s.codename)}">Contatta / Info</button>
        ${s.authorUid === currentSession.user?.uid ? `<button class="btn btn-sm btn-ghost" type="button" data-del="${escapeHtml(s.id)}">Elimina</button>` : ''}
      </div>
    </div>
  `).join('');
}

function renderPlaces() {
  const container = $('places-list');
  if (!container) return;
  if (!decryptedPlaces.length) {
    container.innerHTML = '<div class="card"><p class="muted">Nessun luogo salvato nell archivio cifrato.</p></div>';
    return;
  }
  container.innerHTML = decryptedPlaces.map((p, idx) => `
    <div class="card">
      <div class="between">
        <strong>${escapeHtml(p.name)}</strong>
        <span class="muted">Target: ${escapeHtml(p.target.lat)}, ${escapeHtml(p.target.lng)}</span>
      </div>
      ${p.approach ? `<p class="muted">Approccio/Parcheggio: ${escapeHtml(p.approach.lat)}, ${escapeHtml(p.approach.lng)}</p>` : ''}
      <p class="muted" style="margin:6px 0;">${escapeHtml(p.note || '')}</p>
      <div class="row">
        <button class="btn btn-sm" type="button" data-map-target="${idx}">Mappa Target</button>
        ${p.approach ? `<button class="btn btn-sm btn-ok" type="button" data-map-app="${idx}">Naviga Approccio</button>` : ''}
        <button class="btn btn-sm btn-danger" type="button" data-del-place="${idx}">Rimuovi</button>
      </div>
    </div>
  `).join('');
}

function bindUIListeners() {
  ['click', 'keydown', 'touchstart'].forEach((evt) => {
    document.addEventListener(evt, resetAutoLock, { passive: true });
  });

  $('tab-login')?.addEventListener('click', () => showAuthMode('login'));
  $('tab-register')?.addEventListener('click', () => showAuthMode('register'));

  $('reg-wants-verified')?.addEventListener('change', updateVerifiedBadgePreview);
  updateVerifiedBadgePreview();

  $('form-login')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    $('auth-error').textContent = '';
    $('auth-success').textContent = '';
    if (!isClientFirebaseReady()) {
      const missing = getMissingFirebaseConfigKeys(cfg);
      $('auth-error').textContent = `Firebase non configurato (mancano in firebase.config.js: ${missing.join(', ')}).`;
      return;
    }

    const submitBtn = $('btn-login-submit');
    if (submitBtn) submitBtn.disabled = true;
    try {
      await loginUrbexAccount($('login-email').value, $('login-pass').value);
    } catch (err) {
      $('auth-error').textContent = err.message;
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  $('form-register')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    $('auth-error').textContent = '';
    $('auth-success').textContent = '';
    if (!isClientFirebaseReady()) {
      const missing = getMissingFirebaseConfigKeys(cfg);
      $('auth-error').textContent = `Firebase non configurato (mancano in firebase.config.js: ${missing.join(', ')}).`;
      return;
    }

    const submitBtn = $('btn-register-submit');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Invio in corso...';
    }
    try {
      const wantsVerified = Boolean($('reg-wants-verified')?.checked);
      await registerUrbexAccount({
        codename: $('reg-codename').value,
        email: $('reg-email').value,
        password: $('reg-pass').value,
        platform: $('reg-platform').value,
        channelUrl: $('reg-channel').value,
        wantsVerified
      });
      $('auth-success').textContent = 'Richiesta inviata! Account creato in attesa di verifica amministratore.';
    } catch (err) {
      $('auth-error').textContent = err.message;
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Invia Richiesta';
      }
    }
  });

  ['btn-logout-pending', 'btn-logout-banned', 'btn-logout-main'].forEach((id) => {
    $(id)?.addEventListener('click', async () => {
      lockVaultNow();
      await logoutUrbexAccount();
    });
  });

  $('btn-toggle-new')?.addEventListener('click', () => {
    $('form-spot')?.classList.toggle('hidden');
  });

  $('form-spot')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if ($('spots-error')) $('spots-error').textContent = '';
    try {
      await createSpot({
        codename: $('spot-codename').value,
        zone: $('spot-zone').value,
        status: $('spot-status').value,
        danger: $('spot-danger').value,
        note: $('spot-note').value,
        authorCodename: currentSession.profile?.codename || 'Ghost'
      });
      e.target.reset();
      $('form-spot').classList.add('hidden');
    } catch (err) {
      if ($('spots-error')) $('spots-error').textContent = err.message;
    }
  });

  $('spots-list')?.addEventListener('click', async (e) => {
    const stBtn = e.target.closest('button[data-st]');
    if (stBtn) {
      try {
        await setSpotStatus(stBtn.dataset.id, stBtn.dataset.st);
      } catch (err) {
        if ($('spots-error')) $('spots-error').textContent = err.message;
      }
      return;
    }

    const delBtn = e.target.closest('button[data-del]');
    if (delBtn) {
      try {
        await removeSpot(delBtn.dataset.del);
      } catch (err) {
        if ($('spots-error')) $('spots-error').textContent = err.message;
      }
      return;
    }

    const chatBtn = e.target.closest('button[data-chat]');
    if (chatBtn) {
      activeChatSpotId = chatBtn.dataset.chat;
      $('chat-title').textContent = 'Dead-Drop: ' + chatBtn.dataset.title;
      $('chat-modal').classList.remove('hidden');
      if (unsubChat) unsubChat();
      unsubChat = watchSpotMessages(
        activeChatSpotId,
        (msgs) => {
          $('chat-messages').innerHTML = msgs.length
            ? msgs.map((m) => `<div class="msg-item"><strong>${escapeHtml(m.senderCodename)} &#10004;:</strong> ${escapeHtml(m.text)}</div>`).join('')
            : '<p class="muted">Nessun messaggio ancora.</p>';
        },
        (err) => {
          $('chat-messages').innerHTML = `<p class="err">${escapeHtml(err.message)}</p>`;
        }
      );
    }
  });

  $('btn-close-chat')?.addEventListener('click', () => {
    $('chat-modal').classList.add('hidden');
    if (unsubChat) {
      unsubChat();
      unsubChat = null;
    }
    activeChatSpotId = null;
  });

  $('form-chat')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeChatSpotId) return;
    const txt = $('chat-input').value.trim();
    if (!txt) return;
    try {
      await sendSpotMessage(activeChatSpotId, txt, currentSession.profile?.codename || 'Ghost');
      $('chat-input').value = '';
    } catch (err) {
      $('chat-messages').innerHTML += `<p class="err">${escapeHtml(err.message)}</p>`;
    }
  });

  $('btn-unlock-vault')?.addEventListener('click', async () => {
    $('vault-error').textContent = '';
    const pin = $('vault-pin').value;
    if (!pin || pin.length < 4) {
      $('vault-error').textContent = 'Inserisci un PIN di almeno 4 caratteri.';
      return;
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        decryptedPlaces = [];
      } else {
        const dec = await decryptVaultPayload(JSON.parse(raw), pin);
        decryptedPlaces = dec.places || [];
      }
      currentVaultPin = pin;
      $('vault-pin').value = '';
      $('vault-lock-box').classList.add('hidden');
      $('vault-unlocked-area').classList.remove('hidden');
      resetAutoLock();
      renderPlaces();
    } catch (_) {
      $('vault-error').textContent = 'PIN errato o archivio non decifrabile.';
    }
  });

  $('btn-lock-vault')?.addEventListener('click', lockVaultNow);

  $('btn-wipe-vault')?.addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEY);
    lockVaultNow();
    $('vault-error').textContent = 'Archivio locale distrutto.';
  });

  $('btn-export-vault')?.addEventListener('click', async () => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    await navigator.clipboard.writeText(raw);
    $('vault-status-msg').textContent = 'Backup cifrato copiato negli appunti (illeggibile senza PIN).';
    setTimeout(() => { $('vault-status-msg').textContent = ''; }, 3000);
  });

  $('form-place')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentVaultPin) return;
    const appLat = $('app-lat').value.trim();
    const appLng = $('app-lng').value.trim();

    decryptedPlaces.unshift({
      name: $('place-name').value.trim(),
      target: { lat: Number($('place-lat').value), lng: Number($('place-lng').value) },
      approach: appLat && appLng ? { lat: Number(appLat), lng: Number(appLng) } : null,
      note: $('place-note').value.trim()
    });

    const encrypted = await encryptVaultPayload({ places: decryptedPlaces }, currentVaultPin);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(encrypted));
    e.target.reset();
    renderPlaces();
  });

  $('places-list')?.addEventListener('click', async (e) => {
    const targetBtn = e.target.closest('button[data-map-target]');
    if (targetBtn) {
      const p = decryptedPlaces[Number(targetBtn.dataset.mapTarget)];
      const iframe = $('gmaps-embed');
      iframe.src = `https://maps.google.com/maps?q=${encodeURIComponent(p.target.lat)},${encodeURIComponent(p.target.lng)}&z=16&output=embed`;
      iframe.classList.remove('hidden');
      return;
    }
    const appBtn = e.target.closest('button[data-map-app]');
    if (appBtn) {
      const p = decryptedPlaces[Number(appBtn.dataset.mapApp)];
      if (p.approach) {
        const iframe = $('gmaps-embed');
        iframe.src = `https://maps.google.com/maps?q=${encodeURIComponent(p.approach.lat)},${encodeURIComponent(p.approach.lng)}&z=16&output=embed`;
        iframe.classList.remove('hidden');
      }
      return;
    }
    const delBtn = e.target.closest('button[data-del-place]');
    if (delBtn && currentVaultPin) {
      decryptedPlaces.splice(Number(delBtn.dataset.delPlace), 1);
      const encrypted = await encryptVaultPayload({ places: decryptedPlaces }, currentVaultPin);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(encrypted));
      renderPlaces();
    }
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      if (tab === 'pad') showOnlyView('view-pad');
      else if (tab === 'map') showOnlyView('view-map');
      else if (tab === 'profile') showOnlyView('view-profile');
    });
  });
}

function initFirebaseAndSessionWatcher() {
  const warningEl = $('auth-config-warning');
  const missingKeys = getMissingFirebaseConfigKeys(cfg);

  if (missingKeys.length > 0) {
    if (warningEl) {
      warningEl.textContent = `Configurazione Firebase Web incompleta in firebase.config.js (valori ancora da inserire: ${missingKeys.join(', ')}). I pulsanti restano attivi ma l'invio su Firebase richiede le chiavi reali.`;
      warningEl.classList.remove('hidden');
    }
    return;
  }

  try {
    initClientFirebase(cfg);
  } catch (err) {
    console.warn('Init Firebase:', err);
    if (warningEl) {
      warningEl.textContent = err.message;
      warningEl.classList.remove('hidden');
    }
    return;
  }

  try {
    watchUrbexSession(
      (session) => {
        currentSession = session;
        $('bottom-tabs')?.classList.add('hidden');
        if ($('user-badge-area')) $('user-badge-area').innerHTML = '';
        if (unsubSpots) {
          unsubSpots();
          unsubSpots = null;
        }

        if (session.state === 'SIGNED_OUT') {
          showOnlyView('view-auth');
        } else if (session.state === 'PENDING' || session.state === 'NO_PROFILE') {
          $('pending-codename').textContent = session.profile?.codename || session.user?.email || '-';
          $('pending-channel').textContent = session.profile?.channelUrl || '-';
          const verifiedStatusEl = $('pending-verified-status');
          if (verifiedStatusEl) {
            if (session.waitingClaims) {
              verifiedStatusEl.textContent = 'Spunta approvata! Sincronizzazione permessi in corso...';
            } else if (session.profile?.wantsVerified !== false) {
              verifiedStatusEl.innerHTML = '<span class="badge-verified">&#10003; Spunta verificato richiesta</span> In attesa di approvazione da Console Admin.';
            } else {
              verifiedStatusEl.textContent = 'Profilo registrato senza richiesta spunta verificato, in attesa di abilitazione admin.';
            }
          }
          showOnlyView('view-pending');
        } else if (session.state === 'BANNED') {
          showOnlyView('view-banned');
        } else if (session.state === 'VERIFIED') {
          $('user-badge-area').innerHTML = `<span class="badge-verified">&#10004; ${escapeHtml(session.profile.codename)}</span>`;
          $('profile-details').innerHTML = `
            Nomignolo: <strong>${escapeHtml(session.profile.codename)}</strong> <span class="badge-verified">&#10004; Verificato</span><br>
            Email: ${escapeHtml(session.profile.email)}<br>
            Canale: ${escapeHtml(session.profile.channelUrl)}
          `;
          $('bottom-tabs')?.classList.remove('hidden');
          showOnlyView('view-pad');
          unsubSpots = watchSpots(renderSpots, (err) => {
            if ($('spots-error')) $('spots-error').textContent = err?.message || 'Errore lettura spot.';
          });
        }
      },
      (errMsg) => {
        if ($('auth-error')) $('auth-error').textContent = errMsg;
      }
    );
  } catch (err) {
    console.warn('Session watcher:', err);
    if (warningEl) {
      warningEl.textContent = err.message;
      warningEl.classList.remove('hidden');
    }
  }
}

function bootstrap() {
  bindUIListeners();
  initFirebaseAndSessionWatcher();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
