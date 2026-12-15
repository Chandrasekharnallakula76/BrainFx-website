/* BrainFX — custom dropdown for every single-choice <select> on the page.
 *
 * The native <select> stays in the DOM (visually hidden, not display:none), so:
 *   - forms still submit its value and `required` validation still works;
 *   - code that reads or sets select.value / selectedIndex keeps working
 *     (setting them also updates the custom box).
 * Selects added later (modals, re-rendered panels) are enhanced automatically.
 * Opt out with <select data-native>. Multi-selects are left alone.
 *
 * Keyboard: Enter / Space / Arrow keys open; arrows, Home, End move;
 * Enter or Space chooses; Escape or Tab closes. Screen readers get a listbox.
 */
(function () {
  if (window.brainfxSelectReady) return;
  window.brainfxSelectReady = true;

  const STYLES = `
.fx-select{position:relative;min-width:0;width:100%}
.select-wrap:has(> .fx-select)::after,.select-wrap:has(> .fx-select)::before{display:none!important;content:none!important}
.fx-native{position:absolute!important;inset:0;width:100%!important;height:100%!important;opacity:0!important;pointer-events:none!important;margin:0!important}
.fx-trigger{width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0;text-align:left;cursor:pointer;font-family:inherit;line-height:1.2;transition:border-color .15s,box-shadow .15s,background-color .15s}
.fx-trigger:focus-visible,.fx-select.open .fx-trigger{outline:0;border-color:#2563eb!important;box-shadow:0 0 0 3px rgba(37,99,235,.15)!important}
.fx-trigger:disabled{opacity:.6;cursor:not-allowed}
.fx-value{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fx-value.placeholder{color:#94a3b8}
.fx-chevron{flex:none;width:16px;height:16px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") center/contain no-repeat;transition:transform .2s}
.fx-select.open .fx-chevron{transform:rotate(180deg)}
.fx-menu{position:absolute;z-index:1000;top:calc(100% + 6px);left:0;min-width:100%;width:max-content;max-width:min(360px,90vw);max-height:280px;overflow-y:auto;margin:0;padding:6px;list-style:none;background:#fff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 16px 40px rgba(15,23,42,.16),0 2px 6px rgba(15,23,42,.06);opacity:0;visibility:hidden;transform:translateY(-4px);transition:opacity .15s,transform .15s,visibility 0s linear .15s;scrollbar-width:none;text-align:left}
.fx-menu::-webkit-scrollbar{display:none}
.fx-menu:focus{outline:0}
.fx-select.open .fx-menu{opacity:1;visibility:visible;transform:none;transition:opacity .15s,transform .15s}
.fx-select.up .fx-menu{top:auto;bottom:calc(100% + 6px);transform:translateY(4px)}
.fx-select.up.open .fx-menu{transform:none}
.fx-option{position:relative;display:flex;align-items:center;min-height:38px;margin:0;padding:0 36px 0 12px;border-radius:8px;color:#334155;font-size:14.5px;font-weight:500;letter-spacing:0;text-transform:none;cursor:pointer;white-space:nowrap}
.fx-option.active{background:#f1f5f9;color:#0f172a}
.fx-option.selected{color:#0d5d91;font-weight:700}
.fx-option.selected::after{content:"";position:absolute;right:12px;top:50%;width:16px;height:16px;transform:translateY(-50%);background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%230d5d91' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6 9 17l-5-5'/%3E%3C/svg%3E") center/contain no-repeat}
.fx-option.placeholder-opt{color:#94a3b8}
.fx-option[aria-disabled="true"]{opacity:.45;cursor:not-allowed}
`;
  const style = document.createElement("style");
  style.id = "brainfx-select-css";
  style.textContent = STYLES;
  document.head.appendChild(style);

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const proto = HTMLSelectElement.prototype;
  const valueDesc = Object.getOwnPropertyDescriptor(proto, "value");
  const indexDesc = Object.getOwnPropertyDescriptor(proto, "selectedIndex");
  let uidN = 0;

  // Copy the select's own look onto the trigger so the closed box matches each page.
  function copyLook(select, trigger) {
    const cs = getComputedStyle(select);
    const keep = ["height", "minHeight", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth",
      "borderTopStyle", "borderRightStyle", "borderBottomStyle", "borderLeftStyle",
      "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor",
      "borderTopLeftRadius", "borderTopRightRadius", "borderBottomLeftRadius", "borderBottomRightRadius",
      "backgroundColor", "color", "fontSize", "fontWeight", "paddingLeft", "boxShadow"];
    keep.forEach((k) => { trigger.style[k] = cs[k]; });
    const pad = parseFloat(cs.paddingLeft) || 12;
    trigger.style.paddingRight = `${Math.max(12, Math.min(pad, 16))}px`;
    if (cs.height === "auto" || parseFloat(cs.height) < 30) trigger.style.height = "44px";
  }

  function enhance(select) {
    if (!select || select.multiple || select.hasAttribute("data-native") || select.dataset.fxReady) return;
    if (select.closest(".fx-select")) return;
    select.dataset.fxReady = "1";
    const uid = `fx${++uidN}`;

    const wrap = document.createElement("div");
    wrap.className = "fx-select";
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "fx-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-controls", `${uid}-list`);
    trigger.innerHTML = `<span class="fx-value"></span><span class="fx-chevron" aria-hidden="true"></span>`;
    const menu = document.createElement("ul");
    menu.className = "fx-menu";
    menu.id = `${uid}-list`;
    menu.setAttribute("role", "listbox");
    menu.tabIndex = -1;

    copyLook(select, trigger);
    // Keep the wrapper in the same layout slot (grid/flex) the select used.
    const cs = getComputedStyle(select);
    if (cs.gridColumn && cs.gridColumn !== "auto") wrap.style.gridColumn = cs.gridColumn;
    if (cs.flex && cs.flex !== "0 1 auto") wrap.style.flex = cs.flex;
    if (select.style.width) wrap.style.width = select.style.width;

    // Accessible name: the select's <label for>, else its aria-label.
    const label = select.id ? document.querySelector(`label[for="${CSS.escape(select.id)}"]`) : null;
    if (label) {
      if (!label.id) label.id = `${uid}-label`;
      trigger.setAttribute("aria-labelledby", `${label.id} ${uid}-value`);
      menu.setAttribute("aria-labelledby", label.id);
      label.addEventListener("click", (e) => { e.preventDefault(); trigger.focus(); });
    } else if (select.getAttribute("aria-label")) {
      trigger.setAttribute("aria-label", select.getAttribute("aria-label"));
      menu.setAttribute("aria-label", select.getAttribute("aria-label"));
    }
    trigger.querySelector(".fx-value").id = `${uid}-value`;

    select.parentNode.insertBefore(wrap, select);
    wrap.append(select, trigger, menu);
    select.classList.add("fx-native");
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");

    let active = 0;
    const opts = () => Array.from(select.options);
    const isPlaceholder = (opt) => opt && opt.value === "" && opt.index === 0;

    function sync() {
      const opt = select.options[select.selectedIndex];
      const val = trigger.querySelector(".fx-value");
      val.textContent = opt ? opt.textContent : "";
      val.classList.toggle("placeholder", isPlaceholder(opt) && select.required);
      trigger.disabled = select.disabled;
    }
    function build() {
      menu.innerHTML = opts().map((o, i) => {
        if (select.required && isPlaceholder(o)) return "";
        const cls = ["fx-option", o.selected ? "selected" : "", isPlaceholder(o) && select.required ? "placeholder-opt" : ""].filter(Boolean).join(" ");
        return `<li role="option" id="${uid}-o${i}" data-index="${i}" class="${cls}" aria-selected="${o.selected}"${o.disabled ? ' aria-disabled="true"' : ""}>${esc(o.textContent)}</li>`;
      }).join("");
    }
    function setActive(i) {
      const items = menu.querySelectorAll(".fx-option");
      if (!items.length) return;
      active = (i + items.length) % items.length;
      items.forEach((el, n) => el.classList.toggle("active", n === active));
      menu.setAttribute("aria-activedescendant", items[active].id);
      const it = items[active];
      // Scroll inside the menu only.
      if (it.offsetTop < menu.scrollTop) menu.scrollTop = it.offsetTop - 6;
      else if (it.offsetTop + it.offsetHeight > menu.scrollTop + menu.clientHeight) menu.scrollTop = it.offsetTop + it.offsetHeight - menu.clientHeight + 6;
    }
    function open() {
      if (wrap.classList.contains("open") || select.disabled) return;
      closeAllExcept(wrap);
      build();
      // Fit the menu to the room available (viewport or any clipping parent).
      let top = 0, bottom = window.innerHeight;
      for (let el = wrap.parentElement; el && el !== document.documentElement; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (s.overflowY !== "visible" || s.overflowX !== "visible") {
          const r = el.getBoundingClientRect();
          top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom);
        }
      }
      const r = trigger.getBoundingClientRect();
      const below = bottom - r.bottom - 12, above = r.top - top - 12;
      const want = Math.min(menu.scrollHeight || 280, 280);
      const up = below < want && above > below;
      wrap.classList.toggle("up", up);
      menu.style.maxHeight = `${Math.max(120, Math.min(280, up ? above : below))}px`;
      raise(wrap);
      wrap.classList.add("open");
      trigger.setAttribute("aria-expanded", "true");
      const items = Array.from(menu.querySelectorAll(".fx-option"));
      const at = items.findIndex((li) => Number(li.dataset.index) === select.selectedIndex);
      setActive(at < 0 ? 0 : at);
      menu.focus({ preventScroll: true });
    }
    function close(focusTrigger) {
      if (!wrap.classList.contains("open")) return;
      wrap.classList.remove("open");
      trigger.setAttribute("aria-expanded", "false");
      lower(wrap);
      if (focusTrigger) trigger.focus({ preventScroll: true });
    }
    function choose(i) {
      const o = select.options[i];
      if (!o || o.disabled) return;
      if (select.selectedIndex !== i) {
        indexDesc.set.call(select, i);
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
      sync();
      close(true);
    }

    trigger.addEventListener("click", () => (wrap.classList.contains("open") ? close(true) : open()));
    trigger.addEventListener("keydown", (e) => {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); open(); }
    });
    menu.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); setActive(active + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setActive(active - 1); }
      else if (e.key === "Home") { e.preventDefault(); setActive(0); }
      else if (e.key === "End") { e.preventDefault(); setActive(menu.querySelectorAll(".fx-option").length - 1); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); const li = menu.querySelectorAll(".fx-option")[active]; if (li) choose(Number(li.dataset.index)); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (e.key === "Tab") { close(false); }
    });
    menu.addEventListener("mousemove", (e) => {
      const li = e.target.closest(".fx-option");
      if (!li) return;
      const pos = Array.from(menu.querySelectorAll(".fx-option")).indexOf(li);
      if (pos !== active) setActive(pos);
    });
    menu.addEventListener("click", (e) => {
      const li = e.target.closest(".fx-option");
      if (li) choose(Number(li.dataset.index));
    });
    // Browser validation focuses the hidden select: send focus to the visible box.
    select.addEventListener("focus", () => trigger.focus({ preventScroll: true }));
    select.addEventListener("invalid", () => trigger.focus());
    select.addEventListener("change", sync);
    select.form?.addEventListener("reset", () => setTimeout(sync, 0));

    // Code that sets .value / .selectedIndex directly also refreshes the box.
    Object.defineProperty(select, "value", {
      configurable: true,
      get() { return valueDesc.get.call(this); },
      set(v) { valueDesc.set.call(this, v); sync(); },
    });
    Object.defineProperty(select, "selectedIndex", {
      configurable: true,
      get() { return indexDesc.get.call(this); },
      set(v) { indexDesc.set.call(this, v); sync(); },
    });
    // Options added/removed or `selected` changed later (e.g. re-rendered lists).
    new MutationObserver(sync).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ["selected", "disabled"] });

    sync();
  }

  function enhanceAll(root) {
    if (root.matches && root.matches("select")) enhance(root);
    root.querySelectorAll && root.querySelectorAll("select").forEach(enhance);
  }

  // Lift the open dropdown's containers above later siblings (cards that form
  // their own layer would otherwise paint over the menu), and undo on close.
  function raise(wrap) {
    for (let el = wrap; el && el !== document.body; el = el.parentElement) {
      const s = getComputedStyle(el);
      const layered = s.position !== "static" || s.transform !== "none" || s.filter !== "none" ||
        s.backdropFilter !== "none" || s.opacity !== "1" || s.isolation === "isolate";
      if (!layered || el.dataset.fxRaised) continue;
      el.dataset.fxRaised = JSON.stringify([el.style.position, el.style.zIndex]);
      if (s.position === "static") el.style.position = "relative";
      el.style.zIndex = "60";
    }
  }
  function lower(wrap) {
    for (let el = wrap; el && el !== document.body; el = el.parentElement) {
      if (!el.dataset.fxRaised) continue;
      const [pos, z] = JSON.parse(el.dataset.fxRaised);
      el.style.position = pos; el.style.zIndex = z;
      delete el.dataset.fxRaised;
    }
  }
  function closeAllExcept(keep, target) {
    document.querySelectorAll(".fx-select.open").forEach((w) => {
      if (w === keep || (target && w.contains(target))) return;
      w.classList.remove("open");
      w.querySelector(".fx-trigger")?.setAttribute("aria-expanded", "false");
      lower(w);
    });
  }
  // A click anywhere outside an open dropdown closes it.
  document.addEventListener("click", (e) => closeAllExcept(null, e.target), true);

  const start = () => {
    enhanceAll(document);
    new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && enhanceAll(n))))
      .observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
  window.brainfxEnhanceSelects = enhanceAll;
})();
