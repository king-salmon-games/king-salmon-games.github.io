#!/usr/bin/env bash
# Stage an immutable static release, then switch the nginx document root atomically.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
host=${1:?Usage: tools/publish-static.sh USER@HOST [COMMIT]}
commit=$(git rev-parse --verify "${2:-HEAD}^{commit}")
ssh_options=(-o BatchMode=yes -o StrictHostKeyChecking=yes -o ClearAllForwardings=yes -o ForwardAgent=no)
archive=$(mktemp)
trap 'rm -f "$archive"' EXIT
git archive --format=tar "$commit" -- ':(top,glob)*.html' ':(top,glob)*.js' ':(top,glob)*.css' \
  robots.txt sitemap.xml assets labs > "$archive"
# The public tree must contain only ordinary files and directories.
tar -tvf "$archive" | awk '$1 !~ /^[-d]/ { bad = 1 } END { exit bad }'
digest=$(shasum -a 256 "$archive" | cut -d' ' -f1)
ssh "${ssh_options[@]}" "$host" "set -eu
  cd /var/www/ksg
  release=releases/$commit
  test ! -e \"\$release\"
  file=\$(mktemp)
  trap 'rm -f \"\$file\"' EXIT
  cat > \"\$file\"
  echo '$digest  '\"\$file\" | sha256sum --check -
  sudo -n install -d -m 755 -o \"\$(id -un)\" \"\$release\"
  tar --no-same-owner -xf \"\$file\" -C \"\$release\"
  for page in index.html 404.html labs/black-hole/index.html labs/black-hole/simulation.js; do
    test -s \"\$release/\$page\"
  done
  sudo -n chown -R root:root \"\$release\"
  sudo -n chmod -R u=rwX,go=rX \"\$release\"
  sudo -n ln -s \"\$release\" .next-$commit
  sudo -n mv -Tf .next-$commit current
  readlink current" < "$archive"
