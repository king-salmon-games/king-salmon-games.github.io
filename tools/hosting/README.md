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
