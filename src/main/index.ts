import { readFileSync } from "node:fs";
import { join } from "node:path";
import { app } from "electron";
import { registerAppScheme } from "./app-protocol";
import { DesktopApp } from "./app";
import { parseSettings } from "./settings";

// Tests run the app with a throwaway data folder; installed builds always use the normal one.
if (!app.isPackaged && process.env.SONARA_DESKTOP_USER_DATA) {
  app.setPath("userData", process.env.SONARA_DESKTOP_USER_DATA);
}

// Settings that must apply before the app is ready.
let early = parseSettings(null);
try {
  early = parseSettings(JSON.parse(readFileSync(join(app.getPath("userData"), "settings.json"), "utf8")));
} catch {
  // First start: the defaults.
}
if (!early.hardwareAcceleration) app.disableHardwareAcceleration();

registerAppScheme();
// This window is a Sonara Connect device: another device can start playback here without a click in the window.
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  const desktop = new DesktopApp();
  app.on("second-instance", (_event, argv) => desktop.secondInstance(argv));
  app
    .whenReady()
    .then(() => desktop.start(process.argv))
    .catch((error: unknown) => {
      console.error("Sonara couldn't start", error);
      app.exit(1);
    });
}
