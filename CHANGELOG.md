# Changelog

## [0.3.3](https://github.com/tzzs/openwrt-airconnect/compare/v0.3.2...v0.3.3) (2026-12-21)


### Bug Fixes

* **luci:** improve AirBridge layout and discovery evidence ([#46](https://github.com/tzzs/openwrt-airconnect/issues/46)) ([e542b95](https://github.com/tzzs/openwrt-airconnect/commit/e542b958419d722e98ba3bd3101a05ca76fb6bed))

## [0.3.2](https://github.com/tzzs/openwrt-airconnect/compare/v0.3.1...v0.3.2) (2026-12-21)

### Bug Fixes

* The optional mDNS refresh worker now closes its ubus connection after each scan. This prevents file descriptor exhaustion that could make LuCI and other ubus clients unavailable after about a day of continuous use. [#45](https://github.com/tzzs/openwrt-airconnect/pull/45)
* The Windows launcher now isolates PowerShell module discovery. [#42](https://github.com/tzzs/openwrt-airconnect/pull/42)

## [0.3.1](https://github.com/tzzs/openwrt-airconnect/compare/v0.3.0...v0.3.1) (2026-12-16)


### Bug Fixes

* **luci:** preserve responsive styles in OpenWrt packages ([1341009](https://github.com/tzzs/openwrt-airconnect/commit/13410099a69dac313c054939c7014d967b715447))

## [0.3.0](https://github.com/tzzs/openwrt-airconnect/compare/v0.2.7...v0.3.0) (2026-12-16)


### Features

* **openwrt:** improve AirPlay discovery, diagnostics and per-speaker latency ([185650f](https://github.com/tzzs/openwrt-airconnect/commit/185650f2a6c61a59d1798a18eb6573494eaa5b57))
* **openwrt:** refresh AirPlay discovery and tune per-speaker playback latency ([c237fdb](https://github.com/tzzs/openwrt-airconnect/commit/c237fdbd7f4433cd9792471e5cf7c748ed1d54c8))
* **windows:** package the AirConnect bridge for Windows with CI ([cfe0418](https://github.com/tzzs/openwrt-airconnect/commit/cfe04180ae6defcdd1d66204f431d73eea92e119))


### Bug Fixes

* **build:** include the LuCI bundle, pin SDK downloads and restore the preview ([d2cf9cd](https://github.com/tzzs/openwrt-airconnect/commit/d2cf9cd3dba01f82c993206826b82245aebaaf42))
* **frontend:** patch Vite to 8.3.7 for GHSA-p4f5-76q4-ffq7 ([43443d5](https://github.com/tzzs/openwrt-airconnect/commit/43443d593a7d4496ca32b330be6bad1398938b3a))
* **luci:** validate one snapshot, rebind saved devices and use checked apply ([0b6db21](https://github.com/tzzs/openwrt-airconnect/commit/0b6db21432bdf3c52b4d96ea7d6725ea0bcf2d35))
* **manager:** correlate broadcast replies and expire stale LuCI indicators ([cea126f](https://github.com/tzzs/openwrt-airconnect/commit/cea126f264daaf21f197d0889e6c63854a33e613))
* **manager:** scope playback to each renderer and aggregate bounded mDNS replies ([9a0da4e](https://github.com/tzzs/openwrt-airconnect/commit/9a0da4ecbf5d58ee886b46761987a40ea72d62eb))
* **migration:** preflight backups and keep failed cutovers disabled ([651529d](https://github.com/tzzs/openwrt-airconnect/commit/651529da3187d21cc7eccd4528833044c3c03e87))
* **migration:** stage recoverable backups and check legacy services before stopping ([52bcc4f](https://github.com/tzzs/openwrt-airconnect/commit/52bcc4f79a492189d52459912e98262da3c58418))
* **openwrt:** protect LuCI saves and migration, correct discovery and SDK builds ([8f83631](https://github.com/tzzs/openwrt-airconnect/commit/8f83631ba7822ea07035bb81bc61055a8682cb12))
* **windows:** preserve user files and validate the packaged x86 launchers ([b7ec03c](https://github.com/tzzs/openwrt-airconnect/commit/b7ec03ca1db72d29191ec49253a32c15c61bd03e))

## [0.2.7](https://github.com/tzzs/openwrt-airconnect/compare/v0.2.6...v0.2.7) (2026-12-14)


### Bug Fixes

* **build:** name the repository for the release upload ([09673c6](https://github.com/tzzs/openwrt-airconnect/commit/09673c6c34dc61b1d5bc0c1db6c4796e58ea3b30))
* **build:** name the repository for the release upload ([6bb7a38](https://github.com/tzzs/openwrt-airconnect/commit/6bb7a3804a3de1b32c7a2391cf4a13d487d43cb6))

## [0.2.6](https://github.com/tzzs/openwrt-airconnect/compare/v0.2.5...v0.2.6) (2026-12-14)


### Bug Fixes

* **build:** unpack the packages instead of asking for their manifest ([fa59b3b](https://github.com/tzzs/openwrt-airconnect/commit/fa59b3ba8f221c019d9ed935ba69873d2337a654))
* **build:** unpack the packages instead of asking for their manifest ([d2cd937](https://github.com/tzzs/openwrt-airconnect/commit/d2cd9375608fb51fb8c3119fb386154433323466))

## [0.2.5](https://github.com/tzzs/openwrt-airconnect/compare/v0.2.4...v0.2.5) (2026-12-14)


### Bug Fixes

* **build:** give apk manifest an initialized root to read ([525ff09](https://github.com/tzzs/openwrt-airconnect/commit/525ff094bc2152e088ed0549fcb156abeb2131f0))
* **build:** give apk manifest an initialized root to read ([36794f1](https://github.com/tzzs/openwrt-airconnect/commit/36794f1dd9c79d33cb7f3c9cdcfecc0dbfec51bb))

## [0.2.4](https://github.com/tzzs/openwrt-airconnect/compare/v0.2.3...v0.2.4) (2026-12-14)


### Bug Fixes

* **build:** build the generated translation package through its parent ([f48c8a7](https://github.com/tzzs/openwrt-airconnect/commit/f48c8a72695eb61166d2c6952995863494710670))
* **build:** build the generated translation package through its parent ([2e38caf](https://github.com/tzzs/openwrt-airconnect/commit/2e38caf94c5cfb6540e05643b4625bcbd65acd52))
* **luci:** let luci.mk register the translation package ([e02e676](https://github.com/tzzs/openwrt-airconnect/commit/e02e6769d7417f05e8c07d243d78642783dacb50))
* **luci:** let luci.mk register the translation package ([1c65b14](https://github.com/tzzs/openwrt-airconnect/commit/1c65b14c5ca6aea3fa492b6ab9a9d8f9ff87448c))

## [0.2.3](https://github.com/tzzs/openwrt-airconnect/compare/v0.2.2...v0.2.3) (2026-12-14)


### Bug Fixes

* **package:** keep the version marker out of the PKG_VERSION value ([487aa0e](https://github.com/tzzs/openwrt-airconnect/commit/487aa0e826483cbba02ff27075a26f7d2eaaaa5a))
* **package:** keep the version marker out of the PKG_VERSION value ([b4fd91f](https://github.com/tzzs/openwrt-airconnect/commit/b4fd91fcc4c283f2722be9797e72800bfdd407f5))

## [0.2.2](https://github.com/tzzs/openwrt-airconnect/compare/v0.2.1...v0.2.2) (2026-12-14)


### Bug Fixes

* **build:** expand HOME in the engine archive checksum ([1dc84f7](https://github.com/tzzs/openwrt-airconnect/commit/1dc84f735f749dc7d2795807cb22ec50ba420039))
* **build:** expand HOME in the engine archive checksum ([dfc42e8](https://github.com/tzzs/openwrt-airconnect/commit/dfc42e8981bdd37dfe03d2913b2fb2cd83ca3fd2))

## [0.2.1](https://github.com/tzzs/openwrt-airconnect/compare/v0.2.0...v0.2.1) (2026-12-14)


### Bug Fixes

* **build:** download the SDK from the directory upstream publishes it in ([4f5157a](https://github.com/tzzs/openwrt-airconnect/commit/4f5157a876c87cacfe6db0b6e269cd35f517dd8e))
* **build:** download the SDK from the directory upstream publishes it in ([e30e7e8](https://github.com/tzzs/openwrt-airconnect/commit/e30e7e8bbf94b26fa8192733bbbc42f3dc7e997c))

## [0.2.0](https://github.com/tzzs/openwrt-airconnect/compare/v0.1.0...v0.2.0) (2026-12-14)


### Features

* **dev:** add mock-backed preview of the production view ([d4dc8fb](https://github.com/tzzs/openwrt-airconnect/commit/d4dc8fb061ea70f17e7defaa8eda74130630fa8c))
* **luci:** add Chinese translation and Pages repository ([f128ca1](https://github.com/tzzs/openwrt-airconnect/commit/f128ca1a5cdbd69e007ec7cbc9d3ec2a774310dd))
* **luci:** add scoped shadcn-inspired stylesheet ([894cd38](https://github.com/tzzs/openwrt-airconnect/commit/894cd38b679e77579b97e4f7b22dac0c3d38f08f))
* **luci:** add shared field validation rules for the manager view ([77a380d](https://github.com/tzzs/openwrt-airconnect/commit/77a380df5803191ca17d295429c21c839ea7aba2))
* **luci:** add speakers, settings and diagnostics view ([e57fabc](https://github.com/tzzs/openwrt-airconnect/commit/e57fabccf67d211e80b1cffcce8fa7e2521d69eb))
* **luci:** offer the advanced engine parameters per engine ([c949c9c](https://github.com/tzzs/openwrt-airconnect/commit/c949c9c7861a0fb634fb6b030e195894c64bf9bd))
* **luci:** register page, permission split and package recipe ([c56900c](https://github.com/tzzs/openwrt-airconnect/commit/c56900c04072c43cf766dbc22d4a7fbadd3c9631))
* **luci:** render broadcasting as a measurement, playback as unknown ([90d36ca](https://github.com/tzzs/openwrt-airconnect/commit/90d36cab6e0e968fb3aee91adb7cc0ccb56e3ce8))
* **luci:** rewrite the AirConnect page as a React + shadcn/ui bundle ([#2](https://github.com/tzzs/openwrt-airconnect/issues/2)) ([5d03707](https://github.com/tzzs/openwrt-airconnect/commit/5d03707995648b06083251928c0a648f834ef4df))
* **luci:** warn when two speakers share an AirPlay name ([c8b769f](https://github.com/tzzs/openwrt-airconnect/commit/c8b769f3a4b575599d4378e2e53fc6f1b2d1f39b))
* **manager:** add a dry-run-first legacy migration script ([a058dea](https://github.com/tzzs/openwrt-airconnect/commit/a058deaf8c801ecd95c93c5bff2b4021b94e7324))
* **manager:** add bounded SSDP discovery parser ([cf33dcf](https://github.com/tzzs/openwrt-airconnect/commit/cf33dcf8d2cc6f445dc03b8742ee276378ab2594))
* **manager:** add package recipe, default UCI config and conffiles ([7c7181f](https://github.com/tzzs/openwrt-airconnect/commit/7c7181fbf1f2744430e53f0313c2a3b33ae30d97))
* **manager:** add pure config validation and XML renderer ([294a79e](https://github.com/tzzs/openwrt-airconnect/commit/294a79e0f0536d4fbacd15c36d22773507d09edb))
* **manager:** add pure state and bounded file modules for the RPC backend ([88ba619](https://github.com/tzzs/openwrt-airconnect/commit/88ba61922d52ea3104b02229842380fa5145c2a1))
* **manager:** add runtime.uc UCI adapter with atomic XML writes ([38f74bb](https://github.com/tzzs/openwrt-airconnect/commit/38f74bbbf899e8ddbaa1a6d0456c611890e7811e))
* **manager:** add the airconnect.manager rpcd ucode backend ([821e8f2](https://github.com/tzzs/openwrt-airconnect/commit/821e8f28531f3690d1c611a3bfb4b2e309691881))
* **manager:** install runtime.uc as an executable ([6bb85d6](https://github.com/tzzs/openwrt-airconnect/commit/6bb85d6e75399b4909f8115ac60cd565ae26ee16))
* **manager:** model the remaining upstream engine parameters ([d3500d0](https://github.com/tzzs/openwrt-airconnect/commit/d3500d0d135339ed5aeb4796ec6f38f85fa70ef3))
* **manager:** observe the AirPlay advertisement over mDNS ([1ac7d1c](https://github.com/tzzs/openwrt-airconnect/commit/1ac7d1ce23c84107e123f7d09e5328de552a0d79))
* **manager:** report broadcasting separately from running and playback ([73a4e73](https://github.com/tzzs/openwrt-airconnect/commit/73a4e7306d32ba03bc3733ef9df24994fcd3468b))
* **manager:** report UPnP playback state ([8416c74](https://github.com/tzzs/openwrt-airconnect/commit/8416c7405b6cb756b09196e5e531c3cecb709d56))
* **manager:** ship the advanced options in the default configuration ([2110f02](https://github.com/tzzs/openwrt-airconnect/commit/2110f0279fbb0ea57983b332e7121190b3cc3abe))


### Bug Fixes

* **build:** stop the SDK build from silently dropping a package and building kmods ([9281e76](https://github.com/tzzs/openwrt-airconnect/commit/9281e768596302e2807f3330f41ae0a6c89a4bf6))
* **ci:** expose ucode runtime library ([b08bb91](https://github.com/tzzs/openwrt-airconnect/commit/b08bb919a58b04d56ad802d8b962a12a071eb33b))
* **ci:** finish release automation documentation ([81121c4](https://github.com/tzzs/openwrt-airconnect/commit/81121c4604aa2eac7f4382cf65fb71e87b14aeca))
* **ci:** isolate release write permissions ([89c9d81](https://github.com/tzzs/openwrt-airconnect/commit/89c9d8156b373104ca1ab6358552e2689d9f9ff5))
* **ci:** run host tests on the interpreter the suites require ([c958b30](https://github.com/tzzs/openwrt-airconnect/commit/c958b303c4b7a2242e39f8ba77a74f29d8ef1571))
* **ci:** scope release workflow permissions ([dd520aa](https://github.com/tzzs/openwrt-airconnect/commit/dd520aa76f3298fa95477616dfd0f3091119aecc))
* **config:** make anchored patterns reject trailing newline and control bytes ([6bb8d2f](https://github.com/tzzs/openwrt-airconnect/commit/6bb8d2f1378e2acef4ebdcf6f209a3240d2665c8))
* **discovery:** handle legacy ucode timing and poll results ([55219de](https://github.com/tzzs/openwrt-airconnect/commit/55219de97b41b8b515c759aba9e9c69c5889ba61))
* **discovery:** handle legacy ucode timing and poll results ([0322dd9](https://github.com/tzzs/openwrt-airconnect/commit/0322dd9024ed830732751b2db47dfef1139d8343))
* **discovery:** scan bytes for control characters instead of NUL bracket class ([4a48e20](https://github.com/tzzs/openwrt-airconnect/commit/4a48e2026abca8107717e3f266ac9c5540aee4b8))
* **engine:** gate the ARCH check on a non-empty ARCH and verify the binaries in a script ([18bfede](https://github.com/tzzs/openwrt-airconnect/commit/18bfede61240707123775fc67908ef77175b5388))
* **engine:** normalize ARCH to upstream name and self-diagnose extraction ([0c5abbe](https://github.com/tzzs/openwrt-airconnect/commit/0c5abbec47e2f9299c89768b30824dc78df9ff79))
* **frontend:** keep the vite 8 upgrade buildable ([00fe444](https://github.com/tzzs/openwrt-airconnect/commit/00fe444cd1fd4f5c5b230534af763436bb4a175d))
* **frontend:** merge the vite 8 upgrade and keep it buildable ([e57c91a](https://github.com/tzzs/openwrt-airconnect/commit/e57c91af0d268436f4468a470b15bdd679ef2dba))
* **luci:** make the package visible to the SDK package scanner ([5687042](https://github.com/tzzs/openwrt-airconnect/commit/5687042cd93ae8b6ff1a9489cb0a6faf4ee64da4))
* **luci:** render each duplicate AirPlay name on its own line ([b0821d3](https://github.com/tzzs/openwrt-airconnect/commit/b0821d3dcbfcfc5fa5176b34daacb3ae5e1513ef))
* **luci:** unify AirPlay broadcast status wording ([dd8b145](https://github.com/tzzs/openwrt-airconnect/commit/dd8b145827a7ab5bfe1c0bd0f0cd82396918a57c))
* **luci:** validate form fields with the shared backend rules ([b9e1aff](https://github.com/tzzs/openwrt-airconnect/commit/b9e1affbb003244c89379777cdac20a29f1db2cd))
* **manager:** align interface validation with the backend allowlist ([bd2d840](https://github.com/tzzs/openwrt-airconnect/commit/bd2d840661d4e106cb074a3a5b151337424c376e))
* **manager:** align the init script interface check with the backend ([8694030](https://github.com/tzzs/openwrt-airconnect/commit/869403097c1c2393cd1c8997e16c74c8f882ddf9))
* **manager:** keep the migrated file's mode and report it in the dry run ([4a803c1](https://github.com/tzzs/openwrt-airconnect/commit/4a803c18e58d30f5bd3cd76d4b61be39896e5e2c))
* **manager:** use the module syntax the target's ucode actually accepts ([fb4aef4](https://github.com/tzzs/openwrt-airconnect/commit/fb4aef4d26ff88b96677ec0274c9191a61d8b124))
* **migrate:** name the legacy keys the migration cannot carry over ([3047529](https://github.com/tzzs/openwrt-airconnect/commit/3047529b23b1d39e3b95dd128c5a35af17be9f97))
* **migration:** read the legacy section name instead of assuming 'main' ([ed1213e](https://github.com/tzzs/openwrt-airconnect/commit/ed1213e4f6603e07a36bb1297108fe2e0bcd9716))
* **package:** install playback.uc once ([d6b58bf](https://github.com/tzzs/openwrt-airconnect/commit/d6b58bf42ce70d5d206c922ee6e44c65417c7f1d))
* **package:** the opt-in is the UCI option, not enabling the init script ([158337e](https://github.com/tzzs/openwrt-airconnect/commit/158337ee2760058d4ec3aa62492f5ce16cb37d46))
* **release:** make release-please bump the package versions ([43da03a](https://github.com/tzzs/openwrt-airconnect/commit/43da03a48a6120d16af6a9dd7dcad5668d69152d))
* **release:** make release-please bump the package versions ([eeda004](https://github.com/tzzs/openwrt-airconnect/commit/eeda00482af8fa41fbc4a74913084215f79f9c3b))
* stale doc reference and frontend-deps preflight ([#10](https://github.com/tzzs/openwrt-airconnect/issues/10)) ([d8827a1](https://github.com/tzzs/openwrt-airconnect/commit/d8827a1fc1e897a7112b28e5d3639817a41d1a90))


### Refactoring

* **manager:** drop the unused dropPartialLine export ([1303ea3](https://github.com/tzzs/openwrt-airconnect/commit/1303ea39c39e44f16db1dca0be3e89d45e131aab))
