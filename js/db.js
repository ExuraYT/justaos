/*
 * JUSTAOS IndexedDB storage for big things (photos, music). localStorage stays for small settings.
 * Metadata and the big data live in separate stores so lists never load every photo/song into memory
 * (the iPhone 6 has 1 GB RAM):
 *   photos {id, created, w, h, fav, thumb}      photoData {id, data (JPEG data URL)}
 *   tracks {id, title, artist, album, duration, size, type, added}      trackData {id, buf (ArrayBuffer)}
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var NAME = 'justaos';
  var VERSION = 1;
  var STORES = ['photos', 'photoData', 'tracks', 'trackData'];
  var dbPromise = null;

  function req(r) {
    return new Promise(function (resolve, reject) {
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
    });
  }

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error('This browser has no IndexedDB.'));
        return;
      }
      var r = window.indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = function () {
        var db = r.result;
        STORES.forEach(function (s) {
          if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
        });
      };
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
      r.onblocked = function () { reject(new Error('Storage is busy. Close other JUSTAOS tabs.')); };
    });
    dbPromise.catch(function () { dbPromise = null; });
    return dbPromise;
  }

  /** Runs fn(stores...) in one transaction, resolves with fn's result when the transaction completed. */
  function tx(names, mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(names, mode);
        var stores = names.map(function (n) { return t.objectStore(n); });
        var result;
        t.oncomplete = function () { resolve(result); };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error || new Error('Not enough storage on this device.')); };
        result = fn.apply(null, stores);
      });
    });
  }

  JOS.db = {
    open: open,

    put: function (store, value) {
      return tx([store], 'readwrite', function (s) { s.put(value); });
    },

    /** Saves metadata + data atomically (both or neither). */
    putPair: function (metaStore, meta, dataStore, data) {
      return tx([metaStore, dataStore], 'readwrite', function (m, d) {
        m.put(meta);
        d.put(data);
      });
    },

    get: function (store, id) {
      return open().then(function (db) {
        return req(db.transaction([store], 'readonly').objectStore(store).get(id));
      });
    },

    /** Every record of a store (use only for the small metadata stores). */
    all: function (store) {
      return open().then(function (db) {
        return new Promise(function (resolve, reject) {
          var out = [];
          var r = db.transaction([store], 'readonly').objectStore(store).openCursor();
          r.onsuccess = function () {
            var c = r.result;
            if (c) {
              out.push(c.value);
              c.continue();
            } else {
              resolve(out);
            }
          };
          r.onerror = function () { reject(r.error); };
        });
      });
    },

    removePair: function (metaStore, dataStore, id) {
      return tx([metaStore, dataStore], 'readwrite', function (m, d) {
        m.delete(id);
        d.delete(id);
      });
    },

    /** Deletes the whole database (Settings -> Erase all data). */
    destroy: function () {
      return new Promise(function (resolve) {
        var finish = function () { resolve(); };
        if (!window.indexedDB) return finish();
        var go = function () {
          dbPromise = null;
          var r = window.indexedDB.deleteDatabase(NAME);
          r.onsuccess = finish;
          r.onerror = finish;
          r.onblocked = finish;
        };
        if (dbPromise) {
          dbPromise.then(function (db) { db.close(); go(); }, go);
        } else {
          go();
        }
      });
    }
  };

  JOS.uid = function (prefix) {
    return (prefix || '') + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  };
})();
