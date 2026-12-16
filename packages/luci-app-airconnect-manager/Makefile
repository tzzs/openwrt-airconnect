include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-airconnect-manager
# Bumped by release-please together with airconnect-manager's PKG_VERSION; the
# two must agree because the LuCI package DEPENDS on the backend package.
# The x-release-please-start-version block is what makes release-please bump
# the version; without it the generic updater skips the file. The marker must
# not sit on the PKG_VERSION line: a trailing comment would become part of the
# value and break the package's build directories.
# x-release-please-start-version
PKG_VERSION:=0.3.0
# x-release-please-end
PKG_RELEASE:=1

LUCI_TITLE:=AirBridge · 隔空音箱
LUCI_DEPENDS:=+airconnect-manager +luci-base
LUCI_PKGARCH:=all
# Vite already minifies app.css. CssTidy strips @container conditions
# and applies the phone layout to the desktop workspace.
LUCI_MINIFY_CSS:=0
PKG_LICENSE:=MIT

# The luci feed is installed into package/feeds/luci, so from this package's
# directory it is two levels up. $(TOPDIR) is deliberately not used here: the
# SDK's package scanner sources this Makefile with an unset TOPDIR to build the
# package index, and $(TOPDIR)/feeds/luci/luci.mk then resolves to
# /feeds/luci/luci.mk, the dump fails, and the package never registers --
# `make defconfig` silently drops CONFIG_PACKAGE_luci-app-airconnect-manager and
# the build stops with "no APK". The relative include resolves against luci.mk's
# own directory, which is what the in-feed packages (luci-app-acl and friends)
# do too, and it works both during the scan and during a real build.
include ../../feeds/luci/luci.mk

# Do not call BuildPackage here. luci.mk already calls it for every package in
# LUCI_BUILD_PACKAGES, which is the main package and the generated translation
# packages. A second call redefines the install recipes that luci.mk set up,
# the build log fills with "overriding recipe for target" warnings, and the
# translation packages are never registered -- `make package/luci-i18n-<name>/compile`
# then fails with "No rule to make target". The in-feed packages end with a
# comment instead of a second call for exactly this reason.
