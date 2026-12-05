import { StrictMode } from "react";
// Google Sans ships with the app (TVs don't have it installed): one face for all text,
// as on the Android, iOS and Android TV apps. See ui/fonts/google-sans.css.
import "./ui/fonts/google-sans.css";
import { createRoot } from "react-dom/client";
import { installPointerClickSounds, setUiSoundsEnabled, ShimmerStyles } from "@ui";
import { App } from "./App.js";
import { startBootSplashTimeout } from "./boot-splash.js";
import { purgeLegacyCacheEntries } from "./content-cache.js";
import { loadSettings } from "./settings-store.js";

// Background housekeeping only — deletes pre-table cache blobs by key (see
// content-cache.ts). Nothing is preloaded at boot: cached values are read
// from IndexedDB lazily, per key, when a screen first asks for one.
void purgeLegacyCacheEntries();

// The launch splash index.html has shown since the page's first paint stays
// until App has a real screen up (see boot-splash.ts) — or this runs out.
startBootSplashTimeout();

setUiSoundsEnabled(loadSettings().navigationSounds);
installPointerClickSounds();

function Root(): JSX.Element {
  return (
    <>
      <ShimmerStyles />
      <App />
    </>
  );
}

const container = document.getElementById("root");
if (!container) throw new Error("#root element not found");

createRoot(container).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
