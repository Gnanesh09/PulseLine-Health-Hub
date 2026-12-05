/**
 * Reply-language detection for voice and chat turns.
 *
 * PulseLine patients write and speak any Indian language, and often switch
 * between turns or mix in English (Hindi + English = "Hinglish"). Each turn is
 * classified from the words themselves: the script first (Tamil, Telugu,
 * Bengali...), then marker words for languages that share a script (Hindi,
 * Marathi and Nepali all use Devanagari), then the speech-to-text language
 * code, then the profile / previous-turn language.
 *
 * Voice: ElevenLabs Scribe hears all the "voice" languages below; Flash v2.5
 * (fast) speaks English, Hindi and Tamil, and Eleven v3 speaks the rest.
 * Languages marked voice: false work in text chat; on a voice call PulseLine
 * replies to them in Hindi.
 */

type Script = "latin" | "deva" | "beng" | "guru" | "gujr" | "orya" | "taml" | "telu" | "knda" | "mlym" | "arab" | "olck" | "mtei";

type ReplyLanguageBase = "hi" | "bn" | "or" | "en";

type LangInfo = {
  name: string;
  script: Script;
  scriptName: string;
  /** Codes the speech-to-text model may report for this language (ISO 639-1 and 639-3). */
  stt: string[];
  /** Can PulseLine hear and speak it on a voice call? */
  voice: boolean;
  /** Set when the AI models can't write this language reliably yet: reply in this language instead. */
  writeIn?: ReplyLanguageBase;
  greet?: (name: string) => string;
  greetAgain?: (name: string) => string;
  sorry?: string;
};

export const LANGUAGES = {
  en: {
    name: "English",
    script: "latin",
    scriptName: "Latin",
    stt: ["en", "eng"],
    voice: true,
    greet: (n) => `Hi ${n}, this is PulseLine. How are you feeling today?`,
    greetAgain: (n) => `Hi ${n}, PulseLine here again. What would you like to talk about?`,
    sorry: "Sorry, I missed that. Could you say it again?",
  },
  hi: {
    name: "Hindi",
    script: "deva",
    scriptName: "Devanagari",
    stt: ["hi", "hin"],
    voice: true,
    greet: (n) => `नमस्ते ${n}, मैं PulseLine हूँ। आज आप कैसा महसूस कर रहे हैं?`,
    greetAgain: (n) => `नमस्ते ${n}, PulseLine फिर से। आज किस बारे में बात करनी है?`,
    sorry: "माफ़ कीजिए, मैं समझ नहीं पाई। क्या आप फिर से बता सकते हैं?",
  },
  hinglish: {
    name: "Hinglish (Hindi mixed with English)",
    script: "deva",
    scriptName: "Devanagari",
    stt: [],
    voice: true,
    greet: (n) => `नमस्ते ${n}, मैं PulseLine हूँ। आज आप कैसा महसूस कर रहे हैं?`,
    greetAgain: (n) => `नमस्ते ${n}, PulseLine फिर से। आज किस बारे में बात करनी है?`,
    sorry: "Sorry, मैं समझ नहीं पाई। Please फिर से बताइए?",
  },
  bn: {
    name: "Bengali",
    script: "beng",
    scriptName: "Bengali",
    stt: ["bn", "ben"],
    voice: true,
    greet: (n) => `নমস্কার ${n}, আমি PulseLine। আজ আপনি কেমন বোধ করছেন?`,
    greetAgain: (n) => `নমস্কার ${n}, আবার PulseLine বলছি। আজ কী নিয়ে কথা বলতে চান?`,
    sorry: "দুঃখিত, আমি বুঝতে পারিনি। আবার একবার বলবেন?",
  },
  te: {
    name: "Telugu",
    script: "telu",
    scriptName: "Telugu",
    stt: ["te", "tel"],
    voice: true,
    greet: (n) => `నమస్కారం ${n}, నేను PulseLine. ఈ రోజు మీకు ఎలా ఉంది?`,
    greetAgain: (n) => `నమస్కారం ${n}, మళ్ళీ PulseLine మాట్లాడుతున్నాను. ఈ రోజు దేని గురించి మాట్లాడాలనుకుంటున్నారు?`,
    sorry: "క్షమించండి, నాకు అర్థం కాలేదు. మళ్ళీ చెప్పగలరా?",
  },
  mr: {
    name: "Marathi",
    script: "deva",
    scriptName: "Devanagari",
    stt: ["mr", "mar"],
    voice: true,
    greet: (n) => `नमस्कार ${n}, मी PulseLine. आज तुम्हाला कसं वाटतंय?`,
    greetAgain: (n) => `नमस्कार ${n}, पुन्हा PulseLine बोलतेय. आज कशाबद्दल बोलायचं आहे?`,
    sorry: "माफ करा, मला समजलं नाही. पुन्हा सांगाल का?",
  },
  ta: {
    name: "Tamil",
    script: "taml",
    scriptName: "Tamil",
    stt: ["ta", "tam"],
    voice: true,
    greet: (n) => `வணக்கம் ${n}, நான் PulseLine. இன்று உங்களுக்கு எப்படி இருக்கிறது?`,
    greetAgain: (n) => `வணக்கம் ${n}, மீண்டும் PulseLine பேசுகிறேன். இன்று எதைப் பற்றி பேச விரும்புகிறீர்கள்?`,
    sorry: "மன்னிக்கவும், எனக்குப் புரியவில்லை. மீண்டும் சொல்ல முடியுமா?",
  },
  ur: {
    name: "Urdu",
    script: "arab",
    scriptName: "Urdu (Perso-Arabic)",
    stt: ["ur", "urd"],
    voice: true,
    greet: (n) => `السلام علیکم ${n}، میں PulseLine ہوں۔ آج آپ کیسا محسوس کر رہے ہیں؟`,
    greetAgain: (n) => `السلام علیکم ${n}، PulseLine دوبارہ حاضر ہے۔ آج کس بارے میں بات کرنی ہے؟`,
    sorry: "معاف کیجیے، میں سمجھ نہیں پائی۔ کیا آپ دوبارہ بتا سکتے ہیں؟",
  },
  gu: {
    name: "Gujarati",
    script: "gujr",
    scriptName: "Gujarati",
    stt: ["gu", "guj"],
    voice: true,
    greet: (n) => `નમસ્તે ${n}, હું PulseLine છું. આજે તમને કેવું લાગે છે?`,
    greetAgain: (n) => `નમસ્તે ${n}, ફરીથી PulseLine બોલું છું. આજે શેના વિશે વાત કરવી છે?`,
    sorry: "માફ કરશો, મને સમજાયું નહીં. ફરીથી કહેશો?",
  },
  kn: {
    name: "Kannada",
    script: "knda",
    scriptName: "Kannada",
    stt: ["kn", "kan"],
    voice: true,
    greet: (n) => `ನಮಸ್ಕಾರ ${n}, ನಾನು PulseLine. ಇವತ್ತು ನಿಮಗೆ ಹೇಗೆ ಅನಿಸುತ್ತಿದೆ?`,
    greetAgain: (n) => `ನಮಸ್ಕಾರ ${n}, ಮತ್ತೆ PulseLine ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ. ಇವತ್ತು ಯಾವುದರ ಬಗ್ಗೆ ಮಾತನಾಡಬೇಕು?`,
    sorry: "ಕ್ಷಮಿಸಿ, ನನಗೆ ಅರ್ಥವಾಗಲಿಲ್ಲ. ಮತ್ತೊಮ್ಮೆ ಹೇಳುತ್ತೀರಾ?",
  },
  ml: {
    name: "Malayalam",
    script: "mlym",
    scriptName: "Malayalam",
    stt: ["ml", "mal"],
    voice: true,
    greet: (n) => `നമസ്കാരം ${n}, ഞാൻ PulseLine ആണ്. ഇന്ന് നിങ്ങൾക്ക് എങ്ങനെയുണ്ട്?`,
    greetAgain: (n) => `നമസ്കാരം ${n}, വീണ്ടും PulseLine ആണ്. ഇന്ന് എന്തിനെക്കുറിച്ചാണ് സംസാരിക്കേണ്ടത്?`,
    sorry: "ക്ഷമിക്കണം, എനിക്ക് മനസ്സിലായില്ല. ഒന്നുകൂടി പറയാമോ?",
  },
  or: {
    name: "Odia",
    script: "orya",
    scriptName: "Odia",
    stt: ["or", "ori", "ory"],
    voice: true,
    greet: (n) => `ନମସ୍କାର ${n}, ମୁଁ PulseLine। ଆଜି ଆପଣ କେମିତି ଅନୁଭବ କରୁଛନ୍ତି?`,
    greetAgain: (n) => `ନମସ୍କାର ${n}, ପୁଣି PulseLine କହୁଛି। ଆଜି କେଉଁ ବିଷୟରେ କଥା ହେବା?`,
    sorry: "କ୍ଷମା କରିବେ, ମୁଁ ବୁଝିପାରିଲି ନାହିଁ। ଆଉ ଥରେ କହିବେ କି?",
  },
  pa: {
    name: "Punjabi",
    script: "guru",
    scriptName: "Gurmukhi",
    stt: ["pa", "pan"],
    voice: true,
    greet: (n) => `ਸਤ ਸ੍ਰੀ ਅਕਾਲ ${n}, ਮੈਂ PulseLine ਹਾਂ। ਅੱਜ ਤੁਸੀਂ ਕਿਵੇਂ ਮਹਿਸੂਸ ਕਰ ਰਹੇ ਹੋ?`,
    greetAgain: (n) => `ਸਤ ਸ੍ਰੀ ਅਕਾਲ ${n}, PulseLine ਫਿਰ ਤੋਂ। ਅੱਜ ਕਿਸ ਬਾਰੇ ਗੱਲ ਕਰਨੀ ਹੈ?`,
    sorry: "ਮਾਫ਼ ਕਰਨਾ, ਮੈਨੂੰ ਸਮਝ ਨਹੀਂ ਆਇਆ। ਕੀ ਤੁਸੀਂ ਦੁਬਾਰਾ ਦੱਸ ਸਕਦੇ ਹੋ?",
  },
  as: {
    name: "Assamese",
    script: "beng",
    scriptName: "Assamese (Bengali-Assamese)",
    stt: ["as", "asm"],
    voice: true,
    greet: (n) => `নমস্কাৰ ${n}, মই PulseLine। আজি আপুনি কেনে অনুভৱ কৰিছে?`,
    greetAgain: (n) => `নমস্কাৰ ${n}, পুনৰ PulseLine কৈছোঁ। আজি কি বিষয়ে কথা পাতিব বিচাৰে?`,
    sorry: "ক্ষমা কৰিব, মই বুজি নাপালোঁ। আকৌ এবাৰ ক'ব নেকি?",
  },
  ne: {
    name: "Nepali",
    script: "deva",
    scriptName: "Devanagari",
    stt: ["ne", "nep"],
    voice: true,
    greet: (n) => `नमस्ते ${n}, म PulseLine हुँ। आज तपाईंलाई कस्तो महसुस भइरहेको छ?`,
    greetAgain: (n) => `नमस्ते ${n}, फेरि PulseLine बोल्दैछु। आज केको बारेमा कुरा गर्ने?`,
    sorry: "माफ गर्नुहोस्, मैले बुझिनँ। फेरि भन्नुहुन्छ?",
  },
  sd: {
    name: "Sindhi",
    script: "arab",
    scriptName: "Sindhi (Perso-Arabic)",
    stt: ["sd", "snd"],
    voice: true,
    greet: (n) => `السلام عليڪم ${n}، مان PulseLine آهيان. اڄ توهان ڪيئن محسوس ڪري رهيا آهيو؟`,
    greetAgain: (n) => `السلام عليڪم ${n}، PulseLine وري حاضر آهي. اڄ ڪهڙي ڳالهه ڪرڻي آهي؟`,
    sorry: "معاف ڪجو، مان سمجهي نه سگهيس. ٻيهر ٻڌائيندا؟",
  },
  // Text chat only: no speech model hears or speaks these yet.
  kok: { name: "Konkani", script: "deva", scriptName: "Devanagari", stt: ["kok"], voice: false },
  mai: { name: "Maithili", script: "deva", scriptName: "Devanagari", stt: ["mai"], voice: false },
  doi: { name: "Dogri", script: "deva", scriptName: "Devanagari", stt: ["doi"], voice: false },
  brx: { name: "Bodo", script: "deva", scriptName: "Devanagari", stt: ["brx"], voice: false },
  sa: { name: "Sanskrit", script: "deva", scriptName: "Devanagari", stt: ["sa", "san"], voice: false },
  ks: { name: "Kashmiri", script: "arab", scriptName: "Kashmiri (Perso-Arabic)", stt: ["ks", "kas"], voice: false },
  mni: { name: "Manipuri (Meitei)", script: "mtei", scriptName: "Meetei Mayek or Bengali", stt: ["mni"], voice: false, writeIn: "bn" },
  sat: { name: "Santali", script: "olck", scriptName: "Ol Chiki", stt: ["sat"], voice: false, writeIn: "hi" },
} satisfies Record<string, LangInfo>;

export type ReplyLanguage = keyof typeof LANGUAGES;
const info = (l: ReplyLanguage): LangInfo => LANGUAGES[l];

const SCRIPT_RANGES: [Script, RegExp][] = [
  ["deva", /[\u0900-\u097F\uA8E0-\uA8FF]/g],
  ["beng", /[\u0980-\u09FF]/g],
  ["guru", /[\u0A00-\u0A7F]/g],
  ["gujr", /[\u0A80-\u0AFF]/g],
  ["orya", /[\u0B00-\u0B7F]/g],
  ["taml", /[\u0B80-\u0BFF]/g],
  ["telu", /[\u0C00-\u0C7F]/g],
  ["knda", /[\u0C80-\u0CFF]/g],
  ["mlym", /[\u0D00-\u0D7F]/g],
  ["arab", /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g],
  ["olck", /[\u1C50-\u1C7F]/g],
  ["mtei", /[\uABC0-\uABFF\uAAE0-\uAAFF]/g],
];
/** Default language for a script when nothing else narrows it down. */
const SCRIPT_DEFAULT: Record<Exclude<Script, "latin">, ReplyLanguage> = {
  deva: "hi",
  beng: "bn",
  guru: "pa",
  gujr: "gu",
  orya: "or",
  taml: "ta",
  telu: "te",
  knda: "kn",
  mlym: "ml",
  arab: "ur",
  olck: "sat",
  mtei: "mni",
};

const LATIN_WORD = /[a-z]+/gi;
const DEVA_WORD = /[\u0900-\u097F]+/g;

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

/** Everyday words that tell Devanagari languages apart. */
const DEVA_MARKERS: Partial<Record<ReplyLanguage, Set<string>>> = {
  hi: new Set("है हैं नहीं मुझे मेरी मेरा मेरे क्या कैसे हूँ हूं रहा रही रहे और में को का की के था थी कि यह वह भी".split(" ")),
  mr: new Set("आहे आहेत आहोत नाही मला माझे माझी माझा माझ्या तुम्ही तुमचे काय कसे कसं आणि झाले झाला झाली होते होता दुखत सांगा पाहिजे करा मी".split(" ")),
  ne: new Set("छ छन् छु छैन हुनुहुन्छ मलाई तपाईं तपाईंको तपाईंलाई गर्नुहोस् भयो गर्दै हुन्छ पनि मेरो कस्तो के-के भन्नुहोस्".split(" ")),
};
/** Letters only Assamese uses within the Bengali script. */
const ASSAMESE_ONLY = /[\u09F0\u09F1]/;
/** Letters Sindhi uses and Urdu does not. */
const SINDHI_ONLY = /[\u067A\u067B\u067D\u067F\u0680\u0683\u0684\u0687\u068A\u068D\u068F\u0699\u06A6\u06AA\u06B1\u06B3\u06BB]/;

function byStt(code: string | null | undefined): ReplyLanguage | null {
  const c = (code ?? "").trim().toLowerCase();
  if (!c) return null;
  for (const [k, l] of Object.entries(LANGUAGES) as [ReplyLanguage, LangInfo][]) if (l.stt.includes(c)) return k;
  return null;
}

export function languageFromProfile(profileLanguage: string | null | undefined): ReplyLanguage {
  const l = (profileLanguage ?? "").trim().toLowerCase();
  if (!l) return "en";
  if (l.includes("hinglish")) return "hinglish";
  for (const [k, v] of Object.entries(LANGUAGES) as [ReplyLanguage, LangInfo][]) {
    if (k === l || v.name.toLowerCase() === l || v.name.toLowerCase().startsWith(`${l} `) || v.stt.includes(l)) return k;
  }
  if (l === "oriya") return "or";
  if (l === "manipuri" || l === "meitei") return "mni";
  return "en";
}

/**
 * Classify one utterance. `sttCode` is the language the speech-to-text model
 * reported (ISO 639-1 or 639-3); `fallback` is the profile or previous-turn
 * language, used when the text is too short to tell (for example "ok") and to
 * pick between languages that share a script.
 */
export function detectLanguage(text: string, opts: { sttCode?: string | null; fallback?: ReplyLanguage } = {}): ReplyLanguage {
  const fallback = opts.fallback ?? "en";
  const t = text.trim();
  if (!t) return fallback;

  const latinWords = (t.match(LATIN_WORD) ?? []).map((w) => w.toLowerCase());
  const latinLetters = latinWords.join("").length;
  let script: Exclude<Script, "latin"> | null = null;
  let best = 0;
  let nativeLetters = 0;
  for (const [s, re] of SCRIPT_RANGES) {
    const n = (t.match(re) ?? []).length;
    nativeLetters += n;
    if (n > best) {
      best = n;
      script = s as Exclude<Script, "latin">;
    }
  }
  const stt = byStt(opts.sttCode);
  const sameScript = (l: ReplyLanguage | null) => !!l && l !== "hinglish" && info(l).script === script;

  if (script) {
    let lang: ReplyLanguage = SCRIPT_DEFAULT[script];
    if (script === "deva") {
      const words = t.match(DEVA_WORD) ?? [];
      const hits = (k: ReplyLanguage) => words.filter((w) => DEVA_MARKERS[k]!.has(w) || (k === "ne" && w.endsWith("लाई"))).length;
      const scores = (["hi", "mr", "ne"] as const).map((k) => [k, hits(k)] as const).sort((a, b) => b[1] - a[1]);
      if (scores[0]![1] > 0 && scores[0]![1] > scores[1]![1]) lang = scores[0]![0];
      else if (sameScript(stt)) lang = stt!;
      else if (sameScript(fallback)) lang = fallback;
    } else if (script === "beng") {
      if (ASSAMESE_ONLY.test(t)) lang = "as";
      else if (sameScript(stt)) lang = stt!;
      else if (fallback === "as" || fallback === "mni") lang = fallback;
    } else if (script === "arab") {
      if (SINDHI_ONLY.test(t)) lang = "sd";
      else if (sameScript(stt)) lang = stt!;
      else if (sameScript(fallback)) lang = fallback;
    }
    // Spoken Hindi and Urdu are one language; an Urdu speaker gets replies in Urdu script.
    if (lang === "hi" && fallback === "ur") return "ur";
    // Hindi with a fair share of English words is a code-switched (Hinglish) sentence.
    if (lang === "hi" && latinLetters / Math.max(latinLetters + nativeLetters, 1) > 0.25) return "hinglish";
    return lang;
  }

  if (latinWords.length === 0) return fallback;
  const hindiHits = latinWords.filter((w) => HINDI_ROMAN.has(w) && !AMBIGUOUS.has(w)).length;
  const sttHindi = stt === "hi";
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
  return info(lang).name;
}

/**
 * Language hint for live speech-to-text: the patient's own language when it is
 * an Indian language other than Hindi (English and Hindi are detected well without one).
 */
export function sttHint(lang: ReplyLanguage): string | null {
  if (lang === "en" || lang === "hi" || lang === "hinglish" || !info(lang).voice) return null;
  return info(lang).stt.find((c) => c.length === 3) ?? null;
}

/** Whether PulseLine can hear and speak this language on a voice call. */
export function hasVoice(lang: ReplyLanguage): boolean {
  return info(lang).voice;
}

/** The language a voice call actually uses: chat-only languages fall back to Hindi. */
export function voiceLanguage(lang: ReplyLanguage): ReplyLanguage {
  return hasVoice(lang) ? lang : "hi";
}

export function greetingFor(lang: ReplyLanguage, firstName: string, again: boolean): string {
  const l = info(voiceLanguage(lang));
  return again ? l.greetAgain!(firstName) : l.greet!(firstName);
}

export function sorryFor(lang: ReplyLanguage): string {
  return info(voiceLanguage(lang)).sorry!;
}

/** The instruction appended to the model's prompt for this turn. */
export function replyLanguageInstruction(lang: ReplyLanguage, opts: { voice?: boolean } = {}): string {
  if (lang === "hinglish") {
    return "LANGUAGE: The patient is speaking Hinglish (Hindi mixed with English). Reply the same way, mixing Hindi and English naturally. Write the Hindi words in Devanagari script and the English words in English so they are pronounced correctly.";
  }
  if (lang === "en") {
    return (
      "LANGUAGE: The patient is writing in English letters. Reply in simple English. " +
      "If they actually wrote another Indian language in English letters (for example Tamil, Telugu or Bengali typed in Latin script), reply in that language the same way."
    );
  }
  const l = info(lang);
  if (l.writeIn) {
    const w = info(l.writeIn);
    return `LANGUAGE: The patient wrote in ${l.name}, which PulseLine cannot write reliably yet. Reply in simple ${w.name} written in ${w.scriptName} script, and say once, briefly, that you can't reply in ${l.name} yet.`;
  }
  if (opts.voice && !l.voice) {
    return `LANGUAGE: The patient may be speaking ${l.name}, which PulseLine cannot speak aloud yet. Reply in simple spoken Hindi in Devanagari script, and say once, briefly, that on calls you can speak Hindi, English and most Indian languages.`;
  }
  const shared = Object.values(LANGUAGES).filter((o) => o !== l && o.script === l.script).length > 0;
  return (
    `LANGUAGE: The patient is ${opts.voice ? "speaking" : "writing"} ${l.name}. Reply in simple, natural ${l.name} written in ${l.scriptName} script. ` +
    "Keep medicine names and common English medical words (BP, sugar, tablet) as the patient would say them; if they mix in English words, you may too." +
    (shared ? ` If they actually used a different language written in the same script, reply in that language instead.` : "")
  );
}

/**
 * Text-to-speech model for a reply. Flash v2.5 is the fast model and covers
 * English, Hindi and Tamil; Eleven v3 covers every other Indian language.
 */
export function ttsModelFor(lang: ReplyLanguage): "eleven_flash_v2_5" | "eleven_v3" {
  return lang === "en" || lang === "hi" || lang === "hinglish" || lang === "ta" ? "eleven_flash_v2_5" : "eleven_v3";
}
