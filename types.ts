
export enum VoiceName {
  Puck = 'Puck',
  Charon = 'Charon',
  Kore = 'Kore',
  Fenrir = 'Fenrir',
  Zephyr = 'Zephyr',
}

export type PodcastMode = 'solo' | 'duo';

export interface DialogueTurn {
  id: string;
  speaker: 'A' | 'B';
  text: string;
}

export interface PodcastSegment {
  id: number;
  text: string;
  status: 'pending' | 'generating' | 'completed' | 'error';
  voiceId?: VoiceName; // Specific voice for this segment (used in Duo mode)
}

export interface PodcastState {
  mode: PodcastMode;
  script: string; // For Solo mode
  duoScript: DialogueTurn[]; // For Duo mode
  voiceAssignments: {
    speakerA: VoiceName;
    speakerB: VoiceName;
  };
  isGenerating: boolean;
  segments: PodcastSegment[];
  combinedAudioUrl: string | null;
  combinedAudioBlob: Blob | null;
  error: string | null;
}

export interface VoiceOption {
  id: VoiceName;
  name: string;
  description: string;
  gender: 'Male' | 'Female';
}

export const VOICE_OPTIONS: VoiceOption[] = [
  { id: VoiceName.Puck, name: 'Puck', description: 'Energetic & clear', gender: 'Male' },
  { id: VoiceName.Charon, name: 'Charon', description: 'Deep & authoritative', gender: 'Male' },
  { id: VoiceName.Kore, name: 'Kore', description: 'Calm & soothing', gender: 'Female' },
  { id: VoiceName.Fenrir, name: 'Fenrir', description: 'Strong & intense', gender: 'Male' },
  { id: VoiceName.Zephyr, name: 'Zephyr', description: 'Soft & gentle', gender: 'Female' },
];
