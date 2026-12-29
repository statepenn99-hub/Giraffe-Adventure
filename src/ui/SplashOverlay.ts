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

/**
 * Full-screen opening splash screen showcasing Option 1A's comic-book cover
 * ("GIRAFFE'S BIG ADVENTURE") with a kid-friendly PLAY! button below the artwork.
 */
export class SplashOverlay {
  private readonly host: HTMLElement;
  private readonly root: HTMLDivElement;
  private readonly playBtn: HTMLButtonElement;
  private onPlayCallback: (() => void) | null = null;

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
      this.triggerPlay();
    });

    const footer = createEl('div', 'splash-footer');
    this.playBtn = createEl('button', 'splash-play-btn', '▶ PLAY!');
    this.playBtn.type = 'button';
    this.playBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.triggerPlay();
    });

    footer.append(this.playBtn);
    card.append(artWrap, footer);
    this.root.append(card);
    this.host.append(this.root);

    window.addEventListener('keydown', this.handleKeyDown, true);
  }

  public isOpen(): boolean {
    return !this.root.hidden;
  }

  public show(onPlay: () => void): void {
    this.onPlayCallback = onPlay;
    this.root.hidden = false;
  }

  public hide(): void {
    this.root.hidden = true;
    this.onPlayCallback = null;
  }

  private triggerPlay(): void {
    if (!this.isOpen()) {
      return;
    }
    this.root.hidden = true;
    const cb = this.onPlayCallback;
    this.onPlayCallback = null;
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
        this.triggerPlay();
      }
    }
  };

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown, true);
    this.root.remove();
  }
}
