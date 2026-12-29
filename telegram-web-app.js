// WebView
(function () {
  var eventHandlers = {};
  var locationHash = '';
  try { locationHash = location.hash.toString(); } catch (e) {}

  function urlSafeDecode(urlencoded) {
    try {
      return decodeURIComponent(urlencoded.replace(/\+/g, '%20'));
    } catch (e) {
      return urlencoded;
    }
  }

  function urlParseQueryString(queryString) {
    var params = {};
    if (!queryString || !queryString.length) return params;
    var pairs = queryString.split('&');
    for (var i = 0; i < pairs.length; i++) {
      var param = pairs[i].split('=');
      params[urlSafeDecode(param[0])] = param[1] == null ? null : urlSafeDecode(param[1]);
    }
    return params;
  }

  function urlParseHashParams(hash) {
    hash = hash.replace(/^#/, '');
    var params = {};
    if (!hash.length) return params;
    var qIndex = hash.indexOf('?');
    if (qIndex >= 0) {
      params._path = urlSafeDecode(hash.substr(0, qIndex));
      hash = hash.substr(qIndex + 1);
    } else if (hash.indexOf('=') < 0) {
      params._path = urlSafeDecode(hash);
      return params;
    }
    var query = urlParseQueryString(hash);
    for (var k in query) params[k] = query[k];
    return params;
  }

  function sessionStorageSet(key, value) {
    try { window.sessionStorage.setItem('__telegram__' + key, JSON.stringify(value)); } catch (e) {}
  }

  function sessionStorageGet(key) {
    try { return JSON.parse(window.sessionStorage.getItem('__telegram__' + key)); } catch (e) { return null; }
  }

  var initParams = urlParseHashParams(locationHash);
  var storedParams = sessionStorageGet('initParams');
  if (storedParams) {
    for (var key in storedParams) {
      if (typeof initParams[key] === 'undefined') initParams[key] = storedParams[key];
    }
  }
  sessionStorageSet('initParams', initParams);

  var isIframe = false;
  try {
    isIframe = (window.parent != null && window != window.parent);
    if (isIframe) {
      window.addEventListener('message', function (event) {
        if (event.source !== window.parent) return;
        try {
          var dataParsed = JSON.parse(event.data);
          if (dataParsed && dataParsed.eventType) {
            receiveEvent(dataParsed.eventType, dataParsed.eventData);
          }
        } catch (e) {}
      });
      window.parent.postMessage(JSON.stringify({eventType: 'iframe_ready', eventData: {reload_supported: true}}), '*');
    }
  } catch (e) {}

  function postEvent(eventType, callback, eventData) {
    if (!callback) callback = function () {};
    if (eventData === undefined) eventData = '';
    if (window.TelegramWebviewProxy !== undefined) {
      TelegramWebviewProxy.postEvent(eventType, JSON.stringify(eventData));
      callback();
    } else if (window.external && 'notify' in window.external) {
      window.external.notify(JSON.stringify({eventType: eventType, eventData: eventData}));
      callback();
    } else if (isIframe) {
      try {
        window.parent.postMessage(JSON.stringify({eventType: eventType, eventData: eventData}), '*');
        callback();
      } catch (e) { callback(e); }
    } else {
      callback({notAvailable: true});
    }
  }

  function receiveEvent(eventType, eventData) {
    var handlers = eventHandlers[eventType];
    if (!handlers) return;
    for (var i = 0; i < handlers.length; i++) {
      try { handlers[i](eventType, eventData); } catch (e) {}
    }
  }

  function onEvent(eventType, callback) {
    if (!eventHandlers[eventType]) eventHandlers[eventType] = [];
    if (eventHandlers[eventType].indexOf(callback) === -1) eventHandlers[eventType].push(callback);
  }

  if (!window.Telegram) window.Telegram = {};
  window.Telegram.WebView = {
    initParams: initParams,
    isIframe: isIframe,
    onEvent: onEvent,
    postEvent: postEvent,
    receiveEvent: receiveEvent
  };
  window.Telegram.Utils = {
    urlParseQueryString: urlParseQueryString,
    sessionStorageSet: sessionStorageSet,
    sessionStorageGet: sessionStorageGet
  };
  window.TelegramGameProxy_receiveEvent = receiveEvent;
  window.TelegramGameProxy = { receiveEvent: receiveEvent };
})();

// WebApp
(function () {
  var Utils = window.Telegram.Utils;
  var WebView = window.Telegram.WebView;
  var initParams = WebView.initParams;
  var isIframe = WebView.isIframe;

  var webAppInitData = '';
  var webAppInitDataUnsafe = {};
  var themeParams = {};
  var webAppVersion = initParams.tgWebAppVersion || '6.0';

  if (initParams.tgWebAppData && initParams.tgWebAppData.length) {
    webAppInitData = initParams.tgWebAppData;
    webAppInitDataUnsafe = Utils.urlParseQueryString(webAppInitData);
    for (var key in webAppInitDataUnsafe) {
      var val = webAppInitDataUnsafe[key];
      try {
        if (val && (val.charAt(0) === '{' || val.charAt(0) === '[')) {
          webAppInitDataUnsafe[key] = JSON.parse(val);
        }
      } catch (e) {}
    }
  }

  function setThemeParams(params) {
    if (!params) return;
    for (var key in params) {
      themeParams[key] = params[key];
      document.documentElement.style.setProperty('--tg-theme-' + key.replace(/_/g, '-'), params[key]);
    }
    Utils.sessionStorageSet('themeParams', themeParams);
  }

  if (initParams.tgWebAppThemeParams) {
    try { setThemeParams(JSON.parse(initParams.tgWebAppThemeParams)); } catch (e) {}
  }
  var storedTheme = Utils.sessionStorageGet('themeParams');
  if (storedTheme) setThemeParams(storedTheme);

  function isTmeHostname(hostname) {
    hostname = hostname.toLowerCase();
    return hostname === 't.me' || hostname === 'telegram.me';
  }

  var WebApp = {
    initData: webAppInitData,
    initDataUnsafe: webAppInitDataUnsafe,
    version: webAppVersion,
    themeParams: themeParams,
    ready: function () { WebView.postEvent('web_app_ready'); },
    expand: function () { WebView.postEvent('web_app_expand'); },
    close: function () { WebView.postEvent('web_app_close'); },
    openTelegramLink: function (url, options) {
      var a = document.createElement('a');
      a.href = url;
      if (!isTmeHostname(a.hostname)) return;
      var path_full = a.pathname + a.search;
      var req_params = { path_full: path_full };
      if (options && options.force_request) req_params.force_request = true;
      WebView.postEvent('web_app_open_tg_link', false, req_params);
    },
    openLink: function (url) {
      WebView.postEvent('web_app_open_link', false, { url: url });
    }
  };

  window.Telegram.WebApp = WebApp;
  WebView.onEvent('theme_changed', function (type, data) {
    if (data && data.theme_params) setThemeParams(data.theme_params);
  });
  WebView.postEvent('web_app_request_theme');
  WebView.postEvent('web_app_request_viewport');
})();
