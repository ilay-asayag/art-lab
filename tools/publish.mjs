#!/usr/bin/env node
// Publishes one game's Art Lab build to this site, encrypted.
//   node tools/publish.mjs --game throne-rock --build ~/RiderProjects/throne-rock-encore/Builds/EncoreWeb
//   node tools/publish.mjs --game powder-dash --build ~/RiderProjects/platform-games-powder-dash/NativePreview/Builds/WebNative
// The build folder is what `techart.py play` serves (it has lab.html and Build/).
// The password is read from the macOS Keychain entry "studio-art-lab" and never printed.
// Each file is gzipped, split into parts under 40 MB (GitHub refuses files over 100 MB) and each part is
// encrypted with AES-256-GCM (12-byte IV first, tag last: the layout WebCrypto expects). vault.js reverses it.
import { execFileSync } from "node:child_process";
import { createCipheriv, createHash, pbkdf2Sync, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const PART = 40 * 1024 * 1024;
const ITER = 310000;
const GAMES = { "throne-rock": "Throne Rock", "powder-dash": "Powder Dash", "nebula-rush": "Nebula Rush", "pixel-picnic": "Pixel Picnic",
  "sky-dunes": "Sky Dunes", "sky-swish": "Sky Swish", "knife-storm": "Knife Storm", "flick-kick": "Flick Kick" };

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? a.concat([[v.slice(2), all[i + 1]]]) : a), []));
const game = args.game, build = args.build && resolve(args.build.replace(/^~/, process.env.HOME));
const SITE = args.site ? resolve(args.site) : resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SERVICE = args.service || "studio-art-lab"; // --service lets a local test use a throwaway password
if (!GAMES[game] || !build) { console.error("usage: publish.mjs --game " + Object.keys(GAMES).join("|") + " --build <folder with lab.html>"); process.exit(1); }

const password = execFileSync("security", ["find-generic-password", "-s", SERVICE, "-w"], { encoding: "utf8" }).trim();
if (!password) throw new Error("Keychain entry " + SERVICE + " is empty");

function encrypt(key, buf) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
  return Buffer.concat([iv, c.update(buf), c.final(), c.getAuthTag()]);
}

// vault.json: the salt stays the same between publishes so devices stay unlocked and notes keep their space.
const vaultPath = join(SITE, "vault.json");
let vault = existsSync(vaultPath) ? JSON.parse(readFileSync(vaultPath, "utf8")) : null;
const derive = v => pbkdf2Sync(password, Buffer.from(v.salt, "base64"), v.iter, 64, "sha256");
if (!vault) {
  vault = { salt: randomBytes(16).toString("base64"), iter: ITER, id: randomBytes(4).toString("hex") };
  vault.check = encrypt(derive(vault).subarray(0, 32), Buffer.from("studio-art-lab")).toString("base64");
  writeFileSync(vaultPath, JSON.stringify(vault, null, 2) + "\n");
  console.log("Created vault.json (new salt).");
}
const key = derive(vault).subarray(0, 32);

// Lab page: the rendered lab.html of the build, plus the vault and the notes button.
let page = readFileSync(join(build, "lab.html"), "utf8");
const loader = page.match(/<script src="Build\/([^"]+)\.loader\.js"><\/script>/);
if (!loader) throw new Error("lab.html has no Build/<name>.loader.js script tag");
const name = loader[1];
page = page.replace(loader[0], `${loader[0]}\n<script src="../vault.js"></script>\n<script>ArtVault.wrapUnity(${JSON.stringify(game)});</script>`);
page = page.replace("</body>", `<script src="../notes.js" data-game="${game}"></script>\n</body>`);

const out = join(SITE, game);
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "enc"), { recursive: true });
mkdirSync(join(out, "Build"), { recursive: true });
writeFileSync(join(out, "index.html"), page);
copyFileSync(join(build, "Build", name + ".loader.js"), join(out, "Build", name + ".loader.js"));

const files = { data: [name + ".data", "application/octet-stream"], framework: [name + ".framework.js", "text/javascript"], wasm: [name + ".wasm", "application/wasm"] };
const manifest = { game, title: GAMES[game], built: new Date().toISOString(), files: {} };
for (const [k, [file, type]] of Object.entries(files)) {
  const raw = readFileSync(join(build, "Build", file));
  const gz = gzipSync(raw, { level: 9 });
  const parts = [];
  for (let i = 0; i * PART < gz.length || i === 0; i++) {
    const enc = encrypt(key, gz.subarray(i * PART, (i + 1) * PART));
    const partName = `${k}-${createHash("sha256").update(enc).digest("hex").slice(0, 16)}.bin`;
    writeFileSync(join(out, "enc", partName), enc);
    parts.push({ name: partName, size: enc.length });
  }
  manifest.files[k] = { type, size: raw.length, parts };
  console.log(`${file}: ${(raw.length / 1e6).toFixed(1)} MB -> ${parts.length} encrypted part(s), ${(gz.length / 1e6).toFixed(1)} MB`);
}
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`Published ${GAMES[game]} into ${out}`);
