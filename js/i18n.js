/*!
 * BrainFx site internationalization (i18n)
 * ---------------------------------------
 * Adds the navbar language switcher and translates the visible copy of the
 * page in place. English is the source language, so any string without a
 * translation simply stays in English.
 *
 * Supported: English (en), Spanish (es), Canadian French (fr-CA)
 *
 * Dictionaries live in js/i18n/<lang>-<group>.js and register themselves with
 * window.BrainFxI18n.addDictionary(lang, { "English source": "translation" }).
 */
(function () {
  "use strict";

  var STORAGE_KEY = "brainfx-language";
  var DEFAULT_LANG = "en";

  /* label = compact name on the navbar trigger, menuLabel = full name in the
     dropdown. Keeping the trigger short leaves room for every nav item. */
  var LANGUAGES = [
    { code: "en", label: "English", menuLabel: "English", short: "EN", htmlLang: "en" },
    { code: "es", label: "Spanish", menuLabel: "Spanish", short: "ES", htmlLang: "es" },
    {
      code: "fr-CA",
      label: "French",
      menuLabel: "French (Canadian)",
      short: "FR",
      htmlLang: "fr-CA",
    },
  ];

  /* Dictionary chunks fetched the first time a language is selected. */
  var CHUNKS = {
    es: [
      "js/i18n/es-core.js",
      "js/i18n/es-pages.js",
      "js/i18n/es-content.js",
      "js/i18n/es-market.js",
    ],
    "fr-CA": [
      "js/i18n/fr-CA-core.js",
      "js/i18n/fr-CA-pages.js",
      "js/i18n/fr-CA-content.js",
      "js/i18n/fr-CA-market.js",
    ],
  };

  var SKIP_TAGS = {
    SCRIPT: true,
    STYLE: true,
    NOSCRIPT: true,
    IFRAME: true,
    CODE: true,
    PRE: true,
    TEXTAREA: true,
    SVG: true,
  };

  var TRANSLATABLE_ATTRS = ["placeholder", "title", "aria-label", "alt"];

  var dictionaries = {};
  var loadedChunks = {};
  var originalText = new WeakMap();
  var originalAttrs = new WeakMap();
  var originalTitle = null;
  var currentLang = DEFAULT_LANG;
  var isApplying = false;
  var pendingFrame = null;
  var observer = null;

  /* ---------------------------------------------------------------- utils */

  function baseUrl() {
    var script =
      document.currentScript ||
      document.querySelector('script[src*="js/i18n.js"]');

    if (script && script.src) {
      return script.src.replace(/js\/i18n\.js.*$/, "");
    }

    return "";
  }

  var BASE_URL = baseUrl();

  function findLanguage(code) {
    for (var i = 0; i < LANGUAGES.length; i += 1) {
      if (LANGUAGES[i].code === code) {
        return LANGUAGES[i];
      }
    }

    return LANGUAGES[0];
  }

  function normalize(value) {
    return String(value).replace(/\s+/g, " ").trim();
  }

  function readStoredLang() {
    try {
      var stored = window.localStorage.getItem(STORAGE_KEY);

      if (stored && findLanguage(stored).code === stored) {
        return stored;
      }
    } catch (error) {
      /* storage blocked (private mode / file://) - fall back to English */
    }

    return DEFAULT_LANG;
  }

  function storeLang(lang) {
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch (error) {
      /* ignore */
    }
  }

  function translate(value) {
    var dict = dictionaries[currentLang];

    if (!dict) {
      return null;
    }

    var hit = dict[normalize(value)];

    return typeof hit === "string" && hit.length ? hit : null;
  }

  /* --------------------------------------------------------- dom walking */

  function isSkipped(node) {
    var element = node.parentNode;

    while (element && element.nodeType === 1) {
      if (SKIP_TAGS[element.tagName]) {
        return true;
      }

      if (
        element.hasAttribute("data-i18n-skip") ||
        (element.classList && element.classList.contains("notranslate"))
      ) {
        return true;
      }

      element = element.parentNode;
    }

    return false;
  }

  function eachTextNode(root, callback) {
    if (!root) {
      return;
    }

    var walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: function (node) {
          if (!node.nodeValue || !/[A-Za-z]{2}/.test(node.nodeValue)) {
            return NodeFilter.FILTER_REJECT;
          }

          return isSkipped(node)
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT;
        },
      },
      false,
    );

    var node;

    while ((node = walker.nextNode())) {
      callback(node);
    }
  }

  function eachElement(root, callback) {
    if (!root) {
      return;
    }

    if (root.nodeType === 1) {
      callback(root);
    }

    var elements = root.querySelectorAll ? root.querySelectorAll("*") : [];

    for (var i = 0; i < elements.length; i += 1) {
      callback(elements[i]);
    }
  }

  function applyToTextNode(node) {
    if (!originalText.has(node)) {
      originalText.set(node, node.nodeValue);
    }

    var source = originalText.get(node);
    var translated = translate(source);

    if (translated === null) {
      if (node.nodeValue !== source) {
        node.nodeValue = source;
      }

      return;
    }

    var leading = source.match(/^\s*/)[0];
    var trailing = source.match(/\s*$/)[0];
    var next = leading + translated + trailing;

    if (node.nodeValue !== next) {
      node.nodeValue = next;
    }
  }

  function applyToAttributes(element) {
    if (element.hasAttribute("data-i18n-skip")) {
      return;
    }

    var store = originalAttrs.get(element);

    for (var i = 0; i < TRANSLATABLE_ATTRS.length; i += 1) {
      var attr = TRANSLATABLE_ATTRS[i];

      if (!element.hasAttribute(attr)) {
        continue;
      }

      if (!store) {
        store = {};
        originalAttrs.set(element, store);
      }

      if (!(attr in store)) {
        store[attr] = element.getAttribute(attr);
      }

      var source = store[attr];

      if (!source || !/[A-Za-z]{2}/.test(source)) {
        continue;
      }

      var translated = translate(source);
      var next = translated === null ? source : translated;

      if (element.getAttribute(attr) !== next) {
        element.setAttribute(attr, next);
      }
    }
  }

  function applyToTree(root) {
    isApplying = true;

    try {
      eachTextNode(root, applyToTextNode);
      eachElement(root, applyToAttributes);
    } finally {
      isApplying = false;
    }
  }

  function applyDocumentTitle() {
    if (originalTitle === null) {
      originalTitle = document.title;
    }

    var translated = translate(originalTitle);

    document.title = translated === null ? originalTitle : translated;
  }

  function applyAll() {
    applyToTree(document.body);
    applyDocumentTitle();
    document.documentElement.setAttribute(
      "lang",
      findLanguage(currentLang).htmlLang,
    );
    document.documentElement.setAttribute("data-brainfx-lang", currentLang);
    updateSwitcherState();
  }

  function scheduleApply() {
    if (pendingFrame) {
      return;
    }

    pendingFrame = window.requestAnimationFrame(function () {
      pendingFrame = null;
      applyToTree(document.body);
    });
  }

  function startObserver() {
    if (observer || !document.body || typeof MutationObserver !== "function") {
      return;
    }

    observer = new MutationObserver(function (mutations) {
      if (isApplying || currentLang === DEFAULT_LANG) {
        return;
      }

      for (var i = 0; i < mutations.length; i += 1) {
        if (
          mutations[i].addedNodes.length ||
          mutations[i].type === "characterData"
        ) {
          scheduleApply();
          return;
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  /* ------------------------------------------------------ chunk loading */

  function loadChunks(lang, done) {
    var chunks = CHUNKS[lang] || [];
    var remaining = chunks.length;

    if (!remaining) {
      done();
      return;
    }

    function finish() {
      remaining -= 1;

      if (remaining === 0) {
        done();
      }
    }

    chunks.forEach(function (path) {
      if (loadedChunks[path]) {
        finish();
        return;
      }

      loadedChunks[path] = true;

      var script = document.createElement("script");
      script.src = BASE_URL + path;
      script.async = false;
      script.onload = finish;
      script.onerror = finish;
      document.head.appendChild(script);
    });
  }

  /* ----------------------------------------------------------- switcher */

  function switcherMarkup(activeLang) {
    var active = findLanguage(activeLang);
    var options = LANGUAGES.map(function (lang) {
      return (
        '<button type="button" role="menuitem" class="lang-option' +
        (lang.code === active.code ? " is-active" : "") +
        '" data-lang="' +
        lang.code +
        '" lang="' +
        lang.htmlLang +
        '">' +
        '<span class="lang-option-code">' +
        lang.short +
        "</span>" +
        '<span class="lang-option-name">' +
        (lang.menuLabel || lang.label) +
        "</span>" +
        '<i class="fa-solid fa-check lang-option-check"></i>' +
        "</button>"
      );
    }).join("");

    return (
      '<button type="button" class="nav-link lang-trigger" aria-haspopup="true" aria-expanded="false">' +
      '<i class="fa-solid fa-globe"></i>' +
      '<span class="lang-trigger-label" lang="' +
      active.htmlLang +
      '">' +
      active.label +
      "</span>" +
      '<i class="fa-solid fa-chevron-down lang-trigger-caret"></i>' +
      "</button>" +
      '<div class="dropdown lang-dropdown">' +
      '<div class="arrow"></div>' +
      '<div class="lang-options" role="menu">' +
      options +
      "</div>" +
      "</div>"
    );
  }

  function closeAllSwitchers(except) {
    document.querySelectorAll(".lang-switch.is-open").forEach(function (other) {
      if (other === except) {
        return;
      }

      other.classList.remove("is-open");

      var otherTrigger = other.querySelector(".lang-trigger");
      var otherDropdown = other.querySelector(".lang-dropdown");

      if (otherTrigger) {
        otherTrigger.setAttribute("aria-expanded", "false");
      }

      if (otherDropdown) {
        otherDropdown.style.display = "none";
      }
    });
  }

  function supportsHover() {
    return (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(hover: hover)").matches
    );
  }

  function bindSwitcher(wrapper) {
    var trigger = wrapper.querySelector(".lang-trigger");
    var dropdown = wrapper.querySelector(".lang-dropdown");

    if (!trigger || !dropdown) {
      return;
    }

    var closeTimer = null;

    function close() {
      wrapper.classList.remove("is-open");
      trigger.setAttribute("aria-expanded", "false");
      dropdown.style.display = "none";
    }

    function open() {
      closeAllSwitchers(wrapper);
      wrapper.classList.add("is-open");
      trigger.setAttribute("aria-expanded", "true");
      dropdown.style.display = "block";
    }

    /* Hover opens the menu on pointer devices, the same way the Science,
       Provider, and Assessments dropdowns behave. */
    if (!wrapper.classList.contains("is-mobile")) {
      wrapper.addEventListener("mouseenter", function () {
        if (!supportsHover()) {
          return;
        }

        if (closeTimer) {
          clearTimeout(closeTimer);
          closeTimer = null;
        }

        open();
      });

      wrapper.addEventListener("mouseleave", function () {
        if (!supportsHover()) {
          return;
        }

        if (closeTimer) {
          clearTimeout(closeTimer);
        }

        closeTimer = setTimeout(function () {
          if (!wrapper.matches(":hover")) {
            close();
          }
        }, 90);
      });
    }

    trigger.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();

      if (wrapper.classList.contains("is-open")) {
        close();
        return;
      }

      open();
    });

    dropdown.addEventListener("click", function (event) {
      var option = event.target.closest(".lang-option");

      if (!option) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      close();
      setLanguage(option.getAttribute("data-lang"));
    });

    document.addEventListener("click", function (event) {
      if (!wrapper.contains(event.target)) {
        close();
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        close();
      }
    });
  }

  /* Marketplace and admin screens do not load Newnavbar.css, so the switcher
     brings its own stylesheet along. */
  function ensureMarketplaceStyles() {
    if (document.getElementById("brainfx-lang-switch-css")) {
      return;
    }

    var link = document.createElement("link");
    link.id = "brainfx-lang-switch-css";
    link.rel = "stylesheet";
    link.href = BASE_URL + "css/css/lang-switch.css";
    document.head.appendChild(link);
  }

  function renderDesktopSwitcher() {
    if (document.querySelector(".lang-switch.is-desktop")) {
      return;
    }

    /* Marketplace pages keep their nav links absolutely centred, so the
       switcher belongs in the right-hand action group there. */
    var actions = document.querySelector(".site-nav .nav-actions");
    var host = actions || document.querySelector(".nav-links");

    if (!host) {
      return;
    }

    var wrapper = document.createElement("div");
    wrapper.className =
      "lang-switch is-desktop" + (actions ? " is-marketplace" : "");
    wrapper.setAttribute("data-i18n-skip", "true");
    wrapper.innerHTML = switcherMarkup(currentLang);

    if (actions) {
      ensureMarketplaceStyles();
      actions.insertBefore(wrapper, actions.firstChild);
    } else {
      host.appendChild(wrapper);
    }

    bindSwitcher(wrapper);
  }

  function renderMobileSwitcher() {
    var homeLink = document.querySelector(".mobile-nav .home-link");

    if (!homeLink || homeLink.querySelector(".lang-switch")) {
      return;
    }

    var wrapper = document.createElement("div");
    wrapper.className = "lang-switch is-mobile";
    wrapper.setAttribute("data-i18n-skip", "true");
    wrapper.innerHTML = switcherMarkup(currentLang);

    var line = document.createElement("div");
    line.className = "horizental-line";
    var ctaGroup = homeLink.querySelector(".mobile-cta-group");

    if (ctaGroup) {
      homeLink.insertBefore(line, ctaGroup);
      homeLink.insertBefore(wrapper, ctaGroup);
    } else {
      homeLink.appendChild(line);
      homeLink.appendChild(wrapper);
    }

    bindSwitcher(wrapper);
  }

  function updateSwitcherState() {
    var active = findLanguage(currentLang);

    document.querySelectorAll(".lang-switch").forEach(function (wrapper) {
      var label = wrapper.querySelector(".lang-trigger-label");

      if (label) {
        label.textContent = active.label;
        label.setAttribute("lang", active.htmlLang);
      }

      wrapper.querySelectorAll(".lang-option").forEach(function (option) {
        option.classList.toggle(
          "is-active",
          option.getAttribute("data-lang") === active.code,
        );
      });
    });
  }

  /* --------------------------------------------------------- public api */

  function setLanguage(lang) {
    var next = findLanguage(lang).code;

    currentLang = next;
    storeLang(next);

    if (next === DEFAULT_LANG) {
      applyAll();
      return;
    }

    document.documentElement.setAttribute("data-brainfx-lang-loading", "true");

    loadChunks(next, function () {
      document.documentElement.removeAttribute("data-brainfx-lang-loading");

      if (currentLang === next) {
        applyAll();
        startObserver();
      }
    });
  }

  function addDictionary(lang, entries) {
    var code = findLanguage(lang).code;

    if (!dictionaries[code]) {
      dictionaries[code] = {};
    }

    var target = dictionaries[code];

    Object.keys(entries).forEach(function (key) {
      target[normalize(key)] = entries[key];
    });

    if (code === currentLang && code !== DEFAULT_LANG) {
      applyAll();
    }
  }

  function init() {
    renderDesktopSwitcher();
    renderMobileSwitcher();

    var stored = readStoredLang();

    if (stored !== DEFAULT_LANG) {
      setLanguage(stored);
    } else {
      updateSwitcherState();
    }

    startObserver();
  }

  window.BrainFxI18n = {
    languages: LANGUAGES,
    addDictionary: addDictionary,
    setLanguage: setLanguage,
    getLanguage: function () {
      return currentLang;
    },
    refresh: function () {
      applyAll();
    },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
