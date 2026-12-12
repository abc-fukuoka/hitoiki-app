'use strict';
/* Android manual-build bridge: exposes Capacitor-shaped plugins backed by the
   native HitoikiAndroid JS interface. No-op on iOS/web where Capacitor is real. */
(function () {
  var B = window.HitoikiAndroid;
  if (!B) return;
  function parse(s) { try { return JSON.parse(s); } catch (e) { return {}; } }
  var media = {
    share: function (o) { return Promise.resolve(parse(B.share(JSON.stringify(o || {})))); },
    saveImage: function (o) {
      var r = parse(B.saveImage(JSON.stringify(o || {})));
      return r && r.error ? Promise.reject(new Error(r.error)) : Promise.resolve(r);
    }
  };
  window.hitoikiNative = media;
  window.Capacitor = {
    Plugins: {
      HitoikiMedia: media,
      Preferences: {
        get: function (o) { return Promise.resolve({ value: B.prefsGet(o.key) || null }); },
        set: function (o) { B.prefsSet(o.key, o.value); return Promise.resolve(); },
        remove: function (o) { B.prefsRemove(o.key); return Promise.resolve(); }
      },
      LocalNotifications: {
        checkPermissions: function () { return Promise.resolve({ display: B.notifyPermissionStatus() }); },
        requestPermissions: function () { return Promise.resolve({ display: B.requestNotifyPermission() }); },
        schedule: function (o) {
          (o.notifications || []).forEach(function (n) { B.notify(n.title || '', n.body || ''); });
          return Promise.resolve({ notifications: [] });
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
})();
