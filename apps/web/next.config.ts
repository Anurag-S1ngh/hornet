import { varlockNextConfigPlugin } from "@varlock/nextjs-integration/plugin";

const withVarlock = varlockNextConfigPlugin();
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The browser tests set this so they can run next to a normal `next dev` on the same checkout.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  typedRoutes: true,
  reactCompiler: true,
};

export default withVarlock(nextConfig);
