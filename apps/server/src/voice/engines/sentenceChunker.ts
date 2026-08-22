// ============================================================
// voice/engines/sentenceChunker.ts — Streaming Sentence Chunker
// with Early-Clause Acceleration for Sub-Second TTFA
// ============================================================

/**
 * SentenceChunker aggregates streaming LLM token deltas and
 * splits them at sentence boundaries (English and Indian languages).
 * 
 * Features:
 *  - Early-clause acceleration: Emits the very first chunk on clause boundaries
 *    (',', ';', ':', '-', '!') or 4+ words so TTS starts synthesizing in ~200-300ms.
 *  - Subsequent chunks use full sentence delimiters for natural speech cadence.
 */
export class SentenceChunker {
  private buffer: string = "";
  private onSentence: (sentence: string) => void;
  private isFirstChunk: boolean = true;

  // First clause delimiter regex (includes comma and colon for faster first chunk)
  private firstClauseRegex = /([^,;:?!|\n।]+[,;:?!|\n।]+)/g;
  // Full sentence delimiter regex (. ? ! \n and devanagari purna viram ।)
  private sentenceDelimiterRegex = /([^.?!|\n।]+[.?!|\n।]+)/g;

  constructor(onSentence: (sentence: string) => void) {
    this.onSentence = onSentence;
  }

  /**
   * Push a streaming text delta into the buffer.
   * Emits completed sentence/clause chunks via callback.
   */
  push(delta: string): void {
    this.buffer += delta;

    if (this.isFirstChunk) {
      // Check if first clause boundary is met with at least 8 chars or 2 words
      this.firstClauseRegex.lastIndex = 0;
      const match = this.firstClauseRegex.exec(this.buffer);
      if (match) {
        const clause = match[1]?.trim();
        if (clause && clause.length >= 6) {
          this.isFirstChunk = false;
          this.onSentence(clause);
          this.buffer = this.buffer.slice(this.firstClauseRegex.lastIndex);
          return;
        }
      }
      // If buffer is already 30+ chars, emit to avoid latency stall
      if (this.buffer.length >= 35) {
        const lastSpace = this.buffer.lastIndexOf(" ");
        if (lastSpace > 15) {
          const chunk = this.buffer.slice(0, lastSpace).trim();
          if (chunk) {
            this.isFirstChunk = false;
            this.onSentence(chunk);
            this.buffer = this.buffer.slice(lastSpace + 1);
            return;
          }
        }
      }
    }

    let match: RegExpExecArray | null;
    let lastIndex = 0;

    this.sentenceDelimiterRegex.lastIndex = 0;
    while ((match = this.sentenceDelimiterRegex.exec(this.buffer)) !== null) {
      const sentence = match[1]?.trim();
      if (sentence && sentence.length > 0) {
        this.isFirstChunk = false;
        this.onSentence(sentence);
      }
      lastIndex = this.sentenceDelimiterRegex.lastIndex;
    }

    if (lastIndex > 0) {
      this.buffer = this.buffer.slice(lastIndex);
    }
  }

  /**
   * Flush any remaining trailing text in the buffer when LLM stream finishes.
   */
  flush(): void {
    const remaining = this.buffer.trim();
    if (remaining.length > 0) {
      this.onSentence(remaining);
      this.buffer = "";
    }
    this.isFirstChunk = true;
  }

  /**
   * Reset buffer state.
   */
  reset(): void {
    this.buffer = "";
    this.isFirstChunk = true;
  }
}
