import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { applyColorMode } from "./services/theme";
import { installFrontendLogForwarding } from "./services/frontendLog";
import { isPetWindow } from "./services/desktopPet";
import { installBrowserChromeGuards } from "./services/browserChrome";
// MESSAUFBAU: der Pet-Inhalt bleibt im mittleren Kasten des großen Fensters.
if (new URLSearchParams(window.location.search).get('room') === '1')
  Object.assign(document.getElementById('root')!.style, { position: 'fixed', left: '33.333vw', top: '25vh', width: '33.334vw', height: '50vh' });

installFrontendLogForwarding();
installBrowserChromeGuards();
applyColorMode('system');
// The desktop pet's window is transparent: no page background behind the avatar.
if (isPetWindow()) document.documentElement.classList.add('pet-window');

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
