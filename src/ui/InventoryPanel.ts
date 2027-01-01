import { assetUrl } from '../config/assetUrl.ts';
import {
  CONSUMABLE_CATALOG,
  PERSISTENT_UPGRADE_CATALOG,
} from '../config/powerUps.ts';
import { canUseCompanionSpecial } from '../game/rules.ts';
import type {
  ActiveTurnModifiers,
  ConsumableItemId,
  GameCommandBridge,
  GameSnapshot,
  PersistentUpgradeId,
} from '../types/game.ts';

interface ConsumableButtonRefs {
  button: HTMLButtonElement;
  countBadge: HTMLSpanElement;
  statusTag: HTMLSpanElement;
}

interface UpgradeRowRefs {
  levelPill: HTMLSpanElement;
  bonusPill: HTMLSpanElement;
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

function isConsumableAlreadyActive(
  id: ConsumableItemId,
  modifiers: ActiveTurnModifiers,
): boolean {
  switch (id) {
    case 'cozy_shield':
      return modifiers.cozyShieldActive;
    case 'double_damage':
      return modifiers.doubleDamageActive;
    case 'weak_enemies':
      return modifiers.enemiesWeakenedActive;
    case 'revive_kit':
    case 'freeze_enemies':
    case 'stinky_brick_boom':
    case 'pinky_bff':
      return false;
  }
}

export class InventoryPanel {
  private readonly container: HTMLElement;
  private readonly bridge: GameCommandBridge;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly levelBanner: HTMLDivElement;
  private readonly countBadge: HTMLSpanElement;
  private readonly shieldPill: HTMLSpanElement;
  private readonly doubleDmgPill: HTMLSpanElement;
  private readonly weakEnemiesPill: HTMLSpanElement;
  private readonly drawer: HTMLElement;

  private readonly consumableRefs: Record<ConsumableItemId, ConsumableButtonRefs>;
  private readonly upgradeRefs: Record<PersistentUpgradeId, UpgradeRowRefs>;
  private readonly superLaunchRowRefs: UpgradeRowRefs;

  private isExpanded = false;
  private latestSnapshot: GameSnapshot;
  private unsubscribe: (() => void) | null = null;

  constructor(container: HTMLElement, bridge: GameCommandBridge) {
    this.container = container;
    this.bridge = bridge;
    this.latestSnapshot = bridge.getSnapshot();

    this.container.innerHTML = '';

    // =========================================================================
    // 0. SINGLE LEVEL TEXT INDICATOR CENTERED AT THE TOP
    // =========================================================================
    this.levelBanner = createEl('div', 'stage-level-banner', 'Level 1');
    this.levelBanner.setAttribute('aria-live', 'polite');

    // =========================================================================
    // 1. LOWER-LEFT LARGE BACKPACK ICON + ACTIVE BUFF BADGES
    // =========================================================================
    const headerRow = createEl('div', 'inventory-header-row');

    this.toggleBtn = createEl('button', 'inventory-toggle-btn');
    this.toggleBtn.type = 'button';
    this.toggleBtn.setAttribute('aria-expanded', 'false');
    this.toggleBtn.setAttribute('aria-controls', 'inventory-drawer');

    const bagIcon = createEl('span', 'inventory-bag-icon', '🎒');
    bagIcon.setAttribute('aria-hidden', 'true');
    this.countBadge = createEl('span', 'inventory-count-badge', '0');
    this.toggleBtn.append(bagIcon, this.countBadge);
    this.toggleBtn.addEventListener('click', this.handleToggleClick);

    const activePillsWrap = createEl('div', 'inventory-active-pills');
    activePillsWrap.setAttribute('aria-live', 'polite');

    this.shieldPill = createEl(
      'span',
      'inventory-active-pill inventory-active-pill--buff',
      '🛡️ Shield Ready',
    );
    this.shieldPill.hidden = true;

    this.doubleDmgPill = createEl(
      'span',
      'inventory-active-pill inventory-active-pill--fire',
      '🔥 2x Damage',
    );
    this.doubleDmgPill.hidden = true;

    this.weakEnemiesPill = createEl(
      'span',
      'inventory-active-pill inventory-active-pill--debuff',
      '💨 Enemies Dizzy',
    );
    this.weakEnemiesPill.hidden = true;

    activePillsWrap.append(
      this.shieldPill,
      this.doubleDmgPill,
      this.weakEnemiesPill,
    );

    headerRow.append(this.toggleBtn, activePillsWrap);

    // =========================================================================
    // 2. EXPANDABLE BACKPACK DRAWER
    // =========================================================================
    this.drawer = createEl('section', 'inventory-drawer');
    this.drawer.id = 'inventory-drawer';
    this.drawer.setAttribute('aria-label', 'Power-up backpack');
    this.drawer.hidden = true;

    const drawerHeader = createEl('div', 'inventory-drawer-header');
    const drawerTitle = createEl('h2', 'inventory-drawer-title', '🎒 Backpack');
    const headerControls = createEl('div', 'inventory-header-controls');
    const keyHint = createEl('span', 'inventory-key-hint');
    const bKbd = createEl('kbd', 'hud-kbd', 'B');
    const closeText = createEl('span', '', 'or');
    const escKbd = createEl('kbd', 'hud-kbd', 'ESC');
    keyHint.append(bKbd, closeText, escKbd);
    const closeBtn = createEl('button', 'inventory-close-btn', '✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close backpack');
    closeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setExpanded(false);
    });
    headerControls.append(keyHint, closeBtn);
    drawerHeader.append(drawerTitle, headerControls);

    // Section 1: Single-Use Power-Ups
    const consumableSection = createEl('div', 'inventory-section');
    const consumableHeading = createEl('div', 'inventory-section-title');
    consumableHeading.append(
      createEl('span', '', '🎒 Single-Use Power-Ups'),
      createEl('span', 'inventory-section-sub', 'Use before launching!'),
    );

    const consumableList = createEl('div', 'inventory-items-list');
    const builtConsumables = {} as Record<ConsumableItemId, ConsumableButtonRefs>;

    for (const item of CONSUMABLE_CATALOG) {
      const specialRowClass =
        item.kind === 'special'
          ? item.companionId === 'stinky'
            ? ' inventory-item-btn--stinky'
            : ' inventory-item-btn--pinky'
          : '';
      const btn = createEl('button', `inventory-item-btn${specialRowClass}`);
      btn.type = 'button';

      const iconEl = createEl('span', 'inventory-item-icon', item.icon);
      iconEl.setAttribute('aria-hidden', 'true');

      const infoWrap = createEl('span', 'inventory-item-info');
      const nameRow = createEl('span', 'inventory-item-name-row');
      const nameEl = createEl('span', 'inventory-item-name', item.name);

      const kindIcon = createEl('img', 'inventory-kind-icon');
      kindIcon.draggable = false;
      if (item.kind === 'special') {
        const isStinky = item.companionId === 'stinky';
        kindIcon.src = assetUrl(
          isStinky ? 'assets/sprites/stinky.png' : 'assets/sprites/pinky.png',
        );
        kindIcon.alt = isStinky ? 'Stinky power-up' : 'Pinky power-up';
        kindIcon.title = isStinky ? 'Stinky power-up' : 'Pinky power-up';
        kindIcon.classList.add('inventory-kind-icon--character');
      } else if (item.kind === 'buff') {
        kindIcon.src = assetUrl('assets/sprites/icon_buff.png');
        kindIcon.alt = 'Buff';
        kindIcon.title = 'Buff';
      } else {
        kindIcon.src = assetUrl('assets/sprites/icon_debuff.png');
        kindIcon.alt = 'Debuff';
        kindIcon.title = 'Debuff';
      }

      nameRow.append(nameEl, kindIcon);
      const descEl = createEl('span', 'inventory-item-desc', item.shortDesc);
      infoWrap.append(nameRow, descEl);

      const metaWrap = createEl('span', 'inventory-item-meta');
      const countBadge = createEl('span', 'inventory-item-count', '×0');
      const statusTag = createEl('span', 'inventory-item-status', 'Empty');
      metaWrap.append(countBadge, statusTag);

      btn.append(iconEl, infoWrap, metaWrap);
      btn.addEventListener('click', () => {
        btn.blur();
        const snap = this.latestSnapshot;
        const count = snap.inventory.consumables[item.id] ?? 0;
        const alreadyActive = isConsumableAlreadyActive(
          item.id,
          snap.inventory.activeModifiers,
        );
        const stinkyDown =
          snap.companions.find((c) => c.id === 'stinky')?.sittingOut ?? false;
        const pinkyDown =
          snap.companions.find((c) => c.id === 'pinky')?.sittingOut ?? false;
        const specialCheck = canUseCompanionSpecial(
          item.id,
          stinkyDown,
          pinkyDown,
          snap.enemyKittenCount,
        );
        if (
          snap.phase !== 'player_setup' ||
          count <= 0 ||
          alreadyActive ||
          !specialCheck.allowed
        ) {
          return;
        }
        this.bridge.useConsumable(item.id);
        this.setExpanded(false);
        this.toggleBtn.blur();
      });

      consumableList.append(btn);
      builtConsumables[item.id] = { button: btn, countBadge, statusTag };
    }
    this.consumableRefs = builtConsumables;
    consumableSection.append(consumableHeading, consumableList);

    // Section 2: Permanent Upgrades
    const upgradeSection = createEl('div', 'inventory-section');
    const upgradeHeading = createEl('div', 'inventory-section-title');
    upgradeHeading.append(
      createEl('span', '', '⭐ Permanent Upgrades'),
      createEl('span', 'inventory-section-sub', 'Saved across levels!'),
    );

    const upgradeList = createEl('div', 'inventory-upgrades-list');
    const builtUpgrades = {} as Record<PersistentUpgradeId, UpgradeRowRefs>;

    for (const upgrade of PERSISTENT_UPGRADE_CATALOG) {
      const row = createEl('div', 'inventory-upgrade-row');

      const iconEl = createEl('span', 'inventory-upgrade-icon', upgrade.icon);
      iconEl.setAttribute('aria-hidden', 'true');

      const textWrap = createEl('div', 'inventory-upgrade-text');
      textWrap.append(
        createEl('div', 'inventory-upgrade-name', upgrade.name),
        createEl('div', 'inventory-upgrade-desc', upgrade.shortDesc),
      );

      const badgesWrap = createEl('div', 'inventory-upgrade-badges');
      const levelPill = createEl('span', 'inventory-upgrade-level', 'Lv 0');
      const bonusPill = createEl('span', 'inventory-upgrade-bonus', '+0');
      badgesWrap.append(levelPill, bonusPill);

      row.append(iconEl, textWrap, badgesWrap);
      upgradeList.append(row);
      builtUpgrades[upgrade.id] = { levelPill, bonusPill };
    }
    this.upgradeRefs = builtUpgrades;

    // Permanent Level 3 Super Launch Range Boost row
    const superRow = createEl('div', 'inventory-upgrade-row');
    const superIcon = createEl('span', 'inventory-upgrade-icon', '🚀');
    superIcon.setAttribute('aria-hidden', 'true');
    const superText = createEl('div', 'inventory-upgrade-text');
    superText.append(
      createEl('div', 'inventory-upgrade-name', 'Super Launch'),
      createEl('div', 'inventory-upgrade-desc', 'Permanent Level 3 wide-room throw boost!'),
    );
    const superBadges = createEl('div', 'inventory-upgrade-badges');
    const superLevelPill = createEl('span', 'inventory-upgrade-level', 'Lv 3');
    const superBonusPill = createEl('span', 'inventory-upgrade-bonus', 'Locked');
    superBadges.append(superLevelPill, superBonusPill);
    superRow.append(superIcon, superText, superBadges);
    upgradeList.append(superRow);
    this.superLaunchRowRefs = { levelPill: superLevelPill, bonusPill: superBonusPill };

    upgradeSection.append(upgradeHeading, upgradeList);

    this.drawer.append(drawerHeader, consumableSection, upgradeSection);
    this.container.append(this.levelBanner, headerRow, this.drawer);

    // Subscribe & attach capture-phase keyboard listener (B/I toggle, ESC close)
    this.unsubscribe = this.bridge.subscribe((snapshot) => this.render(snapshot));
    window.addEventListener('keydown', this.handleKeyDown, true);
    this.render(this.latestSnapshot);
  }

  private readonly handleToggleClick = (): void => {
    this.setExpanded(!this.isExpanded);
    if (!this.isExpanded) {
      this.toggleBtn.blur();
    }
  };

  private setExpanded(open: boolean): void {
    this.isExpanded = open;
    this.drawer.hidden = !this.isExpanded;
    this.toggleBtn.setAttribute('aria-expanded', String(this.isExpanded));
    if (!this.isExpanded) {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && this.container.contains(activeEl)) {
        activeEl.blur();
      }
      this.toggleBtn.blur();
    }
  }

  private render(snapshot: GameSnapshot): void {
    this.latestSnapshot = snapshot;
    const inv = snapshot.inventory;
    const isSetup = snapshot.phase === 'player_setup';

    if (
      (snapshot.phase === 'victory' || snapshot.phase === 'defeat') &&
      this.isExpanded
    ) {
      this.setExpanded(false);
    }

    // Single top-center Level text & lower-left large Backpack icon
    this.levelBanner.textContent = `Level ${inv.levelNumber}`;
    this.countBadge.textContent = String(inv.totalConsumables);
    this.countBadge.classList.toggle('has-items', inv.totalConsumables > 0);
    this.toggleBtn.setAttribute(
      'aria-label',
      `Power-Up Backpack: ${inv.totalConsumables} items (Press B or I)`,
    );

    // Active buff/debuff pills beside backpack icon
    this.shieldPill.hidden = !inv.activeModifiers.cozyShieldActive;
    this.doubleDmgPill.hidden = !inv.activeModifiers.doubleDamageActive;
    this.weakEnemiesPill.hidden = !inv.activeModifiers.enemiesWeakenedActive;

    // Single-use consumable items
    const stinkyDown =
      snapshot.companions.find((c) => c.id === 'stinky')?.sittingOut ?? false;
    const pinkyDown =
      snapshot.companions.find((c) => c.id === 'pinky')?.sittingOut ?? false;

    for (const item of CONSUMABLE_CATALOG) {
      const refs = this.consumableRefs[item.id];
      const count = inv.consumables[item.id] ?? 0;
      const alreadyActive = isConsumableAlreadyActive(
        item.id,
        inv.activeModifiers,
      );
      const specialCheck = canUseCompanionSpecial(
        item.id,
        stinkyDown,
        pinkyDown,
        snapshot.enemyKittenCount,
      );
      const canUse =
        isSetup && count > 0 && !alreadyActive && specialCheck.allowed;

      refs.countBadge.textContent = `×${count}`;
      refs.button.disabled = !canUse;
      refs.button.classList.toggle('is-active-buff', alreadyActive);
      refs.button.classList.toggle('is-empty', count === 0 && !alreadyActive);

      if (alreadyActive) {
        refs.statusTag.textContent = 'Active!';
        refs.statusTag.className = 'inventory-item-status is-active';
      } else if (count === 0) {
        refs.statusTag.textContent = 'Empty';
        refs.statusTag.className = 'inventory-item-status is-empty';
      } else if (!isSetup) {
        refs.statusTag.textContent = 'Your turn';
        refs.statusTag.className = 'inventory-item-status is-wait';
      } else if (!specialCheck.allowed) {
        refs.statusTag.textContent = specialCheck.reason ?? 'Not ready';
        refs.statusTag.className = 'inventory-item-status is-wait';
      } else {
        refs.statusTag.textContent = 'Use!';
        refs.statusTag.className = 'inventory-item-status is-ready';
      }
    }

    // Permanent upgrades
    this.upgradeRefs.damage_boost.levelPill.textContent = `Lv ${inv.upgrades.damageLevel}`;
    this.upgradeRefs.damage_boost.bonusPill.textContent = `+${inv.damageBonusPct}% Damage`;
    this.upgradeRefs.damage_boost.bonusPill.classList.toggle(
      'has-bonus',
      inv.damageBonusPct > 0,
    );

    this.upgradeRefs.velocity_boost.levelPill.textContent = `Lv ${inv.upgrades.velocityLevel}`;
    this.upgradeRefs.velocity_boost.bonusPill.textContent = `+${inv.velocityBonusPct}% Speed`;
    this.upgradeRefs.velocity_boost.bonusPill.classList.toggle(
      'has-bonus',
      inv.velocityBonusPct > 0,
    );

    this.upgradeRefs.max_hp_boost.levelPill.textContent = `Lv ${inv.upgrades.maxHpLevel}`;
    this.upgradeRefs.max_hp_boost.bonusPill.textContent = `+${inv.maxHpBonus} Max HP`;
    this.upgradeRefs.max_hp_boost.bonusPill.classList.toggle(
      'has-bonus',
      inv.maxHpBonus > 0,
    );

    this.superLaunchRowRefs.levelPill.textContent = inv.superLaunchUnlocked
      ? '⭐ Active'
      : 'Lv 3';
    this.superLaunchRowRefs.bonusPill.textContent = inv.superLaunchUnlocked
      ? '+42% Range!'
      : 'Unlock at Lv 3';
    this.superLaunchRowRefs.bonusPill.classList.toggle(
      'has-bonus',
      inv.superLaunchUnlocked,
    );
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (
      this.isIgnoredElement(target) ||
      this.isIgnoredElement(document.activeElement as HTMLElement | null)
    ) {
      return;
    }

    // Close Backpack on ESC before HudController sees Escape
    if (event.key === 'Escape' && this.isExpanded) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.setExpanded(false);
      return;
    }

    if (
      event.key === 'b' ||
      event.key === 'B' ||
      event.key === 'i' ||
      event.key === 'I'
    ) {
      event.preventDefault();
      this.setExpanded(!this.isExpanded);
    }
  };

  private isIgnoredElement(el: HTMLElement | null): boolean {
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
    if (el.closest('#sandbox-root') !== null) {
      return true;
    }
    return false;
  }

  public destroy(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    window.removeEventListener('keydown', this.handleKeyDown, true);
    this.container.innerHTML = '';
  }
}
