import { defineConfig } from "tsdown";

export default defineConfig({
  entry: "./src/index.ts",
  format: "esm",
  outDir: "./dist",
  clean: true,
  deps: {
    alwaysBundle: [/@hornet\/.*/],
    // native addon: its loader finds the compiled binary relative to its own package, so it
    // must stay a runtime import (and a dependency of this app) instead of being inlined
    neverBundle: ["argon2"],
  },
});
