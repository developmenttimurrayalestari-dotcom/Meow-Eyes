// craco.config.js
const path = require("path");
require("dotenv").config();

// Check if we're in development/preview mode (not production build)
// Craco sets NODE_ENV=development for start, NODE_ENV=production for build
const isDevServer = process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test";

// Environment variable overrides
const config = {
  enableHealthCheck: process.env.ENABLE_HEALTH_CHECK === "true",
  enableVisualEdits: process.env.ENABLE_VISUAL_EDITS === "true",
};

// MediaPipe's prebuilt bundle contains a runtime URL import and may reference
// source maps omitted by its distribution. Keep these exceptions local to the
// SDK; application modules retain normal source maps and dependency warnings.
const visionBundle = /[\\/]node_modules[\\/]@mediapipe[\\/]tasks-vision[\\/]vision_bundle\.(?:mjs|cjs|js)$/;
function excludeVisionSourceMaps(rules) {
  for (const rule of rules || []) {
    if (!rule || typeof rule !== "object") continue;
    if (typeof rule.loader === "string" && /[\\/]source-map-loader[\\/]/.test(rule.loader)) {
      rule.exclude = rule.exclude ? [rule.exclude, visionBundle] : visionBundle;
    }
    excludeVisionSourceMaps(rule.rules);
    excludeVisionSourceMaps(rule.oneOf);
  }
}

// Conditionally load health check modules only if enabled
let WebpackHealthPlugin;
let setupHealthEndpoints;
let healthPluginInstance;

if (config.enableHealthCheck) {
  WebpackHealthPlugin = require("./plugins/health-check/webpack-health-plugin");
  setupHealthEndpoints = require("./plugins/health-check/health-endpoints");
  healthPluginInstance = new WebpackHealthPlugin();
}

let webpackConfig = {
  jest: {
    configure: (jestConfig) => {
      // CRA's Jest 27 does not resolve React Router 7's conditional exports.
      // Point tests at the package's existing CommonJS entries.
      jestConfig.moduleNameMapper = {
        ...jestConfig.moduleNameMapper,
        '^@/(.*)$': '<rootDir>/src/$1',
        '^react-router-dom$': '<rootDir>/node_modules/react-router-dom/dist/index.js',
        '^react-router/dom$': '<rootDir>/node_modules/react-router/dist/development/dom-export.js',
        // Jest 27 otherwise follows Tiptap's TS source instead of its CJS export.
        '^@tiptap/pm/(.*)$': '<rootDir>/node_modules/@tiptap/pm/dist/$1/index.cjs',
        '^@tiptap/core/jsx-runtime$': '<rootDir>/node_modules/@tiptap/core/dist/jsx-runtime/jsx-runtime.cjs',
      };
      return jestConfig;
    },
  },
  eslint: {
    configure: {
      extends: ["plugin:react-hooks/recommended"],
      rules: {
        "react-hooks/rules-of-hooks": "error",
        "react-hooks/exhaustive-deps": "warn",
      },
    },
  },
  webpack: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
    configure: (webpackConfig) => {
      excludeVisionSourceMaps(webpackConfig.module.rules);
      webpackConfig.module.rules.push({ test: visionBundle, parser: { exprContextCritical: false } });

      // Add ignored patterns to reduce watched directories
        webpackConfig.watchOptions = {
          ...webpackConfig.watchOptions,
          ignored: [
            '**/node_modules/**',
            '**/.git/**',
            '**/build/**',
            '**/dist/**',
            '**/coverage/**',
            '**/public/**',
        ],
      };

      // Add health check plugin to webpack if enabled
      if (config.enableHealthCheck && healthPluginInstance) {
        webpackConfig.plugins.push(healthPluginInstance);
      }
      return webpackConfig;
    },
  },
};

webpackConfig.devServer = (devServerConfig) => {
  // Add health check endpoints if enabled
  if (config.enableHealthCheck && setupHealthEndpoints && healthPluginInstance) {
    const originalSetupMiddlewares = devServerConfig.setupMiddlewares;

    devServerConfig.setupMiddlewares = (middlewares, devServer) => {
      // Call original setup if exists
      if (originalSetupMiddlewares) {
        middlewares = originalSetupMiddlewares(middlewares, devServer);
      }

      // Setup health endpoints
      setupHealthEndpoints(devServer, healthPluginInstance);

      return middlewares;
    };
  }

  return devServerConfig;
};

// Visual editing is optional and disabled for ordinary npm start / PM2 runs.
// Set ENABLE_VISUAL_EDITS=true explicitly when using the development editor.
if (isDevServer && config.enableVisualEdits) {
  try {
    const { withVisualEdits } = require("@emergentbase/visual-edits/craco");
    webpackConfig = withVisualEdits(webpackConfig);
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND' && err.message.includes('@emergentbase/visual-edits/craco')) {
      console.warn(
        "[visual-edits] @emergentbase/visual-edits not installed — visual editing disabled."
      );
    } else {
      throw err;
    }
  }
}

module.exports = webpackConfig;
