import generatedLexicon from "../../prompts/lexicon/lexicon.generated.json";
import type { WordTiming } from "./types";

const ROMAN_FALSE_FRIENDS = new Set([
  "the", "main", "mein", "me", "in", "is", "it", "to", "no", "so", "do", "go",
  "or", "par", "pe", "har", "had", "man", "hi", "ha", "na", "ya", "ye", "wo",
  "are", "am", "an", "as", "at", "by", "of", "on", "up", "us", "we", "he",
  "be", "hum", "tum", "log", "din", "kam", "kaam", "naam", "baat", "jab",
  "tab", "kab", "ab", "sab", "aur", "tha", "thi", "the", "kar", "karo", "hua",
  "hui", "hue", "gaya", "gayi", "gaye", "raha", "rahi", "rahe", "hai", "hain",
  "ho", "ki", "ka", "ke", "ko", "se", "ne", "ek", "koi", "kuch", "kya", "kiya",
  "mera", "meri", "mere", "tera", "teri", "tere", "apna", "apni", "apne",
  "aap", "un", "us", "is", "bhi", "nahi", "nahin", "magar", "lekin", "kyun",
  "bohat", "bahut", "acha", "theek", "phir", "abhi", "sirf", "bilkul", "waqt",
  "tarah", "jagah", "sath", "saath", "liye", "baad", "pehle", "aage", "peeche",
  "upar", "neeche", "andar", "bahar", "zyada", "ziyada", "chahiye", "chaah",
  "sakte", "sakta", "sakti", "padhe", "sabse", "doosri", "taraf", "ek",
]);

const ENGLISH_WORDS = new Set<string>([
  // Common code-switched English words in Hinglish
  "actually", "basically", "seriously", "literally", "obviously", "definitely",
  "probably", "honestly", "exactly", "really", "especially", "generally",
  "normally", "usually", "finally", "recently", "currently", "simply",
  "completely", "directly", "immediately", "automatically", "manually",
  "problem", "problems", "solution", "solutions", "system", "systems",
  "project", "projects", "business", "market", "marketing", "company",
  "companies", "product", "products", "service", "services", "quality",
  "feature", "features", "update", "updates", "version", "versions",
  "control", "block", "intelligent", "species", "america", "american",
  "satellite", "satellites", "sun", "rays", "bill", "gates", "energy",
  "future", "modern", "digital", "online", "offline", "social", "media",
  "content", "creator", "creators", "audience", "viral", "trending",
  "perfect", "simple", "normal", "special", "important", "different",
  "already", "because", "before", "after", "always", "never", "every",
  "everything", "something", "anything", "nothing", "people", "person",
  "friend", "friends", "family", "money", "price", "value", "power",
  "speed", "level", "point", "points", "start", "stop", "check", "test",
  "change", "create", "make", "build", "work", "time", "today", "tomorrow",
  "morning", "night", "world", "country", "city", "school", "college",
  "university", "office", "phone", "mobile", "laptop", "computer",
  "software", "hardware", "website", "websites", "app", "apps", "account",
  "accounts", "profile", "password", "message", "messages", "email",
  "call", "number", "numbers", "date", "list", "page", "pages", "link",
  "click", "button", "option", "options", "select", "filter", "search",
  "review", "error", "errors", "issue", "issues", "fix", "help", "support",
  "team", "group", "class", "course", "exam", "result", "results", "report",
  "data", "file", "files", "folder", "image", "images", "photo", "photos",
  "video", "videos", "audio", "voice", "music", "sound", "light", "dark",
  "line", "lines", "word", "words", "text", "title", "name", "caption",
  "captions", "subtitle", "subtitles", "template", "templates", "design",
  "font", "fonts", "color", "colors", "screen", "camera", "edit", "editor",
  "export", "import", "upload", "download", "share", "comment", "comments",
  "like", "subscribe", "channel", "follow", "followers", "reels", "shorts",
  "youtube", "instagram", "facebook", "whatsapp", "google", "tiktok",
  "internet", "wifi", "network", "server", "cloud", "model", "models",
  "language", "languages", "english", "hindi", "urdu", "hinglish",
  "script", "style", "styles", "animation", "animations", "preview",
  "settings", "default", "custom", "reset", "save", "delete", "copy",
  "paste", "apply", "lock", "unlock", "split", "merge", "highlight",
  "highlighted", "accurate", "accuracy", "spelling", "spellings", "grammar",
  "story", "stories", "post", "posts", "reel", "news", "tech", "technology",
  "science", "research", "study", "studies", "earth", "planet", "space",
  "climate", "global", "warming", "carbon", "solar", "nuclear", "electric",
  "battery", "engine", "machine", "robot", "robots", "human", "humans",
  "brain", "mind", "health", "fitness", "food", "water", "sleep", "stress",
  "focus", "habit", "habits", "goal", "goals", "plan", "plans", "strategy",
  "growth", "success", "mistake", "mistakes", "reason", "reasons", "fact",
  "facts", "truth", "idea", "ideas", "example", "examples", "detail",
  "details", "step", "steps", "process", "method", "trick", "tips",
  "guide", "tutorial", "training", "learning", "skill", "skills", "talent",
  "career", "job", "jobs", "salary", "income", "profit", "loss", "budget",
  "investment", "stock", "stocks", "crypto", "bank", "payment", "order",
  "delivery", "customer", "customers", "client", "clients", "user", "users",
  "brand", "brands", "logo", "banner", "thumbnail", "views", "watch",
  "live", "stream", "streaming", "record", "recording", "mic", "microphone",
  "speaker", "speakers", "frame", "frames", "second", "seconds", "minute",
  "minutes", "hour", "hours", "week", "month", "year", "years",
]);

for (const entry of [
  ...(generatedLexicon.english ?? []),
  ...(generatedLexicon.names ?? []),
]) {
  for (const tok of entry.canonical.toLowerCase().split(/\s+/)) {
    const clean = tok.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (clean.length >= 2 && !ROMAN_FALSE_FRIENDS.has(clean)) {
      ENGLISH_WORDS.add(clean);
    }
  }
}

const ENGLISH_SUFFIX_REGEX =
  /^[a-z]{4,}(?:tion|sion|ment|ness|ity|ous|ful|less|able|ible|ive|ary|ory|ing|ized|ised)$/i;

export function isHinglishMode(
  sourceLanguage?: string,
  outputScript?: string
): boolean {
  return sourceLanguage === "hinglish" || outputScript === "roman";
}

export function isRealEnglishWord(rawWord: string): boolean {
  const clean = rawWord.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  if (!clean || clean.length < 2) return false;
  if (!/^[A-Za-z0-9'-]+$/.test(clean)) return false;
  if (/^\d+$/.test(clean)) return false;

  const lower = clean.toLowerCase();
  if (ROMAN_FALSE_FRIENDS.has(lower)) return false;

  if (ENGLISH_WORDS.has(lower)) return true;

  // All-caps English acronyms (AI, API, PDF, USA, HD, etc.)
  if (/^[A-Z]{2,6}$/.test(clean)) return true;

  // Common English morphological suffixes (e.g. "generation", "controlling", "intelligent")
  if (ENGLISH_SUFFIX_REGEX.test(lower)) return true;

  return false;
}

export function markEnglishWordsInHinglish(
  words: WordTiming[],
  enabled: boolean
): WordTiming[] {
  if (!enabled) return words;
  return words.map((w) =>
    isRealEnglishWord(w.text) ? { ...w, emphasized: true } : w
  );
}
