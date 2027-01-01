import { ALL_MUSIC_ATTRIBUTIONS } from '../audio/musicPlayer.ts';
import { assetUrl } from '../config/assetUrl.ts';
import { getHealthBarColor, stepDelayMode } from '../game/rules.ts';
import type {
  CompanionId,
  CompanionSnapshot,
  GameCommandBridge,
  GameSnapshot,
  LaunchDelayMode,
} from '../types/game.ts';

interface PickSquareRefs {
  card: HTMLDivElement;
  orderBadge: HTMLSpanElement;
  poisonBadge: HTMLSpanElement;
  name: HTMLDivElement;
  hpFill: HTMLDivElement;
  hpText: HTMLDivElement;
  chargePipsWrap: HTMLDivElement;
  chargePips: HTMLImageElement[];
}

const DIAPER_PIP_PATHS = {
  empty: 'assets/sprites/diaper_pip_empty.png',
  green: 'assets/sprites/diaper_pip_green.png',
  stink: 'assets/sprites/diaper_pip_stink.png',
  orange: 'assets/sprites/diaper_pip_orange.png',
  blowoutEmpty: 'assets/sprites/diaper_pip_blowout_empty.png',
  blowoutFull: 'assets/sprites/diaper_pip_blowout_full.png',
} as const;

type DiaperPipState = keyof typeof DIAPER_PIP_PATHS;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampPercent(value: number, max: number): number {
  if (max <= 0) {
    return 0;
  }
  return clamp(Math.round((value / max) * 100), 0, 100);
}

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  textContent?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) {
    el.className = className;
  }
  if (textContent !== undefined) {
    el.textContent = textContent;
  }
  return el;
}

function createKbd(label: string, extraClass?: string): HTMLElement {
  return createEl(
    'kbd',
    extraClass ? `hud-kbd ${extraClass}` : 'hud-kbd',
    label,
  );
}

export class HudController {
  private readonly container: HTMLElement;
  private readonly stageOverlayRoot: HTMLElement;
  private readonly bridge: GameCommandBridge;
  private unsubscribe: (() => void) | null = null;
  private latestSnapshot: GameSnapshot;
  private isKeysMenuOpen = false;
  private isGameMenuOpen = false;

  // Top-Right In-Game Menu Button & Modal
  private readonly menuBtn: HTMLButtonElement;
  private readonly menuBackdrop: HTMLDivElement;
  private readonly menuSubtitle: HTMLParagraphElement;
  private readonly onQuitToSplash?: () => void;
  private readonly onMenuVisibilityChange?: () => void;

  // Skipping Player Turn Comic Burst (when only uncharged Liv Liv remains)
  private readonly skipTurnBanner: HTMLDivElement;

  // Step 1: Centered "Select Your Toys!" Overlay (#stage-overlay-root)
  private readonly pickCenterCard: HTMLElement;
  private readonly pickCards: Partial<Record<CompanionId, PickSquareRefs>>;
  private readonly pickRepeatChip: HTMLDivElement;
  private readonly pickYoloChip: HTMLDivElement;
  private readonly pickAimBtn: HTMLButtonElement;

  // Steps 2 & 3: Compact Bottom-Right Touch Action Bar during Aiming
  private readonly aimActionsBar: HTMLDivElement;
  private readonly aimBackBtn: HTMLButtonElement;
  private readonly aimNextBtn: HTMLButtonElement;

  // Step 4: Centered 3-Card Launch Timing Overlay (ONLY the 3 options!)
  private readonly timingCenterCard: HTMLElement;
  private readonly timingCards: Record<LaunchDelayMode, HTMLDivElement>;
  private readonly timingAutoSub: HTMLSpanElement;

  // Manual 2nd-Toy Minimal Top-Center Pill
  private readonly manualPill: HTMLDivElement;
  private readonly manualToyLabel: HTMLSpanElement;

  // Temporary Super Stink Starburst + Countdown (ONLY visible during super_stink)
  private readonly stinkPill: HTMLDivElement;
  private readonly stinkTimer: HTMLSpanElement;

  // ESC Key Guide Popup (#stage-overlay-root)
  private readonly keysBackdrop: HTMLDivElement;

  // Victory / Defeat Overlay (#stage-overlay-root)
  private readonly endBackdrop: HTMLDivElement;
  private readonly endCard: HTMLDivElement;
  private readonly endEmojiLeft: HTMLSpanElement;
  private readonly endEmojiRight: HTMLSpanElement;
  private readonly endTitle: HTMLHeadingElement;
  private readonly endSubtitle: HTMLParagraphElement;
  private readonly endActionBtn: HTMLButtonElement;
  private readonly onShowLevel4Credits?: () => void;

  constructor(
    container: HTMLElement,
    bridge: GameCommandBridge,
    stageOverlayRoot?: HTMLElement,
    onShowLevel4Credits?: () => void,
    onQuitToSplash?: () => void,
    onMenuVisibilityChange?: () => void,
  ) {
    this.container = container;
    this.stageOverlayRoot =
      stageOverlayRoot ??
      document.getElementById('stage-overlay-root') ??
      container;
    this.bridge = bridge;
    this.onShowLevel4Credits = onShowLevel4Credits;
    this.onQuitToSplash = onQuitToSplash;
    this.onMenuVisibilityChange = onMenuVisibilityChange;
    this.latestSnapshot = bridge.getSnapshot();

    // Keep #hud-root completely empty so the bedroom fills 100% of the viewport
    this.container.innerHTML = '';
    if (this.stageOverlayRoot !== this.container) {
      this.stageOverlayRoot.innerHTML = '';
    }

    // =========================================================================
    // 1. STEP 1 — DEAD-CENTER "Select Your Toys!" OVERLAY (#stage-overlay-root)
    // =========================================================================
    this.pickCenterCard = createEl('section', 'stage-pick-center');
    this.pickCenterCard.setAttribute('aria-label', 'Select your toys');

    const pickHeader = createEl('div', 'stage-pick-header');
    const pickTitle = createEl('h2', 'stage-pick-title', 'SELECT YOUR TOYS!');
    pickHeader.append(pickTitle);

    const pickCardsRow = createEl('div', 'stage-pick-cards');
    const stinkySquare = this.buildPickSquareCard(
      'stinky',
      '1',
      assetUrl('assets/sprites/stinky.png'),
      'Stinky',
    );
    const pinkySquare = this.buildPickSquareCard(
      'pinky',
      '2',
      assetUrl('assets/sprites/pinky.png'),
      'Pinky',
    );
    const livlivSquare = this.buildPickSquareCard(
      'livliv',
      '3',
      assetUrl('assets/sprites/livliv.png'),
      'Liv Liv',
    );
    livlivSquare.card.hidden = true;
    this.pickCards = {
      stinky: stinkySquare,
      pinky: pinkySquare,
      livliv: livlivSquare,
    };
    pickCardsRow.append(
      stinkySquare.card,
      pinkySquare.card,
      livlivSquare.card,
    );

    const pickFooter = createEl('div', 'stage-pick-footer');

    this.pickRepeatChip = createEl('div', 'hud-chip hud-interactive hud-chip--blue');
    this.pickRepeatChip.append(
      createKbd('R'),
      createEl('span', 'hud-chip-sep', '·'),
      createEl('span', '', 'Again!'),
    );
    this.bindClickable(
      this.pickRepeatChip,
      () => {
        if (this.latestSnapshot.canRepeatLastTurn) {
          this.bridge.repeatLastTurn();
        }
      },
      'Again! Repeat last turn',
    );

    this.pickYoloChip = createEl('div', 'hud-chip hud-interactive hud-chip--purple');
    this.pickYoloChip.append(
      createKbd('Y'),
      createEl('span', 'hud-chip-sep', '·'),
      createEl('span', '', 'YOLO!'),
    );
    this.bindClickable(
      this.pickYoloChip,
      () => this.bridge.yoloLaunch(),
      'Random YOLO launch',
    );

    this.pickAimBtn = createEl('button', 'stage-pick-aim-btn', 'Aim!');
    this.pickAimBtn.type = 'button';
    this.pickAimBtn.disabled = true;
    this.pickAimBtn.setAttribute('aria-label', 'Aim selected toys');
    this.pickAimBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.pickAimBtn.blur();
      if (this.latestSnapshot.launchQueue.length > 0) {
        this.bridge.nextPlanningStep();
      }
    });

    pickFooter.append(this.pickRepeatChip, this.pickYoloChip, this.pickAimBtn);
    this.pickCenterCard.append(pickHeader, pickCardsRow, pickFooter);

    // =========================================================================
    // 1b. STEPS 2 & 3 — UNOBTRUSIVE BOTTOM-RIGHT TOUCH AIM CONTROLS
    // =========================================================================
    this.aimActionsBar = createEl('div', 'stage-aim-actions');
    this.aimActionsBar.setAttribute('aria-label', 'Aim confirmation controls');
    this.aimActionsBar.hidden = true;

    this.aimBackBtn = createEl('button', 'stage-aim-back-btn', 'Back');
    this.aimBackBtn.type = 'button';
    this.aimBackBtn.setAttribute('aria-label', 'Go back one step');
    this.aimBackBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.aimBackBtn.blur();
      this.bridge.prevPlanningStep();
    });

    this.aimNextBtn = createEl('button', 'stage-aim-next-btn', 'Launch!');
    this.aimNextBtn.type = 'button';
    this.aimNextBtn.setAttribute('aria-label', 'Lock in aim');
    this.aimNextBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.aimNextBtn.blur();
      this.bridge.nextPlanningStep();
    });

    this.aimActionsBar.append(this.aimBackBtn, this.aimNextBtn);

    // =========================================================================
    // 2. STEP 4 — CENTERED 3-CARD LAUNCH TIMING (ONLY THE 3 OPTIONS!)
    // =========================================================================
    this.timingCenterCard = createEl('section', 'stage-timing-center');
    this.timingCenterCard.setAttribute('aria-label', 'Choose launch timing');
    this.timingCenterCard.hidden = true;

    const noneOption = this.buildTimingOptionCard(
      'none',
      '⚡',
      'None',
      'Right away',
    );
    const autoOption = this.buildTimingOptionCard(
      'auto',
      '⏱️',
      'Auto',
      '1 sec wait',
    );
    const manualOption = this.buildTimingOptionCard(
      'manual',
      '👆',
      'Manual',
      'Press when ready',
    );

    this.timingAutoSub = autoOption.sub;
    this.timingCards = {
      none: noneOption.card,
      auto: autoOption.card,
      manual: manualOption.card,
    };
    this.timingCenterCard.append(
      noneOption.card,
      autoOption.card,
      manualOption.card,
    );

    // =========================================================================
    // 3. MANUAL 2ND-TOY MINIMAL TOP-CENTER PILL (#stage-overlay-root)
    // =========================================================================
    this.manualPill = createEl('div', 'stage-manual-pill hud-interactive');
    this.manualPill.hidden = true;
    this.manualToyLabel = createEl('span', '', 'Pinky Ready');
    this.manualPill.append(
      this.manualToyLabel,
      createEl('span', '', '· Tap or Press'),
      createKbd('Space'),
      createEl('span', '', 'to Launch!'),
    );
    this.bindClickable(
      this.manualPill,
      () => this.bridge.launchManualNext(),
      'Launch second toy now',
    );

    // =========================================================================
    // 4. TEMPORARY SUPER STINK COMIC STARBURST (ONLY during super_stink)
    // =========================================================================
    this.stinkPill = createEl('div', 'stage-stink-pill');
    this.stinkPill.setAttribute('role', 'status');
    this.stinkPill.setAttribute('aria-live', 'polite');
    this.stinkPill.hidden = true;
    const stinkArt = createEl('img', 'stage-stink-art');
    stinkArt.src = assetUrl('assets/sprites/super_stink.png');
    stinkArt.alt = 'SUPER STINK!';
    stinkArt.draggable = false;
    this.stinkTimer = createEl('span', 'stage-stink-timer', '');
    this.stinkTimer.hidden = true;
    this.stinkPill.append(stinkArt, this.stinkTimer);

    // =========================================================================
    // 4b. SKIPPING PLAYER TURN COMIC BURST (When only uncharged Liv Liv remains)
    // =========================================================================
    this.skipTurnBanner = createEl('div', 'stage-skip-banner');
    this.skipTurnBanner.setAttribute('role', 'status');
    this.skipTurnBanner.setAttribute('aria-live', 'assertive');
    this.skipTurnBanner.hidden = true;
    const skipArt = createEl('img', 'stage-skip-art');
    skipArt.src = assetUrl('assets/sprites/skip_turn.png');
    skipArt.alt = 'Turn skipped!';
    skipArt.draggable = false;
    this.skipTurnBanner.append(skipArt);

    // =========================================================================
    // 4c. IN-GAME MENU BUTTON & MODAL (Restart Level / Quit to Main Splash)
    // =========================================================================
    this.menuBtn = createEl('button', 'stage-menu-btn', 'MENU');
    this.menuBtn.type = 'button';
    this.menuBtn.setAttribute('aria-haspopup', 'dialog');
    this.menuBtn.setAttribute('aria-expanded', 'false');
    this.menuBtn.setAttribute('aria-label', 'Open game menu');
    this.menuBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.menuBtn.blur();
      this.setGameMenuOpen(!this.isGameMenuOpen);
    });

    this.menuBackdrop = createEl('div', 'stage-menu-backdrop');
    this.menuBackdrop.hidden = true;
    this.menuBackdrop.addEventListener('click', (event) => {
      if (event.target === this.menuBackdrop) {
        this.setGameMenuOpen(false);
      }
    });

    const menuCard = createEl('div', 'stage-menu-card');
    menuCard.setAttribute('role', 'dialog');
    menuCard.setAttribute('aria-modal', 'true');
    menuCard.setAttribute('aria-labelledby', 'stage-menu-title');

    const menuTitle = createEl('h2', 'stage-menu-title', 'GAME MENU');
    menuTitle.id = 'stage-menu-title';
    this.menuSubtitle = createEl('p', 'stage-menu-subtitle', 'Level 1 · Bedroom');

    const menuActions = createEl('div', 'stage-menu-actions');

    const resumeBtn = createEl(
      'button',
      'stage-menu-action stage-menu-action--primary',
      'RESUME',
    );
    resumeBtn.type = 'button';
    resumeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setGameMenuOpen(false);
    });

    const restartBtn = createEl(
      'button',
      'stage-menu-action stage-menu-action--amber',
      'RESTART LEVEL',
    );
    restartBtn.type = 'button';
    restartBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setGameMenuOpen(false);
      this.bridge.restartBattle();
    });

    const keysBtn = createEl(
      'button',
      'stage-menu-action stage-menu-action--soft',
      'CONTROLS & KEYS',
    );
    keysBtn.type = 'button';
    keysBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setGameMenuOpen(false);
      this.setKeysMenuOpen(true);
    });

    const quitBtn = createEl(
      'button',
      'stage-menu-action stage-menu-action--danger',
      'QUIT TO MAIN SPLASH',
    );
    quitBtn.type = 'button';
    quitBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setGameMenuOpen(false);
      this.onQuitToSplash?.();
    });

    menuActions.append(resumeBtn, restartBtn, keysBtn, quitBtn);
    menuCard.append(menuTitle, this.menuSubtitle, menuActions);
    this.menuBackdrop.append(menuCard);
    document.body.append(this.menuBackdrop);

    // =========================================================================
    // 5. ESC KEY GUIDE POPUP (#stage-overlay-root)
    // =========================================================================
    this.keysBackdrop = createEl('div', 'stage-modal-backdrop');
    this.keysBackdrop.hidden = true;
    this.keysBackdrop.addEventListener('click', (event) => {
      if (event.target === this.keysBackdrop) {
        this.setKeysMenuOpen(false);
      }
    });

    const keysCard = createEl('div', 'stage-keys-card');
    keysCard.setAttribute('role', 'dialog');
    keysCard.setAttribute('aria-modal', 'true');
    keysCard.setAttribute('aria-labelledby', 'stage-keys-title');

    const keysHeader = createEl('div', 'stage-keys-header');
    const keysTitle = createEl('h2', 'stage-keys-title', 'Controls & Key Guide');
    keysTitle.id = 'stage-keys-title';

    const keysHeaderControls = createEl('div', 'stage-keys-header-controls');
    const keysCloseBtn = createEl('button', 'stage-keys-close-btn', '✕');
    keysCloseBtn.type = 'button';
    keysCloseBtn.setAttribute('aria-label', 'Close controls and key guide');
    keysCloseBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setKeysMenuOpen(false);
    });
    keysHeaderControls.append(
      createKbd('ESC', 'hud-kbd--accent'),
      keysCloseBtn,
    );
    keysHeader.append(keysTitle, keysHeaderControls);

    const keysList = createEl('ul', 'stage-keys-list');
    const bindings: Array<{
      keys: string[];
      sep?: string;
      extra?: string;
      desc: string;
    }> = [
      {
        keys: ['1', '2', '3'],
        sep: '/',
        extra: 'or Click Cards',
        desc: 'Pick Stinky 🐊, Pinky 🐷, or Liv Liv 👶',
      },
      {
        keys: ['Shift'],
        extra: 'or Tap Room / Target',
        desc: 'Cycle or Pick Target 🎯',
      },
      {
        keys: ['↑', '↓'],
        sep: '/',
        extra: 'or Drag Up/Down',
        desc: 'Smooth Arc Height 🌈',
      },
      {
        keys: ['←', '→'],
        sep: '/',
        extra: 'or Drag Left/Right',
        desc: 'Smooth Throw Power 💪',
      },
      {
        keys: ['1', '2', '3'],
        sep: '/',
        extra: 'or ← / → / Click',
        desc: 'Pick None / Auto / Manual Launch ⏱️',
      },
      {
        keys: ['Space', 'Return'],
        sep: '/',
        extra: 'or Click',
        desc: 'Lock In & Launch 🚀',
      },
      { keys: ['Backspace'], desc: 'Go Back One Step ↩️' },
      { keys: ['R'], desc: 'Again! Same as Last Turn 🔁 (Step 1)' },
      { keys: ['Y'], desc: 'YOLO! Random Launch 🎲 (Step 1)' },
      {
        keys: ['B', 'I'],
        sep: '/',
        extra: 'or Click 🎒',
        desc: 'Open Power-Up Backpack 🎒',
      },
      { keys: ['ESC'], desc: 'Show or Close This Key Guide ⌨️' },
    ];

    for (const row of bindings) {
      const li = createEl('li', 'stage-keys-item');
      const combo = createEl('span', 'stage-keys-combo');
      row.keys.forEach((keyLabel, idx) => {
        if (idx > 0 && row.sep) {
          combo.append(createEl('span', '', row.sep));
        }
        combo.append(createKbd(keyLabel, 'hud-kbd--lg'));
      });
      if (row.extra) {
        combo.append(createEl('span', '', row.extra));
      }
      const desc = createEl('span', 'stage-keys-desc', row.desc);
      li.append(combo, desc);
      keysList.append(li);
    }

    keysCard.append(keysHeader, keysList);
    this.keysBackdrop.append(keysCard);

    // =========================================================================
    // 6. VICTORY / DEFEAT OVERLAY (#stage-overlay-root, Clickable + Keyboard!)
    // =========================================================================
    this.endBackdrop = createEl('div', 'stage-modal-backdrop');
    this.endBackdrop.hidden = true;

    this.endCard = createEl('div', 'stage-end-card');
    this.endCard.setAttribute('role', 'dialog');
    this.endCard.setAttribute('aria-modal', 'true');
    this.endCard.setAttribute('aria-labelledby', 'stage-end-title');

    const endHero = createEl('div', 'stage-end-hero');
    endHero.setAttribute('aria-hidden', 'true');
    this.endEmojiLeft = createEl('span', 'stage-end-emoji', '🎉');
    const endGiraffeSprite = createEl('img', 'stage-end-sprite');
    endGiraffeSprite.src = assetUrl('assets/sprites/giraffe.png');
    endGiraffeSprite.alt = '';
    endGiraffeSprite.setAttribute('aria-hidden', 'true');
    this.endEmojiRight = createEl('span', 'stage-end-emoji', '🏆');
    endHero.append(this.endEmojiLeft, endGiraffeSprite, this.endEmojiRight);

    this.endTitle = createEl('h2', 'stage-end-title', 'You Beat Dr. Claw!');
    this.endTitle.id = 'stage-end-title';

    this.endSubtitle = createEl(
      'p',
      'stage-end-subtitle',
      'Great job! Stinky and Pinky saved the bedroom!',
    );

    this.endActionBtn = document.createElement('button');
    this.endActionBtn.type = 'button';
    this.endActionBtn.className = 'stage-end-btn';
    this.endActionBtn.textContent = 'Play Again!';
    this.endActionBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.endActionBtn.blur();
      if (this.latestSnapshot.phase === 'victory') {
        if (this.latestSnapshot.bossId === 'mrs_hass' && this.onShowLevel4Credits) {
          this.onShowLevel4Credits();
        } else {
          this.bridge.nextLevel();
        }
      } else {
        this.bridge.restartBattle();
      }
    });

    const musicCredits = createEl('div', 'stage-end-credits');
    const trackNames = ALL_MUSIC_ATTRIBUTIONS.map((t) => `“${t.title}”`).join(', ');
    const creditLine = createEl(
      'div',
      '',
      `🎵 Music: ${trackNames} — Kevin MacLeod (incompetech.com)`,
    );
    const licenseLine = createEl('div', '');
    licenseLine.append(
      document.createTextNode('Licensed under '),
      (() => {
        const link = document.createElement('a');
        link.href = 'https://creativecommons.org/licenses/by/4.0/';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Creative Commons: By Attribution 4.0 License';
        return link;
      })(),
    );
    musicCredits.append(creditLine, licenseLine);

    this.endCard.append(
      endHero,
      this.endTitle,
      this.endSubtitle,
      this.endActionBtn,
      musicCredits,
    );
    this.endBackdrop.append(this.endCard);

    this.stageOverlayRoot.append(
      this.menuBtn,
      this.pickCenterCard,
      this.skipTurnBanner,
      this.aimActionsBar,
      this.timingCenterCard,
      this.manualPill,
      this.stinkPill,
      this.endBackdrop,
      this.keysBackdrop,
    );

    // Subscribe to discrete snapshots and attach keyboard shortcuts
    this.unsubscribe = this.bridge.subscribe((snapshot) => this.render(snapshot));
    window.addEventListener('keydown', this.handleKeyDown);
    this.render(this.latestSnapshot);
  }

  private bindClickable(
    el: HTMLElement,
    onActivate: () => void,
    ariaLabel?: string,
  ): void {
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    if (ariaLabel) {
      el.setAttribute('aria-label', ariaLabel);
    }
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      if (
        el.classList.contains('is-disabled') ||
        el.getAttribute('aria-disabled') === 'true'
      ) {
        return;
      }
      onActivate();
      if (event.detail > 0) {
        el.blur();
      }
    });
  }

  private buildPickSquareCard(
    id: CompanionId,
    shortcutKey: string,
    spriteSrc: string,
    defaultName: string,
  ): PickSquareRefs {
    const card = createEl(
      'div',
      `pick-square-card pick-square-card--${id} hud-interactive`,
    );

    const keyBadge = createEl('span', 'pick-key-badge', shortcutKey);
    keyBadge.setAttribute('aria-hidden', 'true');

    const orderBadge = createEl('span', 'pick-order-badge', '');
    orderBadge.hidden = true;

    const sprite = createEl('img', 'pick-square-sprite');
    sprite.src = spriteSrc;
    sprite.alt = '';
    sprite.setAttribute('aria-hidden', 'true');

    const name = createEl('div', 'pick-square-name', defaultName);

    const poisonBadge = createEl('span', 'pick-poison-badge', '');
    poisonBadge.hidden = true;

    const hpWrap = createEl('div', 'pick-square-hp');
    const hpTrack = createEl('div', 'pick-square-hp-track');
    const hpFill = createEl('div', `hud-meter-fill hud-meter-fill--${id}`);
    hpTrack.append(hpFill);
    const hpText = createEl('div', 'pick-square-hp-text', '45/45');
    hpWrap.append(hpTrack, hpText);

    const chargePipsWrap = createEl('div', 'pick-charge-pips');
    chargePipsWrap.setAttribute('role', 'img');
    chargePipsWrap.hidden = true;
    const chargePips: HTMLImageElement[] = [];
    for (let i = 0; i < 5; i += 1) {
      const isBlowoutPip = i === 4;
      const pip = createEl(
        'img',
        isBlowoutPip
          ? 'pick-charge-pip pick-charge-pip--blowout'
          : 'pick-charge-pip',
      );
      const initialState: DiaperPipState = isBlowoutPip
        ? 'blowoutEmpty'
        : 'empty';
      pip.src = assetUrl(DIAPER_PIP_PATHS[initialState]);
      pip.dataset.state = initialState;
      pip.alt = '';
      pip.draggable = false;
      pip.setAttribute('aria-hidden', 'true');
      chargePips.push(pip);
      chargePipsWrap.append(pip);
    }

    card.append(
      keyBadge,
      orderBadge,
      sprite,
      name,
      poisonBadge,
      hpWrap,
      chargePipsWrap,
    );
    this.bindClickable(
      card,
      () => this.bridge.toggleCompanionInQueue(id),
      `Select ${defaultName} (Key ${shortcutKey})`,
    );

    return {
      card,
      orderBadge,
      poisonBadge,
      name,
      hpFill,
      hpText,
      chargePipsWrap,
      chargePips,
    };
  }

  private buildTimingOptionCard(
    mode: LaunchDelayMode,
    _iconStr: string,
    titleStr: string,
    subStr: string,
  ): { card: HTMLDivElement; sub: HTMLSpanElement } {
    const card = createEl('div', 'timing-option-card hud-interactive');
    const title = createEl('span', 'timing-option-title', titleStr);
    const sub = createEl('span', 'timing-option-sub', subStr);
    card.append(title, sub);

    // One-tap Mouse/Touch launch: select delay mode AND immediately launch!
    this.bindClickable(
      card,
      () => {
        this.bridge.setDelayMode(mode);
        this.bridge.launch();
      },
      `${titleStr} — ${subStr} (launch now)`,
    );

    return { card, sub };
  }

  public isMenuOpen(): boolean {
    return this.isGameMenuOpen;
  }

  private setGameMenuOpen(open: boolean): void {
    if (this.isGameMenuOpen === open) {
      return;
    }
    this.isGameMenuOpen = open;
    this.menuBackdrop.hidden = !this.isGameMenuOpen;
    this.menuBtn.setAttribute('aria-expanded', String(this.isGameMenuOpen));
    if (open) {
      this.setKeysMenuOpen(false);
    }
    this.onMenuVisibilityChange?.();
  }

  private toggleKeysMenu(): void {
    this.setKeysMenuOpen(!this.isKeysMenuOpen);
  }

  private setKeysMenuOpen(open: boolean): void {
    this.isKeysMenuOpen = open;
    this.keysBackdrop.hidden = !this.isKeysMenuOpen;
  }

  private findCompanion(
    snapshot: GameSnapshot,
    id: CompanionId | null | undefined,
  ): CompanionSnapshot | null {
    if (!id) {
      return null;
    }
    return snapshot.companions.find((c) => c.id === id) ?? null;
  }

  private getActiveAimToyId(snapshot: GameSnapshot): CompanionId | null {
    if (snapshot.planningStep === 'aim_toy_2') {
      return snapshot.launchQueue[1] ?? snapshot.activeAimCompanion;
    }
    if (snapshot.planningStep === 'aim_toy_1') {
      return snapshot.launchQueue[0] ?? snapshot.activeAimCompanion;
    }
    return snapshot.activeAimCompanion ?? snapshot.launchQueue[0] ?? null;
  }

  private getManualSecondToyId(snapshot: GameSnapshot): CompanionId | null {
    return (
      snapshot.manualSecondCompanionId ??
      snapshot.launchQueue[1] ??
      snapshot.activeAimCompanion
    );
  }

  private render(snapshot: GameSnapshot): void {
    this.latestSnapshot = snapshot;

    this.renderPlanningOverlays(snapshot);
    this.renderManualSecondPill(snapshot);
    this.renderSuperStinkPill(snapshot);
    this.renderEndOverlay(snapshot);
    this.renderMenuMeta(snapshot);
    this.keysBackdrop.hidden = !this.isKeysMenuOpen;
    this.menuBackdrop.hidden = !this.isGameMenuOpen;
  }

  private renderMenuMeta(snapshot: GameSnapshot): void {
    const roomLabel =
      snapshot.roomTheme === 'kitchen'
        ? 'Kitchen'
        : snapshot.roomTheme === 'family_room'
          ? 'Family Room'
          : snapshot.roomTheme === 'dining_room'
            ? 'Dining Room'
            : 'Bedroom';
    this.menuSubtitle.textContent = `Level ${snapshot.inventory.levelNumber} · ${roomLabel}`;
  }

  private renderPlanningOverlays(snapshot: GameSnapshot): void {
    const isSetup = snapshot.phase === 'player_setup';
    const isSkipping = isSetup && Boolean(snapshot.skippingPlayerTurn);
    const step = snapshot.planningStep;

    const showPickCenter = isSetup && !isSkipping && step === 'pick_toys';
    const showAimActions =
      isSetup && !isSkipping && (step === 'aim_toy_1' || step === 'aim_toy_2');
    const showTimingCenter = isSetup && !isSkipping && step === 'launch_timing';

    const wasHidden = this.skipTurnBanner.hidden;
    this.skipTurnBanner.hidden = !isSkipping;
    if (isSkipping && wasHidden) {
      // Restart comic pop-in animation each time a turn is skipped
      this.skipTurnBanner.classList.remove('is-popping');
      void this.skipTurnBanner.offsetWidth;
      this.skipTurnBanner.classList.add('is-popping');
    } else if (!isSkipping) {
      this.skipTurnBanner.classList.remove('is-popping');
    }

    this.pickCenterCard.hidden = !showPickCenter;
    this.aimActionsBar.hidden = !showAimActions;
    this.timingCenterCard.hidden = !showTimingCenter;

    const isThirdPerson = Boolean(snapshot.isThirdPerson);
    this.pickCenterCard.classList.toggle('is-third-person-left', isThirdPerson);
    this.timingCenterCard.classList.toggle('is-third-person-left', isThirdPerson);

    if (showPickCenter) {
      let unlockedCount = 0;
      for (const comp of snapshot.companions) {
        if (comp.unlocked) {
          unlockedCount += 1;
        }
        this.renderPickSquareCard(comp);
      }
      this.pickCenterCard.classList.toggle('has-three-cards', unlockedCount >= 3);

      this.pickRepeatChip.classList.toggle(
        'is-disabled',
        !snapshot.canRepeatLastTurn,
      );
      this.pickRepeatChip.setAttribute(
        'aria-disabled',
        String(!snapshot.canRepeatLastTurn),
      );

      const hasSelection = snapshot.launchQueue.length > 0;
      this.pickAimBtn.disabled = !hasSelection;
      this.pickAimBtn.classList.toggle('is-ready', hasSelection);
      return;
    }

    if (showAimActions) {
      const twoToys = snapshot.launchQueue.length >= 2;
      if (twoToys && step === 'aim_toy_1') {
        this.aimNextBtn.textContent = 'Next Toy';
        this.aimNextBtn.setAttribute('aria-label', 'Lock in aim and aim second toy');
      } else if (twoToys) {
        this.aimNextBtn.textContent = 'Pick Launch';
        this.aimNextBtn.setAttribute('aria-label', 'Lock in aim and choose launch speed');
      } else {
        this.aimNextBtn.textContent = 'Launch!';
        this.aimNextBtn.setAttribute('aria-label', 'Launch selected toy now');
      }
      return;
    }

    if (showTimingCenter) {
      const autoSec = this.bridge.getTuning().autoLaunchDelaySec;
      this.timingAutoSub.textContent =
        Math.abs(autoSec - 1) < 0.05
          ? '1 sec wait'
          : `${autoSec.toFixed(1)} sec wait`;

      for (const mode of ['none', 'auto', 'manual'] as const) {
        const card = this.timingCards[mode];
        const active = snapshot.delayMode === mode;
        card.classList.toggle('is-active', active);
        card.setAttribute('aria-pressed', String(active));
      }
    }
  }

  private renderPickSquareCard(comp: CompanionSnapshot): void {
    const refs = this.pickCards[comp.id];
    if (!refs) {
      return;
    }
    refs.card.hidden = !comp.unlocked;
    if (!comp.unlocked) {
      return;
    }

    const hp = Math.max(0, Math.round(comp.hp));
    const maxHp = Math.max(1, Math.round(comp.maxHp));
    const isQueued = comp.queuedIndex >= 0;

    refs.name.textContent = comp.name;
    refs.hpFill.style.width = `${clampPercent(hp, maxHp)}%`;
    refs.hpFill.style.background = getHealthBarColor(hp, maxHp).css;
    refs.hpText.textContent = comp.sittingOut ? '💤 Sitting Out' : `HP ${hp}/${maxHp}`;

    const isArtillery = Boolean(comp.isArtillery);
    const diaperReady = isArtillery ? Boolean(comp.diaperReady) : true;
    const blowoutUnlocked = isArtillery && Boolean(comp.blowoutUnlocked);
    const blowoutReady = blowoutUnlocked && Boolean(comp.blowoutReady);
    const anyAttackReady = !isArtillery || diaperReady || blowoutReady;
    const isCharging = isArtillery && !anyAttackReady && !comp.sittingOut;
    const isCardDisabled = comp.sittingOut || isCharging;
    const isPoisoned = comp.poisonTurnsLeft > 0 && !comp.sittingOut;
    const isBlinded =
      !comp.sittingOut &&
      (comp.id === 'livliv'
        ? this.latestSnapshot.livLivBlind
        : this.latestSnapshot.giraffeBlind);

    refs.card.classList.toggle('is-queued', isQueued && !isCardDisabled);
    refs.card.classList.toggle('is-sitting-out', comp.sittingOut);
    refs.card.classList.toggle('is-disabled', isCardDisabled);
    refs.card.classList.toggle('is-charging', isCharging);
    refs.card.classList.toggle(
      'is-diaper-ready',
      isArtillery && anyAttackReady && !comp.sittingOut,
    );
    refs.card.classList.toggle('is-poisoned', isPoisoned);
    refs.card.setAttribute('aria-pressed', String(isQueued && !isCardDisabled));
    refs.card.setAttribute('aria-disabled', String(isCardDisabled));

    refs.chargePipsWrap.hidden = !isArtillery;
    if (isArtillery) {
      const charge = Math.max(0, Math.round(comp.diaperCharge ?? 0));
      const maxCharge = Math.max(1, Math.round(comp.diaperMaxCharge ?? 2));
      const bCharge = blowoutUnlocked
        ? Math.max(0, Math.round(comp.blowoutCharge ?? 0))
        : 0;
      const bMax = Math.max(1, Math.round(comp.blowoutMaxCharge ?? 5));

      const pipStates: DiaperPipState[] = [
        charge >= 1 || bCharge >= 1 || diaperReady || blowoutReady
          ? 'green'
          : 'empty',
        diaperReady || bCharge >= 2 || blowoutReady ? 'stink' : 'empty',
        bCharge >= 3 || blowoutReady ? 'orange' : 'empty',
        bCharge >= 4 || blowoutReady ? 'orange' : 'empty',
        blowoutReady ? 'blowoutFull' : 'blowoutEmpty',
      ];

      const visibleCount = blowoutUnlocked ? 5 : 2;
      refs.chargePipsWrap.classList.toggle('is-two-pips', !blowoutUnlocked);
      for (let i = 0; i < refs.chargePips.length; i += 1) {
        const pip = refs.chargePips[i];
        pip.hidden = i >= visibleCount;
        const nextState = pipStates[i];
        if (pip.dataset.state !== nextState) {
          pip.src = assetUrl(DIAPER_PIP_PATHS[nextState]);
          pip.dataset.state = nextState;
        }
        pip.classList.toggle('is-stink', nextState === 'stink');
        pip.classList.toggle(
          'is-diaper-ready',
          i === 1 && diaperReady && !blowoutReady && !comp.sittingOut,
        );
        pip.classList.toggle(
          'is-blowout-ready',
          i === 4 && blowoutReady && !comp.sittingOut,
        );
      }

      if (blowoutUnlocked) {
        if (blowoutReady) {
          refs.chargePipsWrap.setAttribute('aria-label', 'Blowout ready');
        } else if (diaperReady) {
          refs.chargePipsWrap.setAttribute(
            'aria-label',
            `Diaper Bomb ready, Blowout charge ${bCharge} of ${bMax}`,
          );
        } else {
          refs.chargePipsWrap.setAttribute(
            'aria-label',
            `Diaper charge ${charge} of ${maxCharge}, Blowout charge ${bCharge} of ${bMax}`,
          );
        }
      } else {
        refs.chargePipsWrap.setAttribute(
          'aria-label',
          diaperReady
            ? 'Diaper Bomb ready'
            : `Diaper charge ${charge} of ${maxCharge}`,
        );
      }
    }

    refs.poisonBadge.hidden = !isPoisoned && !isBlinded;
    if (isBlinded && isPoisoned) {
      refs.poisonBadge.textContent = `BLIND · POISON (${comp.poisonTurnsLeft})`;
    } else if (isBlinded) {
      refs.poisonBadge.textContent = 'BLIND (RANDOM AIM!)';
    } else if (isPoisoned) {
      refs.poisonBadge.textContent = `POISON (${comp.poisonTurnsLeft})`;
    }

    if (comp.sittingOut) {
      refs.orderBadge.hidden = false;
      refs.orderBadge.className = 'pick-resting-badge';
      refs.orderBadge.textContent = 'RESTING';
    } else if (comp.queuedIndex === 0) {
      refs.orderBadge.hidden = false;
      refs.orderBadge.className = 'pick-order-badge';
      refs.orderBadge.textContent = '1ST!';
    } else if (comp.queuedIndex === 1) {
      refs.orderBadge.hidden = false;
      refs.orderBadge.className = 'pick-order-badge';
      refs.orderBadge.textContent = '2ND!';
    } else {
      refs.orderBadge.hidden = true;
    }
  }

  private renderManualSecondPill(snapshot: GameSnapshot): void {
    const showManual = snapshot.waitingManualSecondLaunch;
    this.manualPill.hidden = !showManual;
    if (!showManual) {
      return;
    }

    const secondToy = this.findCompanion(
      snapshot,
      this.getManualSecondToyId(snapshot),
    );
    this.manualPill.classList.toggle('is-aim-stinky', secondToy?.id === 'stinky');
    this.manualPill.classList.toggle('is-aim-pinky', secondToy?.id === 'pinky');
    this.manualPill.classList.toggle('is-aim-livliv', secondToy?.id === 'livliv');
    this.manualToyLabel.textContent = secondToy
      ? `${secondToy.name} Ready`
      : '2nd Toy Ready';
  }

  private renderSuperStinkPill(snapshot: GameSnapshot): void {
    const isSuperStink = snapshot.phase === 'super_stink';
    this.stinkPill.hidden = !isSuperStink;
    if (!isSuperStink) {
      return;
    }

    const timeLeft = Math.max(0, snapshot.superStinkTimeLeft);
    this.stinkTimer.hidden = timeLeft <= 0;
    if (timeLeft > 0) {
      this.stinkTimer.textContent = `${timeLeft.toFixed(1)}s`;
    }
  }

  private renderEndOverlay(snapshot: GameSnapshot): void {
    const isEndState = snapshot.phase === 'victory' || snapshot.phase === 'defeat';
    this.endBackdrop.hidden = !isEndState;
    if (!isEndState) {
      return;
    }

    const won = snapshot.phase === 'victory';
    const levelNumber = snapshot.inventory.levelNumber;
    const bossName = snapshot.bossName || 'Dr. Claw';
    const unlockedCompanions = snapshot.companions.filter((c) => c.unlocked);
    const allToysDown =
      unlockedCompanions.length > 0 &&
      unlockedCompanions.every((c) => c.sittingOut || c.hp <= 0);
    this.endCard.classList.toggle('is-victory', won);
    this.endCard.classList.toggle('is-defeat', !won);
    this.endActionBtn.classList.toggle('stage-end-btn--next', won);
    const isCeciliaRescue = won && snapshot.bossId === 'mrs_hass';
    this.endActionBtn.textContent = isCeciliaRescue
      ? 'Watch Credits!'
      : won
        ? 'Next Level!'
        : 'Play Again!';
    this.endEmojiLeft.textContent = isCeciliaRescue ? '🎊' : won ? '🎉' : '💛';
    this.endEmojiRight.textContent = isCeciliaRescue ? '💖' : won ? '🏆' : '✨';
    this.endTitle.textContent = isCeciliaRescue
      ? 'YOU SAVED CECILIA! 🎉'
      : won
        ? `You Beat ${bossName}! (Level ${levelNumber})`
        : 'Try Again!';
    this.endSubtitle.textContent = isCeciliaRescue
      ? `Mrs. Hass ran away and Cecilia is free! You won in ${snapshot.turnNumber} ${snapshot.turnNumber === 1 ? 'turn' : 'turns'}!`
      : won
        ? `Awesome teamwork! You won in ${snapshot.turnNumber} ${snapshot.turnNumber === 1 ? 'turn' : 'turns'}!`
        : allToysDown
          ? unlockedCompanions.length > 2
            ? 'All your toys ran out of energy!'
            : 'Stinky and Pinky both ran out of energy!'
          : `${bossName} got lucky that time. Try a new plan!`;
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    // Ignore browser modifier combos (allow standalone Shift!)
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    // Ignore typing or interaction inside Sandbox or form inputs
    const target = event.target as HTMLElement | null;
    if (
      this.isTypingOrSandboxElement(target) ||
      this.isTypingOrSandboxElement(document.activeElement as HTMLElement | null)
    ) {
      return;
    }

    const key = event.key;
    const isArrowKey =
      key === 'ArrowUp' ||
      key === 'ArrowDown' ||
      key === 'ArrowLeft' ||
      key === 'ArrowRight';
    const isSpaceOrEnter =
      key === ' ' || event.code === 'Space' || key === 'Enter';

    // Keep repeat-guard on ALL non-arrow keys so holding them never double-triggers
    if (event.repeat && !isArrowKey) {
      return;
    }

    // ESC closes the Game Menu if open, otherwise toggles the Key Guide Popup
    if (key === 'Escape') {
      event.preventDefault();
      if (this.isGameMenuOpen) {
        this.setGameMenuOpen(false);
      } else {
        this.toggleKeysMenu();
      }
      return;
    }

    // While Game Menu or Key Guide is open, ignore all other game keys
    if (this.isGameMenuOpen || this.isKeysMenuOpen) {
      return;
    }

    // Respect keyboard Tab focus on interactive role="button" controls
    const activeEl = document.activeElement as HTMLElement | null;
    if (
      isSpaceOrEnter &&
      activeEl &&
      activeEl !== document.body &&
      activeEl.getAttribute('role') === 'button' &&
      !activeEl.classList.contains('is-disabled') &&
      activeEl.getAttribute('aria-disabled') !== 'true'
    ) {
      event.preventDefault();
      activeEl.click();
      return;
    }

    const snap = this.latestSnapshot;

    // Victory / Defeat overlay
    if (snap.phase === 'victory' || snap.phase === 'defeat') {
      if (isSpaceOrEnter) {
        event.preventDefault();
        if (snap.phase === 'victory') {
          if (snap.bossId === 'mrs_hass' && this.onShowLevel4Credits) {
            this.onShowLevel4Credits();
          } else {
            this.bridge.nextLevel();
          }
        } else {
          this.bridge.restartBattle();
        }
      }
      return;
    }

    // Manual 2nd-toy launch controls (with smooth arrow repeat!)
    if (snap.waitingManualSecondLaunch) {
      const activeToy = this.findCompanion(snap, this.getManualSecondToyId(snap));
      const arrowStep = event.repeat ? 3 : 5;

      if (key === 'Shift') {
        event.preventDefault();
        this.bridge.cycleTarget(1);
        return;
      }
      if (key === 'ArrowUp') {
        event.preventDefault();
        if (activeToy && snap.aimControlMode !== 'strength') {
          this.bridge.nudgeAim(arrowStep, 0, activeToy.id);
        }
        return;
      }
      if (key === 'ArrowDown') {
        event.preventDefault();
        if (activeToy && snap.aimControlMode !== 'strength') {
          this.bridge.nudgeAim(-arrowStep, 0, activeToy.id);
        }
        return;
      }
      if (key === 'ArrowRight') {
        event.preventDefault();
        if (activeToy && snap.aimControlMode !== 'arc') {
          this.bridge.nudgeAim(0, arrowStep, activeToy.id);
        }
        return;
      }
      if (key === 'ArrowLeft') {
        event.preventDefault();
        if (activeToy && snap.aimControlMode !== 'arc') {
          this.bridge.nudgeAim(0, -arrowStep, activeToy.id);
        }
        return;
      }
      if (isSpaceOrEnter) {
        event.preventDefault();
        this.bridge.launchManualNext();
      }
      return;
    }

    if (snap.phase !== 'player_setup' || snap.skippingPlayerTurn) {
      return;
    }

    // Step 1: pick_toys
    if (snap.planningStep === 'pick_toys') {
      if (key === '1') {
        event.preventDefault();
        this.bridge.toggleCompanionInQueue('stinky');
      } else if (key === '2') {
        event.preventDefault();
        this.bridge.toggleCompanionInQueue('pinky');
      } else if (key === '3') {
        event.preventDefault();
        const livliv = this.findCompanion(snap, 'livliv');
        if (
          livliv &&
          livliv.unlocked &&
          (livliv.diaperReady || (livliv.blowoutUnlocked && livliv.blowoutReady)) &&
          !livliv.sittingOut
        ) {
          this.bridge.toggleCompanionInQueue('livliv');
        }
      } else if (key === 'r' || key === 'R') {
        event.preventDefault();
        if (snap.canRepeatLastTurn) {
          this.bridge.repeatLastTurn();
        }
      } else if (key === 'y' || key === 'Y') {
        event.preventDefault();
        this.bridge.yoloLaunch();
      } else if (isSpaceOrEnter) {
        event.preventDefault();
        if (snap.launchQueue.length > 0) {
          this.bridge.nextPlanningStep();
        }
      }
      return;
    }

    // Steps 2 & 3: aim_toy_1 / aim_toy_2 (unobstructed canvas + smooth arrow repeat!)
    if (snap.planningStep === 'aim_toy_1' || snap.planningStep === 'aim_toy_2') {
      const activeToy = this.findCompanion(snap, this.getActiveAimToyId(snap));
      const mode = snap.aimControlMode;
      const arrowStep = event.repeat ? 3 : 5;

      if (key === 'Shift') {
        event.preventDefault();
        this.bridge.cycleTarget(1);
      } else if (key === 'ArrowUp') {
        event.preventDefault();
        if (activeToy && mode !== 'strength') {
          this.bridge.nudgeAim(arrowStep, 0, activeToy.id);
        }
      } else if (key === 'ArrowDown') {
        event.preventDefault();
        if (activeToy && mode !== 'strength') {
          this.bridge.nudgeAim(-arrowStep, 0, activeToy.id);
        }
      } else if (key === 'ArrowRight') {
        event.preventDefault();
        if (activeToy && mode !== 'arc') {
          this.bridge.nudgeAim(0, arrowStep, activeToy.id);
        }
      } else if (key === 'ArrowLeft') {
        event.preventDefault();
        if (activeToy && mode !== 'arc') {
          this.bridge.nudgeAim(0, -arrowStep, activeToy.id);
        }
      } else if (isSpaceOrEnter) {
        event.preventDefault();
        this.bridge.nextPlanningStep();
      } else if (key === 'Backspace') {
        event.preventDefault();
        this.bridge.prevPlanningStep();
      }
      return;
    }

    // Step 4: launch_timing (prevent arrow repeat so selection doesn't spin!)
    if (snap.planningStep === 'launch_timing') {
      if (event.repeat) {
        return;
      }
      if (key === '1') {
        event.preventDefault();
        this.bridge.setDelayMode('none');
      } else if (key === '2') {
        event.preventDefault();
        this.bridge.setDelayMode('auto');
      } else if (key === '3') {
        event.preventDefault();
        this.bridge.setDelayMode('manual');
      } else if (key === 'ArrowRight' || key === 'Shift') {
        event.preventDefault();
        this.bridge.setDelayMode(stepDelayMode(snap.delayMode, 1));
      } else if (key === 'ArrowLeft') {
        event.preventDefault();
        this.bridge.setDelayMode(stepDelayMode(snap.delayMode, -1));
      } else if (isSpaceOrEnter) {
        event.preventDefault();
        if (snap.canLaunch) {
          this.bridge.launch();
        }
      } else if (key === 'Backspace') {
        event.preventDefault();
        this.bridge.prevPlanningStep();
      }
    }
  };

  private isTypingOrSandboxElement(el: HTMLElement | null): boolean {
    if (!el) {
      return false;
    }
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return true;
    }
    if (el.isContentEditable) {
      return true;
    }
    if (
      el.closest('#sandbox-root') !== null ||
      el.closest('#inventory-root') !== null
    ) {
      return true;
    }
    return false;
  }

  public destroy(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    window.removeEventListener('keydown', this.handleKeyDown);
    this.menuBackdrop.remove();
    this.container.innerHTML = '';
    if (this.stageOverlayRoot !== this.container) {
      this.stageOverlayRoot.innerHTML = '';
    }
  }
}
