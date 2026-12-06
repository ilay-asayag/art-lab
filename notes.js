// Art Lab notes: a "Note" button on the lab that saves a screenshot of the game plus the artist's comment
// to the team's private notes space (Firebase Realtime Database, path /artnotes/<space>, rules in
// studio-ilay/firebase/database.rules.json). The space id comes from the password (see vault.js).
(function () {
  var me = document.currentScript, GAME = me.dataset.game;
  var LABTITLE = (document.querySelector("h1") || {}).textContent || "";
  var TITLE = LABTITLE.replace(/\s*Art Lab\s*$/, "").trim() || GAME; // same name the lab uses for its saved edits
  var CATS = ["Colour", "Readability / text", "Layout / HUD", "Model / asset", "Effect / animation", "Sound", "Performance", "Other"];
  var SEVS = [["must", "Must fix"], ["should", "Should fix"], ["idea", "Idea"]];
  var NAME = "artlab.name";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  var css = document.createElement("style");
  css.textContent =
    ".an-bar{position:fixed;left:16px;bottom:16px;z-index:50;display:flex;gap:8px;font:600 14px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}" +
    ".an-bar a,.an-bar button{display:inline-flex;align-items:center;gap:6px;padding:10px 14px;border-radius:999px;border:0;cursor:pointer;text-decoration:none;font:inherit;box-shadow:0 4px 16px rgba(0,0,0,.35)}" +
    ".an-note{background:#ffbe0b;color:#1a1300}.an-board{background:#26222b;color:#f3f0f5}" +
    ".an-modal{position:fixed;inset:0;z-index:60;display:grid;place-items:center;background:rgba(8,6,12,.7);font:15px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f3f0f5}" +
    ".an-card{width:min(560px,94vw);max-height:92vh;overflow:auto;background:#1e1b21;border-radius:16px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.5)}" +
    ".an-card h2{margin:0 0 4px;font-size:20px}.an-ctx{color:#a9a3b0;font-size:13px;margin-bottom:12px}" +
    ".an-shot{display:flex;gap:12px;align-items:flex-start;margin-bottom:12px}.an-shot img{width:120px;border-radius:8px;border:1px solid #3a3540}" +
    ".an-card label{display:block;font-size:13px;color:#a9a3b0;margin:10px 0 4px}" +
    ".an-card input[type=text],.an-card select,.an-card textarea{box-sizing:border-box;width:100%;font:inherit;padding:10px 12px;border-radius:10px;border:1px solid #3a3540;background:#141216;color:#fff}" +
    ".an-card textarea{min-height:110px;resize:vertical}.an-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}" +
    ".an-sev{display:flex;gap:6px}.an-sev button{flex:1;padding:9px;border-radius:10px;border:1px solid #3a3540;background:#141216;color:#f3f0f5;font:inherit;cursor:pointer}" +
    ".an-sev button.on{background:#e5372a;border-color:#e5372a}" +
    ".an-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}.an-actions button{padding:11px 18px;border-radius:10px;border:0;font:inherit;font-weight:700;cursor:pointer}" +
    ".an-save{background:#e5372a;color:#fff}.an-cancel{background:#2d2932;color:#f3f0f5}.an-err{color:#ff8a80;font-size:13px;margin-top:8px}" +
    ".an-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:70;background:rgba(20,18,22,.95);color:#fff;padding:10px 16px;border-radius:999px;font:600 14px/1.2 -apple-system,sans-serif}" +
    ".an-toast a{color:#ffbe0b}";
  document.head.appendChild(css);

  var bar = document.createElement("div");
  bar.className = "an-bar";
  bar.innerHTML = '<button class="an-note" type="button" title="Write a note about what you see (takes a screenshot)">&#9998; Note</button>' +
    '<a class="an-board" href="' + ArtVault.root + 'notes/#' + GAME + '" target="_blank" rel="noopener">Notes board</a>' +
    '<a class="an-board" href="' + ArtVault.root + '">All labs</a>';
  document.body.appendChild(bar);
  $(".an-note", bar).addEventListener("click", openNote);

  function context() {
    var on = $("#showcase button.on"), dev = $("#device");
    var bits = [on ? "Showcase: " + on.textContent.trim() : "Normal game"];
    if (dev && dev.selectedOptions[0]) bits.push(dev.selectedOptions[0].textContent.trim());
    var edits = $("#edits"); if (edits && edits.textContent) bits.push(edits.textContent.trim());
    return bits.join(" · ");
  }
  function styleEdits() { try { return localStorage.getItem("artlab:" + TITLE) || "{}"; } catch (e) { return "{}"; } }

  function screenshot() {
    var c = $("#unity-canvas");
    if (!c || !c.width) return "";
    var h = Math.min(960, c.height), w = Math.round(c.width * h / c.height);
    var out = document.createElement("canvas"); out.width = w; out.height = h;
    try {
      out.getContext("2d").drawImage(c, 0, 0, w, h);
      for (var q = 0.82; q > 0.3; q -= 0.12) { var url = out.toDataURL("image/jpeg", q); if (url.length < 380000) return url; }
    } catch (e) { }
    return "";
  }

  var modal = null;
  function openNote() {
    if (modal) return;
    var shot = screenshot(), ctx = context(), sev = "should";
    modal = document.createElement("div");
    modal.className = "an-modal";
    modal.innerHTML = '<form class="an-card">' +
      "<h2>Note on " + esc(TITLE) + "</h2>" +
      '<div class="an-ctx">' + esc(ctx) + "</div>" +
      (shot ? '<div class="an-shot"><img alt="Screenshot of the game right now" src="' + shot + '"><label style="margin:0"><input type="checkbox" name="withShot" checked> Attach this screenshot</label></div>' : "") +
      '<label for="an-text">What bothers you, or what would you change?</label><textarea id="an-text" name="text" maxlength="3000" placeholder="e.g. The combo number is hard to read on the small phone; try a heavier font and a darker outline."></textarea>' +
      '<div class="an-row"><div><label for="an-cat">About</label><select id="an-cat" name="cat">' + CATS.map(function (c) { return "<option>" + esc(c) + "</option>"; }).join("") + "</select></div>" +
      '<div><label>Priority</label><div class="an-sev">' + SEVS.map(function (s) { return '<button type="button" data-sev="' + s[0] + '"' + (s[0] === sev ? ' class="on"' : "") + ">" + s[1] + "</button>"; }).join("") + "</div></div></div>" +
      '<label for="an-by">Your name</label><input type="text" id="an-by" name="by" maxlength="30">' +
      '<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="withStyle" checked> Include my current Art Lab edits (' + Object.keys(JSON.parse(styleEdits())).length + ")</label>" +
      '<div class="an-err" hidden></div>' +
      '<div class="an-actions"><button type="button" class="an-cancel">Cancel</button><button class="an-save">Save note</button></div></form>';
    document.body.appendChild(modal);
    var form = $("form", modal), err = $(".an-err", modal);
    try { form.by.value = localStorage.getItem(NAME) || ""; } catch (e) { }
    // The game listens to the keyboard on the whole page; keep typing inside the form.
    ["keydown", "keyup", "keypress"].forEach(function (t) { form.addEventListener(t, function (e) { e.stopPropagation(); if (t !== "keydown") return;
      if (e.key === "Escape") close();
      // Unity cancels Enter before the browser submits, so submit here: Enter in a one-line field, Cmd/Ctrl+Enter in the text box.
      if (e.key === "Enter" && (e.target.tagName === "INPUT" || e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); }
    }); });
    $(".an-sev", modal).addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      sev = b.dataset.sev; Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle("on", x === b); });
    });
    $(".an-cancel", modal).addEventListener("click", close);
    setTimeout(function () { form.text.focus(); }, 30);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = form.text.value.trim(), by = form.by.value.trim();
      if (!text) { err.hidden = false; err.textContent = "Write a few words first."; return; }
      if (!by) { err.hidden = false; err.textContent = "Add your name so we know who to ask."; form.by.focus(); return; }
      try { localStorage.setItem(NAME, by); } catch (x) { }
      var note = { g: GAME, by: by, cat: form.cat.value, sev: sev, text: text, ctx: ctx, t: { ".sv": "timestamp" }, st: "open" };
      if (shot && form.withShot && form.withShot.checked) note.shot = shot;
      if (form.withStyle.checked && styleEdits() !== "{}") note.style = styleEdits().slice(0, 20000);
      var save = $(".an-save", modal); save.disabled = true; save.textContent = "Saving…";
      var s = ArtVault.require();
      fetch(ArtVault.db + "/artnotes/" + s.space + ".json", { method: "POST", body: JSON.stringify(note), headers: { "Content-Type": "application/json" } })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); close(); toast('Note saved &middot; <a href="' + ArtVault.root + "notes/#" + GAME + '" target="_blank" rel="noopener">see the board</a>'); })
        .catch(function (x) { save.disabled = false; save.textContent = "Save note"; err.hidden = false; err.textContent = "Couldn't save (" + x.message + "). Check your connection and try again."; });
    });
  }
  function close() { if (modal) { modal.remove(); modal = null; var c = $("#unity-canvas"); if (c) c.focus(); } }
  function toast(html) {
    var t = document.createElement("div"); t.className = "an-toast"; t.innerHTML = html; document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 5000);
  }
})();
