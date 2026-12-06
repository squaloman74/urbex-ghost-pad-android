(function () {
  function findEmailInput(passwordInput) {
    const loginEmail = document.getElementById("login-email");
    if (loginEmail && loginEmail.offsetParent !== null) return loginEmail;

    const regEmail = document.getElementById("reg-email");
    if (regEmail && regEmail.offsetParent !== null) return regEmail;

    const container = passwordInput.closest("form") || passwordInput.closest("div")?.parentElement || document;
    const candidates = Array.from(container.querySelectorAll('input[type="email"], input[name*="email" i], input[id*="email" i], input[placeholder*="email" i], input[placeholder*="mail" i]'));
    const visible = candidates.find((el) => el.offsetParent !== null);
    return visible || candidates[0] || loginEmail || document.querySelector('input[type="email"]') || null;
  }

  function resolveFirebaseAuth() {
    if (window.firebase && typeof window.firebase.auth === "function") {
      return { mode: "compat", auth: window.firebase.auth() };
    }
    if (window.__URBEX_FIREBASE_AUTH__ && typeof window.__URBEX_FIREBASE_AUTH__.sendResetEmail === "function") {
      return { mode: "custom", auth: window.__URBEX_FIREBASE_AUTH__ };
    }
    return null;
  }

  function formatResetError(err) {
    const code = err?.code || "";
    if (code === "auth/invalid-email") return "Indirizzo email non valido.";
    if (code === "auth/user-not-found") return "Nessun account trovato con questa email.";
    if (code === "auth/too-many-requests") return "Troppi tentativi: riprova tra qualche minuto.";
    if (code === "auth/network-request-failed") return "Errore di rete durante l'invio dell'email.";
    return err?.message || code || "Errore durante l'invio dell'email.";
  }

  async function triggerPasswordReset(email, statusEl) {
    const cleanEmail = (email || "").trim();
    if (!cleanEmail) {
      statusEl.textContent = "Inserisci prima la tua email nel campo di accesso.";
      statusEl.style.color = "#f87171";
      return;
    }

    const fb = resolveFirebaseAuth();
    if (!fb) {
      statusEl.textContent = "Servizio Auth non ancora pronto: attendi 2 secondi o ricarica.";
      statusEl.style.color = "#f87171";
      return;
    }

    statusEl.textContent = "Invio email di recupero in corso...";
    statusEl.style.color = "#cbd5e1";

    try {
      if (fb.mode === "compat" && typeof fb.auth.sendPasswordResetEmail === "function") {
        await fb.auth.sendPasswordResetEmail(cleanEmail);
      } else {
        await fb.auth.sendResetEmail(cleanEmail);
      }

      statusEl.textContent = "Email di recupero inviata a " + cleanEmail + ". Controlla posta e spam.";
      statusEl.style.color = "#4ade80";
    } catch (err) {
      statusEl.textContent = "Recupero non riuscito: " + formatResetError(err);
      statusEl.style.color = "#f87171";
    }
  }

  function attachForgotButton(passwordInput) {
    if (!passwordInput || passwordInput.id === "vault-pin" || passwordInput.dataset.forgotAttached === "1") return;
    passwordInput.dataset.forgotAttached = "1";

    const anchor = passwordInput.closest(".field") || passwordInput.parentElement || passwordInput;
    const box = document.createElement("div");
    box.style.marginTop = "6px";
    box.style.marginBottom = "10px";
    box.style.fontSize = "13px";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Password dimenticata? Invia email di recupero";
    btn.style.background = "transparent";
    btn.style.border = "none";
    btn.style.padding = "0";
    btn.style.color = "#93c5fd";
    btn.style.textDecoration = "underline";
    btn.style.cursor = "pointer";
    btn.style.fontSize = "13px";

    const statusEl = document.createElement("div");
    statusEl.style.marginTop = "4px";
    statusEl.style.fontSize = "12px";

    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      const emailInput = findEmailInput(passwordInput);
      triggerPasswordReset(emailInput ? emailInput.value : "", statusEl);
    });

    box.appendChild(btn);
    box.appendChild(statusEl);
    anchor.insertAdjacentElement("afterend", box);
  }

  function scan() {
    document.querySelectorAll('input[type="password"], input[data-password-field="1"]').forEach(attachForgotButton);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", scan);
  } else {
    scan();
  }

  const observer = new MutationObserver(scan);
  observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
})();
