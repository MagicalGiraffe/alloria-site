(() => {
  "use strict";
  const GRID_KEY = "alloria:catalog-layout:v1";
  const validModes = new Set(["auto", "2", "3", "4", "list"]);
  function setMode(mode) {
    document.documentElement.dataset.alloriaGridMode = validModes.has(mode) ? mode : "auto";
  }
  function loadGrid() {
    try { setMode(localStorage.getItem(GRID_KEY) || "auto"); } catch (_) { setMode("auto"); }
  }
  loadGrid();

  function accessibleMenu() {
    const opener = document.querySelector("[data-alloria-menu-toggle]");
    if (!opener || opener.dataset.ready) return;
    if (typeof HTMLDialogElement === "undefined" || !HTMLDialogElement.prototype.showModal) return;
    const fallback = opener.parentElement.querySelector(".alloria-menu");
    const navBody = fallback?.querySelector(".alloria-nav-body");
    if (!navBody) return;
    const bookmarks = navBody.querySelector("[data-menu-bookmarks]");
    if (bookmarks) bookmarks.hidden=false;
    // Keep older embedded browsers without named details groups in sync.
    const sections = navBody.querySelectorAll(".alloria-section");
    for (const section of sections) section.addEventListener("toggle", () => {
      if (section.open) for (const other of sections) if (other !== section) other.open=false;
    });
    const dialog = document.createElement("dialog");
    dialog.id = "alloria-menu-dialog";
    dialog.className = "alloria-menu-dialog";
    dialog.setAttribute("aria-labelledby","alloria-menu-title");
    const header = document.createElement("div");
    header.className = "alloria-dialog-header";
    const title = document.createElement("h2");
    title.textContent = "Разделы сайта";
    title.id = "alloria-menu-title";
    title.setAttribute("data-alloria-menu-heading","");
    const close = document.createElement("button");
    close.textContent = "×";
    close.className = "alloria-menu-close";
    close.type = "button";
    close.setAttribute("aria-label","Закрыть разделы сайта");
    close.setAttribute("data-alloria-menu-close","");
    header.append(title,close);
    const nav = document.createElement("nav");
    nav.setAttribute("aria-label","Основные разделы");
    nav.append(navBody);
    dialog.append(header,nav);
    document.body.append(dialog);
    opener.dataset.ready="1";
    fallback.open=false; fallback.hidden=true; opener.hidden=false;
    function state(open) {
      opener.setAttribute("aria-expanded",String(open));
      opener.setAttribute("aria-label",open ? "Закрыть разделы сайта" : "Открыть разделы сайта");
    }
    function dismiss(restore=true) {
      if (dialog.open) dialog.close();
      state(false);
      if (restore && opener.isConnected) opener.focus({preventScroll:true});
    }
    opener.addEventListener("click",() => {
      if (dialog.open) { dismiss(); return; }
      try {
        dialog.showModal();
        state(true);
        close.focus({preventScroll:true});
      } catch (_) {
        // In embedded browsers that cannot enter a modal, restore native details.
        fallback.append(navBody);
        fallback.hidden=false; opener.hidden=true; fallback.open=true;
        dialog.remove();
      }
    });
    close.addEventListener("click",() => dismiss());
    dialog.addEventListener("cancel",e => { e.preventDefault(); dismiss(); });
    dialog.addEventListener("close",() => state(false));
    dialog.addEventListener("click",e => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismiss();
    });
    dialog.addEventListener("keydown",e => {
      if (e.key !== "Tab") return;
      const items = [...dialog.querySelectorAll("a[href],button:not([disabled]),summary,[tabindex='0']")].filter(
        el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden"
      );
      if (!items.length) return;
      const first=items[0], last=items[items.length-1], active=document.activeElement;
      if (e.shiftKey && (active===first || !dialog.contains(active))) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && (active===last || !dialog.contains(active))) {
        e.preventDefault(); first.focus();
      }
    });
    dialog.addEventListener("click",e => {
      const link=e.target.closest?.("a[href]");
      if (!link || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const library = link === bookmarks && document.querySelector("[data-personal-open]");
      if (library) e.preventDefault();
      dismiss(Boolean(library));
      if (library) library.click();
    });
    window.addEventListener("pagehide",() => dismiss(false));
  }

  function gridControl() {
    const article = document.querySelector('body[data-alloria-page^="catalog"] main article');
    // Specialised catalogues have their own compact cards/list preference.
    if (!article || article.querySelector("[data-alloria-grid-select], [data-spell-catalog], [data-creature-catalog]")) return;
    const first = article.querySelector(".markdown-preview-view > ul, .markdown-preview-view > .el-ul > ul, [data-spell-list], [data-creature-list], .epic-mode-catalog ul.has-list-bullet");
    if (!first) return;
    const label=document.createElement("label");
    label.className="alloria-grid-picker";
    label.textContent="Вид каталога";
    const select=document.createElement("select");
    select.setAttribute("data-alloria-grid-select","");
    select.setAttribute("aria-label","Число колонок каталога");
    select.title="Количество колонок автоматически уменьшается, если экран слишком узкий";
    for (const [mode,title] of [["auto","Авто (до 3)"],["2","2 колонки"],["3","3 колонки"],["4","4 колонки"],["list","Список"]]) {
      select.add(new Option(title,mode));
    }
    select.value=document.documentElement.dataset.alloriaGridMode || "auto";
    select.addEventListener("change",() => {
      const mode=select.value;
      if (!validModes.has(mode)) return;
      setMode(mode);
      try { localStorage.setItem(GRID_KEY,mode); } catch (_) { /* preference for this page still works */ }
    });
    label.append(select);
    const toolbar=article.querySelector(".alloria-toolbar");
    if (toolbar) toolbar.append(label);
    else (first.closest(".el-ul") || first).before(label);
    window.addEventListener("storage",e => {
      if (e.key === GRID_KEY) { loadGrid(); select.value=document.documentElement.dataset.alloriaGridMode; }
    });
  }

  function headerOffset() {
    const header = document.querySelector(".alloria-topbar");
    if (!header || header.dataset.alloriaOffsetReady) return;
    header.dataset.alloriaOffsetReady = "1";
    const update = () => document.documentElement.style.setProperty(
      "--alloria-shell-scroll-offset", (Math.ceil(header.getBoundingClientRect().height) + 10) + "px"
    );
    update();
    if (typeof ResizeObserver === "function") new ResizeObserver(update).observe(header);
    else window.addEventListener("resize",update,{passive:true});
  }

  // This project uses full page navigation; remain safe on native lifecycle callbacks.
  function init() {
    accessibleMenu();
    gridControl();
    headerOffset();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",init,{once:true});
  else init();
  document.addEventListener("nav",init);
})(); 
