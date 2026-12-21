#!/bin/bash
set -euo pipefail

# ============================================================================
# update.sh — safe in-place update for a single-country SIS install.
#
# Fetches the code of the latest release (or of the development branch, see
# RELEASE_CHANNEL below), saves a copy of the database if it is about to
# change, applies any pending DB migrations, then rebuilds and recreates ONLY
# the application containers and refreshes nginx (recreated or restarted only
# if its definition, its configuration or the published nginx image changed).
#
#   fetch release → database backup → apply migrations/*.sql → up --build
#   sis-api sis-api-glosis sis-web-mapping → refresh nginx → health check
#
# IT NEVER TOUCHES YOUR DATA. It does not run `down`, never passes `-v`, and
# never reloads the seed dump. Everything you uploaded — the Postgres database
# (sis-database), the pyCSW records (sis-metadata) and the rasters
# (sis-web-services) — lives in volumes that `up --build` leaves untouched.
#
# Out of scope (left running untouched): the data containers themselves
# (Postgres / pyCSW / MapServer base images). A Postgres *major* upgrade or a
# change to those images is a deliberate, manual operation — not this script.
#
# Versions. A release is a git tag named after the year and month it was made,
# vYY.MM (v26.12 = December 2026); a fix to a release adds a third number
# (v26.12.1). RELEASE_CHANNEL, read from the environment or from .env, says
# what this install follows:
#   stable  (default)  the latest release. The install only ever moves
#                      forward, from one release to a newer one. Until the
#                      first release is published it follows the branch.
#   main               the development branch, commit by commit (demonstration
#                      and test servers).
#
# Usage:   ./update.sh [-y]      # run from the install dir; -y skips the prompt
# Env:     DC="docker compose"   # override the compose command if needed
#          RELEASE_CHANNEL=stable|main   # overrides the value in .env
#          SKIP_BACKUP=1         # do not save the database before migrations
# ============================================================================

cd "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"   # the install / repo root

DC="${DC:-docker compose}"
DB_SVC="sis-database"
APP_SVCS="sis-api sis-api-glosis sis-web-mapping"   # code containers only
ASSUME_YES=0
[ "${1:-}" = "-y" ] && ASSUME_YES=1

err(){ echo "ERROR: $*" >&2; exit 1; }
# psql inside the running DB container (data DB is sis/sis).
dbpsql(){ $DC exec -T "$DB_SVC" psql -U sis -d sis "$@"; }

# ---- preflight -------------------------------------------------------------
command -v git >/dev/null 2>&1 || err "git not found."
$DC version >/dev/null 2>&1     || err "'docker compose' not available."
[ -d .git ]                     || err "not a git checkout: $(pwd)"
[ -f docker-compose.yml ]       || err "docker-compose.yml not found in $(pwd)"
dbpsql -tAc "SELECT 1" >/dev/null 2>&1 \
  || err "$DB_SVC is not reachable — start the stack first (docker compose up -d)."

# Release tags: vYY.MM, or vYY.MM.N for a fix to that release.
REL_RE='^v[0-9]{2}\.(0[1-9]|1[0-2])(\.[0-9]+)?$'
REL_GLOB='v[0-9][0-9].[0-9][0-9]*'
# The release tag HEAD sits on exactly (the newest, should there be several).
tag_at_head(){ git tag --points-at HEAD 2>/dev/null | grep -E "$REL_RE" | sort -V | tail -n 1 || true; }
# The version to show: "26.12" on a release, "26.12+14" fourteen commits
# after it, nothing when no release can be seen from this checkout.
sis_version(){
  local t d rest n
  t=$(tag_at_head)
  if [ -n "$t" ]; then echo "${t#v}"; return 0; fi
  d=$(git describe --tags --long --match "$REL_GLOB" 2>/dev/null) || return 0
  rest=${d%-g*}; n=${rest##*-}; t=${rest%-*}
  if printf '%s\n' "$t" | grep -Eq "$REL_RE" && [ "$n" -gt 0 ] 2>/dev/null; then
    echo "${t#v}+$n"
  fi
}
# "26.12 (abc1234)", or the commit alone.
describe_head(){
  local v; v=$(sis_version)
  if [ -n "$v" ]; then echo "$v ($(git rev-parse --short HEAD))"; else git rev-parse --short HEAD; fi
}

CHANNEL="${RELEASE_CHANNEL:-}"
if [ -z "$CHANNEL" ] && [ -f .env ]; then
  CHANNEL=$(sed -n 's/^RELEASE_CHANNEL=//p' .env | tail -n 1 | tr -d "\"' \r")
fi
CHANNEL="${CHANNEL:-stable}"
case "$CHANNEL" in stable|main) ;; *) err "RELEASE_CHANNEL must be 'stable' or 'main' (found '$CHANNEL').";; esac

BRANCH=$(git rev-parse --abbrev-ref HEAD)        # "HEAD" when on a release tag
OLD=$(git rev-parse --short HEAD)
OLD_DESC=$(describe_head)
echo "Install dir : $(pwd)"
echo "Channel     : $CHANNEL"
echo "Installed   : $OLD_DESC"

# ---- 0. canonical remote ---------------------------------------------------
# Installs from before the repository moved (FAO-SID/SIS-dev →
# FAO-SID/OpenNSIS → un-fao/OpenNSIS) still point at the old names and ride
# GitHub's redirects — which only survive until a new repository ever claims
# an old name. Re-point such remotes to the official URL, preserving any
# embedded credentials. Forks and custom remotes are left untouched.
CUR_URL=$(git remote get-url origin 2>/dev/null || echo "")
case "$CUR_URL" in
  *github.com/FAO-SID/SIS-dev*|*github.com/FAO-SID/OpenNSIS*|*github.com:FAO-SID/SIS-dev*|*github.com:FAO-SID/OpenNSIS*)
    NEW_URL=$(printf '%s' "$CUR_URL" | sed -E 's#(github\.com[/:])FAO-SID/(SIS-dev|OpenNSIS)#\1un-fao/OpenNSIS#')
    git remote set-url origin "$NEW_URL"
    echo "### 0/4  origin re-pointed to the official repository: $NEW_URL"
    ;;
esac

# ---- 1. fetch the code (auto-stash generated files like pycsw.yml) ----------
# Installs are shallow clones, so nothing here asks for history older than
# what the checkout already holds: releases are listed with ls-remote (names
# only) and a tag is fetched only once it is known to be the one to move to.
echo "### 1/4  fetch"
TARGET=""            # what to check out; empty = stay where we are
FOLLOW_BRANCH=""     # set when the branch itself is followed

if [ "$CHANNEL" = "stable" ]; then
  REMOTE_TAGS=$(git ls-remote --tags origin 'refs/tags/v*') \
    || err "could not list the releases on the remote (network? credentials?)."
  # name<TAB>commit, with the commit an annotated tag points to ("^{}" line)
  # taking the place of the tag object's own id.
  RELEASES=$(printf '%s\n' "$REMOTE_TAGS" | awk '
      { name=$2; sub(/^refs\/tags\//, "", name)
        if (name ~ /\^\{\}$/) { sub(/\^\{\}$/, "", name); peeled[name]=$1 }
        else if (!(name in sha)) sha[name]=$1 }
      END { for (n in sha) print n "\t" ((n in peeled) ? peeled[n] : sha[n]) }' \
    | grep -E "^v[0-9]{2}\.(0[1-9]|1[0-2])(\.[0-9]+)?$(printf '\t')" | sort -t "$(printf '\t')" -k1,1V || true)
  LATEST=$(printf '%s\n' "$RELEASES" | tail -n 1 | cut -f1)
  LATEST_SHA=$(printf '%s\n' "$RELEASES" | tail -n 1 | cut -f2)
  CUR_TAG=$(tag_at_head)

  if [ -z "$LATEST" ]; then
    echo "  no release has been published yet: following the branch"
    [ "$BRANCH" = "HEAD" ] && err "not on a branch and no release to move to. Check out 'main' and re-run."
    FOLLOW_BRANCH="$BRANCH"
  elif [ -n "$CUR_TAG" ]; then
    newest=$(printf '%s\n%s\n' "$CUR_TAG" "$LATEST" | sort -V | tail -n 1)
    if [ "$LATEST" != "$CUR_TAG" ] && [ "$newest" = "$LATEST" ]; then
      git fetch --quiet origin "+refs/tags/$LATEST:refs/tags/$LATEST"
      TARGET="$LATEST"
    else
      echo "  already on the latest release (${CUR_TAG#v})"
    fi
  else
    # Not on a release: an install made before releases existed, or one that
    # followed the branch. It moves to the latest release only if that release
    # is ahead of it, and is never taken backwards.
    if [ "$BRANCH" != "HEAD" ]; then
      git fetch --quiet origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH"
    fi
    HEAD_SHA=$(git rev-parse HEAD)
    if [ "$HEAD_SHA" = "$LATEST_SHA" ]; then
      git fetch --quiet origin "+refs/tags/$LATEST:refs/tags/$LATEST"
      echo "  already on the latest release (${LATEST#v})"
    elif git cat-file -e "$LATEST_SHA^{commit}" 2>/dev/null \
         && git merge-base --is-ancestor HEAD "$LATEST_SHA" 2>/dev/null; then
      git fetch --quiet origin "+refs/tags/$LATEST:refs/tags/$LATEST"
      TARGET="$LATEST"
    else
      echo "  this install is ahead of the latest release (${LATEST#v}), or beside it;"
      echo "  the code stays as it is and will move on to the next release."
    fi
  fi
else
  if [ "$BRANCH" = "HEAD" ]; then
    # On a release tag and asked to follow development: go back to the branch.
    FOLLOW_BRANCH="${UPDATE_BRANCH:-main}"
  else
    FOLLOW_BRANCH="$BRANCH"
  fi
fi

if [ -n "$FOLLOW_BRANCH" ]; then
  git fetch --quiet origin "+refs/heads/$FOLLOW_BRANCH:refs/remotes/origin/$FOLLOW_BRANCH"
fi

STASHED=0
unstash(){
  [ "$STASHED" = 1 ] || return 0
  STASHED=0
  git stash pop --quiet 2>/dev/null \
    || echo "  NOTE: could not auto-restore local changes (likely pycsw.yml). If metadata
        misbehaves, re-run the pycsw step from deploy.sh — your data is unaffected."
}
if [ -n "$TARGET" ] || [ -n "$FOLLOW_BRANCH" ]; then
  if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "  local changes present (e.g. generated sis-metadata/pycsw.yml) — stashing"
    git stash push --quiet -m "sis-update-autostash" && STASHED=1 || true
  fi
fi
if [ -n "$TARGET" ]; then
  if ! git checkout --quiet --detach "refs/tags/$TARGET"; then
    unstash
    err "could not check out release ${TARGET#v}. Resolve manually, then re-run."
  fi
elif [ -n "$FOLLOW_BRANCH" ]; then
  if [ "$BRANCH" = "HEAD" ]; then
    if git show-ref --verify --quiet "refs/heads/$FOLLOW_BRANCH"; then
      git checkout --quiet "$FOLLOW_BRANCH" || { unstash; err "could not check out branch '$FOLLOW_BRANCH'."; }
    else
      git checkout --quiet -b "$FOLLOW_BRANCH" "origin/$FOLLOW_BRANCH" \
        || { unstash; err "could not create branch '$FOLLOW_BRANCH'."; }
    fi
  fi
  if ! git merge --ff-only "origin/$FOLLOW_BRANCH" --quiet; then
    unstash
    err "fast-forward failed (history diverged or local commits). Resolve manually, then re-run."
  fi
fi
unstash

NEW=$(git rev-parse --short HEAD)
NEW_DESC=$(describe_head)
if [ "$OLD" = "$NEW" ]; then
  echo "  code unchanged at $NEW_DESC"
else
  echo "  $OLD_DESC → $NEW_DESC"
  git --no-pager log --oneline "$OLD..$NEW" 2>/dev/null | sed 's/^/      /' || true
fi

# ---- confirm ---------------------------------------------------------------
if [ "$ASSUME_YES" != 1 ]; then
  printf "Apply pending migrations and rebuild app containers? Your data is preserved. [y/N] "
  read -r ans
  case "$ans" in y|Y|yes|YES) ;; *) echo "aborted."; exit 0;; esac
fi

# ---- 2. DB migrations ------------------------------------------------------
# Each sis-database/migrations/NNN_*.sql runs once, in filename order, inside a
# single transaction together with its bookkeeping insert — so a failure rolls
# the whole file back and records nothing. Migrations must be idempotent.
echo "### 2/4  database migrations"
dbpsql -v ON_ERROR_STOP=1 -q <<'SQL'
CREATE SCHEMA IF NOT EXISTS api;
CREATE TABLE IF NOT EXISTS api.schema_migration (
  filename   text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
SQL
shopt -s nullglob
pending=()
for f in sis-database/migrations/*.sql; do
  name=$(basename "$f")
  done_=$(dbpsql -tAc "SELECT 1 FROM api.schema_migration WHERE filename = '$name'" | tr -d '[:space:]')
  if [ "$done_" = "1" ]; then
    echo "  skip   $name"
  else
    pending+=("$f")
  fi
done
shopt -u nullglob

if [ "${#pending[@]}" = 0 ]; then
  echo "  (no pending migrations)"
else
  # A copy of the database as it is, before anything changes it. Kept in
  # backups/ (not tracked by git), readable by the owner only; the three most
  # recent are kept. This is a safety net for the update, not a backup policy:
  # it sits on the same disk as the database.
  if [ "${SKIP_BACKUP:-0}" = "1" ]; then
    echo "  database backup skipped (SKIP_BACKUP=1)"
  else
    mkdir -p backups && chmod 700 backups
    dump="backups/pre-update-$(date +%Y%m%d-%H%M%S)-$OLD.sql.gz"
    echo "  backup $dump"
    if ! ( umask 077; $DC exec -T "$DB_SVC" pg_dump -U sis -d sis | gzip > "$dump.part" ); then
      rm -f "$dump.part"
      err "the database backup failed, so nothing was changed in the database. Free some
       disk space and re-run, or re-run with SKIP_BACKUP=1 to update without it."
    fi
    mv "$dump.part" "$dump"
    ls -1t backups/pre-update-*.sql.gz 2>/dev/null | tail -n +4 | while read -r old_dump; do
      rm -f "$old_dump"
    done
  fi
  for f in "${pending[@]}"; do
    name=$(basename "$f")
    echo "  apply  $name"
    { cat "$f"; printf "\nINSERT INTO api.schema_migration(filename) VALUES ('%s');\n" "$name"; } \
      | dbpsql -v ON_ERROR_STOP=1 --single-transaction -q \
      || err "migration '$name' failed — rolled back, nothing recorded. Fix it and re-run."
  done
fi

# ---- 3. rebuild + recreate the application containers -----------------------
# Data containers (sis-database / sis-metadata / sis-web-services) are NOT in
# this list and keep running with their volumes intact.
# Stamp the new version so the Administration → Software & updates panel
# reflects the code just fetched (compose passes these into sis-api).
export GIT_SHA="$NEW"
export SIS_VERSION="$(sis_version)"
export RELEASE_CHANNEL="$CHANNEL"
echo "### 3/4  rebuild app containers (data containers untouched)"
$DC up -d --build $APP_SVCS

# ---- upload folders: writable by the application ---------------------------
# sis-api runs as uid 1000 and saves uploads into bind-mounted folders. A
# folder that first arrives with a pull (sis-site/volume came with the public
# website) is created by git as the user running this script, which is root on
# most servers, and every image upload then fails with "API Error: 500". The
# check runs inside the container just recreated, so a folder is only touched
# when the application really cannot write to it.
for pair in "sis-site/volume:/srv/site-media"; do
  host_dir=${pair%%:*}; in_container=${pair##*:}
  [ -d "$host_dir" ] || continue
  $DC exec -T sis-api test -w "$in_container" </dev/null >/dev/null 2>&1 && continue
  if chown -R 1000:1000 "$host_dir" 2>/dev/null \
     && $DC exec -T sis-api test -w "$in_container" </dev/null >/dev/null 2>&1; then
    echo "  $host_dir: made writable by the application (uid 1000)"
  else
    echo "  WARNING: the application cannot write to $host_dir, so image uploads will fail."
    echo "           Fix it with:  sudo chown -R 1000:1000 $host_dir"
  fi
done

# ---- nginx: apply a changed definition, configuration or image --------------
# nginx is not rebuilt, but the pull may have changed its service definition
# (e.g. a new volume) or sis-nginx/nginx.conf, and the nginx project may have
# published a corrected image since this server last fetched one. Compose
# downloads an image once and then keeps using it, so the current one is
# fetched here: without that a server stays on the nginx it was installed
# with and misses its security fixes. A server that cannot reach the registry
# keeps the image it has and the update goes on. `up -d` recreates the
# container only when the definition or the image changed. The configuration
# needs more care: it is a single-file bind mount and git REPLACES a changed
# file, so the running container keeps seeing the old one and
# `nginx -s reload` would silently re-read that. Only a restart re-attaches
# the mount. The new file is validated inside the running container first,
# and again with the image about to be used, so a broken configuration never
# takes the site down. `--no-deps` keeps the data containers untouched.
nginx_conf_sum(){ $DC exec -T sis-nginx md5sum /etc/nginx/nginx.conf 2>/dev/null | cut -d' ' -f1 || true; }
nginx_version(){ $DC exec -T sis-nginx nginx -v 2>&1 </dev/null | sed -n 's|.*nginx/||p' | tr -d '\r' || true; }
fetch_image(){   # $1 = service whose published image is fetched again
  $DC pull -q "$1" </dev/null >/dev/null 2>&1 \
    || echo "  note: the current image of $1 could not be fetched; it keeps the one it has"
}
fetch_image sis-nginx
want=$(md5sum < sis-nginx/nginx.conf | cut -d' ' -f1)
nginx_ok=1
if $DC exec -T sis-nginx true >/dev/null 2>&1 && [ "$want" != "$(nginx_conf_sum)" ]; then
  { $DC exec -T sis-nginx sh -c 'cat > /tmp/nginx.candidate.conf' < sis-nginx/nginx.conf \
      && $DC exec -T sis-nginx nginx -t -c /tmp/nginx.candidate.conf; } >/dev/null 2>&1 || nginx_ok=0
  $DC exec -T sis-nginx rm -f /tmp/nginx.candidate.conf >/dev/null 2>&1 || true
fi
if [ "$nginx_ok" = 1 ]; then
  # `up` replaces the running container, so first make sure the definition
  # just pulled can start on this host at all (it sets a kernel option that
  # kernels older than 4.15 refuse, and the container would not come up).
  if ! $DC run --rm --no-deps --entrypoint /bin/true sis-nginx </dev/null >/dev/null 2>&1; then
    nginx_can_start=0
  elif ! $DC run --rm --no-deps --entrypoint nginx sis-nginx -t </dev/null >/dev/null 2>&1; then
    nginx_can_start=2
  else
    nginx_can_start=1
  fi
  if [ "$nginx_can_start" = 1 ]; then
    $DC up -d --no-deps sis-nginx
  elif [ "$nginx_can_start" = 2 ]; then
    echo "  WARNING: the nginx image now in use by this installation does not accept"
    echo "           sis-nginx/nginx.conf ('nginx -t' fails with it). The running nginx"
    echo "           container was kept as it is; please report this."
  else
    echo "  WARNING: this host cannot start the updated sis-nginx definition (most likely a"
    echo "           kernel older than 4.15). The running nginx container was kept as it is;"
    echo "           the site works normally, without the new network tuning."
  fi
  if [ "$want" != "$(nginx_conf_sum)" ]; then
    $DC restart sis-nginx >/dev/null 2>&1 || true
    echo "  nginx restarted (configuration changed), version $(nginx_version)"
  elif [ "$nginx_can_start" = 1 ]; then
    echo "  nginx up to date, version $(nginx_version)"
  else
    echo "  nginx left as it was, version $(nginx_version)"
  fi
else
  echo "  WARNING: the new sis-nginx/nginx.conf does not pass 'nginx -t'; nginx was left"
  echo "           running on its previous configuration. Fix the file and re-run."
fi

# ---- Caddy (automatic HTTPS), where it is in use ----------------------------
# Same reasoning as for nginx. Only a server that runs the optional sis-caddy
# front is concerned; its certificates live in a volume and are kept.
if [ -n "$($DC ps -q sis-caddy 2>/dev/null </dev/null || true)" ]; then
  fetch_image sis-caddy
  $DC up -d --no-deps sis-caddy
fi

# ---- 4. health -------------------------------------------------------------
echo "### 4/4  health"
code=""
for _ in $(seq 1 20); do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://localhost/api/health 2>/dev/null || true)
  [ "$code" = "200" ] && break
  sleep 2
done
[ "$code" = "200" ] && echo "  api health: 200" || echo "  api health: $code (give it a few more seconds, then check 'docker compose logs sis-api')"

echo "============================================================"
echo " Update complete: $OLD_DESC → $NEW_DESC.  Data preserved."
echo "============================================================"
