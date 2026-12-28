#!/bin/bash
# Builds device/out/r1audio.apk without Gradle, using only tools/ in this repo.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
T="$ROOT/tools"
export JAVA_HOME="$T/jdk/Contents/Home"
export PATH="$JAVA_HOME/bin:$PATH"
BT="$T/android-sdk/build-tools/34.0.0"
JAR="$T/android-sdk/platforms/android-34/android.jar"
OUT="$HERE/out"
rm -rf "$OUT" && mkdir -p "$OUT/assets/fonts" "$OUT/classes" "$OUT/res"

# 1. JS bundle (single IIFE, no ES modules over file://)
"$ROOT/node_modules/.bin/esbuild" "$HERE/web/entry.js" --bundle --format=iife \
  --target=chrome90 --minify --outfile="$OUT/assets/app.js" --log-level=warning
cp "$HERE/web/index.html" "$OUT/assets/"
cp "$HERE/web/fonts/"*.woff2 "$OUT/assets/fonts/"

# 2. Resources + manifest
"$BT/aapt2" compile --dir "$HERE/android/res" -o "$OUT/res.zip"
"$BT/aapt2" link --debug-mode -o "$OUT/base.apk" -I "$JAR" --manifest "$HERE/android/AndroidManifest.xml" \
  -A "$OUT/assets" "$OUT/res.zip" --java "$OUT/gen" --auto-add-overlay

# 3. Java -> dex
SP="$T/spotify_sdk"
[ -f "$SP/classes.jar" ] || unzip -o -q "$SP/spotify-app-remote-release-0.8.0.aar" classes.jar -d "$SP"
LIBS="$SP/classes.jar:$SP/gson-2.10.1.jar"
javac --release 11 -nowarn -classpath "$JAR:$LIBS" \
  -d "$OUT/classes" $(find "$HERE/android/src" "$OUT/gen" -name '*.java')
"$BT/d8" --min-api 30 --lib "$JAR" --output "$OUT" $(find "$OUT/classes" -name '*.class') "$SP/classes.jar" "$SP/gson-2.10.1.jar"
(cd "$OUT" && zip -q -j base.apk classes.dex)

# 4. Align + sign (local debug key kept in tools/)
KS="$T/r1audio-debug.keystore"
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass android -keypass android \
  -alias r1 -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=R1 Audio Debug" >/dev/null 2>&1
"$BT/zipalign" -f -p 4 "$OUT/base.apk" "$OUT/aligned.apk"
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android \
  --out "$OUT/r1audio.apk" "$OUT/aligned.apk"
echo "built $OUT/r1audio.apk ($(du -h "$OUT/r1audio.apk" | cut -f1))"
