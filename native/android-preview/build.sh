#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK path}"
tools="$sdk/build-tools/36.0.0"
platform="$sdk/platforms/android-36/android.jar"
output="${1:?Provide the absolute output .apk or .aab path}"
app_host="${HITOIKI_APP_HOST:-hitoiki-trial-lab.lavishpepper4.chatgpt.site}"
version_code="${HITOIKI_VERSION_CODE:-5}"
if [[ ! "$app_host" =~ ^([A-Za-z0-9-]+[.])+[A-Za-z0-9-]+$ ]]; then
  echo 'HITOIKI_APP_HOST must be a hostname with no scheme, port, or path' >&2
  exit 2
fi
if [[ ! "$version_code" =~ ^[1-9][0-9]{0,9}$ ]] || (( version_code > 2100000000 )); then
  echo 'Invalid Google Play version code' >&2
  exit 2
fi
case "$output" in
  *.apk)
    aapt="$tools/aapt2"
    signing="${HITOIKI_DEBUG_KEYSTORE:?Set HITOIKI_DEBUG_KEYSTORE to a local debug keystore}"
    ;;
  *.aab)
    aapt="${HITOIKI_AAPT2:?Use the AAPT2 binary from Google Maven}"
    bundletool="${HITOIKI_BUNDLETOOL_JAR:?Set HITOIKI_BUNDLETOOL_JAR to bundletool-all.jar}"
    ;;
  *) printf '%s\n' 'Use an .apk or .aab output path' >&2; exit 2 ;;
esac
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/classes" "$work/dex" "$work/res/drawable"
manifest="$work/AndroidManifest.xml"
sed "s/android:versionCode=\"5\"/android:versionCode=\"$version_code\"/" AndroidManifest.xml > "$manifest"
if [[ "$output" == *.aab ]]; then
  sed 's/android:label="ひと息貯金・実機試用"/android:label="ひと息貯金"/' "$manifest" > "$work/release.xml"
  mv "$work/release.xml" "$manifest"
fi
cat > "$work/BuildConfig.java" <<JAVA
package site.hitoiki.devicepreview;
final class BuildConfig {
    static final String APP_HOST = "$app_host";
}
JAVA
cp ../../public/icon.png "$work/res/drawable/hitoiki.png"
"$aapt" compile --dir "$work/res" -o "$work/resources.zip"

"${HITOIKI_JAVAC:-javac}" -source 8 -target 8 -bootclasspath "$platform" -d "$work/classes" src/*.java "$work/BuildConfig.java"
(cd "$work/classes" && zip -q -r "$work/classes.jar" .)
"$tools/d8" --min-api 23 --lib "$platform" --output "$work/dex" "$work/classes.jar"
if [[ "$output" == *.aab ]]; then
  "$aapt" link --proto-format -I "$platform" --manifest "$manifest" -o "$work/proto.apk" "$work/resources.zip"
  unzip -q "$work/proto.apk" -d "$work/base"
  mkdir -p "$work/base/manifest" "$work/base/dex"
  mv "$work/base/AndroidManifest.xml" "$work/base/manifest/"
  cp "$work/dex/classes.dex" "$work/base/dex/"
  (cd "$work/base" && zip -q -r "$work/base.zip" .)
  java -jar "$bundletool" build-bundle --modules="$work/base.zip" --output="$output"
  java -jar "$bundletool" validate --bundle="$output"
else
  "$aapt" link -I "$platform" --manifest "$manifest" -o "$work/unsigned.apk" "$work/resources.zip"
  zip -q -j "$work/unsigned.apk" "$work/dex/classes.dex"
  "$tools/zipalign" -f 4 "$work/unsigned.apk" "$work/aligned.apk"
  "$tools/apksigner" sign --ks "$signing" --ks-key-alias androiddebugkey --ks-pass pass:android --out "$output" "$work/aligned.apk"
  "$tools/apksigner" verify "$output"
fi
