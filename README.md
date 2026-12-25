# Ripple Studio

[Open the editor](https://ripple.dschauhan.me) · [Vercel mirror](https://ripple-studio-dsc.vercel.app)

Ripple is a browser-based multitrack audio editor. Import files, layer clips, split multiple tracks at the playhead, adjust fades and volume, and export a stereo WAV. EQ, compression, delay and reverb are available per clip.

Audio and project edits stay in browser memory. Export before refreshing or closing the tab. The WAV is a rendered mix and cannot restore the editable timeline.

## Run locally

Open index.html in a modern browser. No server, login or environment variables are required.

## Development

Edit source/editor.js for the timeline and audio processing and source/motion.js for the Three.js visuals. Rebuild the bundled app.js from the repository root with Node.js and npm.

    cd source
    npm ci
    npm run build

Commit the rebuilt app.js alongside source changes. To smoke test, import two files, split both, undo, adjust a fade, and export a WAV. Refresh and check that the editor opens empty.

## Static deployment

Publish index.html, style.css, app.js and THREE-LICENSE.txt. Include vercel.json on Vercel or _headers on compatible static hosts. Keep private media and local library folders outside the deployment.
