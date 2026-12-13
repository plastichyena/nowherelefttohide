import { BOARD_IMAGE_RENDERER_VERSION } from '../core/versions';

export const BOARD_IMAGE_HELP = {
  "command": "board-image",
  "purpose": "Write a PNG of the board as the player sees it (hexes, units, facilities, Fog of War), only when you ask. step, play-turn, status and query never create images.",
  "usage": "run-session.sh board-image --session=ID [--view=current|turn-start] [--frame=full|area --center=Q,R --radius=3..12] [--revision=N] [--out=PATH.png]",
  "defaults": { "view": "current", "frame": "full", "radius": 8, "out": "output/board-images/<session>/<session>-r<sourceRevision>-<view>-<frame>.png" },
  "views": { "current": "The committed state now.", "turn-start": "The first public state of the current turn." },
  "frames": { "full": "Whole map, zoomed out with simplified unit shapes.", "area": "Board artwork around --center within --radius hexes." },
  "publicOnly": "Draws only public information, the same Observation as query. There is no option to change the viewpoint or remove Fog of War.",
  "stateEffect": "Read-only. Uses no Decision or Revision, does not advance RNG and does not write to the Session.",
  "output": "One small JSON object with the image path, size, sha256 and a hex-to-pixel formula. Image bytes are never printed.",
  "overwrite": "Never overwrites. An identical existing file is reused (reused: true).",
  "failure": "On failure nothing is written and the Session is unchanged; continue playing.",
  "license": "Board artwork is CC BY-NC 4.0; see ASSETS_LICENSE.md.",
  "rendererVersion": BOARD_IMAGE_RENDERER_VERSION
} as const;
