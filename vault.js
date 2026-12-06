// Studio Art Lab vault. Every game build on this site is stored encrypted (AES-256-GCM). The team password
// unlocks it in the browser: PBKDF2 turns the password into a 256-bit file key plus a private notes space id.
// Both are remembered on this device until "Forget this device". Nothing secret is in this file.
(function () {
  var ROOT = new URL(".", document.currentScript.src).href;
  var STORE = "artlab.vault";
  var DB = "https://studio-ilay-scores-default-rtdb.firebaseio.com";

  function b64(u8) { var s = ""; for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(s) { var bin = atob(s), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8; }
  function hex(u8) { return Array.prototype.map.call(u8, function (b) { return b.toString(16).padStart(2, "0"); }).join(""); }
  function aes(raw) { return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]); }
  function open(key, buf) { var u8 = new Uint8Array(buf); return crypto.subtle.decrypt({ name: "AES-GCM", iv: u8.subarray(0, 12) }, key, u8.subarray(12)); }
  function config() { return fetch(ROOT + "vault.json", { cache: "no-cache" }).then(function (r) { return r.json(); }); }

  function saved() { try { return JSON.parse(localStorage.getItem(STORE)) || null; } catch (e) { return null; } }
  function forget() { try { localStorage.removeItem(STORE); } catch (e) { } }

  // Returns true when the password is right (and remembers it), false otherwise.
  function unlock(password) {
    return config().then(function (cfg) {
      return crypto.subtle.importKey("raw", new TextEncoder().encode(password.trim()), "PBKDF2", false, ["deriveBits"]).then(function (base) {
        return crypto.subtle.deriveBits({ name: "PBKDF2", salt: unb64(cfg.salt), iterations: cfg.iter, hash: "SHA-256" }, base, 512);
      }).then(function (bits) {
        var all = new Uint8Array(bits), raw = all.slice(0, 32), space = hex(all.slice(32));
        return aes(raw).then(function (key) { return open(key, unb64(cfg.check)); }).then(function (plain) {
          if (new TextDecoder().decode(plain) !== "studio-art-lab") return false;
          try { localStorage.setItem(STORE, JSON.stringify({ key: b64(raw), space: space, id: cfg.id })); } catch (e) { }
          return true;
        }, function () { return false; });
      });
    });
  }

  function toGate() { location.replace(ROOT + "?next=" + encodeURIComponent(location.pathname + location.search)); }
  function require() { var s = saved(); if (!s) { toGate(); throw new Error("locked"); } return s; }

  // Downloads and decrypts one game's build; resolves to blob URLs for the Unity loader.
  function loadBuild(game, onProgress) {
    var s = require();
    var base = ROOT + game + "/";
    return fetch(base + "manifest.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (m) {
      var total = 0, done = 0;
      Object.keys(m.files).forEach(function (k) { m.files[k].parts.forEach(function (p) { total += p.size; }); });
      return aes(unb64(s.key)).then(function (key) {
        function part(p) {
          return fetch(base + "enc/" + p.name).then(function (r) {
            if (!r.ok) throw new Error("HTTP " + r.status + " for " + p.name);
            var reader = r.body.getReader(), chunks = [], got = 0;
            function pump() {
              return reader.read().then(function (x) {
                if (x.done) return;
                chunks.push(x.value); got += x.value.length;
                onProgress && onProgress(Math.min(1, (done + got) / total));
                return pump();
              });
            }
            return pump().then(function () { done += p.size; return new Blob(chunks).arrayBuffer(); });
          }).then(function (buf) { return open(key, buf); });
        }
        var urls = {}, chain = Promise.resolve();
        Object.keys(m.files).forEach(function (k) {
          var f = m.files[k], plain = [];
          chain = chain.then(function () {
            return f.parts.reduce(function (c, p) { return c.then(function () { return part(p).then(function (b) { plain.push(b); }); }); }, Promise.resolve());
          }).then(function () {
            var stream = new Blob(plain).stream().pipeThrough(new DecompressionStream("gzip"));
            return new Response(stream).arrayBuffer();
          }).then(function (buf) { urls[k] = URL.createObjectURL(new Blob([buf], { type: f.type })); });
        });
        return chain.then(function () { return urls; });
      });
    }).catch(function (e) {
      if (e && e.name === "OperationError") { forget(); toGate(); } // password changed since this device unlocked
      throw e;
    });
  }

  // Swap the Unity loader's createUnityInstance for one that first unlocks the build.
  function wrapUnity(game) {
    require();
    var original = window.createUnityInstance;
    window.createUnityInstance = function (canvas, cfg, onProgress) {
      var label = document.getElementById("loading");
      return loadBuild(game, function (p) { onProgress && onProgress(p * 0.7); }).then(function (urls) {
        cfg.dataUrl = urls.data; cfg.frameworkUrl = urls.framework; cfg.codeUrl = urls.wasm;
        cfg.webglContextAttributes = Object.assign({}, cfg.webglContextAttributes, { preserveDrawingBuffer: true }); // lets notes take screenshots
        return original(canvas, cfg, function (p) { onProgress && onProgress(0.7 + p * 0.3); });
      });
    };
  }

  window.ArtVault = { root: ROOT, db: DB, unlock: unlock, saved: saved, forget: forget, require: require, wrapUnity: wrapUnity };
})();
