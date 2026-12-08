export interface SectorPreset {
  id: string;
  resourceLabel: string;
  resourcePlural: string;
  sessionLabel: string;
  weatherLabel: string;
  weatherReason: string;
  emoji: string;
}

export const sectorPresets: Record<string, SectorPreset> = {
  tennis: {
    id: 'tennis',
    resourceLabel: 'Court',
    resourcePlural: 'Courts',
    sessionLabel: 'Lesson',
    weatherLabel: 'Bad weather',
    weatherReason: 'Rain — courts unplayable',
    emoji: '🎾',
  },
  padel: {
    id: 'padel',
    resourceLabel: 'Court',
    resourcePlural: 'Courts',
    sessionLabel: 'Match',
    weatherLabel: 'Bad weather',
    weatherReason: 'Rain — courts unplayable',
    emoji: '🥎',
  },
  pilates: {
    id: 'pilates',
    resourceLabel: 'Studio',
    resourcePlural: 'Studios',
    sessionLabel: 'Class',
    weatherLabel: 'Studio unavailable',
    weatherReason: 'Studio unavailable',
    emoji: '🧘',
  },
  music: {
    id: 'music',
    resourceLabel: 'Room',
    resourcePlural: 'Rooms',
    sessionLabel: 'Lesson',
    weatherLabel: 'Room unavailable',
    weatherReason: 'Room unavailable',
    emoji: '🎼',
  },
  language: {
    id: 'language',
    resourceLabel: 'Room',
    resourcePlural: 'Rooms',
    sessionLabel: 'Class',
    weatherLabel: 'Room unavailable',
    weatherReason: 'Room unavailable',
    emoji: '🗣️',
  },
};

export function sectorPreset(sector: string | null | undefined): SectorPreset {
  return sectorPresets[sector ?? 'tennis'] ?? sectorPresets.tennis;
}
