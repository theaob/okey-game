import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.onurbaykal.okey",
  appName: "Okey",
  webDir: "dist",
  backgroundColor: "#1b4d37",
  android: { backgroundColor: "#1b4d37" },
  plugins: {
    // Edge to edge: the page sizes itself with env(safe-area-inset-*) (viewport-fit=cover).
    SystemBars: { insetsHandling: "css", initialViewportFitValueHint: "cover" },
  },
};

export default config;
