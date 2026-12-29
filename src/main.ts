import './styles/app.css';
import './styles/tutorial.css';
import { MusicPlayer } from './audio/musicPlayer.ts';
import { validateAllPresets } from './config/defaults.ts';
import { isSandboxEnabled } from './config/sandboxMode.ts';
import { createGameController } from './game/BedroomScene.ts';
import type { SandboxPanel } from './sandbox/SandboxPanel.ts';
import { CreditsOverlay } from './ui/CreditsOverlay.ts';
import { CutsceneOverlay } from './ui/CutsceneOverlay.ts';
import { HudController } from './ui/HudController.ts';
import { InventoryPanel } from './ui/InventoryPanel.ts';
import { SplashOverlay } from './ui/SplashOverlay.ts';
import { TutorialOverlay } from './ui/TutorialOverlay.ts';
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

  let hasStartedFromSplash = false;
  let lastShownTheme: RoomTheme | null = null;
  let cutscene: CutsceneOverlay;
  let splash: SplashOverlay;
  let credits: CreditsOverlay;
  let tutorial: TutorialOverlay;

  const isTutorialBlocked = (): boolean =>
    !hasStartedFromSplash ||
    splash.isOpen() ||
    cutscene.isOpen() ||
    credits.isOpen();

  const syncTutorial = (): void => {
    tutorial.syncSnapshot(bridge.getSnapshot(), isTutorialBlocked());
  };

  const openCutsceneForTheme = (theme: RoomTheme): void => {
    lastShownTheme = theme;
    window.dispatchEvent(
      new CustomEvent('giraffe:cutscene-opened', { detail: { theme } }),
    );
    cutscene.show(theme, () => {
      window.dispatchEvent(
        new CustomEvent('giraffe:cutscene-closed', { detail: { theme } }),
      );
      syncTutorial();
    });
    syncTutorial();
  };

  const openSplashScreen = (startFreshOnPlay = false): void => {
    hasStartedFromSplash = false;
    // Play Sergio's Magic Dustbin on the Opening Splash Screen!
    music.setRoomTheme('bedroom');
    splash.show(() => {
      hasStartedFromSplash = true;
      if (startFreshOnPlay && bridge.getSnapshot().phase === 'victory') {
        lastShownTheme = null;
        bridge.nextLevel();
        music.setRoomTheme(bridge.getSnapshot().roomTheme);
        syncTutorial();
        return;
      }
      const snap = bridge.getSnapshot();
      music.setRoomTheme(snap.roomTheme);
      if (snap.phase === 'player_setup' && snap.turnNumber === 1) {
        openCutsceneForTheme(snap.roomTheme);
      } else {
        syncTutorial();
      }
    });
    syncTutorial();
  };

  const openCreditsScreen = (): void => {
    // Roll the cheerful main theme during the movie end-credits!
    music.setRoomTheme('bedroom');
    credits.show({
      onTitleScreen: () => {
        openSplashScreen(true);
      },
      onPlayAgain: () => {
        hasStartedFromSplash = true;
        lastShownTheme = null;
        if (bridge.getSnapshot().phase === 'victory') {
          bridge.nextLevel();
        } else {
          bridge.applyPreset('classic_bedroom');
        }
      },
    });
    syncTutorial();
  };

  // Construct HudController BEFORE appending overlays (HudController clears #stage-overlay-root!)
  const hud = new HudController(
    hudRoot,
    bridge,
    stageOverlayRoot,
    openCreditsScreen,
  );
  cutscene = new CutsceneOverlay(document.body);
  splash = new SplashOverlay(document.body);
  credits = new CreditsOverlay(document.body);
  tutorial = new TutorialOverlay(document.body);
  const inventory = new InventoryPanel(inventoryRoot, bridge);

  const sandboxEnabled = isSandboxEnabled(window.location.search);
  sandboxRoot.hidden = !sandboxEnabled;
  let sandbox: SandboxPanel | null = null;
  let disposed = false;

  if (sandboxEnabled) {
    void import('./sandbox/SandboxPanel.ts').then(({ SandboxPanel }) => {
      if (disposed) {
        return;
      }
      sandbox = new SandboxPanel(
        sandboxRoot,
        bridge,
        () => {
          openCutsceneForTheme(bridge.getSnapshot().roomTheme);
        },
        (muted: boolean) => {
          music.setMuted(muted);
        },
        () => {
          openSplashScreen(false);
        },
        () => {
          openCreditsScreen();
        },
        () => {
          return tutorial.replayForTheme(
            bridge.getSnapshot().roomTheme,
            bridge.getSnapshot(),
          );
        },
        () => {
          tutorial.resetAll();
          syncTutorial();
        },
      );
    });
  }

  // Show the comic-book Opening Splash Screen first on game boot!
  openSplashScreen(false);

  // Automatically play each level's looping music, intro cutscene, and stage tutorial once playing!
  const unsubCutscene = bridge.subscribe((snap) => {
    if (hasStartedFromSplash && !credits.isOpen()) {
      music.setRoomTheme(snap.roomTheme);
    }

    if (
      hasStartedFromSplash &&
      !credits.isOpen() &&
      snap.phase === 'player_setup' &&
      snap.turnNumber === 1 &&
      snap.roomTheme !== lastShownTheme
    ) {
      openCutsceneForTheme(snap.roomTheme);
      return;
    }

    tutorial.syncSnapshot(snap, isTutorialBlocked());
  });

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      disposed = true;
      unsubCutscene();
      music.destroy();
      tutorial.destroy();
      credits.destroy();
      splash.destroy();
      cutscene.destroy();
      hud.destroy();
      inventory.destroy();
      sandbox?.destroy();
      game.destroy(true);
    });
  }
}

boot();
