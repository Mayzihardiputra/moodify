
import express from "express";
import { analyzeMood } from "../services/aiService.js";
import { searchSpotifyTracks } from "../services/spotifyService.js";

const router = express.Router();

// Normalize text for comparison.
const normalize = (value = "") =>
  String(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

// Extract artist names from Spotify track data.
const getArtistNames = (track) => {
  if (Array.isArray(track.artists)) {
    return track.artists
      .map((artist) =>
        typeof artist === "string" ? artist : artist.name
      )
      .filter(Boolean);
  }

  if (typeof track.artist === "string") {
    return track.artist.split(",").map((name) => name.trim());
  }

  return [];
};

// Calculate relevance score using track metadata and user feedback.
const calculateTrackScore = (track, query, analysis, feedback = []) => {
  let score = 0;

  const trackName = normalize(track.name);
  const artistNames = getArtistNames(track).map(normalize);
  const searchableText = normalize(
    `${track.name || ""} ${track.artist || ""} ${track.album || ""} ${query}`
  );

  const normalizedQuery = normalize(query);
  const queryWords = normalizedQuery.split(" ").filter(Boolean);

  // Query relevance.
  const matchingWords = queryWords.filter((word) =>
    searchableText.includes(word)
  );

  if (queryWords.length > 0) {
    score += (matchingWords.length / queryWords.length) * 35;
  }

  // Explicit genre relevance.
  for (const genre of analysis.genres || []) {
    const normalizedGenre = normalize(genre);

    if (normalizedGenre && normalizedQuery.includes(normalizedGenre)) {
      score += 8;
    }
  }

  // Explicit artist preference from the current request.
  for (const artist of analysis.artists || []) {
    const normalizedArtist = normalize(artist);

    if (
      normalizedArtist &&
      artistNames.some((name) => name.includes(normalizedArtist))
    ) {
      score += 20;
    }
  }

  // Apply saved user feedback.
  for (const item of feedback) {
    const feedbackArtist = normalize(item.artist);

    const sameTrack =
      item.spotifyId &&
      String(track.spotifyId || track.id || "") === item.spotifyId;

    const sameTitle =
      normalize(item.title) &&
      trackName === normalize(item.title);

    const sameArtist =
      feedbackArtist &&
      artistNames.some(
        (name) =>
          name === feedbackArtist ||
          name.includes(feedbackArtist) ||
          feedbackArtist.includes(name)
      );

    if (item.value === "like") {
      if (sameTrack || sameTitle) {
        score += 12;
      } else if (sameArtist) {
        score += 10;
      }
    }

    if (item.value === "dislike") {
      if (sameTrack || sameTitle) {
        score -= 100;
      } else if (sameArtist) {
        score -= 25;
      }
    }
  }

  // Prefer tracks with usable metadata.
  if (track.name && track.artist) score += 5;
  if (track.spotifyUrl) score += 3;

  return { score, trackName };
};

// Validate and normalize feedback received from frontend.
const sanitizeFeedback = (feedback) => {
  if (!Array.isArray(feedback)) return [];

  return feedback
    .filter(
      (item) =>
        item &&
        ["like", "dislike"].includes(item.value) &&
        (
          typeof item.title === "string" ||
          typeof item.artist === "string" ||
          typeof item.spotifyId === "string"
        )
    )
    .slice(-30)
    .map((item) => ({
      value: item.value,
      spotifyId:
        typeof item.spotifyId === "string"
          ? item.spotifyId.slice(0, 100)
          : "",
      title:
        typeof item.title === "string"
          ? item.title.slice(0, 200)
          : "",
      artist:
        typeof item.artist === "string"
          ? item.artist.slice(0, 200)
          : "",
    }));
};

// Summarize feedback statistics.
const getFeedbackStats = (feedback) => ({
  total: feedback.length,
  liked: feedback.filter((item) => item.value === "like").length,
  disliked: feedback.filter((item) => item.value === "dislike").length,
});

// Remove duplicate Spotify tracks.
const removeDuplicateTracks = (tracks) => {
  const uniqueTracks = new Map();

  for (const track of tracks) {
    const key = track.spotifyId
      ? `id:${track.spotifyId}`
      : `name:${normalize(track.name)}-${normalize(track.artist)}`;

    if (!uniqueTracks.has(key)) {
      uniqueTracks.set(key, track);
    }
  }

  return [...uniqueTracks.values()];
};

// Rank tracks while limiting repeated artists.
const diversifyTracks = (tracks, limit = 10) => {
  const remaining = [...tracks].sort(
    (a, b) => b.relevanceScore - a.relevanceScore
  );

  const selected = [];
  const artistCounts = new Map();

  while (remaining.length > 0 && selected.length < limit) {
    let bestIndex = -1;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const artists = remaining[i].artistNames;

      const repetitionPenalty = artists.reduce(
        (total, artist) =>
          total + (artistCounts.get(normalize(artist)) || 0),
        0
      );

      const adjustedScore =
        remaining[i].relevanceScore - repetitionPenalty * 18;

      if (adjustedScore > bestScore) {
        bestScore = adjustedScore;
        bestIndex = i;
      }
    }

    if (bestIndex === -1) break;

    const [track] = remaining.splice(bestIndex, 1);

    selected.push(track);

    for (const artist of track.artistNames) {
      const key = normalize(artist);

      artistCounts.set(
        key,
        (artistCounts.get(key) || 0) + 1
      );
    }
  }

  return selected.map((track) => {
    const {
      relevanceScore,
      artistNames,
      ...cleanTrack
    } = track;

    return cleanTrack;
  });
};

// Search multiple Spotify queries concurrently.
const searchMultipleQueries = async (
  queries,
  analysis,
  feedback = []
) => {
  const uniqueQueries = [
    ...new Set(
      queries
        .filter(
          (query) =>
            typeof query === "string" && query.trim()
        )
        .map((query) => query.trim())
    ),
  ].slice(0, 5);

  const results = await Promise.allSettled(
    uniqueQueries.map(async (query) => {
      const tracks = await searchSpotifyTracks(query);

      return { query, tracks };
    })
  );

  const collectedTracks = [];

  results.forEach((result) => {
    if (result.status !== "fulfilled") {
      console.error(
        "Spotify query failed:",
        result.reason?.message || result.reason
      );

      return;
    }

    const { query, tracks } = result.value;

    for (const track of tracks) {
      const { score } = calculateTrackScore(
        track,
        query,
        analysis,
        feedback
      );

      collectedTracks.push({
        ...track,
        artistNames: getArtistNames(track),
        relevanceScore: score,
      });
    }
  });

  const uniqueTracks = removeDuplicateTracks(collectedTracks);

  return {
    tracks: diversifyTracks(uniqueTracks, 10),
    queries: uniqueQueries,
    totalFound: collectedTracks.length,
    uniqueFound: uniqueTracks.length,
    successfulQueries: results.filter(
      (result) => result.status === "fulfilled"
    ).length,
  };
};

// POST /api/ai/analyze
router.post("/analyze", async (req, res) => {
  const startTime = Date.now();

  try {
    const {
      message,
      history = [],
      feedback: rawFeedback = [],
    } = req.body || {};

    // Validate user message.
    if (
      !message ||
      typeof message !== "string" ||
      !message.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter your mood or feelings.",
      });
    }

    if (message.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Message must not exceed 1000 characters.",
      });
    }

    // Validate conversation history.
    if (!Array.isArray(history)) {
      return res.status(400).json({
        success: false,
        message: "Invalid conversation history.",
      });
    }

    const validHistory = history
      .filter(
        (item) =>
          item &&
          ["user", "assistant"].includes(item.role) &&
          typeof item.text === "string" &&
          item.text.trim().length > 0
      )
      .slice(-10)
      .map((item) => ({
        role: item.role,
        text: item.text.slice(0, 1000),
      }));

    // Process user feedback.
    const feedback = sanitizeFeedback(rawFeedback);
    const feedbackStats = getFeedbackStats(feedback);

    console.log("\n========== MOODIFY AI REQUEST ==========");
    console.log("User message:", message.trim());
    console.log("Conversation history:", validHistory.length);
    console.log("User feedback:", feedbackStats);
    console.log("AI request started...");

    // Step 1: Analyze user intent using Gemini.
    const geminiStart = Date.now();

    const analysis = await analyzeMood(
      message.trim(),
      validHistory
    );

    const geminiTime = Date.now() - geminiStart;

    console.log(`Gemini completed in: ${geminiTime}ms`);
    console.log("Detected mood:", analysis.mood);
    console.log("Mood intensity:", analysis.moodIntensity);
    console.log("Genres:", analysis.genres);
    console.log("Artists:", analysis.artists);
    console.log("Language:", analysis.language);
    console.log("Energy:", analysis.energy);
    console.log("Vibe:", analysis.vibe);
    console.log("Search queries:", analysis.searchQueries);

    // Step 2: Search Spotify with multiple queries.
    const spotifyStart = Date.now();

    const queries =
      analysis.searchQueries?.length > 0
        ? analysis.searchQueries
        : [analysis.searchQuery];

    const recommendationResult = await searchMultipleQueries(
      queries,
      analysis,
      feedback
    );

    const spotifyTime = Date.now() - spotifyStart;

    const tracks = recommendationResult.tracks;

    console.log(`Spotify completed in: ${spotifyTime}ms`);
    console.log("Total tracks collected:", recommendationResult.totalFound);
    console.log("Unique tracks:", recommendationResult.uniqueFound);
    console.log("Successful queries:", recommendationResult.successfulQueries);
    console.log("Final recommendations:", tracks.length);
    console.log("Feedback applied:", feedbackStats);

    // Step 3: Performance.
    const totalTime = Date.now() - startTime;

    console.log(`Total processing time: ${totalTime}ms`);
    console.log("========== REQUEST COMPLETED ==========\n");

    // Step 4: Return recommendations and analysis.
    return res.status(200).json({
      success: true,

      data: {
        reply: analysis.reply,
        mood: analysis.mood,
        moodIntensity: analysis.moodIntensity,
        genres: analysis.genres,
        artists: analysis.artists,
        language: analysis.language,
        region: analysis.region,
        energy: analysis.energy,
        vibe: analysis.vibe,
        searchQuery: analysis.searchQuery,
        searchQueries: recommendationResult.queries,
        tracks,

        recommendationStats: {
          totalFound: recommendationResult.totalFound,
          uniqueFound: recommendationResult.uniqueFound,
          recommended: tracks.length,
          successfulQueries: recommendationResult.successfulQueries,
          feedbackApplied: feedbackStats,
        },

        performance: {
          geminiTime,
          spotifyTime,
          totalTime,
        },
      },
    });

  } catch (error) {
    const totalTime = Date.now() - startTime;

    const status = Number(
      error.status ||
      error.code ||
      error.response?.status ||
      500
    );

    console.error("\n========== MOODIFY AI ERROR ==========");
    console.error(
      "Error:",
      error.response?.data || error.message
    );
    console.error(`Failed after: ${totalTime}ms`);
    console.error("=======================================\n");

    if ([408, 429, 500, 502, 503, 504].includes(status)) {
      return res.status(status).json({
        success: false,
        message:
          "Moodify AI is temporarily busy. Please try again in a moment.",
        performance: {
          totalTime,
        },
      });
    }

    return res.status(500).json({
      success: false,
      message:
        "Something went wrong while processing your music recommendation.",
      performance: {
        totalTime,
      },
    });
  }
});

export default router;
