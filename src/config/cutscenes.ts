import { assetUrl } from './assetUrl.ts';
import type { RoomTheme } from '../types/game.ts';

export type BubbleTailDirection = 'bottom-left' | 'bottom-center' | 'bottom-right';

export interface CutsceneSpeechBubble {
  speaker: string;
  text: string;
  tone?: 'hero' | 'villain' | 'shout';
  /** Percentage X/Y placement inside the panel so the bubble sits right near the speaker */
  leftPct: number;
  topPct: number;
  maxWidthPct: number;
  tail: BubbleTailDirection;
}

export interface CutscenePanelDef {
  narration?: string;
  bubbles: CutsceneSpeechBubble[];
}

export interface CutsceneDef {
  id: RoomTheme;
  chapterLabel: string;
  title: string;
  setting: string;
  imageUrl: string;
  panelCount: 2 | 3;
  panels: CutscenePanelDef[];
}

export const LEVEL_CUTSCENES: Record<RoomTheme, CutsceneDef> = {
  bedroom: {
    id: 'bedroom',
    chapterLabel: 'Level 1',
    title: "Giraffe's Big Adventure",
    setting: "Cecilia's Bedroom",
    imageUrl: assetUrl('assets/cutscenes/cutscene_level1.jpg'),
    panelCount: 2,
    panels: [
      {
        narration:
          "Giraffe awakes to find Cecilia's room trashed, and Cecilia is missing!",
        bubbles: [
          {
            speaker: 'Stinky',
            text: 'What happened?',
            tone: 'hero',
            leftPct: 44,
            topPct: 24,
            maxWidthPct: 40,
            tail: 'bottom-right',
          },
          {
            speaker: 'Pinky',
            text: 'Where is Cecilia?',
            tone: 'hero',
            leftPct: 56,
            topPct: 43,
            maxWidthPct: 41,
            tail: 'bottom-right',
          },
        ],
      },
      {
        bubbles: [
          {
            speaker: 'Giraffe',
            text: 'We need to find Liv Liv and Cecilia. I have a feeling Mrs. Hass is behind this!',
            tone: 'hero',
            leftPct: 4,
            topPct: 4,
            maxWidthPct: 62,
            tail: 'bottom-center',
          },
        ],
      },
    ],
  },

  kitchen: {
    id: 'kitchen',
    chapterLabel: 'Level 2',
    title: 'Down to the Kitchen!',
    setting: 'Climbing down the stairs to the kitchen',
    imageUrl: assetUrl('assets/cutscenes/cutscene_level2.jpg'),
    panelCount: 3,
    panels: [
      {
        narration:
          'Our three toy heroes climb down the stairs and find their friend Liv Liv!',
        bubbles: [
          {
            speaker: 'Heroes',
            text: 'Liv Liv, we are so happy to see you!',
            tone: 'shout',
            leftPct: 4,
            topPct: 16,
            maxWidthPct: 76,
            tail: 'bottom-left',
          },
          {
            speaker: 'Giraffe',
            text: 'Liv Liv, what happened?',
            tone: 'hero',
            leftPct: 42,
            topPct: 35,
            maxWidthPct: 55,
            tail: 'bottom-left',
          },
        ],
      },
      {
        bubbles: [
          {
            speaker: 'Liv Liv',
            text: "Mrs. Hass snuck in Cecilia's room and took a big dump. Then she grabbed Cecilia and ran downstairs!",
            tone: 'hero',
            leftPct: 4,
            topPct: 4,
            maxWidthPct: 92,
            tail: 'bottom-left',
          },
        ],
      },
      {
        bubbles: [
          {
            speaker: 'Pinky',
            text: 'That creepy-eyed old bag!',
            tone: 'shout',
            leftPct: 4,
            topPct: 8,
            maxWidthPct: 68,
            tail: 'bottom-left',
          },
          {
            speaker: 'Stinky',
            text: "Don't worry, Cecilia, we are coming to the rescue!",
            tone: 'shout',
            leftPct: 20,
            topPct: 26,
            maxWidthPct: 76,
            tail: 'bottom-right',
          },
        ],
      },
    ],
  },

  family_room: {
    id: 'family_room',
    chapterLabel: 'Level 3',
    title: 'The Squishy Nightmare!',
    setting: 'Family Room',
    imageUrl: assetUrl('assets/cutscenes/cutscene_level3.jpg'),
    panelCount: 3,
    panels: [
      {
        narration:
          'Our heroes walk into the Family Room, only to see the terrifying figure of Pink Oogi — a squishy, quivering, hairy nightmare!',
        bubbles: [
          {
            speaker: 'Pink Oogi',
            text: 'Ha ha ha!',
            tone: 'villain',
            leftPct: 48,
            topPct: 23,
            maxWidthPct: 46,
            tail: 'bottom-right',
          },
        ],
      },
      {
        bubbles: [
          {
            speaker: 'Pink Oogi',
            text: 'Mrs. Hass has collected all the scariest squishy toys in this house, and promised to free us from this crazy family if we allow her to escape with her prisoner, Cecilia!',
            tone: 'villain',
            leftPct: 4,
            topPct: 3,
            maxWidthPct: 92,
            tail: 'bottom-center',
          },
        ],
      },
      {
        bubbles: [
          {
            speaker: 'Liv Liv',
            text: 'You will never stop us, you creep!',
            tone: 'shout',
            leftPct: 16,
            topPct: 18,
            maxWidthPct: 78,
            tail: 'bottom-center',
          },
        ],
      },
    ],
  },

  dining_room: {
    id: 'dining_room',
    chapterLabel: 'Final Level',
    title: 'Showdown with Mrs. Hass!',
    setting: 'Dining Room',
    imageUrl: assetUrl('assets/cutscenes/cutscene_level4.jpg'),
    panelCount: 3,
    panels: [
      {
        bubbles: [
          {
            speaker: 'Mrs. Hass',
            text: "Cecilia's stupid stuffies! How did you dumb butts get past my guards?",
            tone: 'villain',
            leftPct: 14,
            topPct: 5,
            maxWidthPct: 82,
            tail: 'bottom-center',
          },
        ],
      },
      {
        bubbles: [
          {
            speaker: 'Giraffe',
            text: 'Mrs. Hass, you picked the wrong stuffed animals to mess with!',
            tone: 'hero',
            leftPct: 4,
            topPct: 4,
            maxWidthPct: 84,
            tail: 'bottom-left',
          },
          {
            speaker: 'Liv Liv',
            text: 'Yeah, feel the wrath of my dirty diaper!',
            tone: 'shout',
            leftPct: 20,
            topPct: 25,
            maxWidthPct: 76,
            tail: 'bottom-center',
          },
        ],
      },
      {
        bubbles: [
          {
            speaker: 'Mrs. Hass',
            text: "Alright you jerks! When I'm done with you, you will be in the dumpster, and Cecilia will be rubbing the warts on my feet! HA HA HA!",
            tone: 'villain',
            leftPct: 4,
            topPct: 3,
            maxWidthPct: 92,
            tail: 'bottom-center',
          },
        ],
      },
    ],
  },
};

export function getCutsceneForRoomTheme(theme: RoomTheme): CutsceneDef {
  return LEVEL_CUTSCENES[theme] ?? LEVEL_CUTSCENES.bedroom;
}
