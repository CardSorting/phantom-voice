
export function chunkText(text: string, maxLength: number = 12000): string[] {
  if (!text) return [];
  
  // Sanitize text to remove control characters but keep normal whitespace/punctuation
  const cleanText = text.replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, "").trim();
  if (!cleanText) return [];

  const chunks: string[] = [];
  
  // Normalize newlines
  const normalizedText = cleanText.replace(/\r\n/g, '\n').trim();
  
  // Split by double newlines (paragraphs) to preserve structure
  const paragraphs = normalizedText.split(/\n\s*\n/);

  for (const para of paragraphs) {
    if (para.length <= maxLength) {
      if (para.trim()) chunks.push(para.trim());
      continue;
    }

    const sentences = para.match(/[^.!?]+([.!?]+["']?|$)/g) || [para];
    let currentChunk = '';
    
    for (const sentence of sentences) {
      const trimmedSentence = sentence.trim();
      if (!trimmedSentence) continue;

      if (trimmedSentence.length > maxLength) {
         if (currentChunk.trim()) {
             chunks.push(currentChunk.trim());
             currentChunk = '';
         }
         
         const subParts = trimmedSentence.match(/[^,;:]+([,;:]+|$)/g) || [trimmedSentence];
         for (const subPart of subParts) {
             if (subPart.length > maxLength) {
                 const hardChunks = subPart.match(new RegExp(`.{1,${maxLength}}`, 'g')) || [subPart];
                 for (const hardChunk of hardChunks) {
                     chunks.push(hardChunk.trim());
                 }
             } else {
                 const potentialLength = currentChunk.length + (currentChunk ? 1 : 0) + subPart.trim().length;
                 if (potentialLength > maxLength) {
                     if (currentChunk.trim()) chunks.push(currentChunk.trim());
                     currentChunk = subPart.trim();
                 } else {
                     currentChunk += (currentChunk ? ' ' : '') + subPart.trim();
                 }
             }
         }
         continue;
      }

      const potentialLength = currentChunk.length + (currentChunk ? 1 : 0) + trimmedSentence.length;
      if (potentialLength > maxLength) {
        if (currentChunk.trim()) chunks.push(currentChunk.trim());
        currentChunk = trimmedSentence;
      } else {
        currentChunk += (currentChunk ? ' ' : '') + trimmedSentence;
      }
    }
    
    if (currentChunk.trim()) {
      chunks.push(currentChunk.trim());
    }
  }

  return chunks;
}

/**
 * Groups dialogue turns into large batches for Multi-Speaker TTS processing.
 * Using a higher limit of turns and characters to significantly reduce API roundtrips.
 */
import { DialogueTurn } from '../types';

export function batchDialogue(turns: DialogueTurn[], maxTurns = 30, maxChars = 12000): DialogueTurn[][] {
    const batches: DialogueTurn[][] = [];
    let currentBatch: DialogueTurn[] = [];
    let currentChars = 0;

    for (const turn of turns) {
        if (currentBatch.length >= maxTurns || (currentChars + turn.text.length) > maxChars) {
            batches.push(currentBatch);
            currentBatch = [];
            currentChars = 0;
        }
        currentBatch.push(turn);
        currentChars += turn.text.length;
    }

    if (currentBatch.length > 0) {
        batches.push(currentBatch);
    }

    return batches;
}
