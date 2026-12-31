import { assetUrl } from '../config/assetUrl.ts';
import type { GameSnapshot, RoomTheme } from '../types/game.ts';
import {
  advanceLevel1InteractiveState,
  clearCompletedTutorials,
  createEmptyCompletedTutorials,
  createInitialLevel1State,
  getTutorialIdForTheme,
  shouldTriggerTutorial,
  type CompletedTutorials,
  type Level1InteractiveState,
  type Level1TutorialStep,
  type StageBeatIndex,
  type TutorialId,
} from './tutorialState.ts';

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/**
 * Cartoon thick-Sharpie pointing finger SVG (reused across key-press and card-tap animations).
 */
function buildFingerGroup(className: string): SVGGElement {
  const g = svgEl('g', { class: className });
  // Cuff / wrist
  g.append(
    svgEl('rect', {
      x: 10,
      y: 2,
      width: 24,
      height: 11,
      rx: 4,
      fill: '#38bdf8',
      stroke: '#0f172a',
      'stroke-width': 2.5,
    }),
  );
  // Hand & pointing index finger pointing down toward the key/card
  g.append(
    svgEl('path', {
      d: 'M12 12 L32 12 L34 22 C35 25 32 28 29 28 L25 28 L25 42 C25 45.5 19 45.5 19 42 L19 27 L14 27 C11 27 10 24 11 21 Z',
      fill: '#fde68a',
      stroke: '#0f172a',
      'stroke-width': 2.6,
      'stroke-linejoin': 'round',
    }),
  );
  // Fingernail detail
  g.append(
    svgEl('rect', {
      x: 20.5,
      y: 38,
      width: 3,
      height: 4,
      rx: 1.5,
      fill: '#ffffff',
    }),
  );
  return g;
}

/** Animated finger physically pushing down a wide SPACE bar */
function createSpacebarPressSvg(): SVGSVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 180 86',
    width: 180,
    height: 86,
    class: 'tut-svg tut-svg--space',
    'aria-hidden': 'true',
  });

  // Base shadow under spacebar
  svg.append(
    svgEl('rect', {
      x: 16,
      y: 52,
      width: 148,
      height: 28,
      rx: 10,
      fill: '#0f172a',
    }),
  );

  // Moving spacebar keycap
  const keyGroup = svgEl('g', { class: 'tut-anim-key-press' });
  keyGroup.append(
    svgEl('rect', {
      x: 16,
      y: 44,
      width: 148,
      height: 30,
      rx: 10,
      fill: '#fef08a',
      stroke: '#0f172a',
      'stroke-width': 3.2,
    }),
  );
  const label = svgEl('text', {
    x: 90,
    y: 64,
    'text-anchor': 'middle',
    fill: '#0f172a',
    'font-family': 'system-ui, -apple-system, sans-serif',
    'font-size': 15,
    'font-weight': 900,
    'letter-spacing': '0.12em',
  });
  label.textContent = 'SPACE';
  keyGroup.append(label);
  svg.append(keyGroup);

  // Impact sparkles on key press
  const burst = svgEl('g', { class: 'tut-anim-press-spark' });
  burst.append(
    svgEl('line', { x1: 64, y1: 42, x2: 56, y2: 34, stroke: '#f59e0b', 'stroke-width': 3, 'stroke-linecap': 'round' }),
    svgEl('line', { x1: 116, y1: 42, x2: 124, y2: 34, stroke: '#f59e0b', 'stroke-width': 3, 'stroke-linecap': 'round' }),
    svgEl('line', { x1: 90, y1: 38, x2: 90, y2: 30, stroke: '#f59e0b', 'stroke-width': 3, 'stroke-linecap': 'round' }),
  );
  svg.append(burst);

  // Cartoon finger pushing down onto center of SPACE key
  const fingerWrap = svgEl('g', { transform: 'translate(68, 2)' });
  fingerWrap.append(buildFingerGroup('tut-anim-finger-press'));
  svg.append(fingerWrap);

  return svg;
}

/** Animated Up/Down arrow keys + curving arc diagram */
function createUpDownArcSvg(): SVGSVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 184 78',
    width: 184,
    height: 78,
    class: 'tut-svg tut-svg--arc',
    'aria-hidden': 'true',
  });

  // Up key
  const upKey = svgEl('g', { class: 'tut-anim-key-a' });
  upKey.append(
    svgEl('rect', {
      x: 12,
      y: 6,
      width: 34,
      height: 30,
      rx: 8,
      fill: '#ffffff',
      stroke: '#0f172a',
      'stroke-width': 3,
    }),
  );
  const upTxt = svgEl('text', {
    x: 29,
    y: 27,
    'text-anchor': 'middle',
    fill: '#0f172a',
    'font-size': 18,
    'font-weight': 900,
  });
  upTxt.textContent = '↑';
  upKey.append(upTxt);

  // Down key
  const downKey = svgEl('g', { class: 'tut-anim-key-b' });
  downKey.append(
    svgEl('rect', {
      x: 12,
      y: 42,
      width: 34,
      height: 30,
      rx: 8,
      fill: '#ffffff',
      stroke: '#0f172a',
      'stroke-width': 3,
    }),
  );
  const downTxt = svgEl('text', {
    x: 29,
    y: 63,
    'text-anchor': 'middle',
    fill: '#0f172a',
    'font-size': 18,
    'font-weight': 900,
  });
  downTxt.textContent = '↓';
  downKey.append(downTxt);
  svg.append(upKey, downKey);

  // High arc vs Low arc preview
  svg.append(
    svgEl('path', {
      d: 'M64 64 Q118 2 170 58',
      fill: 'none',
      stroke: '#2563eb',
      'stroke-width': 4,
      'stroke-dasharray': '6 6',
      'stroke-linecap': 'round',
      class: 'tut-anim-arc-high',
    }),
    svgEl('path', {
      d: 'M64 64 Q118 36 170 58',
      fill: 'none',
      stroke: '#f59e0b',
      'stroke-width': 3.5,
      'stroke-dasharray': '5 5',
      'stroke-linecap': 'round',
      class: 'tut-anim-arc-low',
    }),
    svgEl('circle', {
      cx: 64,
      cy: 64,
      r: 5.5,
      fill: '#22c55e',
      stroke: '#0f172a',
      'stroke-width': 2.2,
    }),
    svgEl('circle', {
      cx: 170,
      cy: 58,
      r: 6,
      fill: '#fef08a',
      stroke: '#dc2626',
      'stroke-width': 2.5,
    }),
  );

  // Vertical double-arrow showing height changing
  svg.append(
    svgEl('path', {
      d: 'M118 18 L118 46 M112 24 L118 18 L124 24 M112 40 L118 46 L124 40',
      fill: 'none',
      stroke: '#0f172a',
      'stroke-width': 2.8,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      class: 'tut-anim-bob-y',
    }),
  );

  return svg;
}

/** Animated Left/Right arrow keys + stretching velocity arrow */
function createLeftRightPowerSvg(): SVGSVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 184 78',
    width: 184,
    height: 78,
    class: 'tut-svg tut-svg--power',
    'aria-hidden': 'true',
  });

  // Left key
  const leftKey = svgEl('g', { class: 'tut-anim-key-a' });
  leftKey.append(
    svgEl('rect', {
      x: 8,
      y: 22,
      width: 34,
      height: 32,
      rx: 8,
      fill: '#ffffff',
      stroke: '#0f172a',
      'stroke-width': 3,
    }),
  );
  const leftTxt = svgEl('text', {
    x: 25,
    y: 44,
    'text-anchor': 'middle',
    fill: '#0f172a',
    'font-size': 18,
    'font-weight': 900,
  });
  leftTxt.textContent = '←';
  leftKey.append(leftTxt);

  // Right key
  const rightKey = svgEl('g', { class: 'tut-anim-key-b' });
  rightKey.append(
    svgEl('rect', {
      x: 48,
      y: 22,
      width: 34,
      height: 32,
      rx: 8,
      fill: '#ffffff',
      stroke: '#0f172a',
      'stroke-width': 3,
    }),
  );
  const rightTxt = svgEl('text', {
    x: 65,
    y: 44,
    'text-anchor': 'middle',
    fill: '#0f172a',
    'font-size': 18,
    'font-weight': 900,
  });
  rightTxt.textContent = '→';
  rightKey.append(rightTxt);
  svg.append(leftKey, rightKey);

  // Power bar track
  svg.append(
    svgEl('rect', {
      x: 96,
      y: 28,
      width: 78,
      height: 18,
      rx: 9,
      fill: '#e2e8f0',
      stroke: '#0f172a',
      'stroke-width': 2.8,
    }),
    svgEl('rect', {
      x: 98,
      y: 30,
      width: 74,
      height: 14,
      rx: 7,
      fill: '#f97316',
      class: 'tut-anim-power-fill',
    }),
  );

  // Horizontal double-arrow below bar
  svg.append(
    svgEl('path', {
      d: 'M106 58 L164 58 M112 53 L106 58 L112 63 M158 53 L164 58 L158 63',
      fill: 'none',
      stroke: '#0f172a',
      'stroke-width': 2.6,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      class: 'tut-anim-bob-x',
    }),
  );

  return svg;
}

/** Animated finger tapping a card / button */
function createTapFingerSvg(badgeText?: string): SVGSVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 88 76',
    width: 88,
    height: 76,
    class: 'tut-svg tut-svg--tap',
    'aria-hidden': 'true',
  });

  // Target button/card under finger
  svg.append(
    svgEl('rect', {
      x: 14,
      y: 44,
      width: 60,
      height: 26,
      rx: 9,
      fill: '#fef08a',
      stroke: '#0f172a',
      'stroke-width': 3,
      class: 'tut-anim-key-press',
    }),
  );

  if (badgeText) {
    const txt = svgEl('text', {
      x: 44,
      y: 62,
      'text-anchor': 'middle',
      fill: '#0f172a',
      'font-family': 'system-ui, -apple-system, sans-serif',
      'font-size': 14,
      'font-weight': 900,
    });
    txt.textContent = badgeText;
    svg.append(txt);
  }

  // Tap ripple ring
  svg.append(
    svgEl('circle', {
      cx: 44,
      cy: 45,
      r: 12,
      fill: 'none',
      stroke: '#f59e0b',
      'stroke-width': 3,
      class: 'tut-anim-press-spark',
    }),
  );

  const fingerWrap = svgEl('g', { transform: 'translate(22, 0)' });
  fingerWrap.append(buildFingerGroup('tut-anim-finger-press'));
  svg.append(fingerWrap);

  return svg;
}

/** Touch-mode SVG: animated finger dragging UP & DOWN beside curving arc */
function createDragUpDownArcSvg(): SVGSVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 184 78',
    width: 184,
    height: 78,
    class: 'tut-svg tut-svg--drag-arc',
    'aria-hidden': 'true',
  });

  // Vertical swipe track on left
  svg.append(
    svgEl('path', {
      d: 'M30 12 L30 66 M23 19 L30 12 L37 19 M23 59 L30 66 L37 59',
      fill: 'none',
      stroke: '#2563eb',
      'stroke-width': 3.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );

  // Gliding finger on vertical track
  const fingerWrap = svgEl('g', { transform: 'translate(8, 12) scale(0.85)' });
  fingerWrap.append(buildFingerGroup('tut-anim-drag-y'));
  svg.append(fingerWrap);

  // High arc vs Low arc preview
  svg.append(
    svgEl('path', {
      d: 'M64 64 Q118 2 170 58',
      fill: 'none',
      stroke: '#2563eb',
      'stroke-width': 4,
      'stroke-dasharray': '6 6',
      'stroke-linecap': 'round',
      class: 'tut-anim-arc-high',
    }),
    svgEl('path', {
      d: 'M64 64 Q118 36 170 58',
      fill: 'none',
      stroke: '#f59e0b',
      'stroke-width': 3.5,
      'stroke-dasharray': '5 5',
      'stroke-linecap': 'round',
      class: 'tut-anim-arc-low',
    }),
    svgEl('circle', {
      cx: 64,
      cy: 64,
      r: 5.5,
      fill: '#22c55e',
      stroke: '#0f172a',
      'stroke-width': 2.2,
    }),
    svgEl('circle', {
      cx: 170,
      cy: 58,
      r: 6,
      fill: '#fef08a',
      stroke: '#dc2626',
      'stroke-width': 2.5,
    }),
  );

  return svg;
}

/** Touch-mode SVG: animated finger dragging LEFT & RIGHT beside stretching power bar */
function createDragLeftRightPowerSvg(): SVGSVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 184 78',
    width: 184,
    height: 78,
    class: 'tut-svg tut-svg--drag-power',
    'aria-hidden': 'true',
  });

  // Horizontal swipe track on left
  svg.append(
    svgEl('path', {
      d: 'M12 52 L78 52 M19 45 L12 52 L19 59 M71 45 L78 52 L71 59',
      fill: 'none',
      stroke: '#f97316',
      'stroke-width': 3.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );

  // Gliding finger on horizontal track
  const fingerWrap = svgEl('g', { transform: 'translate(26, 8) scale(0.85)' });
  fingerWrap.append(buildFingerGroup('tut-anim-drag-x'));
  svg.append(fingerWrap);

  // Power bar track
  svg.append(
    svgEl('rect', {
      x: 96,
      y: 28,
      width: 78,
      height: 18,
      rx: 9,
      fill: '#e2e8f0',
      stroke: '#0f172a',
      'stroke-width': 2.8,
    }),
    svgEl('rect', {
      x: 98,
      y: 30,
      width: 74,
      height: 14,
      rx: 7,
      fill: '#f97316',
      class: 'tut-anim-power-fill',
    }),
  );

  return svg;
}

function detectInitialTouchDevice(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const touchPoints =
    typeof navigator !== 'undefined' && typeof navigator.maxTouchPoints === 'number'
      ? navigator.maxTouchPoints > 0
      : false;
  return coarse || touchPoints;
}

type CalloutAnchorPlacement =
  | 'above-target'
  | 'below-target'
  | 'right-of-target'
  | 'top-center';

/**
 * Hands-on, visual-first spotlight tutorial controller:
 * - Level 1 (Bedroom): Walks the player step-by-step through Select Toys, Press SPACE,
 *   Aim Arc (↑/↓), Aim Power (←/→), Lock In (SPACE), Launch Timing, and Backpack (🎒 / B),
 *   verifying each real action on screen with pulsing spotlight frames and animated cartoon
 *   finger-on-key SVGs.
 * - Stage 2 (Kitchen): Spotlights Liv Liv's real card (`3`) and explains her 2-turn Diaper Bomb & cooldown.
 * - Stage 3 (Family Room): Spotlights Liv Liv's real card (`3`) and explains her 5-turn BLOWOUT! special.
 * - Exitable at ANY moment via top-left `✕ Exit Tutorial` button or `Esc`.
 */
export class TutorialOverlay {
  private readonly host: HTMLElement;

  // Always-visible top-left Exit pill whenever a tutorial is active
  private readonly exitPill: HTMLButtonElement;

  // Pulsing thick yellow highlight box synced to the active target DOM element
  private readonly spotlightFrame: HTMLDivElement;

  // Floating visual callout (accessible non-modal region over the stage)
  private readonly calloutDialog: HTMLElement;
  private readonly calloutCard: HTMLDivElement;
  private readonly calloutVisual: HTMLDivElement;
  private readonly calloutTitle: HTMLHeadingElement;
  private readonly calloutSub: HTMLParagraphElement;
  private readonly calloutActions: HTMLDivElement;
  private readonly calloutPointer: HTMLDivElement;

  // Short celebratory reward toast ("✓ Great arc!", "✓ Nice power!", etc.)
  private readonly celebrateToast: HTMLDivElement;
  private celebrateTimerId: number | null = null;

  private completed: CompletedTutorials;
  private activeTutorial: TutorialId | null = null;
  private level1State: Level1InteractiveState | null = null;
  private stageBeat: StageBeatIndex = 0;

  private isCalloutShown = false;
  private renderedKey: string | null = null;
  private touchMode: boolean;
  private latestSnapshot: GameSnapshot | null = null;
  private lastInventoryConsumables = 0;

  private spotlightSelector: string | null = null;
  private anchorSelector: string | null = null;
  private calloutPlacement: CalloutAnchorPlacement = 'top-center';
  private rafId: number | null = null;

  private readonly supportsPopover: boolean;

  public constructor(host: HTMLElement) {
    this.host = host;
    // Track completion per play session so retries never repeat a tutorial,
    // while a fresh page load always shows tutorials on first visit to each stage.
    this.completed = createEmptyCompletedTutorials();
    this.touchMode = detectInitialTouchDevice();
    this.supportsPopover = false;

    // 1. Pulsing focus box around the exact highlighted element
    this.spotlightFrame = createEl('div', 'tut-spotlight-frame');
    this.spotlightFrame.setAttribute('aria-hidden', 'true');
    this.spotlightFrame.hidden = true;

    // 2. Always-available Exit Tutorial button (top-left, clear of Level & Sandbox)
    this.exitPill = createEl('button', 'tut-global-exit', '✕ Exit Tutorial');
    this.exitPill.type = 'button';
    this.exitPill.setAttribute('aria-label', 'Exit tutorial');
    this.exitPill.hidden = true;
    this.exitPill.addEventListener('click', (e) => {
      e.stopPropagation();
      this.exitPill.blur();
      this.dismissActiveTutorial();
    });

    // 3. Visual callout (non-modal accessible region)
    this.calloutDialog = createEl('section', 'tut-callout');
    this.calloutDialog.setAttribute('aria-labelledby', 'tut-callout-title');
    this.calloutDialog.hidden = true;

    this.calloutCard = createEl('div', 'tut-callout-card');
    this.calloutVisual = createEl('div', 'tut-callout-visual');
    this.calloutVisual.setAttribute('aria-hidden', 'true');

    const copyCol = createEl('div', 'tut-callout-copy');
    this.calloutTitle = createEl('h2', 'tut-callout-title', '');
    this.calloutTitle.id = 'tut-callout-title';
    this.calloutSub = createEl('p', 'tut-callout-sub', '');
    this.calloutActions = createEl('div', 'tut-callout-actions');
    copyCol.append(this.calloutTitle, this.calloutSub, this.calloutActions);

    this.calloutCard.append(this.calloutVisual, copyCol);
    this.calloutPointer = createEl('div', 'tut-callout-pointer');
    this.calloutPointer.setAttribute('aria-hidden', 'true');

    this.calloutDialog.append(this.calloutCard, this.calloutPointer);

    // 4. Celebratory feedback toast
    this.celebrateToast = createEl('div', 'tut-celebrate-toast', '');
    this.celebrateToast.setAttribute('role', 'status');
    this.celebrateToast.setAttribute('aria-live', 'polite');
    this.celebrateToast.hidden = true;

    this.host.append(
      this.spotlightFrame,
      this.calloutDialog,
      this.exitPill,
      this.celebrateToast,
    );

    window.addEventListener('keydown', this.handleKeyDown, true);
    window.addEventListener('click', this.handleWindowClick, true);
    window.addEventListener('pointerdown', this.handlePointerDetect, true);
    window.addEventListener('resize', this.handleViewportChange);
  }

  public isActive(): boolean {
    return this.activeTutorial !== null;
  }

  public getActiveTutorial(): TutorialId | null {
    return this.activeTutorial;
  }

  public getCurrentLevel1Step(): Level1TutorialStep | null {
    return this.level1State?.step ?? null;
  }

  public syncSnapshot(snapshot: GameSnapshot, blockedByOverlay: boolean): void {
    const prevConsumables = this.lastInventoryConsumables;
    const consumableUsed =
      this.latestSnapshot !== null &&
      snapshot.inventory.totalConsumables < prevConsumables;
    this.lastInventoryConsumables = snapshot.inventory.totalConsumables;
    this.latestSnapshot = snapshot;

    if (blockedByOverlay) {
      this.hideVisualsOnly();
      return;
    }

    // 1. Trigger stage tutorial automatically once per stage
    const toTrigger = shouldTriggerTutorial({
      theme: snapshot.roomTheme,
      phase: snapshot.phase,
      turnNumber: snapshot.turnNumber,
      completed: this.completed,
      blockedByOverlay,
      activeTutorial: this.activeTutorial,
    });

    if (toTrigger) {
      this.startTutorial(toTrigger, snapshot);
      return;
    }

    // 2. Live Level 1 step advancement
    if (this.activeTutorial === 'level1_basics' && this.level1State) {
      const next = advanceLevel1InteractiveState(
        this.level1State,
        {
          roomTheme: snapshot.roomTheme,
          phase: snapshot.phase,
          planningStep: snapshot.planningStep,
          turnNumber: snapshot.turnNumber,
          launchQueue: snapshot.launchQueue,
          activeAimCompanion: snapshot.activeAimCompanion,
          companions: snapshot.companions.map((c) => ({
            id: c.id,
            arcValue: c.arcValue,
            powerValue: c.powerValue,
          })),
          totalConsumables: snapshot.inventory.totalConsumables,
        },
        this.isBackpackDrawerOpen(),
        consumableUsed,
      );

      this.level1State = next;

      if (next.celebrateText) {
        this.showCelebrateToast(next.celebrateText);
      }

      if (next.completed) {
        this.dismissActiveTutorial(true);
        return;
      }

      if (next.visible) {
        this.renderLevel1Step(next.step, snapshot);
        this.showCallout();
      } else {
        this.hideVisualsOnly();
      }
      return;
    }

    // 3. Stage 2 & Stage 3 Liv Liv tutorials: close cleanly if player leaves that room or starts fighting
    if (
      this.activeTutorial === 'stage2_livliv' ||
      this.activeTutorial === 'stage3_blowout'
    ) {
      const expectedTheme =
        this.activeTutorial === 'stage2_livliv' ? 'kitchen' : 'family_room';
      if (
        snapshot.roomTheme !== expectedTheme ||
        snapshot.phase === 'victory' ||
        snapshot.phase === 'defeat'
      ) {
        this.dismissActiveTutorial(true);
        return;
      }
      this.renderStageLivLivBeat(this.activeTutorial, this.stageBeat);
      this.showCallout();
    }
  }

  public replayForTheme(theme: RoomTheme, snapshot: GameSnapshot): boolean {
    const id = getTutorialIdForTheme(theme);
    if (!id) {
      return false;
    }
    this.dismissActiveTutorial(false);
    this.latestSnapshot = snapshot;
    this.startTutorial(id, snapshot);
    return true;
  }

  public resetAll(): void {
    this.dismissActiveTutorial(false);
    this.completed = createEmptyCompletedTutorials();
    clearCompletedTutorials();
  }

  public dismissActiveTutorial(persist = true): void {
    const id = this.activeTutorial;
    this.hideVisualsOnly();
    this.activeTutorial = null;
    this.level1State = null;
    this.renderedKey = null;
    if (persist && id) {
      this.markCompleted(id);
    }
  }

  private startTutorial(id: TutorialId, snapshot: GameSnapshot): void {
    this.activeTutorial = id;
    if (id === 'level1_basics') {
      this.level1State = createInitialLevel1State(snapshot);
      // Seed baseline arc/power if replayed while already aiming
      const active = snapshot.companions.find(
        (c) => c.id === (snapshot.activeAimCompanion ?? snapshot.launchQueue[0]),
      );
      if (this.level1State.step === 'aim_arc' && active) {
        this.level1State.baselineArc = active.arcValue;
        this.level1State.baselineCompanionId = active.id;
      }
      this.renderLevel1Step(this.level1State.step, snapshot);
      this.showCallout();
      return;
    }

    this.stageBeat = 0;
    this.renderStageLivLivBeat(id, 0);
    this.showCallout();
  }

  private renderLevel1Step(step: Level1TutorialStep, snapshot: GameSnapshot): void {
    const twoToys = snapshot.launchQueue.length >= 2;
    const modeTag = this.touchMode ? 'touch' : 'kbd';
    const renderKey = `l1:${modeTag}:${step}:${snapshot.planningStep}:${twoToys ? '2' : '1'}`;
    if (this.renderedKey === renderKey) {
      return;
    }
    this.renderedKey = renderKey;

    this.calloutVisual.innerHTML = '';
    this.calloutActions.innerHTML = '';
    this.calloutCard.classList.remove('is-teal', 'is-orange');

    if (step === 'select_toys') {
      this.spotlightSelector = '.stage-pick-cards';
      this.anchorSelector = '.stage-pick-center';
      this.calloutPlacement = 'above-target';
      this.calloutVisual.append(
        createTapFingerSvg(this.touchMode ? 'TAP' : '1 / 2'),
      );
      this.calloutTitle.textContent = 'Pick Your Toys!';
      this.calloutSub.textContent = this.touchMode
        ? 'Tap Stinky or Pinky to choose!'
        : 'Tap Stinky or Pinky (or press 1 / 2)';
    } else if (step === 'press_space_to_aim') {
      if (this.touchMode) {
        this.spotlightSelector = '.stage-pick-aim-btn';
        this.anchorSelector = '.stage-pick-center';
        this.calloutPlacement = 'below-target';
        this.calloutVisual.append(createTapFingerSvg('Aim!'));
        this.calloutTitle.textContent = 'Tap Aim! to Start!';
        this.calloutSub.textContent = 'Or tap a 2nd toy first, then tap Aim!';
      } else {
        this.spotlightSelector = null;
        this.anchorSelector = '.stage-pick-center';
        this.calloutPlacement = 'below-target';
        this.calloutVisual.append(createSpacebarPressSvg());
        this.calloutTitle.textContent = 'Press SPACE to Aim!';
        this.calloutSub.textContent = 'Or tap Aim! (add a 2nd toy first if you want)';
      }
    } else if (step === 'aim_arc') {
      this.spotlightSelector = null;
      this.anchorSelector = null;
      this.calloutPlacement = 'top-center';
      if (this.touchMode) {
        this.calloutVisual.append(createDragUpDownArcSvg());
        this.calloutTitle.textContent = 'Drag Up or Down for Arc!';
        this.calloutSub.textContent = 'Slide your finger up or down to curve the dotted line';
      } else {
        this.calloutVisual.append(createUpDownArcSvg());
        this.calloutTitle.textContent = 'Press ↑ or ↓ for Arc!';
        this.calloutSub.textContent = 'Watch the dotted line curve higher or lower (or drag up/down)';
      }
    } else if (step === 'aim_power') {
      this.spotlightSelector = null;
      this.anchorSelector = null;
      this.calloutPlacement = 'top-center';
      if (this.touchMode) {
        this.calloutVisual.append(createDragLeftRightPowerSvg());
        this.calloutTitle.textContent = 'Drag Left or Right for Power!';
        this.calloutSub.textContent = 'Slide your finger left or right to reach farther or closer';
      } else {
        this.calloutVisual.append(createLeftRightPowerSvg());
        this.calloutTitle.textContent = 'Press ← or → for Power!';
        this.calloutSub.textContent = 'Watch the throw reach farther or closer (or drag left/right)';
      }
    } else if (step === 'aim_lock_in') {
      if (this.touchMode) {
        this.spotlightSelector = '.stage-aim-next-btn';
        this.anchorSelector = '.stage-aim-actions';
        this.calloutPlacement = 'above-target';
        this.calloutVisual.append(
          createTapFingerSvg(twoToys ? 'NEXT' : 'GO!'),
        );
        if (twoToys && snapshot.planningStep === 'aim_toy_1') {
          this.calloutTitle.textContent = 'Tap Next Toy!';
          this.calloutSub.textContent = 'Tip: Tap any enemy or prop anytime to aim at it';
        } else if (twoToys) {
          this.calloutTitle.textContent = 'Tap Pick Launch!';
          this.calloutSub.textContent = 'Next, pick how fast to launch both toys!';
        } else {
          this.calloutTitle.textContent = 'Tap Launch!';
          this.calloutSub.textContent = 'Send your toy flying!';
        }
      } else {
        this.spotlightSelector = null;
        this.anchorSelector = null;
        this.calloutPlacement = 'top-center';
        this.calloutVisual.append(createSpacebarPressSvg());
        if (twoToys && snapshot.planningStep === 'aim_toy_1') {
          this.calloutTitle.textContent = 'Press SPACE for Toy 2!';
          this.calloutSub.textContent = 'Tip: Press SHIFT or tap any target to switch';
        } else if (twoToys) {
          this.calloutTitle.textContent = 'Press SPACE to Lock In!';
          this.calloutSub.textContent = 'Next, pick how fast to launch both toys!';
        } else {
          this.calloutTitle.textContent = 'Press SPACE to Launch!';
          this.calloutSub.textContent = 'Send your toy flying!';
        }
      }
    } else if (step === 'pick_launch_timing') {
      this.spotlightSelector = '.stage-timing-center';
      this.anchorSelector = '.stage-timing-center';
      this.calloutPlacement = 'above-target';
      this.calloutVisual.append(createTapFingerSvg('LAUNCH'));
      this.calloutTitle.textContent = 'Pick Launch Speed!';
      this.calloutSub.textContent = this.touchMode
        ? 'Tap None, Auto, or Manual to throw!'
        : 'Tap None, Auto, or Manual (or press SPACE)';
    } else if (step === 'open_backpack') {
      this.spotlightSelector = '.inventory-toggle-btn';
      this.anchorSelector = '.inventory-toggle-btn';
      this.calloutPlacement = 'above-target';
      this.calloutVisual.append(
        createTapFingerSvg(this.touchMode ? '🎒' : '🎒 B'),
      );
      this.calloutTitle.textContent = 'Open Your Backpack!';
      this.calloutSub.textContent = this.touchMode
        ? 'Tap 🎒 below for power-ups!'
        : 'Tap 🎒 below (or press B) for power-ups!';
    } else {
      // use_backpack
      this.spotlightSelector = '#inventory-drawer .inventory-items-list';
      this.anchorSelector = '#inventory-drawer';
      this.calloutPlacement = 'right-of-target';
      this.calloutVisual.append(createTapFingerSvg('Use!'));
      this.calloutTitle.textContent = 'Tap a Power-Up!';
      this.calloutSub.textContent = 'Use a buff before launching!';

      const doneBtn = createEl('button', 'tut-action-btn is-primary', 'Done ✓');
      doneBtn.type = 'button';
      doneBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        doneBtn.blur();
        this.showCelebrateToast("🎉 Awesome! You're ready to play!");
        this.dismissActiveTutorial(true);
      });
      this.calloutActions.append(doneBtn);
    }

    this.syncAnchorGeometry();
  }

  private renderStageLivLivBeat(
    id: 'stage2_livliv' | 'stage3_blowout',
    beat: StageBeatIndex,
  ): void {
    const renderKey = `${id}:${beat}`;
    if (this.renderedKey === renderKey) {
      return;
    }
    this.renderedKey = renderKey;

    this.calloutVisual.innerHTML = '';
    this.calloutActions.innerHTML = '';
    this.calloutCard.classList.remove('is-teal', 'is-orange');
    this.calloutCard.classList.add(id === 'stage2_livliv' ? 'is-teal' : 'is-orange');

    // Spotlight Liv Liv's real card on the Select Toys screen, anchored cleanly below the picker!
    this.spotlightSelector = '.pick-square-card--livliv';
    this.anchorSelector = '.stage-pick-center';
    this.calloutPlacement = 'below-target';

    if (id === 'stage2_livliv') {
      if (beat === 0) {
        this.calloutVisual.append(
          this.buildSpriteBadgeVisual(
            assetUrl('assets/sprites/livliv_idle_thumb.png'),
            '🍼 0/2 → 2/2',
            'green',
          ),
        );
        this.calloutTitle.textContent = 'Meet Liv Liv! (2-Turn Charge)';
        this.calloutSub.textContent =
          'Her diaper fills up over 2 turns. Watch her green meter!';
        const nextBtn = createEl('button', 'tut-action-btn is-primary', 'Next →');
        nextBtn.type = 'button';
        nextBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          nextBtn.blur();
          this.stageBeat = 1;
          this.renderStageLivLivBeat('stage2_livliv', 1);
        });
        this.calloutActions.append(nextBtn);
      } else {
        this.calloutVisual.append(
          this.buildDoubleSpriteVisual(
            assetUrl('assets/sprites/livliv_diaper_pull.png'),
            assetUrl('assets/sprites/diaper_projectile.png'),
            '💨 Pick 3 · Big Boom!',
            'green',
          ),
        );
        this.calloutTitle.textContent = 'Stink Waves = Ready!';
        this.calloutSub.textContent =
          'Pick 3 for a super-fast exploding diaper! Cooldown resets to 0/2.';
        const gotItBtn = createEl('button', 'tut-action-btn is-primary', 'Got It! ✓');
        gotItBtn.type = 'button';
        gotItBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          gotItBtn.blur();
          this.dismissActiveTutorial(true);
        });
        this.calloutActions.append(gotItBtn);
      }
    } else {
      // Stage 3: Liv Liv's BLOWOUT!
      if (beat === 0) {
        this.calloutVisual.append(
          this.buildSpriteBadgeVisual(
            assetUrl('assets/sprites/livliv_blowout.png'),
            '💥 5 Turns · ━━▶ 2.5×',
            'orange',
          ),
        );
        this.calloutTitle.textContent = "NEW! Liv Liv's BLOWOUT!";
        this.calloutSub.textContent =
          'Charges over 5 turns for a straight-line 2.5× mega-blast!';
        const nextBtn = createEl('button', 'tut-action-btn is-primary', 'Next →');
        nextBtn.type = 'button';
        nextBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          nextBtn.blur();
          this.stageBeat = 1;
          this.renderStageLivLivBeat('stage3_blowout', 1);
        });
        this.calloutActions.append(nextBtn);
      } else {
        this.calloutVisual.append(
          this.buildDoubleSpriteVisual(
            assetUrl('assets/sprites/livliv_blowout.png'),
            assetUrl('assets/sprites/diaper_projectile.png'),
            '⚡ Auto-Fires 1st!',
            'orange',
          ),
        );
        this.calloutTitle.textContent = 'Pick 3 When Flashing!';
        this.calloutSub.textContent =
          'Blowout fires first & resets both meters. 🙈 Watch out if blind!';
        const gotItBtn = createEl('button', 'tut-action-btn is-primary', 'Got It! ✓');
        gotItBtn.type = 'button';
        gotItBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          gotItBtn.blur();
          this.dismissActiveTutorial(true);
        });
        this.calloutActions.append(gotItBtn);
      }
    }

    this.syncAnchorGeometry();
  }

  private buildSpriteBadgeVisual(
    spriteSrc: string,
    badgeLabel: string,
    tone: 'green' | 'orange',
  ): HTMLElement {
    const wrap = createEl('div', 'tut-sprite-vis');
    const img = createEl('img', 'tut-sprite-img');
    img.src = spriteSrc;
    img.alt = '';
    const pill = createEl('span', `tut-sprite-pill is-${tone}`, badgeLabel);
    wrap.append(img, pill);
    return wrap;
  }

  private buildDoubleSpriteVisual(
    spriteA: string,
    spriteB: string,
    badgeLabel: string,
    tone: 'green' | 'orange',
  ): HTMLElement {
    const wrap = createEl('div', 'tut-sprite-vis');
    const row = createEl('div', 'tut-sprite-pair');
    const imgA = createEl('img', 'tut-sprite-img');
    imgA.src = spriteA;
    imgA.alt = '';
    const arrow = createEl('span', 'tut-sprite-arrow', '➜');
    const imgB = createEl('img', 'tut-sprite-img is-proj');
    imgB.src = spriteB;
    imgB.alt = '';
    row.append(imgA, arrow, imgB);
    const pill = createEl('span', `tut-sprite-pill is-${tone}`, badgeLabel);
    wrap.append(row, pill);
    return wrap;
  }

  private showCallout(): void {
    this.exitPill.hidden = false;
    if (!this.isCalloutShown) {
      this.isCalloutShown = true;
      if (this.supportsPopover) {
        if (!this.calloutDialog.matches(':popover-open')) {
          try {
            this.calloutDialog.showPopover();
          } catch {
            this.calloutDialog.hidden = false;
            this.calloutDialog.setAttribute('open', '');
          }
        }
      } else {
        this.calloutDialog.hidden = false;
        this.calloutDialog.setAttribute('open', '');
      }
    }
    this.startGeometryLoop();
    this.syncAnchorGeometry();
  }

  private hideVisualsOnly(): void {
    this.stopGeometryLoop();
    this.renderedKey = null;
    this.spotlightFrame.hidden = true;
    this.exitPill.hidden = true;
    if (this.isCalloutShown) {
      this.isCalloutShown = false;
      if (this.supportsPopover) {
        if (this.calloutDialog.matches(':popover-open')) {
          try {
            this.calloutDialog.hidePopover();
          } catch {
            this.calloutDialog.hidden = true;
            this.calloutDialog.removeAttribute('open');
          }
        }
      } else {
        this.calloutDialog.hidden = true;
        this.calloutDialog.removeAttribute('open');
      }
    }
  }

  private startGeometryLoop(): void {
    if (this.rafId !== null) {
      return;
    }
    const tick = (): void => {
      if (!this.isCalloutShown) {
        this.rafId = null;
        return;
      }
      this.syncAnchorGeometry();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private stopGeometryLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private syncAnchorGeometry(): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;

    let spotlightRect: DOMRect | null = null;
    if (this.spotlightSelector) {
      const el = document.querySelector(this.spotlightSelector);
      if (el instanceof HTMLElement) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 4 && rect.height > 4) {
          spotlightRect = rect;
        }
      }
    }

    let anchorRect: DOMRect | null = null;
    if (this.anchorSelector) {
      const el = document.querySelector(this.anchorSelector);
      if (el instanceof HTMLElement) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 4 && rect.height > 4) {
          anchorRect = rect;
        }
      }
    }

    // Update pulsing spotlight box around the exact highlighted element
    if (spotlightRect) {
      const pad = 8;
      this.spotlightFrame.hidden = false;
      this.spotlightFrame.style.left = `${Math.max(2, spotlightRect.left - pad)}px`;
      this.spotlightFrame.style.top = `${Math.max(2, spotlightRect.top - pad)}px`;
      this.spotlightFrame.style.width = `${Math.min(vw - 4, spotlightRect.width + pad * 2)}px`;
      this.spotlightFrame.style.height = `${Math.min(vh - 4, spotlightRect.height + pad * 2)}px`;
    } else {
      this.spotlightFrame.hidden = true;
    }

    // Position the visual callout cleanly relative to anchorRect (or top-center)
    const calloutRect = this.calloutDialog.getBoundingClientRect();
    const cw = Math.max(240, calloutRect.width || 420);
    const ch = Math.max(96, calloutRect.height || 120);

    this.calloutPointer.className = 'tut-callout-pointer';

    if (!anchorRect || this.calloutPlacement === 'top-center') {
      const left = Math.round(Math.max(margin, (vw - cw) / 2));
      const top = 56;
      this.calloutDialog.style.left = `${left}px`;
      this.calloutDialog.style.top = `${top}px`;
      this.calloutPointer.hidden = true;
      return;
    }

    this.calloutPointer.hidden = false;
    const gap = 16;
    const pointerTarget = spotlightRect ?? anchorRect;
    let left = pointerTarget.left + pointerTarget.width / 2 - cw / 2;
    let top = 56;
    let pointerDir: 'down' | 'up' | 'left' = 'down';

    if (this.calloutPlacement === 'above-target') {
      top = anchorRect.top - ch - gap;
      pointerDir = 'down';
      if (top < 54) {
        const belowTop = anchorRect.bottom + gap;
        if (belowTop + ch <= vh - margin) {
          top = belowTop;
          pointerDir = 'up';
        } else {
          top = 54;
        }
      }
    } else if (this.calloutPlacement === 'below-target') {
      top = anchorRect.bottom + gap;
      pointerDir = 'up';
      if (top + ch > vh - margin) {
        const aboveTop = anchorRect.top - ch - gap;
        if (aboveTop >= 54) {
          top = aboveTop;
          pointerDir = 'down';
        } else {
          top = Math.max(54, vh - ch - margin);
        }
      }
    } else if (this.calloutPlacement === 'right-of-target') {
      left = anchorRect.right + gap;
      top = pointerTarget.top + pointerTarget.height / 2 - ch / 2;
      pointerDir = 'left';
      if (left + cw > vw - margin) {
        left = Math.max(margin, (vw - cw) / 2);
        top = Math.max(54, anchorRect.top - ch - gap);
        pointerDir = 'down';
      }
    }

    left = Math.round(Math.max(margin, Math.min(vw - cw - margin, left)));
    top = Math.round(Math.max(54, Math.min(vh - ch - margin, top)));

    this.calloutDialog.style.left = `${left}px`;
    this.calloutDialog.style.top = `${top}px`;

    // Aim pointer arrow precisely at spotlightTarget's center
    this.calloutPointer.classList.add(`is-${pointerDir}`);
    if (pointerDir === 'down' || pointerDir === 'up') {
      const targetCenterX = pointerTarget.left + pointerTarget.width / 2;
      const relX = Math.max(28, Math.min(cw - 28, targetCenterX - left));
      this.calloutPointer.style.left = `${Math.round(relX)}px`;
      this.calloutPointer.style.top = '';
    } else {
      const targetCenterY = pointerTarget.top + pointerTarget.height / 2;
      const relY = Math.max(28, Math.min(ch - 28, targetCenterY - top));
      this.calloutPointer.style.top = `${Math.round(relY)}px`;
      this.calloutPointer.style.left = '';
    }
  }

  private showCelebrateToast(text: string): void {
    if (this.celebrateTimerId !== null) {
      window.clearTimeout(this.celebrateTimerId);
      this.celebrateTimerId = null;
    }
    this.celebrateToast.textContent = text;
    this.celebrateToast.hidden = false;
    this.celebrateTimerId = window.setTimeout(() => {
      this.celebrateToast.hidden = true;
      this.celebrateTimerId = null;
    }, 1500);
  }

  private isBackpackDrawerOpen(): boolean {
    const drawer = document.getElementById('inventory-drawer');
    return Boolean(drawer && !drawer.hidden);
  }

  private markCompleted(id: TutorialId): void {
    if (this.completed[id]) {
      return;
    }
    this.completed = {
      ...this.completed,
      [id]: true,
    };
  }

  private refreshBackpackStepIfNeeded(): void {
    if (
      this.activeTutorial !== 'level1_basics' ||
      !this.level1State ||
      !this.latestSnapshot
    ) {
      return;
    }
    if (
      this.level1State.step === 'open_backpack' ||
      this.level1State.step === 'use_backpack'
    ) {
      this.syncSnapshot(this.latestSnapshot, false);
    }
  }

  private readonly handleViewportChange = (): void => {
    if (this.isCalloutShown) {
      this.syncAnchorGeometry();
    }
  };

  private readonly handlePointerDetect = (event: PointerEvent): void => {
    const isTouch = event.pointerType === 'touch';
    if (isTouch && !this.touchMode) {
      this.touchMode = true;
      if (
        this.activeTutorial === 'level1_basics' &&
        this.level1State &&
        this.latestSnapshot &&
        this.isCalloutShown
      ) {
        this.renderLevel1Step(this.level1State.step, this.latestSnapshot);
      }
    }
  };

  private readonly handleWindowClick = (): void => {
    queueMicrotask(() => this.refreshBackpackStepIfNeeded());
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (!this.activeTutorial || !this.isCalloutShown) {
      return;
    }

    // ESC exits the active tutorial immediately (unless Backpack drawer is closing first)
    if (event.key === 'Escape' && !this.isBackpackDrawerOpen()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) {
        this.dismissActiveTutorial(true);
      }
      return;
    }

    // When Backpack shortcut B/I/Escape toggles drawer during backpack tutorial step
    if (
      this.activeTutorial === 'level1_basics' &&
      (event.key === 'b' ||
        event.key === 'B' ||
        event.key === 'i' ||
        event.key === 'I' ||
        event.key === 'Escape')
    ) {
      queueMicrotask(() => this.refreshBackpackStepIfNeeded());
    }
  };

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown, true);
    window.removeEventListener('click', this.handleWindowClick, true);
    window.removeEventListener('pointerdown', this.handlePointerDetect, true);
    window.removeEventListener('resize', this.handleViewportChange);
    if (this.celebrateTimerId !== null) {
      window.clearTimeout(this.celebrateTimerId);
      this.celebrateTimerId = null;
    }
    this.hideVisualsOnly();
    this.spotlightFrame.remove();
    this.calloutDialog.remove();
    this.exitPill.remove();
    this.celebrateToast.remove();
  }
}
