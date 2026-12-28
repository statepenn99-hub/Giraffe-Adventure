import { getCutsceneForRoomTheme, type CutsceneDef } from '../config/cutscenes.ts';
import type { RoomTheme } from '../types/game.ts';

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
 * Interactive hand-drawn comic strip cutscene reader rendered directly inside `#stage-overlay-root`.
 *
 * Reveals panels one beat at a time (or lets the reader tap / press Space / Enter / Arrow keys
 * at their own 3rd-grade reading pace) with crisp thick-Sharpie speech bubbles and yellow comic
 * narration captions over the full 16:9 marker comic strip illustration.
 */
export class CutsceneOverlay {
  private readonly host: HTMLElement;
  private readonly root: HTMLDivElement;
  private readonly chapterPill: HTMLSpanElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly settingEl: HTMLSpanElement;
  private readonly skipBtn: HTMLButtonElement;
  private readonly stripWrap: HTMLDivElement;
  private readonly stripImg: HTMLImageElement;
  private readonly panelsGrid: HTMLDivElement;
  private readonly progressDots: HTMLDivElement;
  private readonly backBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;

  private activeCutscene: CutsceneDef | null = null;
  private activePanelIdx = 0;
  private panelElements: HTMLDivElement[] = [];
  private onCompleteCallback: (() => void) | null = null;

  public constructor(host: HTMLElement) {
    this.host = host;

    this.root = createEl('div', 'cutscene-backdrop');
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Story Cutscene Comic Strip');
    this.root.hidden = true;

    const card = createEl('div', 'cutscene-card');

    // Top comic header bar
    const header = createEl('div', 'cutscene-header');
    const titleGroup = createEl('div', 'cutscene-title-group');
    this.chapterPill = createEl('span', 'cutscene-chapter-pill', 'Level 1');
    this.titleEl = createEl('h2', 'cutscene-title', "Giraffe's Big Adventure");
    this.settingEl = createEl('span', 'cutscene-setting', "Cecilia's Bedroom");
    titleGroup.append(this.chapterPill, this.titleEl, this.settingEl);

    this.skipBtn = createEl('button', 'cutscene-skip-btn', 'Skip ⏭');
    this.skipBtn.type = 'button';
    this.skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.close();
    });
    header.append(titleGroup, this.skipBtn);

    // Comic strip canvas area (16:9 artwork + crisp per-panel speech bubbles)
    this.stripWrap = createEl('div', 'cutscene-strip-wrap');
    this.stripWrap.addEventListener('click', () => {
      this.advance();
    });

    this.stripImg = createEl('img', 'cutscene-strip-img');
    this.stripImg.alt = 'Comic strip cutscene illustration';
    this.stripImg.draggable = false;

    this.panelsGrid = createEl('div', 'cutscene-panels-grid');
    this.stripWrap.append(this.stripImg, this.panelsGrid);

    // Bottom navigation footer
    const footer = createEl('div', 'cutscene-footer');
    this.backBtn = createEl('button', 'cutscene-nav-btn cutscene-nav-btn--back', '◀ Back');
    this.backBtn.type = 'button';
    this.backBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.goBack();
    });

    this.progressDots = createEl('div', 'cutscene-dots');

    this.nextBtn = createEl('button', 'cutscene-nav-btn cutscene-nav-btn--next', 'Next ▶');
    this.nextBtn.type = 'button';
    this.nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.advance();
    });

    footer.append(this.backBtn, this.progressDots, this.nextBtn);
    card.append(header, this.stripWrap, footer);
    this.root.append(card);
    this.host.append(this.root);

    // Capture phase listener so cutscene keys cleanly preempt HudController while open!
    window.addEventListener('keydown', this.handleKeyDown, true);
  }

  public isOpen(): boolean {
    return this.activeCutscene !== null && !this.root.hidden;
  }

  public show(theme: RoomTheme, onComplete?: () => void): void {
    const cutscene = getCutsceneForRoomTheme(theme);
    this.activeCutscene = cutscene;
    this.activePanelIdx = 0;
    this.onCompleteCallback = onComplete ?? null;

    this.chapterPill.textContent = cutscene.chapterLabel;
    this.titleEl.textContent = cutscene.title;
    this.settingEl.textContent = `📍 ${cutscene.setting}`;
    this.stripImg.src = cutscene.imageUrl;

    this.panelsGrid.className = `cutscene-panels-grid is-cols-${cutscene.panelCount}`;
    this.panelsGrid.innerHTML = '';
    this.panelElements = [];

    cutscene.panels.forEach((panel, idx) => {
      const col = createEl('div', 'cutscene-panel-col');
      col.dataset.panelIndex = String(idx);

      const veil = createEl('div', 'cutscene-panel-veil');
      const veilBadge = createEl('span', 'cutscene-panel-veil-badge', `Panel ${idx + 1}`);
      veil.append(veilBadge);
      col.append(veil);

      const content = createEl('div', 'cutscene-panel-content');
      if (panel.narration) {
        const caption = createEl('div', 'cutscene-narration', panel.narration);
        content.append(caption);
      }

      for (const b of panel.bubbles) {
        const toneClass = b.tone ? `is-${b.tone}` : 'is-hero';
        const tailClass = `tail-${b.tail}`;
        const bubble = createEl('div', `cutscene-bubble ${toneClass} ${tailClass}`);
        bubble.style.left = `${b.leftPct}%`;
        bubble.style.top = `${b.topPct}%`;
        bubble.style.maxWidth = `${b.maxWidthPct}%`;
        bubble.setAttribute('aria-label', `${b.speaker}: ${b.text}`);

        const line = createEl('div', 'cutscene-bubble-text', b.text);
        const tail = createEl('span', 'cutscene-bubble-tail');
        tail.setAttribute('aria-hidden', 'true');
        bubble.append(line, tail);
        content.append(bubble);
      }
      col.append(content);

      this.panelsGrid.append(col);
      this.panelElements.push(col);
    });

    this.root.hidden = false;
    this.syncPanelStates();
  }

  public close(): void {
    if (!this.activeCutscene) {
      return;
    }
    this.activeCutscene = null;
    this.root.hidden = true;
    const cb = this.onCompleteCallback;
    this.onCompleteCallback = null;
    cb?.();
  }

  public advance(): void {
    if (!this.activeCutscene) return;
    if (this.activePanelIdx < this.activeCutscene.panels.length - 1) {
      this.activePanelIdx += 1;
      this.syncPanelStates();
    } else {
      this.close();
    }
  }

  public goBack(): void {
    if (!this.activeCutscene) return;
    if (this.activePanelIdx > 0) {
      this.activePanelIdx -= 1;
      this.syncPanelStates();
    }
  }

  private syncPanelStates(): void {
    const cutscene = this.activeCutscene;
    if (!cutscene) return;

    const total = cutscene.panels.length;
    const isLast = this.activePanelIdx >= total - 1;

    this.panelElements.forEach((el, idx) => {
      el.classList.toggle('is-revealed', idx <= this.activePanelIdx);
      el.classList.toggle('is-current', idx === this.activePanelIdx);
      el.classList.toggle('is-locked', idx > this.activePanelIdx);
    });

    this.backBtn.disabled = this.activePanelIdx === 0;
    this.nextBtn.textContent = isLast
      ? `🚀 Start ${cutscene.chapterLabel}!`
      : 'Next Panel ▶';
    this.nextBtn.classList.toggle('is-start', isLast);

    this.progressDots.innerHTML = '';
    for (let i = 0; i < total; i += 1) {
      const dot = createEl(
        'span',
        `cutscene-dot${i === this.activePanelIdx ? ' is-active' : i < this.activePanelIdx ? ' is-done' : ''}`,
      );
      this.progressDots.append(dot);
    }
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.isOpen()) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    const key = event.key;
    if (key === ' ' || event.code === 'Space' || key === 'Enter' || key === 'ArrowRight') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) {
        this.advance();
      }
    } else if (key === 'ArrowLeft' || key === 'Backspace') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) {
        this.goBack();
      }
    } else if (key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) {
        this.close();
      }
    }
  };

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown, true);
    this.root.remove();
  }
}
