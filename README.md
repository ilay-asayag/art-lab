# Studio Art Lab (hosted)

The Throne Rock and Powder Dash Art Labs, always online at https://ilay-asayag.github.io/art-lab/,
so the art team doesn't need anyone's computer running.

- **Password protected.** The game builds here are encrypted (AES-256-GCM). The team password, turned
  into a key with PBKDF2 in the browser, unlocks them (`vault.js`). Without it the files are noise.
  The password lives in Ilay's macOS Keychain, entry `studio-art-lab`:
  `security find-generic-password -s studio-art-lab -w`
- **Notes.** The "Note" button in each lab saves a screenshot, the comment, a priority and the
  current Art Lab edits to Firebase (project `studio-ilay-scores`, path `/artnotes/<space>`; rules in
  `studio-ilay/firebase/database.rules.json`). The space id comes from the password, so only people with
  the password can read the notes. Board: `notes/`.

## Publish a new build
Build the browser version as usual (`python3 Tools/tech-art/techart.py build`, or Unity menu
PlayPerfect → Tech Art → Build browser version), then:

```bash
node tools/publish.mjs --game throne-rock --build ~/RiderProjects/throne-rock-encore/Builds/EncoreWeb
node tools/publish.mjs --game powder-dash --build ~/RiderProjects/platform-games-powder-dash/NativePreview/Builds/WebNative
```

Then commit and push. Builds are large, so each publish replaces the history with one commit
(`git checkout --orphan new && git add -A && git commit -m publish && git branch -M main && git push -f`).

## Change the password
Update the Keychain entry, delete `vault.json`, publish both games again. Everyone enters the new
password once; notes left under the old password stay in the old space (move them with the Firebase CLI).
