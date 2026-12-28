#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
: "${JAVA_HOME:?JDK 17 required}"
: "${ANDROID_JAR:?set ANDROID_JAR to platforms/android-35/android.jar}"
: "${BUILD_TOOLS:?set BUILD_TOOLS to Android SDK build-tools 35.0.0}"
export PATH="$JAVA_HOME/bin:$PATH"
sign="${TODOFLOW_SIGN_DIR:-$PWD/.signing}"
out="$PWD/android/build"
version=$(node -p "require('./android/version.json').version")
apk="$out/ToDoFlow-Android-$version.apk"
mkdir -p "$out" "$sign"
if [[ "${1:-}" == --init-key ]]; then
  if [[ -e "$sign/android.p12" || -e "$sign/android.pass" ]]; then echo "Refusing to replace an existing signing identity"; exit 1; fi
  openssl rand -hex 32 > "$sign/android.pass"
  keytool -genkeypair -storetype PKCS12 -keystore "$sign/android.p12" -storepass:file "$sign/android.pass" -alias todoflow -keyalg RSA -keysize 3072 -validity 10000 -dname CN=ToDoFlow
fi
test -s "$sign/android.p12" && test -s "$sign/android.pass" || { echo 'Missing signing identity'; exit 1; }
grep -Fq "android:versionName=\"$version\"" android/AndroidManifest.xml
code=$(node -p "require('./android/version.json').code")
grep -Fq "android:versionCode=\"$code\"" android/AndroidManifest.xml
tmp=$(mktemp -d "$out/work.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/assets" "$tmp/classes" "$tmp/res/drawable-nodpi"
cp client/dist/ToDoFlow-Next.html "$tmp/assets/index.html"
cp client/public/icon-512.png "$tmp/res/drawable-nodpi/app_icon.png"
javac -encoding UTF-8 --release 8 -classpath "$ANDROID_JAR" -d "$tmp/classes" android/src/MainActivity.java android/src/CloudTransport.java android/src/NativeGoogleLogin.java
"$BUILD_TOOLS/d8" --release --lib "$ANDROID_JAR" --min-api 26 --output "$tmp" "$tmp"/classes/local/todoflow/next/*.class
"$BUILD_TOOLS/aapt2" compile --dir "$tmp/res" -o "$tmp/res.zip"
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest android/AndroidManifest.xml -A "$tmp/assets" -o "$tmp/app.apk" "$tmp/res.zip"
(cd "$tmp" && zip -q app.apk classes.dex)
"$BUILD_TOOLS/zipalign" -f 4 "$tmp/app.apk" "$tmp/aligned.apk"
"$BUILD_TOOLS/apksigner" sign --ks "$sign/android.p12" --ks-pass file:"$sign/android.pass" --ks-key-alias todoflow --v4-signing-enabled false --out "$tmp/signed.apk" "$tmp/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$tmp/signed.apk"
"$BUILD_TOOLS/zipalign" -c 4 "$tmp/signed.apk"
mv "$tmp/signed.apk" "$apk"
echo "$apk"
