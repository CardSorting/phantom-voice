
import { GoogleGenAI, Modality } from "@google/genai";
import { VoiceName } from '../types';

const MAX_RETRIES = 5;

export class GeminiService {
  private client: GoogleGenAI;

  constructor() {
    // API key should be in process.env.API_KEY
    if (!process.env.API_KEY) {
      console.warn("API Key is missing. The app will fail to generate content.");
    }
    this.client = new GoogleGenAI({ apiKey: process.env.API_KEY });
  }

  async generateSpeech(text: string, voice: VoiceName): Promise<string> {
    if (!text.trim()) {
      throw new Error("Script cannot be empty");
    }

    let lastError: any;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        const response = await this.client.models.generateContent({
          model: "gemini-2.5-flash-preview-tts",
          contents: [{ parts: [{ text: text }] }],
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: voice },
              },
            },
          },
        });

        const candidate = response.candidates?.[0];
        const audioData = candidate?.content?.parts?.[0]?.inlineData?.data;

        if (!audioData) {
          // Check if the model blocked the content
          if (candidate?.finishReason && candidate.finishReason !== 'STOP') {
             // Do not retry on safety blocks, as the result will be the same
             throw new Error(`Generation blocked by safety filters. Reason: ${candidate.finishReason}`);
          }
          // If reason is STOP (or undefined) but no data, it's a glitch. Throw error to trigger retry.
          throw new Error("No audio data returned from Gemini API");
        }

        return audioData;

      } catch (error: any) {
        console.warn(`Gemini TTS Attempt ${attempt}/${MAX_RETRIES} failed:`, error);
        lastError = error;
        
        // Retry on 429 (Quota), 500/503 (Server), generic network errors, or empty responses
        const isRetryable = 
            error.status === 429 ||
            error.status === 500 || 
            error.status === 503 || 
            (error.message && (
                error.message.includes('Internal error') ||
                error.message.includes('xhr error') ||
                error.message.includes('upstream') ||
                error.message.includes('quota') || 
                error.message.includes('RESOURCE_EXHAUSTED') ||
                error.message.includes('No audio data') // Retry empty responses
            )) && !error.message.includes('blocked by safety'); // Explicitly exclude safety blocks

        if (attempt < MAX_RETRIES && isRetryable) {
          // Exponential backoff
          const baseDelay = error.status === 429 ? 15000 : 2000;
          const delay = Math.pow(2, attempt - 1) * baseDelay;
          
          console.log(`Retrying in ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay));
        } else {
            if (!isRetryable) throw error;
        }
      }
    }

    throw lastError || new Error("Failed to generate speech after multiple attempts");
  }
}

export const geminiService = new GeminiService();
