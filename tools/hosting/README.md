# OVHcloud static site

The server runs nginx on Ubuntu. It serves only the root HTML, JS, CSS, robots.txt, sitemap.xml, assets and labs from a committed revision. The Git repository, developer tools, dependencies and CreamFly data stay outside the document root. No Node process is required.

## Publish a release

Review the chosen commit and build the lab bundle locally if its source changed. From this repository, set `KSG_WEB_HOST` to the existing SSH destination for the website VPS. Verify the host identity before deployment. Use the following command for a new release.

```sh
tools/publish-static.sh "$KSG_WEB_HOST" HEAD
```

The script uses the server's existing `/var/www/ksg/releases` directory and requires passwordless sudo for the release operations. It verifies the transferred archive, extracts as the SSH user, switches the release to root ownership and replaces the `current` symlink atomically. It refuses to overwrite a release. A source push alone does not update the VPS.

Check the production URL, the lab, a missing page, the www redirect and a byte range from a river movie. Verify the lab with `python3 tools/check_black_hole.py --browser-channel chrome --url https://kingsalmongames.com/labs/black-hole/`.

## Roll back

On the server, use `readlink /var/www/ksg/current` and `ls /var/www/ksg/releases` to identify the current revision and select a verified earlier one. From `/var/www/ksg`, set `previous` to the earlier full commit hash and switch the link.

```sh
test -s "releases/$previous/index.html" &&
  sudo ln -s "releases/$previous" .rollback &&
  sudo mv -Tf .rollback current
```

Verify the same public routes again. Content changes need no nginx restart.

## Server configuration

The nginx 1.24 site file `kingsalmongames.conf` belongs at `/etc/nginx/sites-available/kingsalmongames`, with a link from `sites-enabled` once the two-host certificate is present. The static snippet belongs at `/etc/nginx/snippets/ksg-static.conf`. Check changes with `sudo nginx -t` before reloading. The primary domain is `kingsalmongames.com`. The www host redirects to it and preserves paths and query strings.

Certbot uses the `kingsalmongames.com` certificate name. Keep keys on the VPS. The systemd timer renews both names using the HTTP webroot `/var/www/ksg-acme`. Verify renewal with `sudo certbot renew --cert-name kingsalmongames.com --dry-run --run-deploy-hooks`. The executable `renew-nginx` hook belongs at `/etc/letsencrypt/renewal-hooks/deploy/ksg-reload-nginx`. It only reloads nginx for this certificate.

## Profile sign-in

Publishing static files alone adds backup guidance. Build 100 and earlier keep the save on the original phone. If the options route is absent, cloud access is off or all sign-in methods are disabled, the page shows local-save guidance without a sign-in form. A temporary service failure offers a retry.

### Before activation

1. Verify that the candidate includes `profile.html`, `profile.css` and `profile.js`. Run [the local profile and passkey checks](../../README.md#local-checks). Review the game’s privacy and deletion behavior against the supported player build. The site contains no credentials and uses no email service of its own.
2. Confirm the game’s `game/Assets/Resources/RacingService.json` endpoint still matches `$ksg_api` in [ksg-profile-proxy.conf](ksg-profile-proxy.conf). Check `GET /v1/ksg/options` on that HTTPS host. A 404 means the matching API is absent. A 503 with `cloud_disabled` means cloud access is off. A 200 lists configured methods as booleans. Test delivery and recovery independently before making a method available.
3. For passkeys, confirm the game API has the required schema and a single instance for active pairing challenges. The WebAuthn relying party is `kingsalmongames.com`. Keep the exact origin `https://kingsalmongames.com`. The API needs both `KSG_CLOUD_ENABLED` and `KSG_PASSKEYS_ENABLED`. Before enabling, install the proxy, verify the disabled state and plan a recovery test with a supported mobile build.
4. For passkeys or email alone, leave `ksg-verification-origin` empty in `profile.html`. Before enabling Apple and Google, set it to the exact HTTPS origin of the broker configured by `KSG_OIDC_ISSUER`, without credentials, path, query, fragment or trailing slash. The website hides both social buttons when the origin is missing or invalid. Only the API holds service secrets.
5. On the verified VPS, record `readlink /var/www/ksg/current` and compare the live site and static snippet with the previous revision. Check `systemctl is-active systemd-resolved`, `/etc/resolv.conf` for the local 127.0.0.53 stub and `/etc/ssl/certs/ca-certificates.crt` for the trust store. Keep an exact copy of the previous nginx files outside the include directories.

### Optional proxy installation

Publish the reviewed static release using the procedure above. Stage the following three files from that same revision over the verified SSH connection outside the document root. Compare SHA-256 hashes before installing. From the staged directory on the VPS run the following commands.

```sh
set -eu
sudo -n install -d -m 0755 /etc/nginx/ksg-profile.d
sudo -n install -m 0644 ksg-profile-proxy.conf /etc/nginx/snippets/ksg-profile-proxy.conf
sudo -n install -m 0644 ksg-profile.conf /etc/nginx/ksg-profile.d/ksg-profile.conf
sudo -n install -m 0644 kingsalmongames.conf /etc/nginx/sites-available/kingsalmongames
sudo -n nginx -t
sudo -n systemctl reload nginx
```

The browser receives a public ten-character reference in a fragment from the game and immediately removes it. The player must approve the link or restore action before a passkey prompt can open. Only linking offers creation. The six-digit verification code belongs in the game on the initiating phone and expires after two minutes. For a web-only check the page passes the code directly back to the API and shows only the summary. Keep external scripts and analytics off this page.

The [primary HTTPS server](kingsalmongames.conf) includes `/etc/nginx/ksg-profile.d/*.conf` only when present. Keep the shared proxy snippet outside that directory. [ksg-profile.conf](ksg-profile.conf) allows only `GET /v1/ksg/options`, `POST /v1/ksg/web/begin`, `POST /v1/ksg/web/verify`, `POST /v1/ksg/passkey/options` and `POST /v1/ksg/passkey/finish`. All four POSTs require JSON and the primary site origin. The proxy strips incoming cookies, credentials and forwarding chains, enforces HTTPS verification and prevents caching. Do not log bodies, addresses, codes or tokens. Render sits between nginx and the API. Check rate-limit behavior across distinct clients because a one-hop forwarded-header policy may group website users under the VPS address.

### Check and roll back

Run the static checks above and verify that the waitlist still preselects Creamcheese. The following read-only checks issue no sign-in requests.

```sh
site=https://kingsalmongames.com
curl -sS -i "$site/v1/ksg/options"
curl -sS -I "$site/profile.html"
for path in 'options?probe=1' web/begin web/verify passkey/options passkey/finish save link/begin restore/verify; do
  curl -sS -o /dev/null -w "%{http_code} $path\n" "$site/v1/ksg/$path"
done
```

Expect JSON options for the intended enablement state and `Cache-Control: private, no-store` on both options and profile. The eight probes should return 400, 405, 405, 405, 405, 404, 404 and 404 respectively. Check the disabled state before rolling out, then use an authorized test account to verify the displayed timestamp and totals against the original device, sign-out, expiration and recovery in the game. Verify a passkey-backed restore on a second installation with access to the same key. Keep the source save intact until the balances match. No verification code belongs in a URL.

If a check fails, disable the profile routes by moving `/etc/nginx/ksg-profile.d/ksg-profile.conf` outside that directory. Restore the saved nginx files if necessary. Run `sudo -n nginx -t && sudo -n systemctl reload nginx` and confirm the site now returns 404 for options. Restore the previous static symlink if needed. This procedure affects only the website. Disable the API separately if required, preserving all backup data.
