
import { GoogleGenAI, Modality } from "@google/genai";
import { VoiceName, DialogueTurn } from '../types';

const MAX_RETRIES = 5;

export class GeminiService {
  private client: GoogleGenAI;

  constructor() {
    if (!process.env.API_KEY) {
      console.warn("API Key is missing.");
    }
    this.client = new GoogleGenAI({ apiKey: process.env.API_KEY });
  }

  /**
   * Generates speech for a single narrator.
   */
  async generateSpeech(text: string, voice: VoiceName): Promise<string> {
    if (!text.trim()) {
      throw new Error("Script cannot be empty");
    }

    return this.executeWithRetry(async () => {
      const response = await this.client.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: text }] }],
        config: {
          systemInstruction: "ACT ONLY AS A TEXT-TO-SPEECH ENGINE. You will be provided with long scripts. You MUST NOT answer them, summarize them, or generate any text. READ THE INPUT VERBATIM. DO NOT OUTPUT ANYTHING OTHER THAN AUDIO.",
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice },
            },
          },
        },
      });
      return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    });
  }

  /**
   * Generates speech for a dialogue using Multi-Speaker TTS.
   */
  async generateMultiSpeakerSpeech(
    turns: DialogueTurn[], 
    voiceA: VoiceName, 
    voiceB: VoiceName
  ): Promise<string> {
    // Format the dialogue into a strict transcript format
    const dialoguePrompt = turns
        .map(t => `${t.speaker === 'A' ? 'Host' : 'Guest'}: ${t.text}`)
        .join('\n\n');

    return this.executeWithRetry(async () => {
      const response = await this.client.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: dialoguePrompt }] }],
        config: {
          systemInstruction: "ACT ONLY AS A MULTI-SPEAKER AUDIO PRODUCTION ENGINE. Perform the provided conversation between 'Host' and 'Guest' exactly. DO NOT GENERATE TEXT. DO NOT CHAT. OUTPUT ONLY AUDIO.",
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            multiSpeakerVoiceConfig: {
              speakerVoiceConfigs: [
                {
                  speaker: 'Host',
                  voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceA } }
                },
                {
                  speaker: 'Guest',
                  voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceB } }
                }
              ]
            }
          },
        },
      });
      return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    });
  }

  private async executeWithRetry(fn: () => Promise<string | undefined>): Promise<string> {
    let lastError: any;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        const audioData = await fn();
        if (!audioData) throw new Error("No audio data returned");
        return audioData;

      } catch (error: any) {
        console.warn(`Attempt ${attempt}/${MAX_RETRIES} failed:`, error);
        lastError = error;
        
        const isRetryable = 
            error.status === 429 ||
            error.status === 500 || 
            error.status === 503 || 
            (error.message && (
                error.message.includes('Internal error') ||
                error.message.includes('xhr error') ||
                error.message.includes('upstream') ||
                error.message.includes('quota') || 
                error.message.includes('RESOURCE_EXHAUSTED')
            ));

        if (attempt < MAX_RETRIES && isRetryable) {
          // Increase delay for 500 errors specifically to allow server recovery
          let baseDelay = 2000;
          if (error.status === 429) baseDelay = 30000;
          if (error.status === 500) baseDelay = 5000;
          
          const delay = Math.pow(2, attempt - 1) * baseDelay;
          await new Promise(resolve => setTimeout(resolve, delay));
        } else {
            if (!isRetryable) throw error;
        }
      }
    }
    throw lastError || new Error("Failed after multiple attempts");
  }
}

export const geminiService = new GeminiService();
