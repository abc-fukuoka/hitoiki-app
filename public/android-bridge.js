'use strict';
/* Android manual-build bridge: exposes Capacitor-shaped plugins backed by the
   native HitoikiAndroid JS interface. No-op on iOS/web where Capacitor is real. */
(function () {
  var B = window.HitoikiAndroid;
  if (!B) return;
  function parse(s) { try { return JSON.parse(s); } catch (e) { return {}; } }
  // Strict parse for billing responses: malformed JSON or an explicit error
  // payload must surface as a failure, never as a free-plan entitlement.
  function parseBilling(s) {
    var v;
    try { v = JSON.parse(s); } catch (e) { throw new Error('invalid-response'); }
    if (!v || typeof v !== 'object') throw new Error('invalid-response');
    if (v.error) throw new Error(String(v.error));
    return v;
  }
  var media = {
    share: function (o) { return Promise.resolve(parse(B.share(JSON.stringify(o || {})))); },
    saveImage: function (o) {
      var r = parse(B.saveImage(JSON.stringify(o || {})));
      return r && r.error ? Promise.reject(new Error(r.error)) : Promise.resolve(r);
    }
  };
  window.hitoikiNative = media;
  var purchaseBusy = false;
  // Purchase results are received per request ID, never through a
  // single shared slot: each in-flight (or timed-out) purchase keeps
  // its own entry in this registry, and the native callback is
  // dispatched by the request ID it carries. A late result for
  // purchase A therefore still reaches A's entry after purchase B
  // has started or finished; finishing B only removes B's entry.
  var purchaseCallbacks = {};
  function recordLatePurchase(id, value) {
    // A result for an earlier (timed-out) purchase is kept by
    // request ID so the app's confirmation flow can still judge it.
    if (!window.__hitoikiPurchaseResults) window.__hitoikiPurchaseResults = {};
    window.__hitoikiPurchaseResults[String(id)] = value;
  }
  function dispatchPurchaseResolve(v, resultRequestId) {
    var parsed;
    try { parsed = typeof v === 'string' ? parseBilling(v) : v; } catch (e) {
      // An unparseable result can only be attributed when it carries
      // a request ID; record it as that purchase's failure.
      if (resultRequestId != null) {
        var failEntry = purchaseCallbacks[String(resultRequestId)];
        if (failEntry) failEntry.reject(e, resultRequestId);
        else recordLatePurchase(resultRequestId, { error: String((e && e.message) || e) });
      }
      return;
    }
    var id = resultRequestId != null ? resultRequestId : (parsed && parsed.requestId);
    // Results without a request ID can never be attributed to a
    // purchase and are not processed for any of them.
    if (id == null) return;
    if (parsed && typeof parsed === 'object') parsed.requestId = id;
    var entry = purchaseCallbacks[String(id)];
    if (entry) entry.resolve(parsed, id);
    else recordLatePurchase(id, parsed);
  }
  function dispatchPurchaseReject(e, resultRequestId) {
    if (resultRequestId == null) return;
    var entry = purchaseCallbacks[String(resultRequestId)];
    if (entry) entry.reject(e, resultRequestId);
    else recordLatePurchase(resultRequestId, { error: String((e && e.message) || e || 'purchase-failed') });
  }
  // The native side reports every purchase result through this
  // dispatcher, always with the request ID of the purchase it
  // belongs to: window.__hitoikiPurchase.resolve(json, requestId).
  window.__hitoikiPurchase = { resolve: dispatchPurchaseResolve, reject: dispatchPurchaseReject };
  var billing = typeof B.billingEntitlement === 'function' ? {
    getEntitlement: function () {
      try { return Promise.resolve(parseBilling(B.billingEntitlement())); }
      catch (e) { return Promise.reject(e); }
    },
    getProducts: function () {
      try {
        var v = parseBilling(B.billingProducts());
        return Promise.resolve(Array.isArray(v) ? v : (v.products || []));
      } catch (e) { return Promise.reject(e); }
    },
    purchase: function (o, requestId) {
      var productId = typeof o === 'string' ? o : (o && o.productId) || '';
      var rid = requestId == null ? (o && o.requestId) : requestId;
      // A request ID is mandatory: without one the result can never be
      // matched to this purchase, so refuse to start.
      if (rid == null || String(rid) === '') return Promise.reject(new Error('missing-request-id'));
      // No fallback to the old ID-less native purchase API: without
      // billingPurchaseWithRequest the result can never be matched
      // to this purchase, so fail explicitly instead of starting a
      // purchase whose outcome cannot be verified.
      if (typeof B.billingPurchaseWithRequest !== 'function') return Promise.reject(new Error('purchase-unavailable'));
      if (purchaseBusy) return Promise.reject(new Error('busy'));
      purchaseBusy = true;
      return new Promise(function (resolve, reject) {
        var settled = false;
        var key = String(rid);
        function done(fn, val) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          purchaseBusy = false;
          // Only this purchase's registry entry is removed; entries
          // for other (earlier, timed-out) purchases stay in place
          // so their late results still reach them.
          delete purchaseCallbacks[key];
          fn(val);
        }
        var timer = setTimeout(function () {
          // On timeout keep this purchase's registry entry as a
          // late-result sink: the native callback may still arrive
          // (possibly after a later purchase has finished) and must
          // be judged by request ID, not dropped.
          settled = true;
          purchaseBusy = false;
          purchaseCallbacks[key] = {
            resolve: function (parsed) {
              delete purchaseCallbacks[key];
              recordLatePurchase(rid, parsed);
            },
            reject: function (e) {
              delete purchaseCallbacks[key];
              recordLatePurchase(rid, { error: String((e && e.message) || e || 'purchase-failed') });
            }
          };
          reject(new Error('timeout'));
        }, 120000);
        purchaseCallbacks[key] = {
          resolve: function (parsed) {
            if (parsed && parsed.cancelled) { done(reject, new Error('cancelled')); return; }
            done(resolve, parsed);
          },
          reject: function (e) {
            done(reject, e instanceof Error ? e : new Error(String((e && e.message) || e || 'purchase-failed')));
          }
        };
        try {
          B.billingPurchaseWithRequest(productId, String(rid));
        } catch (e) { done(reject, e); }
      });
    },
    restore: function (requestId) {
      // A missing native restore entry point is an explicit failure, not a
      // silent fallback to a plain entitlement read.
      try {
        if (typeof B.billingRestoreWithRequest === 'function') {
          var v = parseBilling(B.billingRestoreWithRequest(String(requestId == null ? '' : requestId)));
          if (requestId != null && (v.requestId == null || String(v.requestId) !== String(requestId))) return Promise.reject(new Error('unverified'));
          return Promise.resolve(v);
        }
        if (typeof B.billingRestore !== 'function') return Promise.reject(new Error('restore-unavailable'));
        // Synchronous fallback: the return value is bound to this very
        // call, which is the equivalent of an echoed request ID.
        var fallback = parseBilling(B.billingRestore());
        if (requestId != null && fallback && typeof fallback === 'object') fallback.requestId = requestId;
        return Promise.resolve(fallback);
      } catch (e) { return Promise.reject(e); }
    }
  } : null;
  var ads = typeof B.adsShowBanner === 'function' ? {
    init: function () { B.adsInit(); return Promise.resolve(); },
    // Actual native ad-request permission (UMP canRequestAds equivalent).
    // Initialization alone never counts as consent.
    canRequestAds: function () {
      try { return typeof B.adsCanRequestAds === 'function' && B.adsCanRequestAds() === 'true'; }
      catch (e) { return false; }
    },
    showBanner: function () { B.adsShowBanner(); return Promise.resolve(); },
    hideBanner: function () { B.adsHideBanner(); return Promise.resolve(); },
    showInterstitial: function (kind) {
      return new Promise(function (resolve) {
        var settled = false;
        var adRequestId = 'ad-' + Date.now() + '-' + Math.floor(Math.random() * 1e9);
        function done(v) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          window.__hitoikiAd = null;
          resolve(v);
        }
        var timer = setTimeout(function () { done(false); }, 30000);
        // Ad results must carry this request ID; ID-less or mismatched
        // callbacks are ignored (the timeout settles as not shown).
        window.__hitoikiAd = function (v, resultRequestId) {
          if (resultRequestId == null || String(resultRequestId) !== adRequestId) return;
          done(v);
        };
        try {
          if (typeof B.adsShowInterstitialWithRequest === 'function') B.adsShowInterstitialWithRequest(kind, adRequestId);
          else B.adsShowInterstitial(kind);
        } catch (e) {
          try { B.adsShowInterstitial(); } catch (e2) { done(false); }
        }
      });
    },
    preloadAppOpen: function () {
      // Preserve request-ID and SDK diagnostics in the manual WebView
      // path as well. No load callback means no confirmed loaded ad.
      if (typeof B.adsPreloadAppOpenWithRequest !== 'function')
        return Promise.resolve({ok:false,reason:'unsupported'});
      return new Promise(function (resolve) {
        var settled = false;
        var rid = 'appopen-load-' + Date.now() + '-' + Math.floor(Math.random() * 1e9);
        function done(result) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (window.__hitoikiAppOpenLoad === handler) window.__hitoikiAppOpenLoad = null;
          resolve(result);
        }
        var timer = setTimeout(function () { done({ok:false,reason:'timeout'}); }, 45000);
        var handler = function (loaded, resultRequestId, code, message) {
          if (resultRequestId == null || String(resultRequestId) !== rid) return;
          var ok = loaded === true || loaded === 'true';
          var hasCode = code != null && code !== '' && Number.isFinite(Number(code));
          done({ok:ok,reason:ok?'':hasCode?'load-error:'+Number(code):'callback-false',
            code:hasCode?Number(code):null,message:typeof message==='string'?message.slice(0,240):''});
        };
        window.__hitoikiAppOpenLoad = handler;
        try { B.adsPreloadAppOpenWithRequest(rid); }
        catch (e) { done({ok:false,reason:'exception',message:String(e && e.message || e).slice(0,240)}); }
      });
    },
    showAppOpen: function () {
      if (typeof B.adsShowAppOpenWithRequest !== 'function') return Promise.resolve({ok:false,reason:'unsupported'});
      return new Promise(function (resolve) {
        var settled = false;
        var rid = 'appopen-' + Date.now() + '-' + Math.floor(Math.random() * 1e9);
        function done(result) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (window.__hitoikiAd === handler) window.__hitoikiAd = null;
          if (window.__hitoikiAppOpen === handler) window.__hitoikiAppOpen = null;
          resolve(result);
        }
        var timer = setTimeout(function () { done({ok:false,reason:'timeout'}); }, 30000);
        var handler = function (shown, resultRequestId, code, message) {
          if (resultRequestId == null || String(resultRequestId) !== rid) return;
          var ok = shown === true || shown === 'true';
          var hasCode = code != null && code !== '' && Number.isFinite(Number(code));
          done({ok:ok,reason:ok?'':hasCode?'show-error:'+Number(code):'callback-false',
            code:hasCode?Number(code):null,message:typeof message==='string'?message.slice(0,240):''});
        };
        // Maintain compatibility with a manual native implementation
        // that reports the App Open result via the shared callback.
        window.__hitoikiAd = handler;
        window.__hitoikiAppOpen = handler;
        try { B.adsShowAppOpenWithRequest(rid); }
        catch (e) { done({ok:false,reason:'exception',message:String(e && e.message || e).slice(0,240)}); }
      });
    },
    showPrivacyOptions: function () { B.adsShowPrivacyOptions(); return Promise.resolve(); },
    privacyOptionsRequired: function () { return Promise.resolve(B.adsPrivacyRequired() === 'true'); }
  } : null;
  window.Capacitor = {
    Plugins: {
      HitoikiMedia: media,
      Preferences: {
        get: function (o) { return Promise.resolve({ value: B.prefsGet(o.key) || null }); },
        set: function (o) {
          B.prefsSet(o.key, o.value);
          var back = B.prefsGet(o.key);
          if (String(back == null ? '' : back) !== String(o.value)) return Promise.reject(new Error('prefs verify failed'));
          return Promise.resolve();
        },
        remove: function (o) { B.prefsRemove(o.key); return Promise.resolve(); }
      },
      LocalNotifications: {
        checkPermissions: function () { return Promise.resolve({ display: B.notifyPermissionStatus() }); },
        requestPermissions: function () { return Promise.resolve({ display: B.requestNotifyPermission() }); },
        schedule: function (o) {
          var now = Date.now(), scheduled = [], failed = false;
          // An ID is only reported as scheduled when the native side
          // confirms the registration ("true"). An unconfirmed ID is
          // a partial failure: it must not enter the caller's
          // scheduled map, or delivered-sync would wait on a
          // notification that does not exist.
          function confirmed(r) { return r === true || r === 'true'; }
          (o.notifications || []).forEach(function (n) {
            var at = n.schedule && n.schedule.at;
            var atMs = at == null ? null : (at instanceof Date ? at.getTime() : new Date(at).getTime());
            try {
              if (atMs != null && !isNaN(atMs) && atMs > now + 2000) {
                // Without a native scheduling entry point this is a failure,
                // never a silent success.
                if (typeof B.notifyAt !== 'function') failed = true;
                else if (confirmed(B.notifyAt(n.title || '', n.body || '', atMs, n.id))) scheduled.push({ id: n.id });
                else failed = true;
              } else if (typeof B.notifyWithId === 'function') {
                if (confirmed(B.notifyWithId(n.title || '', n.body || '', n.id))) scheduled.push({ id: n.id });
                else failed = true;
              } else if (confirmed(B.notify(n.title || '', n.body || ''))) {
                scheduled.push({ id: n.id });
              } else failed = true;
            } catch (e) { failed = true; }
          });
          if (failed) {
            // Partial failure: some IDs may already be registered
            // natively. Attach the confirmed ones so the caller can
            // track exactly what exists instead of guessing.
            var error = new Error('notifyAt unavailable');
            error.scheduled = scheduled;
            return Promise.reject(error);
          }
          return Promise.resolve({ notifications: scheduled });
        },
        getPending: function () {
          // The native pending list is the confirmation source for
          // schedule/cancel: only IDs the native side still holds
          // count as registered. A missing or malformed list is
          // "cannot confirm", never an empty success.
          if (typeof B.notifyPending !== 'function') return Promise.reject(new Error('pending-unavailable'));
          try {
            var list = JSON.parse(B.notifyPending());
            if (!Array.isArray(list)) return Promise.reject(new Error('pending-unavailable'));
            return Promise.resolve({ notifications: list });
          } catch (e) {
            return Promise.reject(new Error('pending-unavailable'));
          }
        },
        cancel: function (o) {
          // Cancellation is only a success when the native side
          // confirms it per ID. A missing notifyCancel, a false /
          // "false" result, or an exception are all failures the
          // caller must not treat as cancelled.
          if (typeof B.notifyCancel !== 'function') return Promise.reject(new Error('notify cancel unavailable'));
          try {
            var failed = false;
            (o.notifications || []).forEach(function (n) {
              var r = B.notifyCancel(n.id);
              if (r !== true && r !== 'true') failed = true;
            });
            if (failed) return Promise.reject(new Error('notify cancel failed'));
          } catch (e) {
            return Promise.reject(new Error('notify cancel failed'));
          }
          return Promise.resolve();
        },
        getDeliveredNotifications: function () {
          // "Cannot tell" is not "zero delivered": a missing native
          // record or a malformed one rejects, so the caller holds
          // its announcements instead of assuming nothing fired.
          if (typeof B.notifySent !== 'function') return Promise.reject(new Error('delivered-unavailable'));
          try {
            var list = JSON.parse(B.notifySent());
            if (!Array.isArray(list)) return Promise.reject(new Error('delivered-unavailable'));
            return Promise.resolve({ notifications: list });
          } catch (e) {
            return Promise.reject(new Error('delivered-unavailable'));
          }
        }
      },
      Filesystem: {
        writeFile: function (o) {
          var r = parse(B.writeCacheFile(o.path, o.data));
          return r && r.uri ? Promise.resolve({ uri: r.uri }) : Promise.reject(new Error('write failed'));
        }
      },
      Share: {
        share: function (o) { B.shareFiles((o.files && o.files[0]) || '', o.text || ''); return Promise.resolve({}); }
      }
    }
  };
  if (billing) window.Capacitor.Plugins.HitoikiBilling = billing;
  if (ads) window.Capacitor.Plugins.HitoikiAds = ads;
})();
