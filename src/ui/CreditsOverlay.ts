import { ALL_MUSIC_ATTRIBUTIONS } from '../audio/musicPlayer.ts';
import { assetUrl } from '../config/assetUrl.ts';

export const GAME_CREDITS_INFO = {
  title: "Giraffe's Big Adventure",
  creativeDirector: 'Cecilia McCarty',
  gameCreator: 'JP McCarty',
  disclaimer:
    'All ideas for this game were original from its creators. Images were generated based on photos from physical objects using Nano Banana. All code was produced using Gemini via Antigravity. Any resemblance to the actual McCarty household is completely intentional. No, Mrs. Hass is not a real person, thank goodness.',
} as const;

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

export interface CreditsActions {
  onTitleScreen: () => void;
  onPlayAgain: () => void;
}

/**
 * Classic cinema end-credits roll displayed after defeating Mrs. Hass on Level 4.
 * Scrolls smoothly upward on a dark theatre canvas and settles on a final "THE END" curtain call.
 */
export class CreditsOverlay {
  private readonly host: HTMLElement;
  private readonly root: HTMLDivElement;
  private readonly scrollTrack: HTMLDivElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;
  private crawlAnim: Animation | null = null;
  private actions: CreditsActions | null = null;
  private fastForward = false;
  private paused = false;

  public constructor(host: HTMLElement) {
    this.host = host;

    this.root = createEl('div', 'credits-cinema');
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'credits-movie-title');
    this.root.hidden = true;

    // Subtle cinema top & bottom vignette masks
    const topFade = createEl('div', 'credits-fade credits-fade--top');
    const bottomFade = createEl('div', 'credits-fade credits-fade--bottom');
    topFade.setAttribute('aria-hidden', 'true');
    bottomFade.setAttribute('aria-hidden', 'true');

    // Scrolling viewport + animated crawl track
    const viewport = createEl('div', 'credits-viewport');
    this.scrollTrack = createEl('div', 'credits-crawl');

    // 1. Film Title Card
    const titleBlock = createEl('section', 'credits-block credits-block--title');
    const mainTitle = createEl('h1', 'credits-movie-title', "GIRAFFE'S BIG ADVENTURE");
    mainTitle.id = 'credits-movie-title';
    const tagline = createEl('p', 'credits-movie-sub', 'Cecilia is safe at home.');
    titleBlock.append(mainTitle, tagline);

    // 2. Above-the-line creators (classic movie billing)
    const creatorsBlock = createEl('section', 'credits-block');
    creatorsBlock.append(
      this.makeBillingPair('CREATIVE DIRECTOR', GAME_CREDITS_INFO.creativeDirector),
      this.makeBillingPair('GAME CREATOR', GAME_CREDITS_INFO.gameCreator),
    );

    // 3. Classic two-column Cast list
    const castBlock = createEl('section', 'credits-block');
    castBlock.append(createEl('h2', 'credits-heading', 'CAST'));
    const castTable = createEl('div', 'credits-cast-grid');
    const castRows: Array<[string, string]> = [
      ['Giraffe', 'The Hero'],
      ['Stinky', 'Hammer-Thrown Crocodile'],
      ['Pinky', 'Bouncing Pig'],
      ['Liv Liv', 'Diaper Artillery'],
      ['Cecilia', 'Herself'],
      ['Dr. Claw', 'Bedroom Boss'],
      ['Odie', 'Kitchen Boss'],
      ['Pink Oogi', 'Family Room Boss'],
      ['Mrs. Hass', 'Dining Room Villain'],
    ];
    for (const [role, billing] of castRows) {
      castTable.append(
        createEl('span', 'credits-cast-role', role),
        createEl('span', 'credits-cast-name', billing),
      );
    }
    castBlock.append(castTable);

    // 4. Soundtrack / Music Attribution block
    const musicBlock = createEl('section', 'credits-block');
    musicBlock.append(createEl('h2', 'credits-heading', 'MUSIC'));
    const songList = createEl('div', 'credits-songs');
    for (const track of ALL_MUSIC_ATTRIBUTIONS) {
      const row = createEl('div', 'credits-song-row');
      row.append(
        createEl('div', 'credits-song-title', `“${track.title}”`),
        createEl(
          'div',
          'credits-song-meta',
          `${track.levelLabel} · Written & Performed by ${track.artist} (${track.source})`,
        ),
      );
      songList.append(row);
    }
    const licenseLine = createEl('p', 'credits-license-note');
    licenseLine.append(
      document.createTextNode('Licensed under '),
      (() => {
        const a = document.createElement('a');
        a.href = 'https://creativecommons.org/licenses/by/4.0/';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = 'Creative Commons: By Attribution 4.0 License';
        return a;
      })(),
      document.createTextNode(' (creativecommons.org/licenses/by/4.0/)'),
    );
    musicBlock.append(songList, licenseLine);

    // 5. Production & Legal-style Disclaimer
    const disclaimerBlock = createEl('section', 'credits-block credits-block--disclaimer');
    disclaimerBlock.append(
      createEl('h2', 'credits-heading', 'PRODUCTION NOTES'),
      createEl('p', 'credits-disclaimer-copy', GAME_CREDITS_INFO.disclaimer),
    );

    // 6. Final Curtain Call ("THE END") that glides into view and stays centered
    const finaleBlock = createEl('section', 'credits-block credits-block--finale');
    const finaleArt = createEl('div', 'credits-finale-art');
    finaleArt.setAttribute('aria-hidden', 'true');
    const giraffeImg = createEl('img', 'credits-finale-sprite');
    giraffeImg.src = assetUrl('assets/sprites/giraffe.png');
    giraffeImg.alt = '';
    const ceciliaImg = createEl('img', 'credits-finale-sprite is-cecilia');
    ceciliaImg.src = assetUrl('assets/sprites/cecilia_cheer.png');
    ceciliaImg.alt = '';
    finaleArt.append(giraffeImg, ceciliaImg);

    const theEnd = createEl('div', 'credits-the-end', 'THE END');
    const finaleBtns = createEl('div', 'credits-finale-actions');

    const titleBtn = createEl('button', 'credits-action-btn', 'Title Screen');
    titleBtn.type = 'button';
    titleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const cb = this.actions?.onTitleScreen;
      this.hide();
      cb?.();
    });

    const playAgainBtn = createEl(
      'button',
      'credits-action-btn credits-action-btn--primary',
      'Play Again',
    );
    playAgainBtn.type = 'button';
    playAgainBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const cb = this.actions?.onPlayAgain;
      this.hide();
      cb?.();
    });

    finaleBtns.append(titleBtn, playAgainBtn);
    finaleBlock.append(finaleArt, theEnd, finaleBtns);

    this.scrollTrack.append(
      titleBlock,
      creatorsBlock,
      castBlock,
      musicBlock,
      disclaimerBlock,
      finaleBlock,
    );
    viewport.append(this.scrollTrack);

    // Subtle cinema bottom-right controls (pause / 2x speed / skip)
    const cornerControls = createEl('div', 'credits-corner-controls');
    this.pauseBtn = createEl('button', 'credits-corner-btn', 'Pause');
    this.pauseBtn.type = 'button';
    this.pauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.togglePause();
    });

    this.speedBtn = createEl('button', 'credits-corner-btn', '2× Speed');
    this.speedBtn.type = 'button';
    this.speedBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleFastForward();
    });

    const skipBtn = createEl('button', 'credits-corner-btn', 'Skip to Title');
    skipBtn.type = 'button';
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const cb = this.actions?.onTitleScreen;
      this.hide();
      cb?.();
    });

    cornerControls.append(this.pauseBtn, this.speedBtn, skipBtn);

    this.root.append(viewport, topFade, bottomFade, cornerControls);
    this.host.append(this.root);

    window.addEventListener('keydown', this.handleKeyDown, true);
  }

  private makeBillingPair(role: string, name: string): HTMLDivElement {
    const pair = createEl('div', 'credits-billing-pair');
    pair.append(
      createEl('div', 'credits-billing-role', role),
      createEl('div', 'credits-billing-name', name),
    );
    return pair;
  }

  private togglePause(): void {
    this.paused = !this.paused;
    this.pauseBtn.textContent = this.paused ? 'Resume' : 'Pause';
    if (this.crawlAnim) {
      if (this.paused) {
        this.crawlAnim.pause();
      } else {
        this.crawlAnim.play();
      }
    }
  }

  private toggleFastForward(): void {
    this.fastForward = !this.fastForward;
    this.speedBtn.textContent = this.fastForward ? '1× Speed' : '2× Speed';
    if (this.crawlAnim) {
      this.crawlAnim.playbackRate = this.fastForward ? 2.4 : 1;
    }
  }

  public isOpen(): boolean {
    return !this.root.hidden;
  }

  public show(actions: CreditsActions): void {
    this.actions = actions;
    this.fastForward = false;
    this.paused = false;
    this.speedBtn.textContent = '2× Speed';
    this.pauseBtn.textContent = 'Pause';
    this.crawlAnim?.cancel();
    this.crawlAnim = null;

    this.root.hidden = false;

    // Measure actual crawl height and viewport height so "THE END" settles cleanly centered
    const vh = this.root.clientHeight || window.innerHeight;
    const totalHeight = this.scrollTrack.scrollHeight;
    const startY = Math.round(vh * 0.82);
    const endY = Math.min(0, Math.round(vh - totalHeight));
    const distance = Math.max(1, startY - endY);
    // Classic theatre scroll pace (~68 px/sec)
    const durationMs = Math.max(18000, Math.round((distance / 68) * 1000));

    if (typeof this.scrollTrack.animate === 'function') {
      this.crawlAnim = this.scrollTrack.animate(
        [
          { transform: `translate3d(0, ${startY}px, 0)` },
          { transform: `translate3d(0, ${endY}px, 0)` },
        ],
        {
          duration: durationMs,
          easing: 'linear',
          fill: 'forwards',
        },
      );
    } else {
      this.scrollTrack.style.transform = `translate3d(0, ${endY}px, 0)`;
    }
  }

  public hide(): void {
    this.root.hidden = true;
    this.crawlAnim?.cancel();
    this.crawlAnim = null;
    this.actions = null;
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.isOpen()) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const key = event.key;
    if (key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) {
        const cb = this.actions?.onTitleScreen;
        this.hide();
        cb?.();
      }
    } else if (key === ' ' || event.code === 'Space' || key === 'Enter') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) {
        if (this.crawlAnim?.playState === 'finished') {
          const cb = this.actions?.onTitleScreen;
          this.hide();
          cb?.();
        } else {
          this.toggleFastForward();
        }
      }
    }
  };

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown, true);
    this.crawlAnim?.cancel();
    this.crawlAnim = null;
    this.root.remove();
  }
}
