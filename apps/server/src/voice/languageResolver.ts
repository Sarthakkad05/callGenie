// ============================================================
// voice/languageResolver.ts — Dynamic Indian language resolution
// ============================================================

export type SupportedLanguage =
  | "hi-IN" // Hindi
  | "mr-IN" // Marathi
  | "gu-IN" // Gujarati
  | "ta-IN" // Tamil
  | "te-IN" // Telugu
  | "kn-IN" // Kannada
  | "bn-IN" // Bengali
  | "pa-IN" // Punjabi
  | "ml-IN" // Malayalam
  | "or-IN" // Odia
  | "en-IN" // Indian English
  | "en-US" // US English
  | "en-GB" // UK English
  | "en-AU"; // Australian English

/**
 * Determines the appropriate BCP-47 language tag for an incoming caller
 * based on their E.164 phone number prefix and optional business preferences.
 */
export function getLanguageForCaller(
  phoneNumber: string,
  preferredLanguage?: SupportedLanguage
): SupportedLanguage {
  if (preferredLanguage) {
    return preferredLanguage;
  }

  if (!phoneNumber.startsWith("+")) {
    return "hi-IN";
  }

  // India numbers (+91) default to Hindi/Indian bilingual
  if (phoneNumber.startsWith("+91")) return "hi-IN";
  if (phoneNumber.startsWith("+44")) return "en-GB";
  if (phoneNumber.startsWith("+61")) return "en-AU";
  if (phoneNumber.startsWith("+1")) return "en-US";

  return "en-IN";
}

/**
 * Detect language from transcript text (e.g. Devanagari, Marathi-specific markers, Tamil, etc.)
 */
export function detectLanguageFromTranscript(text: string): SupportedLanguage | null {
  if (!text) return null;

  // Devanagari script range: \u0900-\u097F
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  if (hasDevanagari) {
    // Marathi specific markers: आहे, नाही, काय, कसं, करा, पाहिजे, मला, उद्या, धन्यवाद
    if (/\b(आहे|नाही|काय|कसं|करा|पाहिजे|मला|उद्या|माझं|हवं|होय)\b/i.test(text)) {
      return "mr-IN";
    }
    return "hi-IN";
  }

  // Gujarati: \u0A80-\u0AFF
  if (/[\u0A80-\u0AFF]/.test(text)) return "gu-IN";
  // Tamil: \u0B80-\u0BFF
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta-IN";
  // Telugu: \u0C00-\u0C7F
  if (/[\u0C00-\u0C7F]/.test(text)) return "te-IN";
  // Kannada: \u0C80-\u0CFF
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn-IN";
  // Bengali: \u0980-\u09FF
  if (/[\u0980-\u09FF]/.test(text)) return "bn-IN";

  return null;
}
