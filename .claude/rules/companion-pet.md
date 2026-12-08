---
paths:
  - "src-tauri/src/modules/companion*.rs"
  - "src-tauri/src/modules/mcp_client.rs"
  - "src/components/companion/**"
  - "src/services/desktopPet*"
  - "src/services/api/companion.ts"
---
# Companion, Desktop-Pet & Overlay
Lies bei Aufgaben in diesem Bereich [`docs/ai/companion-pet-overlay.md`](../../docs/ai/companion-pet-overlay.md).
- Sensible Companion-Aktionen (Screenshots, Zwischenablage, App-/GUI-Steuerung, MCP-Werkzeuge) benötigen die explizite HITL-Bestätigung. Einzige Ausnahme: Bildschirmfotos mit lokalem Modell nach Freigabe „für diese Sitzung“ oder per Option `screen_without_asking_local`.
- Im Desktop-Pet keine Hook-Refs von außen mutieren (`usePetWindowPhysics`) und `oxlint`-React-Regeln sauber halten.
