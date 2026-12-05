(function () {
  function findEmailInput(passwordInput) {
    const container = passwordInput.closest("form") || passwordInput.closest("div")?.parentElement || document;
    const candidates = Array.from(container.querySelectorAll('input[type="email"], input[name*="email" i], input[id*="email" i], input[placeholder*="email" i], input[placeholder*="mail" i]'));
    return candidates[0] || document.querySelector('input[type="email"]') || null;
  }

  function resolveFirebaseAuth() {
    if (window.firebase && typeof window.firebase.auth === "function") {
      return { mode: "compat", auth: window.firebase.auth() };
    }
    if (window.__URBEX_FIREBASE_AUTH__) {
      return { mode: "custom", auth: window.__URBEX_FIREBASE_AUTH__ };
    }
    return null;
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
      statusEl.textContent = "Servizio Auth non ancora pronto: ricarica la pagina o riprova.";
      statusEl.style.color = "#f87171";
      return;
    }

    statusEl.textContent = "Invio email di recupero in corso...";
    statusEl.style.color = "#cbd5e1";

    try {
      if (fb.mode === "compat" && typeof fb.auth.sendPasswordResetEmail === "function") {
        await fb.auth.sendPasswordResetEmail(cleanEmail);
      } else if (fb.mode === "custom" && typeof fb.auth.sendResetEmail === "function") {
        await fb.auth.sendResetEmail(cleanEmail);
      } else {
        throw new Error("Metodo sendPasswordResetEmail non disponibile in questo bundle.");
      }

      statusEl.textContent = "Email di recupero inviata a " + cleanEmail + ". Controlla posta e spam.";
      statusEl.style.color = "#4ade80";
    } catch (err) {
      const msg = (err && (err.message || err.code)) ? (err.message || err.code) : "Errore durante l'invio dell'email.";
      statusEl.textContent = "Recupero non riuscito: " + msg;
      statusEl.style.color = "#f87171";
    }
  }

  function attachForgotButton(passwordInput) {
    if (!passwordInput || passwordInput.dataset.forgotAttached === "1") return;
    passwordInput.dataset.forgotAttached = "1";

    const anchor = passwordInput.parentElement || passwordInput;
    const box = document.createElement("div");
    box.style.marginTop = "6px";
    box.style.marginBottom = "8px";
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
