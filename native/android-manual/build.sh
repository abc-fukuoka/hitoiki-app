#!/usr/bin/env bash
# Low-memory manual Android build (no Gradle): aapt2 + javac + d8 + apksigner.
# Usage: build.sh [debug|release]   (release needs KEYSTORE/KEY_ALIAS/KEY_PASS env)
set -euo pipefail
cd "$(dirname "$0")"
MODE="${1:-debug}"

TOOLS="$HOME/workspace/tools"
export JAVA_HOME="$TOOLS/jdk"
export PATH="$JAVA_HOME/bin:$PATH"
SDK="$TOOLS/android-sdk"
BT="$SDK/build-tools/36.0.0"
ANDROID_JAR="$SDK/platforms/android-36/android.jar"
export JAVA_TOOL_OPTIONS="-Xmx384m"

OUT="build"
rm -rf "$OUT"
mkdir -p "$OUT/classes" "$OUT/dex" assets
rm -rf assets/www
cp -r ../web assets/www

echo "== aapt2 compile =="
"$BT/aapt2" compile --dir res -o "$OUT/res.zip"

echo "== aapt2 link =="
"$BT/aapt2" link -o "$OUT/app-base.apk" \
  -I "$ANDROID_JAR" \
  --manifest AndroidManifest.xml \
  -A assets \
  --min-sdk-version 26 --target-sdk-version 36 \
  --version-code 1 --version-name 1.0.0 \
  "$OUT/res.zip"

echo "== javac =="
find src -name "*.java" > "$OUT/sources.txt"
javac -cp "$ANDROID_JAR" -source 11 -target 11 -d "$OUT/classes" @"$OUT/sources.txt"

echo "== d8 =="
find "$OUT/classes" -name "*.class" > "$OUT/classes.txt"
"$BT/d8" --min-api 26 --output "$OUT/dex" @"$OUT/classes.txt"

echo "== package =="
cp "$OUT/app-base.apk" "$OUT/app-unsigned.apk"
python3 - "$OUT/app-unsigned.apk" "$OUT/dex/classes.dex" <<'PY'
import sys, zipfile
apk, dex = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk, 'a', zipfile.ZIP_DEFLATED) as z:
    z.write(dex, 'classes.dex')
print("dex added")
PY
"$BT/zipalign" -f 4 "$OUT/app-unsigned.apk" "$OUT/app-aligned.apk"

echo "== sign ($MODE) =="
if [ "$MODE" = "release" ]; then
  : "${KEYSTORE:?KEYSTORE env required}" "${KEY_ALIAS:?KEY_ALIAS env required}" "${KEY_PASS:?KEY_PASS env required}"
  "$BT/apksigner" sign --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" \
    --ks-pass "pass:$KEY_PASS" --key-pass "pass:$KEY_PASS" \
    --out "$OUT/hitoiki-release.apk" "$OUT/app-aligned.apk"
  "$BT/apksigner" verify --verbose "$OUT/hitoiki-release.apk" | head -3
  echo "built: $OUT/hitoiki-release.apk"
else
  if [ ! -f "$OUT/debug.keystore" ]; then
    keytool -genkeypair -keystore "$OUT/debug.keystore" -storepass android -keypass android \
      -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
      -dname "CN=Android Debug,O=Hitoiki,C=JP" >/dev/null 2>&1
  fi
  "$BT/apksigner" sign --ks "$OUT/debug.keystore" --ks-key-alias androiddebugkey \
    --ks-pass pass:android --key-pass pass:android \
    --out "$OUT/hitoiki-debug.apk" "$OUT/app-aligned.apk"
  "$BT/apksigner" verify --verbose "$OUT/hitoiki-debug.apk" | head -3
  echo "built: $OUT/hitoiki-debug.apk"
fi
echo "== AAB (Google Play) =="
"$BT/aapt2" link --proto-format -o "$OUT/base-proto.apk" \
  -I "$ANDROID_JAR" \
  --manifest AndroidManifest.xml \
  --min-sdk-version 26 --target-sdk-version 36 \
  --version-code 1 --version-name 1.0.0 \
  "$OUT/res.zip"
python3 - <<'PY'
import zipfile, os, shutil
os.makedirs('build/module/manifest', exist_ok=True)
os.makedirs('build/module/dex', exist_ok=True)
z=zipfile.ZipFile('build/base-proto.apk')
for n in z.namelist():
    if n=='AndroidManifest.xml':
        open('build/module/manifest/AndroidManifest.xml','wb').write(z.read(n))
    elif n=='resources.pb':
        open('build/module/resources.pb','wb').write(z.read(n))
    elif n.startswith('res/'):
        p=os.path.join('build/module',n)
        os.makedirs(os.path.dirname(p),exist_ok=True)
        open(p,'wb').write(z.read(n))
shutil.copytree('assets','build/module/assets',dirs_exist_ok=True)
shutil.copy('build/dex/classes.dex','build/module/dex/classes.dex')
with zipfile.ZipFile('build/base.zip','w',zipfile.ZIP_DEFLATED) as out:
    for root,dirs,files in os.walk('build/module'):
        for f in files:
            full=os.path.join(root,f)
            out.write(full, os.path.relpath(full,'build/module'))
print("module zip ok")
PY
java -jar "$TOOLS/bundletool.jar" build-bundle --modules="$OUT/base.zip" --output="$OUT/hitoiki-unsigned.aab" >/dev/null
if [ "$MODE" = "release" ]; then
  jarsigner -keystore "$KEYSTORE" -storepass "$KEY_PASS" -keypass "$KEY_PASS" \
    -signedjar "$OUT/hitoiki-release.aab" "$OUT/hitoiki-unsigned.aab" "$KEY_ALIAS" >/dev/null
  echo "built: $OUT/hitoiki-release.aab"
else
  cp "$OUT/hitoiki-unsigned.aab" "$OUT/hitoiki-debug.aab"
  echo "built: $OUT/hitoiki-debug.aab (unsigned, validation only)"
fi
ls -la "$OUT"/*.apk "$OUT"/*.aab
