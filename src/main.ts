import './styles/app.css';
import { MusicPlayer } from './audio/musicPlayer.ts';
import { validateAllPresets } from './config/defaults.ts';
import { createGameController } from './game/BedroomScene.ts';
import { SandboxPanel } from './sandbox/SandboxPanel.ts';
import { CutsceneOverlay } from './ui/CutsceneOverlay.ts';
import { HudController } from './ui/HudController.ts';
import { InventoryPanel } from './ui/InventoryPanel.ts';
import type { RoomTheme } from './types/game.ts';

function boot(): void {
  validateAllPresets();

  const phaserRoot = document.getElementById('phaser-root');
  const stageOverlayRoot = document.getElementById('stage-overlay-root');
  const hudRoot = document.getElementById('hud-root');
  const inventoryRoot = document.getElementById('inventory-root');
  const sandboxRoot = document.getElementById('sandbox-root');

  if (!phaserRoot || !stageOverlayRoot || !hudRoot || !inventoryRoot || !sandboxRoot) {
    throw new Error(
      'Missing required DOM roots (#phaser-root, #stage-overlay-root, #hud-root, #inventory-root, #sandbox-root).',
    );
  }

  const { bridge, game } = createGameController(phaserRoot);
  const music = new MusicPlayer();
  const hud = new HudController(hudRoot, bridge, stageOverlayRoot);
  const cutscene = new CutsceneOverlay(stageOverlayRoot);
  const inventory = new InventoryPanel(inventoryRoot, bridge);
  const sandbox = new SandboxPanel(
    sandboxRoot,
    bridge,
    () => {
      const theme = bridge.getSnapshot().roomTheme;
      cutscene.show(theme, () => {
        window.dispatchEvent(
          new CustomEvent('giraffe:cutscene-closed', { detail: { theme } }),
        );
      });
    },
    (muted: boolean) => {
      music.setMuted(muted);
    },
  );

  // Automatically play each level's looping music and intro comic-strip cutscene!
  let lastShownTheme: RoomTheme | null = null;
  const unsubCutscene = bridge.subscribe((snap) => {
    music.setRoomTheme(snap.roomTheme);

    if (
      snap.phase === 'player_setup' &&
      snap.turnNumber === 1 &&
      snap.roomTheme !== lastShownTheme
    ) {
      lastShownTheme = snap.roomTheme;
      const theme = snap.roomTheme;
      window.dispatchEvent(
        new CustomEvent('giraffe:cutscene-opened', { detail: { theme } }),
      );
      cutscene.show(theme, () => {
        window.dispatchEvent(
          new CustomEvent('giraffe:cutscene-closed', { detail: { theme } }),
        );
      });
    }
  });

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      unsubCutscene();
      music.destroy();
      cutscene.destroy();
      hud.destroy();
      inventory.destroy();
      sandbox.destroy();
      game.destroy(true);
    });
  }
}

boot();
