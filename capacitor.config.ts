import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "br.com.gestao.app",
  appName: "Gestão",
  webDir: "dist",
  android: {
    allowMixedContent: false,
  },
};

export default config;
