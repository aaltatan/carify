// Learn more: https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/#web-setup
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// expo-sqlite runs on web through a WebAssembly build of SQLite.
config.resolver.assetExts.push('wasm');

// SharedArrayBuffer, which the web SQLite worker needs, is only allowed on cross-origin-isolated pages.
config.server.enhanceMiddleware = (middleware) => {
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');

    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');

    middleware(req, res, next);
  };
};

module.exports = config;
