import './styles/app.css';
import { validateAllPresets } from './config/defaults.ts';
import { createGameController } from './game/BedroomScene.ts';
import { SandboxPanel } from './sandbox/SandboxPanel.ts';
import { HudController } from './ui/HudController.ts';
import { InventoryPanel } from './ui/InventoryPanel.ts';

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
  const hud = new HudController(hudRoot, bridge, stageOverlayRoot);
  const inventory = new InventoryPanel(inventoryRoot, bridge);
  const sandbox = new SandboxPanel(sandboxRoot, bridge);

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      hud.destroy();
      inventory.destroy();
      sandbox.destroy();
      game.destroy(true);
    });
  }
}

boot();
