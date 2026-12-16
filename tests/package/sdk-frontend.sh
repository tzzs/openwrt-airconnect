#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Exercise the build driver from a clean checkout with a minimal offline SDK.
set -eu

root=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export TMPDIR="$work" PATH="$work/bin:$PATH"
app=luci-app-airconnect-manager
translation=luci-i18n-airconnect-manager-zh-cn
repo="$work/repo"
sdk="$work/sdk"
mkdir -p "$repo/scripts" "$repo/packages/$app/frontend" "$work/bin" \
	"$sdk"/{include,scripts,package/feeds/{luci,base,packages}}
cp "$root/scripts/build-sdk.sh" "$repo/scripts/"
touch "$sdk"/{.config,rules.mk,include/package.mk,scripts/feeds}
cat >"$work/bin/npm" <<'SH'
#!/bin/sh
set -eu
touch "$TMPDIR/npm-invoked"
case "$*" in
ci)
	mkdir -p node_modules/.bin
	touch node_modules/.bin/vite
	chmod +x node_modules/.bin/vite ;;
'run build')
	test -x node_modules/.bin/vite
	out=../htdocs/luci-static/resources/airbridge
	mkdir -p "$out"
	echo bundle > "$out/app.js"
	if [ -z "${OMIT_CSS:-}" ]; then echo styles > "$out/app.css"; fi ;;
*) exit 1 ;;
esac
SH
chmod +x "$work/bin/npm"
cat >"$sdk/Makefile" <<'MAKE'
defconfig:
	@true
package/airconnect-engine/compile:
	@mkdir -p bin/packages
	@echo engine > bin/packages/airconnect-engine-1.apk
package/luci-app-airconnect-manager/compile:
	@test -s package/luci-app-airconnect-manager/htdocs/luci-static/resources/airbridge/app.js
	@test -s package/luci-app-airconnect-manager/htdocs/luci-static/resources/airbridge/app.css
	@test ! -d package/luci-app-airconnect-manager/frontend/node_modules
	@mkdir -p bin/packages
	@echo package > bin/packages/luci-app-airconnect-manager-1.apk
	@echo translation > bin/packages/luci-i18n-airconnect-manager-zh-cn-1.apk
MAKE

build() {
	bash "$repo/scripts/build-sdk.sh" --sdk "$sdk" --packages "$1"
}

mkdir -p "$repo/packages/airconnect-engine" "$sdk/dl"
printf 'PKG_VERSION:=1\n' >"$repo/packages/airconnect-engine/Makefile"
touch "$sdk/dl/AirConnect-1.zip"
build airconnect-engine
test ! -e "$work/npm-invoked"

if OMIT_CSS=1 build "$app" >"$work/errors" 2>&1; then
	echo "build-sdk accepted an incomplete bundle" >&2
	exit 1
fi
grep -Fq 'missing LuCI asset: app.css' "$work/errors"
test ! -e "$sdk/package/$app"
build "$app"
mv "$repo/packages/$app/htdocs" "$work/first-bundle"
build "$translation"
