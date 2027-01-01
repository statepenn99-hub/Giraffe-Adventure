import { assetUrl } from '../config/assetUrl.ts';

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

export interface SplashShowOptions {
  hasSavedProgress: boolean;
  savedLevelNumber?: number;
  onContinue: () => void;
  onNewGame: () => void;
}

/**
 * Full-screen opening splash screen showcasing Option 1A's comic-book cover
 * ("GIRAFFE'S BIG ADVENTURE") with kid-friendly "Continue" and "New Game" buttons.
 */
export class SplashOverlay {
  private readonly host: HTMLElement;
  private readonly root: HTMLDivElement;
  private readonly continueBtn: HTMLButtonElement;
  private readonly continueLabel: HTMLSpanElement;
  private readonly continueBadge: HTMLSpanElement;
  private readonly newGameBtn: HTMLButtonElement;
  private onContinueCallback: (() => void) | null = null;
  private onNewGameCallback: (() => void) | null = null;

  public constructor(host: HTMLElement) {
    this.host = host;

    this.root = createEl('div', 'splash-backdrop');
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', "Giraffe's Big Adventure Title Screen");
    this.root.hidden = true;

    const card = createEl('div', 'splash-card');

    const artWrap = createEl('div', 'splash-art-wrap');
    const coverImg = createEl('img', 'splash-cover-img');
    coverImg.src = assetUrl('assets/splash-cover.jpg');
    coverImg.alt = "Giraffe's Big Adventure — Giraffe, Stinky, Pinky, and Liv Liv";
    coverImg.draggable = false;
    artWrap.append(coverImg);
    artWrap.addEventListener('click', () => {
      this.triggerContinue();
    });

    const footer = createEl('div', 'splash-footer');

    this.newGameBtn = createEl('button', 'splash-btn splash-new-btn', 'New Game');
    this.newGameBtn.type = 'button';
    this.newGameBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.triggerNewGame();
    });

    this.continueBtn = createEl('button', 'splash-btn splash-continue-btn');
    this.continueBtn.type = 'button';
    this.continueLabel = createEl('span', 'splash-btn-label', 'Continue');
    this.continueBadge = createEl('span', 'splash-continue-level', '');
    this.continueBadge.hidden = true;
    this.continueBtn.append(this.continueLabel, this.continueBadge);
    this.continueBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.triggerContinue();
    });

    footer.append(this.newGameBtn, this.continueBtn);
    card.append(artWrap, footer);
    this.root.append(card);
    this.host.append(this.root);

    window.addEventListener('keydown', this.handleKeyDown, true);
  }

  public isOpen(): boolean {
    return !this.root.hidden;
  }

  public show(options: SplashShowOptions): void {
    this.onContinueCallback = options.onContinue;
    this.onNewGameCallback = options.onNewGame;
    const savedLvl =
      typeof options.savedLevelNumber === 'number' &&
      Number.isFinite(options.savedLevelNumber) &&
      options.savedLevelNumber >= 1
        ? Math.floor(options.savedLevelNumber)
        : 1;
    if (options.hasSavedProgress) {
      this.continueBadge.textContent = `Level ${savedLvl}`;
      this.continueBadge.hidden = false;
      this.continueBtn.setAttribute('aria-label', `Continue from Level ${savedLvl}`);
    } else {
      this.continueBadge.textContent = '';
      this.continueBadge.hidden = true;
      this.continueBtn.setAttribute('aria-label', 'Continue (Start at Level 1)');
    }
    this.root.hidden = false;
  }

  public hide(): void {
    this.root.hidden = true;
    this.onContinueCallback = null;
    this.onNewGameCallback = null;
  }

  private triggerContinue(): void {
    if (!this.isOpen()) {
      return;
    }
    this.root.hidden = true;
    const cb = this.onContinueCallback;
    this.onContinueCallback = null;
    this.onNewGameCallback = null;
    cb?.();
  }

  private triggerNewGame(): void {
    if (!this.isOpen()) {
      return;
    }
    this.root.hidden = true;
    const cb = this.onNewGameCallback;
    this.onContinueCallback = null;
    this.onNewGameCallback = null;
    cb?.();
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.isOpen()) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const key = event.key;
    if (key === ' ' || event.code === 'Space' || key === 'Enter') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) {
        if (document.activeElement === this.newGameBtn) {
          this.triggerNewGame();
        } else {
          this.triggerContinue();
        }
      }
    }
  };

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown, true);
    this.root.remove();
  }
}
