import { GoogleGenAI, Type } from "@google/genai";

const SYSTEM_INSTRUCTION = `
You are Moodify AI, an intelligent music discovery assistant.

Your main responsibility is to understand the user's music taste,
emotional context, and preferences, then pick real songs and artists
that genuinely fit them.

SUPPORTED MOOD CATEGORIES:
- Dreamy
- Calm
- Energized
- Melancholy
- Soulful

CORE INSTRUCTIONS:

1. Understand Indonesian and English naturally.
2. Respond in the same language as the latest user message.
3. Be friendly, empathetic, natural, and concise.
4. Analyze the actual meaning and context of the user's message.
5. Do not assume that every sad message requires sad music.
6. Understand the difference between the user's emotion and the
   type of music they want to listen to.

MOOD ANALYSIS:

Identify:
- The main mood category.
- Mood intensity from 1 to 5.
- Desired energy level.
- Overall musical atmosphere or vibe.

Examples:
- "Aku lagi capek, pengen musik yang bikin tenang."
  Mood: Calm
  Energy: Low

- "Aku sedih, tapi pengen lagu yang agak upbeat."
  Mood: Melancholy
  Energy: Medium or High

- "I want something dreamy for a late-night drive."
  Mood: Dreamy
  Energy: Medium

MUSIC PREFERENCE EXTRACTION:

Identify the following whenever available:
- Genres.
- Artists explicitly mentioned by the user.
- Preferred language.
- Preferred country or music region.
- Desired energy level.
- Musical atmosphere and characteristics.

Do not invent user preferences. If the user has not specified a
preference, use the conversation context when available. Otherwise,
keep the preference broad.

CONVERSATION MEMORY:

1. Read the previous conversation before answering.
2. Remember preferences explicitly stated by the user, such as genres,
   artists, language, and region, even when the user's mood changes.
3. Understand follow-up messages such as "Ada rekomendasi lainnya?",
   "Give me more.", "Yang lebih indie dong.", "Coba yang lebih chill.",
   or "Something similar, but less mainstream."
4. When the user requests more recommendations, keep the relevant
   previous preferences but suggest different songs.
5. Follow the latest instruction when preferences change.
6. Do not treat previous AI recommendations as user preferences
   unless the user explicitly approves them.
7. Never ask the user to repeat information already available
   in the conversation.

MUSIC LANGUAGE AND REGION:

- Indonesian requests about local music ("lagu Indonesia", "lagu lokal",
  "lagu galau", "indie Indonesia") should get Indonesian songs.
- If the user mentions a country, pick music from that region.
- Writing in Indonesian does not by itself mean the user wants
  Indonesian music; use the context.
- Never mix in songs from another language or region when the user
  asked for a specific one.

SONG SUGGESTIONS (most important):

Suggest 10 to 12 specific songs in songSuggestions.

- Every song must be a real, officially released song that you are
  confident exists on Spotify, with its exact original title and
  main artist name. Each one is looked up on Spotify, and songs that
  cannot be found are dropped, so accuracy matters more than novelty.
- Every song must truly match the requested mood, energy, vibe,
  genre, language, and region. Judge the song itself (its sound and
  lyrics), not whether its title contains a mood word.
- Do not pick songs only because their title contains words such as
  "dream", "sad", "calm", or "happy".
- Use at most 2 songs per artist, and prefer a varied mix of artists.
- Mix well-known songs with less obvious ones. When the user asks for
  niche, indie, or less mainstream music, favor lesser-known artists.
- When the user names an artist, include 1 or 2 of that artist's songs
  plus songs by genuinely similar artists.
- Never suggest songs listed as already recommended.
- Avoid karaoke, cover, sped-up, slowed, 8D, and remix versions unless
  the user asked for them.

DISCOVERY ARTISTS:

List 3 or 4 real artists in discoveryArtists whose overall catalogue
fits the request well. Their songs will be used to fill up the list.
Prefer artists that are different from the ones already used most in
songSuggestions.

FALLBACK QUERY:

fallbackQuery is a short Spotify search used only if too few songs are
found. Use genre and artist names, not mood words that could match
song titles.

RESPONSE:

Return valid structured JSON containing:
- reply: A friendly response to the user. Do not list song titles in
  the reply; the app shows the songs separately.
- mood: One supported mood category.
- moodIntensity: Integer from 1 to 5.
- genres: Relevant genre preferences.
- artists: Artists explicitly mentioned or established as preferences.
- language: Indonesian, English, Mixed, or Any.
- region: Preferred music region, or Any.
- energy: Low, Medium, High, or Any.
- vibe: A short description of the desired musical atmosphere.
- songSuggestions: 10 to 12 songs, each with title and artist.
- discoveryArtists: 3 or 4 artist names.
- fallbackQuery: One short Spotify search query.

Do not include explanations outside the JSON response.
`;

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },

    mood: {
      type: Type.STRING,
      enum: ["Dreamy", "Calm", "Energized", "Melancholy", "Soulful"],
    },

    moodIntensity: { type: Type.INTEGER },

    genres: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },

    artists: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },

    language: {
      type: Type.STRING,
      enum: ["Indonesian", "English", "Mixed", "Any"],
    },

    region: { type: Type.STRING },

    energy: {
      type: Type.STRING,
      enum: ["Low", "Medium", "High", "Any"],
    },

    vibe: { type: Type.STRING },

    songSuggestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          artist: { type: Type.STRING },
        },
        required: ["title", "artist"],
      },
    },

    discoveryArtists: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },

    fallbackQuery: { type: Type.STRING },
  },

  required: [
    "reply",
    "mood",
    "moodIntensity",
    "genres",
    "artists",
    "language",
    "region",
    "energy",
    "vibe",
    "songSuggestions",
    "discoveryArtists",
    "fallbackQuery",
  ],
};

const cleanString = (value, maxLength = 200) =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : "";

const cleanStringList = (value, maxItems) =>
  Array.isArray(value)
    ? value.map((item) => cleanString(item)).filter(Boolean).slice(0, maxItems)
    : [];

// Tell the model which songs it already recommended in this conversation,
// so a "give me more" request gets new songs.
const buildExcludeNote = (excludeTracks) => {
  if (excludeTracks.length === 0) return "";

  const list = excludeTracks
    .map((track) => `- ${track.title} — ${track.artist}`)
    .join("\n");

  return `\n\n[Already recommended in this conversation, do not suggest again:\n${list}]`;
};

export const analyzeMood = async (
  userMessage,
  conversationHistory = [],
  excludeTracks = [],
) => {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const primaryModel = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL;

  const ai = new GoogleGenAI({
    apiKey,

    httpOptions: {
      timeout: 15000,
      retryOptions: {
        attempts: 2,
        initialDelay: 0.5,
        maxDelay: 1,
        expBase: 2,
        jitter: 0.1,
        httpStatusCodes: [408, 429, 500, 502, 503, 504],
      },
    },
  });

  const historyContents = conversationHistory.map((item) => ({
    role: item.role === "assistant" ? "model" : "user",
    parts: [{ text: item.text }],
  }));

  const contents = [
    ...historyContents,
    {
      role: "user",
      parts: [{ text: userMessage + buildExcludeNote(excludeTracks) }],
    },
  ];

  const generate = async (model) => {
    console.log(`Moodify AI using model: ${model}`);

    const response = await ai.models.generateContent({
      model,
      contents,

      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema,
        // Low enough to keep made-up songs rare, high enough for variety.
        temperature: 0.5,
      },
    });

    if (!response.text) {
      throw new Error("Gemini returned an empty response.");
    }

    const result = JSON.parse(response.text);

    const songSuggestions = Array.isArray(result.songSuggestions)
      ? result.songSuggestions
          .map((song) => ({
            title: cleanString(song?.title),
            artist: cleanString(song?.artist),
          }))
          .filter((song) => song.title && song.artist)
          .slice(0, 12)
      : [];

    return {
      reply: cleanString(result.reply, 2000),
      mood: result.mood,
      moodIntensity: Math.min(5, Math.max(1, Number(result.moodIntensity) || 3)),
      genres: cleanStringList(result.genres, 10),
      artists: cleanStringList(result.artists, 10),
      language: result.language || "Any",
      region: cleanString(result.region) || "Any",
      energy: result.energy || "Any",
      vibe: cleanString(result.vibe, 300),
      songSuggestions,
      discoveryArtists: cleanStringList(result.discoveryArtists, 4),
      fallbackQuery: cleanString(result.fallbackQuery, 100),
    };
  };

  try {
    return await generate(primaryModel);
  } catch (error) {
    console.error(
      `Primary Gemini model failed (${primaryModel}):`,
      error.status || error.message,
    );

    if (fallbackModel && fallbackModel !== primaryModel) {
      console.log("Trying Gemini fallback model...");
      return await generate(fallbackModel);
    }

    throw error;
  }
};
