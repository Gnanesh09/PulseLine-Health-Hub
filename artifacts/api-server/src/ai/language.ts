/**
 * Reply-language detection for voice and chat turns.
 *
 * PulseLine patients speak English, Hindi, or a mix of both ("Hinglish"),
 * often switching between turns. Each turn is classified from the words
 * themselves (script + common Hindi words written in Latin letters), with
 * the speech-to-text language code and the profile language as hints.
 */
export type ReplyLanguage = "en" | "hi" | "hinglish";

const DEVANAGARI = /[\u0900-\u097F]/g;
const LATIN_WORD = /[a-z]+/gi;

/** Frequent Hindi words as Indians type or transcribe them in Latin script. */
const HINDI_ROMAN = new Set(
  (
    "hai hain ho hoon hu tha thi the raha rahi rahe kya kyu kyun kaise kab kahan kitna kitni kitne " +
    "mujhe mujhko mera meri mere mein main hum humko hamara tum tumhe aap aapka aapki apna apni " +
    "nahi nahin nhi haan han ji accha acha theek thik thoda zyada bahut bohot sab kuch koi " +
    "aur ya lekin par pe se ko ka ki ke ne bhi toh to wala wali abhi kal aaj parso subah shaam raat " +
    "dard bukhar khansi sardi chakkar ulti dawai dawa goli sar pet dil saans pair haath " +
    "karo karna kar karke kariye batao bataiye bolo dekho chahiye sakta sakti lagta lagti " +
    "hua hui gaya gayi diya liya doctor sahab beta bhaiya didi namaste dhanyavaad shukriya"
  ).split(/\s+/),
);

/** Words shared with English that say nothing about Hindi on their own. */
const AMBIGUOUS = new Set(["to", "main", "par", "the", "pe", "kar", "ho", "hu", "ya", "ji", "doctor", "sab", "han"]);

export function languageFromProfile(profileLanguage: string | null | undefined): ReplyLanguage {
  const l = (profileLanguage ?? "").trim().toLowerCase();
  if (l.startsWith("hindi") || l === "hi") return "hi";
  if (l.includes("hinglish")) return "hinglish";
  return "en";
}

/**
 * Classify one utterance. `sttCode` is the language the speech-to-text model
 * reported (ISO 639-1 or 639-3); `fallback` is used when the text is too short
 * to tell (for example "ok" or "yes").
 */
export function detectLanguage(text: string, opts: { sttCode?: string | null; fallback?: ReplyLanguage } = {}): ReplyLanguage {
  const fallback = opts.fallback ?? "en";
  const t = text.trim();
  if (!t) return fallback;

  const deva = (t.match(DEVANAGARI) ?? []).length;
  const latinWords = (t.match(LATIN_WORD) ?? []).map((w) => w.toLowerCase());
  const letters = deva + latinWords.join("").length;
  if (deva > 0) {
    // Devanagari with a fair share of English words is a code-switched sentence.
    const englishShare = latinWords.join("").length / Math.max(letters, 1);
    return englishShare > 0.25 ? "hinglish" : "hi";
  }

  const hindiHits = latinWords.filter((w) => HINDI_ROMAN.has(w) && !AMBIGUOUS.has(w)).length;
  const code = (opts.sttCode ?? "").toLowerCase();
  const sttHindi = code === "hi" || code === "hin";
  if (latinWords.length === 0) return fallback;
  if (hindiHits >= 2 || (hindiHits >= 1 && latinWords.length <= 4) || (sttHindi && hindiHits >= 1)) {
    // Mostly Hindi words in Latin letters, with or without English mixed in.
    return "hinglish";
  }
  // "ok", "yes please": too short to tell from the words alone, so the
  // speech-to-text code for this same utterance decides, then the call's language.
  if (latinWords.length <= 2) return sttHindi ? "hinglish" : fallback;
  // Three or more Latin words with no Hindi among them is English, whatever the code says.
  return "en";
}

export function languageName(lang: ReplyLanguage): string {
  return lang === "hi" ? "Hindi" : lang === "hinglish" ? "Hinglish (Hindi mixed with English)" : "English";
}

/** The instruction appended to the model's prompt for this turn. */
export function replyLanguageInstruction(lang: ReplyLanguage): string {
  if (lang === "hi") {
    return "LANGUAGE: The patient is speaking Hindi. Reply in simple spoken Hindi written in Devanagari script. Keep medicine names and common English medical words (BP, sugar, tablet) as the patient would say them.";
  }
  if (lang === "hinglish") {
    return "LANGUAGE: The patient is speaking Hinglish (Hindi mixed with English). Reply the same way, mixing Hindi and English naturally. Write the Hindi words in Devanagari script and the English words in English so they are pronounced correctly.";
  }
  return "LANGUAGE: The patient is speaking English. Reply in simple English.";
}
