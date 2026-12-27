import type {
  ConsumableInventory,
  ConsumableItemId,
  PersistentUpgradeId,
  PersistentUpgradesState,
} from '../types/game.ts';

export interface PersistentUpgradeMeta {
  id: PersistentUpgradeId;
  name: string;
  icon: string;
  shortDesc: string;
  perLevelLabel: string;
  accentHex: number;
  glowHex: number;
}

export interface ConsumableItemMeta {
  id: ConsumableItemId;
  name: string;
  icon: string;
  kind: 'buff' | 'debuff' | 'special';
  companionId?: 'stinky' | 'pinky';
  shortDesc: string;
  activeBadge: string;
  accentHex: number;
  glowHex: number;
}

/** Per-level persistent upgrade increments */
export const DAMAGE_BONUS_PER_LEVEL = 0.15; // +15% damage per level
export const VELOCITY_BONUS_PER_LEVEL = 0.1; // +10% launch velocity per level
export const MAX_HP_BONUS_PER_LEVEL = 10; // +10 Max HP per level
export const WIDE_ROOM_SUPER_LAUNCH_MULTIPLIER = 1.42; // Permanent Level 3 Super Launch boost (+42% speed -> ~2x reach)

export const PERSISTENT_UPGRADE_CATALOG: readonly PersistentUpgradeMeta[] = [
  {
    id: 'damage_boost',
    name: 'Power Patch',
    icon: '💪',
    shortDesc: 'Hits harder every level!',
    perLevelLabel: '+15% Damage',
    accentHex: 0xea580c,
    glowHex: 0xfed7aa,
  },
  {
    id: 'velocity_boost',
    name: 'Turbo Sneakers',
    icon: '👟',
    shortDesc: 'Throws faster every level!',
    perLevelLabel: '+10% Speed',
    accentHex: 0x0284c7,
    glowHex: 0xbae6fd,
  },
  {
    id: 'max_hp_boost',
    name: 'Big Heart',
    icon: '❤️',
    shortDesc: 'More health every level!',
    perLevelLabel: '+10 Max HP',
    accentHex: 0xdb2777,
    glowHex: 0xfbcfe8,
  },
] as const;

export const CONSUMABLE_CATALOG: readonly ConsumableItemMeta[] = [
  {
    id: 'cozy_shield',
    name: 'Cozy Shield',
    icon: '🛡️',
    kind: 'buff',
    shortDesc: 'Blocks the next enemy hit!',
    activeBadge: '🛡️ Shield Ready',
    accentHex: 0x2563eb,
    glowHex: 0xbfdbfe,
  },
  {
    id: 'double_damage',
    name: 'Super Juice',
    icon: '🔥',
    kind: 'buff',
    shortDesc: '2x toy damage this turn!',
    activeBadge: '🔥 2x Damage',
    accentHex: 0xdc2626,
    glowHex: 0xfecaca,
  },
  {
    id: 'revive_kit',
    name: 'Magic Patch',
    icon: '🩹',
    kind: 'buff',
    shortDesc: 'Revives a resting toy or heals!',
    activeBadge: '🩹 Magic Patch',
    accentHex: 0xca8a04,
    glowHex: 0xfef08a,
  },
  {
    id: 'freeze_enemies',
    name: 'Freeze Ray',
    icon: '❄️',
    kind: 'debuff',
    shortDesc: 'Freezes the boss & all minions!',
    activeBadge: '❄️ Enemies Frozen',
    accentHex: 0x0891b2,
    glowHex: 0xa5f3fc,
  },
  {
    id: 'weak_enemies',
    name: 'Stink Cloud',
    icon: '💨',
    kind: 'debuff',
    shortDesc: 'Enemies hit half as hard!',
    activeBadge: '💨 Enemies Dizzy',
    accentHex: 0x16a34a,
    glowHex: 0xbbf7d0,
  },
  {
    id: 'stinky_brick_boom',
    name: 'Brick Boom!',
    icon: '🧱',
    kind: 'special',
    companionId: 'stinky',
    shortDesc: 'Stinky tail-whips a brick tower!',
    activeBadge: '🧱 Brick Boom!',
    accentHex: 0x16a34a,
    glowHex: 0xbbf7d0,
  },
  {
    id: 'pinky_bff',
    name: "Pinky's BFF!",
    icon: '💖',
    kind: 'special',
    companionId: 'pinky',
    shortDesc: 'Befriends any minion to fight & high-five!',
    activeBadge: '💖 BFF Minion!',
    accentHex: 0xec4899,
    glowHex: 0xfbcfe8,
  },
] as const;

export const CONSUMABLE_BY_ID: Record<ConsumableItemId, ConsumableItemMeta> = {
  cozy_shield: CONSUMABLE_CATALOG[0],
  double_damage: CONSUMABLE_CATALOG[1],
  revive_kit: CONSUMABLE_CATALOG[2],
  freeze_enemies: CONSUMABLE_CATALOG[3],
  weak_enemies: CONSUMABLE_CATALOG[4],
  stinky_brick_boom: CONSUMABLE_CATALOG[5],
  pinky_bff: CONSUMABLE_CATALOG[6],
};

export const UPGRADE_BY_ID: Record<PersistentUpgradeId, PersistentUpgradeMeta> = {
  damage_boost: PERSISTENT_UPGRADE_CATALOG[0],
  velocity_boost: PERSISTENT_UPGRADE_CATALOG[1],
  max_hp_boost: PERSISTENT_UPGRADE_CATALOG[2],
};

export function createInitialUpgrades(): PersistentUpgradesState {
  return {
    damageLevel: 0,
    velocityLevel: 0,
    maxHpLevel: 0,
    superLaunchUnlocked: false,
  };
}

export function createStarterConsumables(): ConsumableInventory {
  return {
    cozy_shield: 1,
    double_damage: 1,
    revive_kit: 0,
    freeze_enemies: 1,
    weak_enemies: 0,
    stinky_brick_boom: 1,
    pinky_bff: 1,
  };
}

export function createEmptyConsumables(): ConsumableInventory {
  return {
    cozy_shield: 0,
    double_damage: 0,
    revive_kit: 0,
    freeze_enemies: 0,
    weak_enemies: 0,
    stinky_brick_boom: 0,
    pinky_bff: 0,
  };
}
