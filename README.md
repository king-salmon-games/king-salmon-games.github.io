# King Salmon Games website

Static studio website for [kingsalmongames.com](https://kingsalmongames.com), served by nginx on OVHcloud. The homepage introduces Creamcheese x Phone, PocketLink, and Wumbos. [Labs](https://kingsalmongames.com/labs/black-hole/) hosts the interactive Black Hole project.

## Work on the site locally

From the checkout directory on Windows, start the preview with this command.

```powershell
py -m http.server 4173 --bind 127.0.0.1
```

On macOS or Linux, use `python3` in place of `py`. Open [the local site](http://127.0.0.1:4173/). Edit a file and refresh the page to see the change. Press Ctrl+C in the serving terminal to stop it.

The website ships plain HTML, CSS, JavaScript, and local assets. Ordinary editing requires only a static server and a browser.

## Where to edit

| File | Purpose |
| --- | --- |
| `index.html` | Homepage, game collection order and links, studio introduction, and contact |
| `styles.css` | Shared navigation, local fonts, colors, homepage layout, and responsive styles |
| `site.js` | Mobile menu, swipeable game collection, and fallback video playback |
| `water-surface.js` | Responsive landscape framing, frame budget, and fallback selection |
| `pool-detail.js` | Scroll-driven pool detail and presentation of the synchronized pool strip on touch devices |
| `river-scene.js` | WebGL renderer shared by the homepage and the film encoder |
| `river-light.js`, `river-light.css` | Eastern solar clock and lighting for the sky, forest, waterfall and pool |
| `river-moon.js`, `moon-disc.js`, `river-moon-clouds.js` | Local lunar position, surface shading, and cloud cover. Run `node tools/check_river_moon.mjs` to compare against JPL Horizons. |
| `assets/river-scene/water.frag` | Falling sheets, simulated pool surface, reflections, foam, and spray |
| `assets/river-scene/weather.frag` | Volumetric clouds, valley mist, and wind in the trees |
| `assets/river-scene/wind.glsl` | Shared gust direction, timing, and cloud travel |
| `assets/river-scene/` | Silent desktop and portrait waterfall films, still backgrounds, and the landscape art record |
| `interior.css` | Project pages, wishlist, support, privacy, and custom 404 layouts |
| `wumbos.html`, `creamcheese.html`, `pocketlink.html` | Individual project information, approved artwork, and wishlist links |
| `wumbos-cloud.js`, `assets/wumbos-cloud.frag` | Real-time volumetric cloud and lighting on the Wumbos teaser |
| `wishlist.html`, `wishlist.js` | Select games and prepare an email signup request |
| `profile.html`, `profile.css`, `profile.js` | Passkey handoff, optional sign-in and read-only Creamcheese x Phone backup summary |
| `support.html`, `privacy.html`, `creamcheese-delete-account.html` | Studio contact information, game support, privacy and profile deletion |

## Waterfall

Different notches in the ledge feed the falls at different rates. Each surge splits into strands that carry bright streaks downhill and accelerate toward the pool. A signed distance field describes the folded sheets so the shader can trace their surfaces and calculate how they transmit and scatter light. The strongest surges strike three landing zones in the pool. The falling sheet, spray and outgoing wave share the impact time, with the travel time from the lip calculated under gravity.

The pool uses a depth-averaged wave model on its own shoreline and submerged bars. An offline solver records how a short pressure pulse at each landing zone travels, bends over shallower water, reflects from the banks and exits downstream. The live shader adds the signed heights and slopes of all arriving pulses before calculating reflections, refraction or breaking foam. Crests reinforce and troughs can cancel them. Where a trough approaches the bed, its depth and normal adjust together to preserve a thin water layer. Fine ripples fade near the banks, while foam travels with the current. [Shallow-water equations](https://www.clawpack.org/riemann_book/html/Shallow_water.html)

The bright ribbons on the waterfall come from a separate neural field trained on 192 high-speed camera frames of water falling over a three-metre weir. The training targets are signed distances in the camera image to the edges of the bright water, together with local brightness. The distance fit had a root mean square error of 0.88 pixels on 24 withheld frames in the 160 × 112 crop. The footage supplies the optical pattern. The three-dimensional sheet geometry and its thickness are modeled. A broad ribbon pattern follows the main drop, and the short ledges use narrower, more aerated streams. [Experimental data](https://doi.org/10.5281/zenodo.3686591)

As the hero title and button fade, the foreground pool resolves three shorter bands of surface waves. Their heights and slopes affect reflections, refraction, and the foam on each crest. The live shader takes up to five surface-intersection steps and filters waves smaller than a pixel.

The pool also uses surface motion learned from a stereo recording of the Black Sea. The dataset supplies grids of water heights reconstructed from two camera views. We took 240 frames at 15 Hz over a 1.55 m square, held out every eighth frame, and trained a neural signed distance field near the air–water interface. It learns from points above, below, and on the measured surface. On the held-out frames the fitted surface had a height RMSE of 2.83 cm, compared with 7.23 cm for the training-set mean water level. This measures interpolation within the recording. The riverbanks, current and foam come from the site's river simulation. [Data and credits](https://kingsalmongames.com/support.html#river-credits)

The network estimates the height and vertical normal component at each horizontal position and time. Multiplying the vertical residual by that component approximates signed distance close to the surface. The shader advects the measured four-metre tile and samples its zero crossing and slopes. Connected parts of the basin advance together on a water clock that starts at a different point each visit.

The sky shader traces sunlight through a high veil and a deeper bank of clouds. On the distant slopes, a separate volume moves pockets of vapor across the mountains and above the falls. A traveling gust bends the fir crowns, followed by smaller branch movements as the trees settle. The renderer projects a softened shadow from the cloud density onto the canopy, rock and water.

The light follows the sun at Salmon River Falls in New York. Solar elevation and direction are calculated from the current UTC instant and the falls' coordinates, so visitors around the world see the same Eastern dawn, daylight and sunset across seasonal and daylight-saving changes. At night the moon's phase and height influence the light on clouds and whitewater. A small color map applies the same light to the poster, the film and the live renderer, and updates on return to the tab. [New York State location](https://dec.ny.gov/places/salmon-river-falls-unique-area) · [Solar equations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF)

Touch devices use native video for the landscape and render the water as a transparent WebGL layer when the GPU can sustain it. The film supplies the sky during a swipe. Its playhead controls the wind and cloud shadows while the water continues through film loops. The silent fallback film contains 96 seconds of water rendered with the same shader. Each frame includes a registered strip of detailed pool water revealed by scrolling on devices using film alone.

The night sky uses the Moon’s local altitude, azimuth, phase and pole orientation at the falls. The painted panorama faces south, with a compressed elevation scale and an enlarged lunar disk for readability on phones. The illuminated side follows the Sun. An optical transmission atlas sampled from the weather shader lets the same moving clouds, branches and ridge obscure the Moon in every rendering mode. The lunar surface map comes from NASA’s Scientific Visualization Studio. [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/)

On desktop, WebGL takes over at the film's current playhead and targets 30 fps. It repaints the full landscape whenever the drawing buffer changes size and limits the simulation step after a dropped frame. The film also covers GPU interruptions and sustained slow rendering. On touch devices WebGL can take over if video playback fails.

The homepage paints the still first. Known software renderers and browsers without suitable WebGL skip the simulation assets. `scene-performance.js` also checks actual frame intervals on the river and Wumbos cloud. The river can reduce resolution or switch to the film. If the decoder falls behind, the page drops the extra pool detail first and keeps a lit still as the final fallback. Motion pauses out of view and in hidden tabs.

The waterfall control remembers a pause on this browser. Reduced motion, data saving and the [still link](https://kingsalmongames.com/?motion=off) start with the still without downloading the film or simulation. Visitors can press Play to start the waterfall.

With the local preview running on port 4173, run these checks using Python Playwright and Chrome. The framing and resume checks simulate a capable renderer on test hosts while running the real shaders. The modes check also exercises unmodified software detection, failed media and slow rendering.

```sh
python3 tools/check_river_modes.py --browser-channel chrome
python3 tools/check_river_framing.py --browser-channel chrome
python3 tools/check_river_resume.py --browser-channel chrome
```

The original landscape is `assets/river-scene/river-desktop.webp` (1717 × 916). The portrait crop uses columns 820–1552. From the checkout root, rebuild the assets affected by your edits.

| Change | Command | Offline dependencies |
| --- | --- | --- |
| Water boundaries | `python tools/build_water_mask.py`, then rebake the pool | NumPy, OpenCV |
| Pool dynamics and foam | `python tools/bake_water_dynamics.py` | NumPy, Numba, Pillow |
| Impact waves after changing the shoreline, depth or landing zones | `python tools/bake_pool_response.py`, then `python tools/check_pool_response.py` | NumPy, Numba, Pillow |
| Sky boundary, canopy, valley clouds, or cloud shadows | `python tools/build_weather.py`, then `python tools/build_solar_zones.py` | NumPy, Pillow |
| Lunar cloud cover after changing the sky or wind | `python tools/bake_moon_clouds.py --browser-channel chrome` | Python Playwright and Pillow, Chrome with WebGL |
| Water boundaries used for sunlight and reflections | `python tools/build_solar_zones.py` after changing the water mask | Pillow |
| Films, opening stills, and pool masks after changing a shader or its inputs | `python tools/render_river.py --browser-channel chrome --output-dir assets/river-scene` | Python Playwright and Pillow, Chrome with WebGL, FFmpeg with libx264 and libwebp |

For Playwright's bundled Chromium, install it with `python -m playwright install chromium` and omit `--browser-channel chrome`.

### Rebuild the measured pool waves

To export the existing trained weights, run these commands with Python, PyTorch, NumPy and Pillow. Rebuild the films afterward.

```sh
python tools/train_pool_sdf.py --device cpu --weights tools/measured-pool-sdf.npz --surface fitted-pool.npz
python tools/bake_measured_pool.py fitted-pool.npz
```

To retrain from the original observations, install h5py and `fsspec[http]` for extraction. The released fit used PyTorch 2.4.1 and torch-directml on a Radeon RX 6700 XT. The trainer also accepts `--device cuda` or `--device cpu`.

```sh
python tools/extract_measured_pool.py --output measured-capture.npz
python tools/train_pool_sdf.py measured-capture.npz --device directml --weights tools/measured-pool-sdf.npz --surface fitted-pool.npz
python tools/bake_measured_pool.py fitted-pool.npz
```

### Rebuild the falling-sheet material

To rebuild the eight-second material loop from the saved field, use Python with PyTorch, SciPy, NumPy and Pillow. The site samples the baked texture. Rebuild the films after changing the material.

```sh
python tools/train_falls_sdf.py --device cpu --weights tools/measured-falls-sdf.npz --atlas assets/river-scene/measured-falls.webp
```

To retrain, extract the original clip with FFmpeg and a RAR-capable 7-Zip installation, then fit the field on the GPU. The extractor also accepts an existing copy of the original recording through `--video`.

```sh
python tools/extract_measured_falls.py --output measured-falls.npz
python tools/train_falls_sdf.py measured-falls.npz --device directml --weights tools/measured-falls-sdf.npz --atlas assets/river-scene/measured-falls.webp
```

## Navigation

Each listed project has clickable artwork, linked titles, detail pages, and matching wishlist links. Navigation uses ordinary page links and URL fragments, including the legacy Wumbos fragments. Descriptions and detail-page navigation work without JavaScript.

The wishlist picker prepares a `mailto:` message to the studio's existing address. Visitors must send that message to join; the site never claims an email was sent or a signup completed. A copyable message supports webmail, and direct email remains available without JavaScript. Selections are not persisted or transmitted by the site. Incoming wishlist requests are handled through the studio inbox.

The **Join waitlist** link on the Creamcheese x Phone page opens `wishlist.html?game=creamcheese` with just that game selected.

## Player profile

The Creamcheese x Phone page and support guide link to `profile.html`. Build 100 and earlier keep the save on the phone. In supported versions, players start linking and recovery through **Settings → King Salmon Games**. The game opens the profile page with a public pairing reference. After confirming with a passkey, the player enters a short-lived code back in the game on that phone. Recovery requires access to the same passkey. Passkey sync depends on the provider and device settings.

Opening the page directly lets players sign in to check a timestamp and totals. The site never receives a game session or full save. It clears the summary on sign-out, page exit or after five minutes.

### Local checks

Use Python Playwright and installed Chrome. `python3 tools/check_profile.py --browser-channel chrome` serves static files and mock responses entirely within the browser. It checks the waitlist, responsive layouts, disabled methods, email, Apple, Google and handoff consent.

For the full passkey flow, start a disposable in-memory game API on loopback with `KSG_CLOUD_ENABLED=true` and `KSG_PASSKEYS_ENABLED=true`. Set `PORT` to its port and `SAMPLE` to the synthetic one-level Unity fixture from the game’s PlayMode tests. Use a fresh test service and no player data. The following command creates temporary game profiles and exercises both directions of the mobile handoff plus the website summary.

```sh
python3 tools/check_passkeys.py --port "$PORT" --sample "$SAMPLE"
```

The test intercepts the studio origin before navigation, serves static resources from disk and sends API requests only to 127.0.0.1. Chrome’s virtual authenticator exercises both native and legacy [WebAuthn JSON conversion](https://developer.mozilla.org/en-US/docs/Web/API/PublicKeyCredential/toJSON). It checks rejection of a device-bound key, cancellation, the returned save and player, one-time verification, code hiding and summary expiration. Physical devices and actual provider sync require separate checks.

Before publishing profile support, follow the [same-origin proxy and provider setup](tools/hosting/README.md#profile-sign-in) and verify in-game backup, privacy and deletion behavior against the release candidate.

## Artwork sources

The river landscape was created with built-in ImageGen. The [art record](assets/river-scene/artwork.json) includes the full landscape prompt and the filenames used by the site. Barlow Condensed and DM Sans are self-hosted with their licenses in `assets/fonts/`.

The game imagery reuses artwork and development captures from the studio's source repositories. Most copied opaque PNGs were encoded as JPEG at quality 86, preserving their dimensions and reducing the delivery files by about 80%. The approved Creamcheese x Phone app icon is an exact-byte PNG copy of the December 4 V22 artwork; its 840 px gallery image is a lossless WebP of a LANCZOS resize. The wishlist uses a 112 px PNG, and the game-specific pages use 32 px favicons and 180 px Apple touch icons from the same source. Studio-wide icons retain the crowned-salmon branding. The transparent wordmark also remains an exact-byte PNG copy. Source and delivery hashes are recorded in `assets/icon-provenance.json`.

| Website asset | Source repository and path |
| --- | --- |
| `creamcheese-app-icon.png`, `gallery/creamcheese.webp`, `creamcheese-icon-112.png`, `creamcheese-favicon-32.png`, `creamcheese-touch-icon-180.png` | `creamcheese`: `artifacts/icon-creme-falling-block-20261204/creme-falling-block-v22-flush.png`, approved December 4; Crème, cracked phone block and Challenge tile path |
| `creamcheese-wordmark.png` | `creamcheese`: `game/Assets/Resources/Art/TitleWordmark.png` |
| `creamcheese-gameplay.jpg` | `creamcheese`: `artifacts/campaign-qa/puzzle-area-1-390x844-normal-view-1.png` |
| `pocketlink-artwork.jpg` | `link-party`: `ios/LinkPartyApp/Assets.xcassets/AppIcon.appiconset/PocketLink-1024-v5.png` |
| `wumbos-app-icon.jpg`, `gallery/wumbos.webp` | [Wumbos TestFlight marketing icon on Apple's CDN](https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/2b/16/61/2b166106-10f8-ae72-f9d1-2eec0a3615e5/AppIcon-0-0-1x_U007emarketing-0-3-85-220.png/1024x1024bb.png), 1024 × 1024 |

The Creamcheese x Phone page uses the same artwork as its homepage card. The unused 60-second solo and multiplayer trailer comes from the `creamcheese` project's `artifacts/trailers/overtone-ascent-multiplayer-60s-20261119/` directory.

The earlier `creamcheese-character.jpg` portrait is preserved as historical artwork and is no longer linked by active pages. The existing gameplay capture, trailer and trailer poster remain unchanged development records; their baked historical titles are not rewritten. Public page titles, accessible labels, sharing metadata and wishlist text use the exact current name `Creamcheese x Phone`; existing `creamcheese` routes and IDs remain stable.

The Wumbos teaser uses a clear skyline and a rooftop observer in `assets/wumbos-rooftop.webp`, created with built-in ImageGen. The homepage and wishlist keep the original icon. The older promotional illustrations remain in the repository.

WebGL 2 renders the entire cloud over the clear skyline. The shader traces rays through a shifting 3D density field built from the river scene’s `cloud-noise.png`. The cloud scatters warm light from within and cooler light from the sky. If the composition changes, adjust `signUV` and the foreground boundary in `assets/wumbos-cloud.frag`.

`assets/wumbos-cloud-cover.webp` is a 1672 × 941 capture of the scene at time zero, without the playback button. It serves as the sharing image and stays visible during startup, with reduced motion, or when WebGL 2 is unavailable. Recapture it after changing the artwork or shader.

## Labs · Black Hole

[/labs/black-hole/](https://kingsalmongames.com/labs/black-hole/) presents Josh Hall’s computer graphics final. Tap or click the scene to launch a photon. Right-click still works. Focus the scene and press Enter or Space for a keyboard launch. Each shot replaces the previous one.

`labs/black-hole/fragment.glsl` is the original submission, including its line endings. Its SHA-256 is `8979cac3639c78688965bd771cb1f2a445001135ffbe992b6f3cd537c804be68`. The adapted component in `tools/black-hole/page.tsx` retains the orthographic plane and one drawing pixel per CSS pixel. The local vertex shader replaces the course project’s shared import.

The canvas fills the viewport below the header. Before shader compilation, the component applies a vertical offset to the fragment coordinates so narrow screens can show more sky above and below the disk. It stores each launch point relative to the center of the scene and reprojects it on resize, preserving the photon’s path and age across rotations. With reduced motion enabled, the animation starts on the first launch. Browsers without WebGL 2 show the 1200 × 630 sharing image rendered at `iTime = 1.46` and `iShot = (0.12, 0.755, 0)`.

After editing TSX or GLSL, run `npm ci` and `npm run build` in `tools/black-hole/`. Commit the generated bundle and license file in `labs/black-hole/`. Refresh `third-party-notices.txt` if dependencies change. The deployed files need only a static server. With the local preview running, Python Playwright and Chrome installed, run `python3 tools/check_black_hole.py --browser-channel chrome` at the repo root.

## Publishing

GitHub stores the source. After reviewing and pushing a revision, publish it to the VPS with `tools/publish-static.sh "$KSG_WEB_HOST" HEAD`. See the [deployment and rollback guide](tools/hosting/README.md). The VPS serves committed static assets and does not need a Node process. Squarespace manages the domain, and the www host redirects to the primary domain.
