#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p Vendor
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
fetch(){
  local url="$1" digest="$2" name="$3"
  curl --proto '=https' --proto-redir '=https' --fail --location --retry 2 --max-time 300 "$url" -o "$temp/runtime.zip"
  printf '%s  %s\n' "$digest" "$temp/runtime.zip" | shasum -a 256 -c -
  unzip -tq "$temp/runtime.zip"
  unzip -q "$temp/runtime.zip" -d "$temp"
  test -f "$temp/$name.xcframework/Info.plist"
  rm -rf "Vendor/$name.xcframework"
  mv "$temp/$name.xcframework" Vendor/
}
fetch 'https://github.com/k2-fsa/sherpa-onnx/releases/download/xcframework/sherpa-onnx-v2.0.4-ios-static.xcframework.zip' '4a4e58ea56acfb240003cb2fcf15c88117b3afbc75e779ab7fa12c7a005c8979' sherpa-onnx
fetch 'https://github.com/csukuangfj/onnxruntime-libs/releases/download/v1.32.0/onnxruntime-ios-static-xcframework-1.32.0.xcframework.zip' '2fd99488c8033955795fd5b8785cd7308486fdbff7ec304685e8fe2b83137172' onnxruntime

mkdir -p App/VoiceLicenses
notice(){
  local url="$1" digest="$2" name="$3"
  curl --proto '=https' --proto-redir '=https' --fail --location --retry 2 --max-time 60 "$url" -o "$temp/$name"
  printf '%s  %s\n' "$digest" "$temp/$name" | shasum -a 256 -c -
  cp "$temp/$name" "App/VoiceLicenses/$name"
}
notice 'https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/v2.0.4/LICENSE' 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30' Apache-2.0.txt
notice 'https://raw.githubusercontent.com/microsoft/onnxruntime/v1.32.0/LICENSE' '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c' ONNXRuntime-LICENSE.txt
notice 'https://raw.githubusercontent.com/microsoft/onnxruntime/v1.32.0/ThirdPartyNotices.txt' 'd8696258afcf9df7827a5e01d6b6d55ee9b461b4e82020f5f48242deb9cc2270' ONNXRuntime-ThirdPartyNotices.txt
