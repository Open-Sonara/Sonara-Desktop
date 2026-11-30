import { app } from "electron";
import { registerAppScheme } from "./app-protocol";
import { DesktopApp } from "./app";

// Tests run the app with a throwaway data folder; installed builds always use the normal one.
if (!app.isPackaged && process.env.SONARA_DESKTOP_USER_DATA) {
  app.setPath("userData", process.env.SONARA_DESKTOP_USER_DATA);
}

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
