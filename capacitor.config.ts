import type { CapacitorConfig } from "@capacitor/cli";

/** App de Kawiil OS (portal del cliente). El mismo build web: `npm run build:portal`. */
const config: CapacitorConfig = {
  appId: "mx.kawiil.portal",
  appName: "Kawiil OS",
  webDir: "dist-portal",
  server: { androidScheme: "https" },
  plugins: {
    SplashScreen: { backgroundColor: "#0000A1", launchAutoHide: true },
  },
};
export default config;
