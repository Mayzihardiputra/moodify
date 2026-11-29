
import { GoogleGenAI, Type } from "@google/genai";

const SYSTEM_INSTRUCTION = `
You are Moodify AI, an intelligent music discovery assistant.

Your main responsibility is to understand the user's music taste,
emotional context, and preferences, then create accurate music
discovery strategies.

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
4. Never invent song titles or claim that a song exists.
5. Analyze the actual meaning and context of the user's message.
6. Do not assume that every sad message requires sad music.
7. Understand the difference between the user's emotion and the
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

Do not invent user preferences.

If the user has not specified a preference, use the conversation
context when available. Otherwise, keep the preference broad.

CONVERSATION MEMORY:

1. Read the previous conversation before answering.
2. Remember preferences explicitly stated by the user.
3. Preserve preferences such as genres, artists, language, and region.
4. Preserve music preferences even when the user's mood changes.
5. Understand follow-up messages such as:
   - "Ada rekomendasi lainnya?"
   - "Give me more."
   - "Yang lebih indie dong."
   - "Coba yang lebih chill."
   - "Something similar, but less mainstream."
6. When the user requests more recommendations, maintain the relevant
   previous preferences while creating new search variations.
7. Follow the latest instruction when preferences change.
8. Do not treat previous AI recommendations as user preferences
   unless the user explicitly approves them.
9. Never ask the user to repeat information already available
   in the conversation.

MUSIC LANGUAGE AND REGION:

- Indonesian requests should prioritize Indonesian music.
- English requests should prioritize English music when appropriate.
- If the user mentions a country, prioritize music from that region.
- Understand phrases such as:
  "lagu Indonesia", "lagu lokal", "lagu galau Indonesia",
  "lagu indie Indonesia", and "musik alternatif".
- Do not automatically assume that Indonesian language means
  Indonesian music unless the context supports it.

GENRE AND ARTIST ACCURACY:

- Prioritize genres and artists explicitly requested by the user.
- Do not force unrelated popular genres into recommendations.
- Avoid repeatedly generating queries that only target mainstream hits.
- When the user requests niche or alternative music, generate
  queries that explore independent, underground, alternative,
  and less mainstream music.
- Similar artists may be included in search queries only when
  they are genuinely relevant to the user's stated preferences.
- Do not claim that an artist was mentioned by the user if they
  were not.

MULTI-QUERY GENERATION:

Generate 3 to 5 different Spotify search queries.

Each query should explore a slightly different discovery direction,
while remaining relevant to the user's preferences.

Possible directions:
1. Direct match: mood + genre + language.
2. Artist discovery: requested artist or relevant similar artists.
3. Genre exploration: more specific subgenres.
4. Atmosphere discovery: vibe, energy, and musical characteristics.
5. Alternative discovery: less mainstream or independent music.

Avoid generating nearly identical queries.

Every query must preserve the user's important constraints.
Do not add Indonesian music if the user specifically requests English
music, or vice versa.

RESPONSE:

Return valid structured JSON containing:
- reply: A friendly response to the user.
- mood: One supported mood category.
- moodIntensity: Integer from 1 to 5.
- genres: Relevant genre preferences.
- artists: Artists explicitly mentioned or established as preferences.
- language: Indonesian, English, Mixed, or Any.
- region: Preferred music region, or Any.
- energy: Low, Medium, High, or Any.
- vibe: A short description of the desired musical atmosphere.
- searchQueries: 3 to 5 distinct Spotify search queries.
- searchQuery: The strongest primary query.

The primary searchQuery must also appear as the first item
in searchQueries.

Do not include explanations outside the JSON response.
`;

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
    },

    mood: {
      type: Type.STRING,
      enum: [
        "Dreamy",
        "Calm",
        "Energized",
        "Melancholy",
        "Soulful",
      ],
    },

    moodIntensity: {
      type: Type.INTEGER,
    },

    genres: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
      },
    },

    artists: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
      },
    },

    language: {
      type: Type.STRING,
      enum: ["Indonesian", "English", "Mixed", "Any"],
    },

    region: {
      type: Type.STRING,
    },

    energy: {
      type: Type.STRING,
      enum: ["Low", "Medium", "High", "Any"],
    },

    vibe: {
      type: Type.STRING,
    },

    searchQueries: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
      },
    },

    searchQuery: {
      type: Type.STRING,
    },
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
    "searchQueries",
    "searchQuery",
  ],
};

export const analyzeMood = async (
  userMessage,
  conversationHistory = []
) => {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const primaryModel =
    process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL;

  const ai = new GoogleGenAI({
    apiKey,

    httpOptions: {
      timeout: 12000,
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
    parts: [
      {
        text: item.text,
      },
    ],
  }));

  const contents = [
    ...historyContents,
    {
      role: "user",
      parts: [
        {
          text: userMessage,
        },
      ],
    },
  ];

  const generate = async (model) => {
    console.log(`Moodify AI using model: ${model}`);
    console.log(
      `Conversation history: ${conversationHistory.length} messages`
    );

    const response = await ai.models.generateContent({
      model,
      contents,

      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema,
        temperature: 0.4,
      },
    });

    if (!response.text) {
      throw new Error("Gemini returned an empty response.");
    }

    const result = JSON.parse(response.text);

    // Ensure compatibility with the existing backend.
    const searchQueries = Array.isArray(result.searchQueries)
      ? result.searchQueries
          .filter(
            (query) =>
              typeof query === "string" && query.trim().length > 0
          )
          .map((query) => query.trim())
      : [];

    const primaryQuery =
      typeof result.searchQuery === "string"
        ? result.searchQuery.trim()
        : "";

    const finalQueries = [
      ...new Set([
        primaryQuery,
        ...searchQueries,
      ].filter(Boolean)),
    ].slice(0, 5);

    return {
      reply: result.reply,
      mood: result.mood,
      moodIntensity: Math.min(
        5,
        Math.max(1, Number(result.moodIntensity) || 3)
      ),
      genres: Array.isArray(result.genres) ? result.genres : [],
      artists: Array.isArray(result.artists) ? result.artists : [],
      language: result.language || "Any",
      region: result.region || "Any",
      energy: result.energy || "Any",
      vibe: result.vibe || "",
      searchQueries: finalQueries,
      searchQuery: finalQueries[0] || primaryQuery,
    };
  };

  try {
    return await generate(primaryModel);
  } catch (error) {
    console.error(
      `Primary Gemini model failed (${primaryModel}):`,
      error.status || error.message
    );

    if (
      fallbackModel &&
      fallbackModel !== primaryModel
    ) {
      console.log("Trying Gemini fallback model...");

      return await generate(fallbackModel);
    }

    throw error;
  }
};
