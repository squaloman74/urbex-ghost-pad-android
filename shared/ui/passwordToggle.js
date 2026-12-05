(function () {
  function createEyeButton(input) {
    if (!input || input.dataset.eyeToggleAttached === "1") return;
    input.dataset.eyeToggleAttached = "1";

    const wrapper = document.createElement("div");
    wrapper.style.position = "relative";
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";
    wrapper.style.width = "100%";

    const parent = input.parentNode;
    if (!parent) return;

    parent.insertBefore(wrapper, input);
    wrapper.appendChild(input);

    const currentPaddingRight = parseFloat(window.getComputedStyle(input).paddingRight) || 0;
    if (currentPaddingRight < 38) {
      input.style.paddingRight = "38px";
    }
    input.style.flex = "1 1 auto";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("aria-label", "Mostra o nascondi password");
    btn.title = "Mostra / nascondi password";
    btn.textContent = "👁";
    btn.style.position = "absolute";
    btn.style.right = "8px";
    btn.style.top = "50%";
    btn.style.transform = "translateY(-50%)";
    btn.style.background = "transparent";
    btn.style.border = "none";
    btn.style.color = "inherit";
    btn.style.cursor = "pointer";
    btn.style.padding = "4px 6px";
    btn.style.fontSize = "16px";
    btn.style.lineHeight = "1";
    btn.style.opacity = "0.85";
    btn.style.zIndex = "5";

    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      const isHidden = input.type === "password";
      input.type = isHidden ? "text" : "password";
      btn.textContent = isHidden ? "🙈" : "👁";
    });

    wrapper.appendChild(btn);
  }

  function scanPasswordInputs() {
    document.querySelectorAll('input[type="password"], input[data-password-field="1"]').forEach(createEyeButton);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", scanPasswordInputs);
  } else {
    scanPasswordInputs();
  }

  const observer = new MutationObserver(scanPasswordInputs);
  observer.observe(document.documentElement || document.body, {
    childList: true,
    subtree: true
  });
})();
