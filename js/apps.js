/*
 * JUSTAOS app registry.
 * JOS.catalog = every app this build knows. JOS.apps = the apps on this phone: system apps + store apps the user
 * installed (list in "justaos.installed"). Store apps have optional:true and store info
 * { category, tagline, description, features[] }. Installing/removing emits "apps" {id, installed}.
 * An app's own data must use keys "justaos.app.<id>.*" so removing the app can delete it.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  JOS.apps = {};
  JOS.catalog = {};

  function installedList() {
    var l = JOS.store.get('installed', []);
    return Array.isArray(l) ? l : [];
  }

  JOS.isInstalled = function (id) {
    return !!JOS.apps[id];
  };

  JOS.registerApp = function (def) {
    JOS.catalog[def.id] = def;
    if (!def.optional || installedList().indexOf(def.id) >= 0) JOS.apps[def.id] = def;
  };

  JOS.installApp = function (id) {
    var def = JOS.catalog[id];
    if (!def || JOS.apps[id]) return;
    var list = installedList();
    list.push(id);
    JOS.store.set('installed', list);
    JOS.apps[id] = def;
    JOS.emit('apps', { id: id, installed: true });
  };

  JOS.uninstallApp = function (id) {
    var def = JOS.catalog[id];
    if (!def || !def.optional || !JOS.apps[id]) return;
    if (JOS.windows && JOS.windows.openId() === id) JOS.closeApp(true);
    JOS.store.set('installed', installedList().filter(function (x) { return x !== id; }));
    JOS.store.clearPrefix('app.' + id + '.');
    delete JOS.apps[id];
    JOS.emit('apps', { id: id, installed: false });
  };
})();
