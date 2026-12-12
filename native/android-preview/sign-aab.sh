#!/usr/bin/env bash
set -euo pipefail
input="${1:?Provide the unsigned input .aab}"
output="${2:?Provide the signed output .aab}"
keystore="${3:?Provide the upload-key keystore}"
alias="${4:-hitoiki-upload}"
[[ -f "$input" && -f "$keystore" && "$input" == *.aab && "$output" == *.aab && ! -e "$output" ]] || {
  echo 'Check the file paths. The signed output must be a new file.' >&2
  exit 2
}
# JDK prompts for passwords locally. Never pass passwords as command-line arguments.
directory="$(dirname "$output")"
work="$(mktemp -d "$directory/.hitoiki-sign.XXXXXX")"
trap 'rm -rf "$work"' EXIT
if command -v jarsigner >/dev/null; then
  signer=(jarsigner)
else
  signer=(java -m jdk.jartool/sun.security.tools.jarsigner.Main)
fi
"${signer[@]}" -keystore "$keystore" -signedjar "$work/release.aab" "$input" "$alias"
LC_ALL=C "${signer[@]}" -verify "$work/release.aab" > "$work/verification"
if ! grep -Fq 'jar verified.' "$work/verification"; then
  cat "$work/verification" >&2
  exit 1
fi
mv "$work/release.aab" "$output"
keytool -printcert -jarfile "$output"
