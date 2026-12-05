# First Chair

Practice app for band students: pick a part, play along with the backing, and get marked note by note through the device microphone.

## What is in here

- `public/index.html` is the whole app (student side, director's desk and dashboard), built from the source files.
- `public/pieces/index.json` is an optional list of pieces offered to everyone. Empty by default.
- `public/sounds/` holds the instrument sounds: FluidR3 GM samples (by Frank Wen, MIT licence), taken from the WebAudioFont data set and converted to plain data files.
- `api/fc.js` is the band library: bands, band codes, parts, charts and practice results by part.
- `server/store.js` keeps the band library in a private Vercel Blob store.

## What is stored, and what is not

- Charts the director publishes (as compressed MusicXML), band names, part names and band codes.
- Practice results by part: scores, tempo, minutes, and which bars lost marks.
- No student names, emails, accounts, faces or recordings. Students join with a band code and pick a part; the choice lives on their own device. Microphone sound is analysed in the browser and never uploaded.
- The director's passcode is stored only as a salted hash.

## Hosting

The project needs one private Vercel Blob store connected to it (this provides `BLOB_READ_WRITE_TOKEN`). No other settings are required.
Optional settings: `FC_TZ` (default `Australia/Sydney`, used to decide which day a practice session falls on) and `FC_RESULT_CAP` (default `1500` result saves a month, to stay inside the free Blob allowance).
