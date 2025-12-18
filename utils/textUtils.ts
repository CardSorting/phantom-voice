
export function chunkText(text: string, maxLength: number = 200): string[] {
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
    // If paragraph is short enough, keep it
    if (para.length <= maxLength) {
      // Only add if it has some alphanumeric content to avoid sending just "." or "?"
      if (para.trim() && /[a-zA-Z0-9]/.test(para)) {
          chunks.push(para.trim());
      }
      continue;
    }

    // Split by sentence endings.
    const sentences = para.match(/[^.!?]+([.!?]+["']?|$)/g) || [para];
    
    let currentChunk = '';
    
    for (const sentence of sentences) {
      const trimmedSentence = sentence.trim();
      if (!trimmedSentence) continue;

      // Check if the sentence itself is massive (larger than limit)
      if (trimmedSentence.length > maxLength) {
         // Flush current chunk if exists
         if (currentChunk.trim() && /[a-zA-Z0-9]/.test(currentChunk)) {
             chunks.push(currentChunk.trim());
             currentChunk = '';
         }
         
         // Split massive sentence by commas, semicolons, or colons
         const subParts = trimmedSentence.match(/[^,;:]+([,;:]+|$)/g) || [trimmedSentence];
         
         for (const subPart of subParts) {
             // If sub-part is still too long, hard chop
             if (subPart.length > maxLength) {
                 const hardChunks = subPart.match(new RegExp(`.{1,${maxLength}}`, 'g')) || [subPart];
                 for (const hardChunk of hardChunks) {
                     if (hardChunk.trim() && /[a-zA-Z0-9]/.test(hardChunk)) {
                        chunks.push(hardChunk.trim());
                     }
                 }
             } else {
                 // Accumulate sub-parts
                 const potentialLength = currentChunk.length + (currentChunk ? 1 : 0) + subPart.trim().length;
                 if (potentialLength > maxLength) {
                     if (currentChunk.trim() && /[a-zA-Z0-9]/.test(currentChunk)) {
                        chunks.push(currentChunk.trim());
                     }
                     currentChunk = subPart.trim();
                 } else {
                     currentChunk += (currentChunk ? ' ' : '') + subPart.trim();
                 }
             }
         }
         continue;
      }

      // Normal accumulation
      const potentialLength = currentChunk.length + (currentChunk ? 1 : 0) + trimmedSentence.length;
      
      if (potentialLength > maxLength) {
        if (currentChunk.trim() && /[a-zA-Z0-9]/.test(currentChunk)) {
            chunks.push(currentChunk.trim());
        }
        currentChunk = trimmedSentence;
      } else {
        currentChunk += (currentChunk ? ' ' : '') + trimmedSentence;
      }
    }
    
    if (currentChunk.trim() && /[a-zA-Z0-9]/.test(currentChunk)) {
      chunks.push(currentChunk.trim());
    }
  }

  return chunks;
}
