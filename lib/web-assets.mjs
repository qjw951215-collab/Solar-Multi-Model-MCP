// Only build-generated, content-fingerprinted JS/CSS may be cached. Private
// HTML, API responses, OAuth and unversioned assets remain no-store.
export const fingerprintedAsset=path=>/^\/app\.[a-f0-9]{16}\.(?:js|css)$/.test(path);
export const assetContentType=path=>path.endsWith(".js")?"text/javascript; charset=utf-8":"text/css; charset=utf-8";
export const immutableAssetCache="private, max-age=31536000, immutable";
