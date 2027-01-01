let alloriaLeaving = false, alloriaReady = false, alloriaReloading = false;
window.addEventListener("pagehide", () => { alloriaLeaving = true; });
window.addEventListener("pageshow", event => {
  if (event.persisted && !alloriaReady) {
    if (!alloriaReloading) { alloriaReloading = true; window.location.reload(); }
    return;
  }
  alloriaLeaving = false;
});
try {
await Promise.all([
  import("./static/scripts/script-0-1c677180.js"),
  import("./static/scripts/script-1-567cb176.js"),
  import("./static/scripts/script-2-1602937e.js"),
  Promise.resolve(),
  import("./static/scripts/script-4-0f6df9cc.js"),
  import("./static/scripts/script-5-55609f05.js"),
  import("./static/scripts/script-6-fc6943c6.js"),
  import("./static/scripts/script-7-571db6a9.js"),
  import("./static/scripts/script-8-40b53c67.js"),
  import("./static/scripts/script-9-425fa156.js"),
  import("./static/scripts/script-10-919cc9ec.js"),
  import("./static/scripts/script-11-60039658.js"),
  import("./static/scripts/script-12-0409afb2.js")
]);
  if (!alloriaLeaving) {
    await import("./static/scripts/script-13-51ee2d22.js");
    alloriaReady = true;
  }
} catch (error) {
  // WebKit can reject before the destination commits and pagehide is sent.
  // Wait for that actual event, or at most one second on an active document.
  // Never suppress a genuine active failure; clean up the temporary handler.
  if (!alloriaLeaving) await new Promise(resolve => {
    let timer;
    function settle() {
      window.removeEventListener("pagehide", settle);
      clearTimeout(timer);
      resolve();
    }
    window.addEventListener("pagehide", settle, { once: true });
    timer = setTimeout(settle, 1000);
  });
  if (!alloriaLeaving) throw error;
}
