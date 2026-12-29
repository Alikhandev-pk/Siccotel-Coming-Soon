# HIQO: Coming Soon

Pre-launch teaser. A light traces the logo, crystal fills with red, the camera flies through the letter O, its rim tips over and becomes a glass orbit around a phone, all in 2.5 seconds.

React + Vite, Tailwind CSS, GSAP, React Three Fiber, custom GLSL. Needs Node 22.13 or newer.

```
npm install
npm run dev      # http://localhost:3000, page and subscription endpoint
npm run build
npm start        # serves the production build and the endpoint
npm test         # endpoint tests
```

## Subscribers

`POST /api/subscribe` stores addresses in `data/subscribers.db` (SQLite), encrypted with AES-256-GCM. Duplicates are ignored.

Export the list: `npm run -s subscribers:export > subscribers.csv`

| Variable | Purpose |
| --- | --- |
| `HIQO_SECRET` | Encryption secret, 32+ characters. If unset, one is generated in `data/secret.key`. **Without the original secret the stored addresses cannot be read, so back it up.** |
| `HIQO_DATA_DIR` | Where the database lives. Use a persistent disk. |
| `PORT` | Defaults to 3000. |
| `TRUST_PROXY` | Set to `1` only behind a reverse proxy that sets `X-Forwarded-For`. |

## Deploying to Vercel

`api/subscribe.js` replaces the Node server there. Vercel's disk is temporary, so addresses go to Redis:

1. Project > Storage > connect an **Upstash Redis** database. This sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
2. Project > Settings > Environment Variables: add `HIQO_SECRET` (32+ random characters) and keep a copy.
3. Redeploy.

Until both are set the page works, but the form shows an error instead of pretending to save.
To export, run the export command with the same three variables set.

## Replacing things

- **Phone**: a concept, not a real product design. Geometry is in `src/scene/phoneGeometry.js`, pose in `src/scene/Phone.jsx`, studio lights in `src/scene/studio.js`.
- **Glass orbit**: shape in `src/scene/orbit.js`, glass in `orbitFrag` in `src/scene/shaders.js`. Its size and angle, and the phone's place, are in `layout` in `src/stage.js`.
- **Headline font**: Archivo Expanded, the wide cut of Archivo Black (open licence). The headline itself is stored as outlines in `src/ui/headlineGlyphs.js`, so changing its font or wording means exporting new outlines.
- **Intro**: the timeline is `play` in `src/App.jsx`; the 3D logo and tunnel are in `src/scene/intro.js` and `introShaders.js`. It plays once per browser session. The pill at the bottom right replays it and pauses all motion.
- **Still images** for low-end devices and link previews: `public/hero-*.webp`, `public/og.jpg`.
