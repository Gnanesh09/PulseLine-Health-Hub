// Regression check for reply-language detection across Indian languages (no network).
import { detectLanguage, languageFromProfile, type ReplyLanguage } from "../src/ai/language";
const cases: [string, ReplyLanguage, { fallback?: ReplyLanguage }?][] = [
  ["I have a headache since morning", "en"],
  ["मुझे सिर में दर्द है", "hi"],
  ["मला डोकं दुखत आहे", "mr"],
  ["मलाई टाउको दुखिरहेको छ", "ne"],
  ["Mujhe bukhar hai since kal", "hinglish"],
  ["আমার মাথা ব্যথা করছে", "bn"],
  ["মোৰ মূৰ বিষাইছে", "as"],
  ["నాకు తలనొప్పిగా ఉంది", "te"],
  ["எனக்கு தலைவலி இருக்கிறது", "ta"],
  ["ನನಗೆ ತಲೆನೋವು ಇದೆ", "kn"],
  ["എനിക്ക് തലവേദനയുണ്ട്", "ml"],
  ["મને માથું દુખે છે", "gu"],
  ["ਮੇਰੇ ਸਿਰ ਵਿੱਚ ਦਰਦ ਹੈ", "pa"],
  ["ମୋର ମୁଣ୍ଡ ବିନ୍ଧୁଛି", "or"],
  ["مجھے سر میں درد ہے", "ur"],
  ["منهنجو مٿو ڏکي ٿو", "sd"],
  ["ᱤᱧ ᱫᱚ ᱵᱚᱦᱚᱜ ᱦᱟᱥᱩ", "sat"],
  ["म्हाका तकली दुखता", "kok", { fallback: "kok" }],
  ["ok", "te", { fallback: "te" }],
  ["मुझे BP की tablet लेनी है but I forgot", "hinglish"],
];
let bad = 0;
for (const [t, want, o] of cases) { const got = detectLanguage(t, o ?? {}); if (got !== want) bad++; console.log(got === want ? "PASS" : "FAIL", want, got, t); }
for (const p of ["Telugu", "Odia", "Manipuri", "Hinglish", "Konkani", "French"]) console.log(p, languageFromProfile(p));
console.log(bad ? `${bad} failed` : "Language checks passed");
process.exit(bad ? 1 : 0);
