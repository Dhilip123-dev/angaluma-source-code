"use-strict";
function getCookie(cname) {
  let name = cname + "=";
  let decodedCookie = decodeURIComponent(document.cookie);
  let ca = decodedCookie.split(";");
  for (let i = 0; i < ca.length; i++) {
    let c = ca[i];
    while (c.charAt(0) == " ") {
      c = c.substring(1);
    }
    if (c.indexOf(name) == 0) {
      return c.substring(name.length, c.length);
    }
  }
  return "";
}

function deleteCookie(cname) {
  document.cookie = cname + "=;expires=Thu, 01 Jan 1970 00:00:01 GMT;";
}

function setCookie(cname, cvalue, exdays) {
  const date = new Date();
  date.setTime(date.getTime() + exdays * 24 * 60 * 60 * 1000);
  let expires = "expires=" + date.toUTCString();
  document.cookie = cname + "=" + cvalue + ";" + expires + ";path=/";
}

function fetchConfig(type = "json") {
  return {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: `application/${type}`,
    },
  };
}

let parser = new DOMParser();

const ON_CHANGE_DEBOUNCE_TIMER = 300;

const PUB_SUB_EVENTS = {
  cartUpdate: "cart-update",
  quantityUpdate: "quantity-update",
  variantChange: "variant-change",
};

let subscribers = {};
var root = document.body;

Shopify.bind = function (fn, scope) {
  return function () {
    return fn.apply(scope, arguments);
  };
};

Shopify.setSelectorByValue = function (selector, value) {
  for (var i = 0, count = selector.options.length; i < count; i++) {
    var option = selector.options[i];
    if (value == option.value || value == option.innerHTML) {
      selector.selectedIndex = i;
      return i;
    }
  }
};

Shopify.addListener = function (target, eventName, callback) {
  target?.addEventListener
    ? target.addEventListener(eventName, callback, false)
    : target.attachEvent("on" + eventName, callback);
};

Shopify.postLink = function (path, options) {
  options = options || {};
  var method = options["method"] || "post";
  var params = options["parameters"] || {};

  var form = document.createElement("form");
  form.setAttribute("method", method);
  form.setAttribute("action", path);

  for (var key in params) {
    var hiddenField = document.createElement("input");
    hiddenField.setAttribute("type", "hidden");
    hiddenField.setAttribute("name", key);
    hiddenField.setAttribute("value", params[key]);
    form.appendChild(hiddenField);
  }
  document.body.appendChild(form);
  form.submit();
  document.body.removeChild(form);
};

Shopify.CountryProvinceSelector = function (
  country_domid,
  province_domid,
  options
) {
  this.countryEl = document.getElementById(country_domid);
  this.provinceEl = document.getElementById(province_domid);
  this.provinceContainer = document.getElementById(
    options["hideElement"] || province_domid
  );

  Shopify.addListener(
    this.countryEl,
    "change",
    Shopify.bind(this.countryHandler, this)
  );

  this.initCountry();
  this.initProvince();
};

Shopify.CountryProvinceSelector.prototype = {
  initCountry: function () {
    var value = this.countryEl.getAttribute("data-default");
    Shopify.setSelectorByValue(this.countryEl, value);
    this.countryHandler();
  },

  initProvince: function () {
    var value = this.provinceEl.getAttribute("data-default");
    if (value && this.provinceEl.options.length > 0) {
      Shopify.setSelectorByValue(this.provinceEl, value);
    }
  },

  countryHandler: function (e) {
    var opt = this.countryEl.options[this.countryEl.selectedIndex];
    var raw = opt.getAttribute("data-provinces");
    var provinces = JSON.parse(raw);

    this.clearOptions(this.provinceEl);
    if (provinces && provinces.length == 0) {
      this.provinceContainer.style.display = "none";
    } else {
      for (var i = 0; i < provinces.length; i++) {
        var opt = document.createElement("option");
        opt.value = provinces[i][0];
        opt.innerHTML = provinces[i][1];
        this.provinceEl.appendChild(opt);
      }

      this.provinceContainer.style.display = "";
    }
  },

  clearOptions: function (selector) {
    while (selector.firstChild) {
      selector.removeChild(selector.firstChild);
    }
  },

  setOptions: function (selector, values) {
    for (var i = 0, count = values.length; i < values.length; i++) {
      var opt = document.createElement("option");
      opt.value = values[i];
      opt.innerHTML = values[i];
      selector.appendChild(opt);
    }
  },
};

Shopify.formatMoney = function (cents, format) {
  if (typeof cents == "string") {
    cents = cents.replace(".", "");
  }
  var value = "";
  var placeholderRegex = /\{\{\s*(\w+)\s*\}\}/;
  var formatString = format || this.money_format;

  function defaultOption(opt, def) {
    return typeof opt == "undefined" ? def : opt;
  }

  function formatWithDelimiters(number, precision, thousands, decimal) {
    precision = defaultOption(precision, 2);
    thousands = defaultOption(thousands, ",");
    decimal = defaultOption(decimal, ".");
    if (isNaN(number) || number == null) {
      return 0;
    }

    number = (number / 100.0).toFixed(precision);

    var parts = number.split("."),
      dollars = parts[0].replace(/(\d)(?=(\d\d\d)+(?!\d))/g, "$1" + thousands),
      cents = parts[1] ? decimal + parts[1] : "";
    return dollars + cents;
  }

  switch (formatString.match(placeholderRegex)[1]) {
    case "amount":
      value = formatWithDelimiters(cents, 2);
      break;
    case "amount_no_decimals":
      value = formatWithDelimiters(cents, 0);
      break;
    case "amount_with_comma_separator":
      value = formatWithDelimiters(cents, 2, ".", ",");
      break;
    case "amount_no_decimals_with_comma_separator":
      value = formatWithDelimiters(cents, 0, ".", ",");
      break;
  }
  return formatString.replace(placeholderRegex, value);
};
var getScrollBarWidth = (function () {
  return {
    init: function () {
      var scrollDiv = document.createElement("div");
      scrollDiv.style.width = "100px";
      scrollDiv.style.height = "100px";
      scrollDiv.style.overflow = "scroll";
      scrollDiv.style.position = "absolute";
      scrollDiv.style.top = "-9999px";
      document.body.appendChild(scrollDiv);
      var scrollbarWidth = scrollDiv.offsetWidth - scrollDiv.clientWidth;
      document.body.removeChild(scrollDiv);
      return scrollbarWidth;
    },
  };
})();
function subscribe(eventName, callback) {
  if (subscribers[eventName] === undefined) {
    subscribers[eventName] = [];
  }

  subscribers[eventName] = [...subscribers[eventName], callback];

  return function unsubscribe() {
    subscribers[eventName] = subscribers[eventName].filter((cb) => {
      return cb !== callback;
    });
  };
}

function publish(eventName, data) {
  if (subscribers[eventName]) {
    subscribers[eventName].forEach((callback) => {
      if (data) {
        callback(data);
      } else {
        callback();
      }
    });
  }
}
window.themeLazyVideo = (() => {
  const selector = [
    "video.lazy-video",
    "video.lazy-video-item",
    "video.slideshow[data-src]",
    "iframe[data-video-src]",
    ".lazy-video-link[data-video-id]",
  ].join(",");
  const loaded = new WeakSet();
  const blockedAutoplay = new WeakSet();
  const pending = new Set();

  function visit(scope, callback) {
    if (scope.nodeType === 1 && scope.matches(selector)) callback(scope);
    scope.querySelectorAll?.(selector).forEach(callback);
  }

  function play(video) {
    // A blocked autoplay must leave the poster/controls available.
    video.play()?.then(
      () => blockedAutoplay.delete(video),
      () => blockedAutoplay.add(video)
    );
  }

  function load(media, userIntent = false) {
    if (!media.isConnected) return;
    if (loaded.has(media)) {
      if (userIntent && blockedAutoplay.has(media)) play(media);
      return;
    }
    loaded.add(media);
    pending.delete(media);
    observer?.unobserve(media);

    if (media.matches(".lazy-video-link")) {
      const id = encodeURIComponent(media.dataset.videoId);
      const iframe = document.createElement("iframe");
      iframe.src = media.dataset.videoType === "youtube"
        ? `https://www.youtube.com/embed/${id}?controls=0&autoplay=1&mute=1&playsinline=1&loop=1&playlist=${id}`
        : `https://player.vimeo.com/video/${id}?controls=0&background=1&autoplay=1&muted=1&loop=1`;
      iframe.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
      iframe.allowFullscreen = true;
      iframe.frameBorder = "0";
      media.replaceChildren(iframe);
      return;
    }

    if (media.tagName === "IFRAME") {
      if (media.dataset.videoSrc) media.src = media.dataset.videoSrc;
      return;
    }

    if (media.dataset.poster) media.poster = media.dataset.poster;
    let changed = false;
    if (media.dataset.src && !media.hasAttribute("src")) {
      media.src = media.dataset.src;
      changed = true;
    }
    media.querySelectorAll("source[data-src]").forEach((source) => {
      if (!source.hasAttribute("src")) {
        source.src = source.dataset.src;
        changed = true;
      }
    });
    if (changed) media.load();
    if (media.autoplay || userIntent) play(media);
  }

  // Load each visible media independently, including slides entering horizontally.
  const observer = "IntersectionObserver" in window
    ? new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (
            entry.isIntersecting && entry.target.isConnected &&
            entry.intersectionRect.width > 0 && entry.intersectionRect.height > 0
          ) load(entry.target);
        });
      }, { rootMargin: "200px 0px", threshold: 0.01 })
    : null;

  function init(scope = document) {
    visit(scope, (media) => {
      if (loaded.has(media) || pending.has(media) || !media.isConnected) return;
      pending.add(media);
      if (observer) observer.observe(media);
      else load(media);
    });
  }

  function unobserve(scope) {
    pending.forEach((media) => {
      if (media === scope || scope.contains(media)) {
        observer?.unobserve(media);
        pending.delete(media);
      }
    });
  }

  function prepareClone(scope) {
    // Strip active sources BEFORE inserting a cloned slide into the document.
    visit(scope, (media) => {
      if (media.matches(".lazy-video-link")) {
        media.querySelector("iframe")?.remove();
        return;
      }
      const attribute = media.tagName === "IFRAME" ? "data-video-src" : "data-src";
      if (media.hasAttribute("src")) {
        media.setAttribute(attribute, media.getAttribute("src"));
        media.removeAttribute("src");
      }
      media.querySelectorAll("source[src]").forEach((source) => {
        source.dataset.src = source.getAttribute("src");
        source.removeAttribute("src");
      });
    });
  }

  // Popup content, section rendering and Swiper clones can arrive after page load.
  new MutationObserver((records) => {
    records.forEach((record) => {
      record.removedNodes.forEach((node) => {
        if (node.nodeType === 1 && !node.isConnected) unobserve(node);
      });
      record.addedNodes.forEach((node) => {
        if (node.nodeType === 1) init(node);
      });
    });
  }).observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener("shopify:section:load", (event) => init(event.target));
  document.addEventListener("shopify:section:unload", (event) => unobserve(event.target));
  document.addEventListener("click", (event) => {
    const media = event.target.closest?.(selector);
    if (media) load(media, true);
  }, true);

  init();
  return { init, load, unobserve, prepareClone };
})();

// Existing product/section rendering code uses this entry point.
function initLazyloadItem() {
  window.themeLazyVideo.init();
}
