# ra2-engine (native C++ campaign engine)

Vendored from `omarelarab/ra2-engine` commit `a8cfdcc` (0BSD).
Source: <https://github.com/omarelarab/ra2-engine>

This is the minimal tree needed by the Android build in
`android/app/jni/CMakeLists.txt`. Tests, docs, server, and desktop scripts
from the upstream repository are not copied here.

The app builds it as native libraries (`libmain.so`, `libSDL2.so`) and adds
the player's Red Alert 2 campaign entry (`org.ra2.engine.SetupActivity`,
shown on the launcher as "RA2 Campaign (Native)").

Upstream license: see `LICENSE`. Upstream notices: see
`THIRD_PARTY_NOTICES.md`.
