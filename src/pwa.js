export function initPWA({ installButton, onInstallAvailable, onInstalled }) {
  registerServiceWorker();

  let deferredPrompt = null;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    onInstallAvailable?.(true);
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    onInstallAvailable?.(false);
    onInstalled?.();
  });

  installButton.addEventListener("click", async () => {
    if (!deferredPrompt) {
      return;
    }
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    onInstallAvailable?.(false);
  });
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    return;
  }
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("Service worker registration failed.", error);
    });
  });
}
