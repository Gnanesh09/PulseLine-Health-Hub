/**
 * Central place for every environment variable the API reads.
 *
 * PulseLine must boot with NO secrets at all (Scaler requirement): every
 * external key is optional, and features that need a missing key degrade
 * to a "key not set" state instead of crashing.
 */
function opt(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim().length > 0 ? v.trim() : undefined;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 8080),

  /** Signs session JWTs. A development default is used when unset. */
  sessionSecret: opt("SESSION_SECRET") ?? opt("JWT_SECRET") ?? "pulseline-dev-secret-change-me",
  sessionSecretIsDefault: !opt("SESSION_SECRET") && !opt("JWT_SECRET"),

  /** Password for admin@pulseline.com — required before production mode can be enabled. */
  adminPassword: opt("PULSELINE_ADMIN_PASSWORD"),
  adminEmail: "admin@pulseline.com",

  /** Starting mode for a fresh database (the live value is stored in system_settings). */
  defaultMode: (opt("PULSELINE_DEFAULT_MODE") === "production" ? "production" : "test") as
    | "test"
    | "production",

  groqApiKey: opt("GROQ_API_KEY"),
  /** ElevenLabs: in-app voice (live calls, voice notes, spoken replies). */
  elevenlabsApiKey: opt("ELEVENLABS_API_KEY"),
  /** Optional ElevenLabs voice id for in-app voice (defaults to a multilingual voice that speaks English and Hindi). */
  elevenlabsVoiceId: opt("ELEVENLABS_VOICE_ID"),
  pineconeApiKey: opt("PINECONE_API_KEY"),
  /** Address search / reverse geocoding. Free public OpenStreetMap Nominatim unless a self-hosted one is set. */
  nominatimUrl: (opt("NOMINATIM_URL") ?? "https://nominatim.openstreetmap.org").replace(/\/$/, ""),
  pineconeIndex: opt("PINECONE_INDEX") ?? "pulseline-records",
  supabaseUrl: opt("SUPABASE_URL"),

  /** ImageKit stores uploaded report photos/PDFs as private files. Without it, files go to Postgres. */
  imagekitPrivateKey: opt("IMAGEKIT_PRIVATE_KEY"),
  imagekitPublicKey: opt("IMAGEKIT_PUBLIC_KEY"),
  imagekitUrlEndpoint: opt("IMAGEKIT_URL_ENDPOINT")?.replace(/\/+$/, ""),

  /**
   * Bolna (real phone calls with an AI agent). Up to three accounts; when one
   * is rate-limited, busy or out of credit the next one places the call.
   */
  bolnaKeys: [opt("BOLNA_API_KEY_1") ?? opt("BOLNA_API_KEY"), opt("BOLNA_API_KEY_2"), opt("BOLNA_API_KEY_3")]
    .map((key, i) => (key ? { slot: i + 1, key } : null))
    .filter((k): k is { slot: number; key: string } => k !== null),
  /** Optional ElevenLabs voice id for phone calls (defaults to a multilingual Indian voice). */
  bolnaVoiceId: opt("BOLNA_VOICE_ID"),
  bolnaVoiceName: opt("BOLNA_VOICE_NAME"),
  /**
   * Public https base URL of this deployment (for example https://pulseline.example.com).
   * Only needed so Bolna can reach PulseLine during a call (live tools + status webhook).
   * Without it calls still work: PulseLine polls Bolna for results.
   */
  publicUrl: opt("PULSELINE_PUBLIC_URL")?.replace(/\/+$/, ""),

  /** Set to "false" to disable the in-process background worker. */
  workerEnabled: opt("WORKER_ENABLED") !== "false",
  /** Set to "false" to skip demo data seeding on an empty database. */
  seedDemo: opt("SEED_DEMO_DATA") !== "false",

  /** Per file. One upload ("send") holds up to `maxUploadFiles` files. */
  maxUploadBytes: 20 * 1024 * 1024,
  maxUploadFiles: 10,
};

export type ServiceInfo = { name: string; configured: boolean; purpose: string; envVar: string };

export function serviceStatus(): ServiceInfo[] {
  return [
    { name: "Groq LLMs", configured: !!env.groqApiKey, purpose: "Agents, OCR, triage, summaries, evals", envVar: "GROQ_API_KEY" },
    { name: "ElevenLabs", configured: !!env.elevenlabsApiKey, purpose: "Voice: live calls, speech-to-text and text-to-speech", envVar: "ELEVENLABS_API_KEY" },
    { name: "Pinecone", configured: !!env.pineconeApiKey, purpose: "Vector search over health records (falls back to keyword search)", envVar: "PINECONE_API_KEY" },
    { name: "ImageKit", configured: !!(env.imagekitPrivateKey && env.imagekitUrlEndpoint), purpose: "Stores report photos and PDFs (falls back to the database)", envVar: "IMAGEKIT_PRIVATE_KEY" },
    { name: "Bolna phone calls", configured: env.bolnaKeys.length > 0, purpose: `Real AI phone calls (${env.bolnaKeys.length}/3 accounts set)`, envVar: "BOLNA_API_KEY_1" },
    { name: "Admin password", configured: !!env.adminPassword, purpose: "Required to enable production mode", envVar: "PULSELINE_ADMIN_PASSWORD" },
    { name: "Session secret", configured: !env.sessionSecretIsDefault, purpose: "Signs login sessions", envVar: "SESSION_SECRET" },
  ];
}
