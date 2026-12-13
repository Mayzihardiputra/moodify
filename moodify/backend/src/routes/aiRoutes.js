import express from "express";
import { analyzeMood } from "../services/aiService.js";
import { buildRecommendations } from "../services/recommendationService.js";

const router = express.Router();

const cleanString = (value, maxLength = 200) =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : "";

// Validate and normalize feedback received from frontend.
const sanitizeFeedback = (feedback) => {
  if (!Array.isArray(feedback)) return [];

  return feedback
    .filter(
      (item) =>
        item &&
        ["like", "dislike"].includes(item.value) &&
        (typeof item.title === "string" ||
          typeof item.artist === "string" ||
          typeof item.spotifyId === "string"),
    )
    .slice(-30)
    .map((item) => ({
      value: item.value,
      spotifyId: cleanString(item.spotifyId, 100),
      title: cleanString(item.title),
      artist: cleanString(item.artist),
    }));
};

// Tracks already recommended in this conversation, so "give me more"
// returns new songs.
const sanitizeExcludeTracks = (tracks) => {
  if (!Array.isArray(tracks)) return [];

  return tracks
    .filter((track) => track && typeof track === "object")
    .slice(-50)
    .map((track) => ({
      spotifyId: cleanString(track.spotifyId, 100),
      name: cleanString(track.title || track.name),
      artist: cleanString(track.artist),
    }))
    .filter((track) => track.spotifyId || (track.name && track.artist));
};

const getFeedbackStats = (feedback) => ({
  total: feedback.length,
  liked: feedback.filter((item) => item.value === "like").length,
  disliked: feedback.filter((item) => item.value === "dislike").length,
});

// POST /api/ai/analyze
router.post("/analyze", async (req, res) => {
  const startTime = Date.now();

  try {
    const {
      message,
      history = [],
      feedback: rawFeedback = [],
      excludeTracks: rawExcludeTracks = [],
    } = req.body || {};

    // Validate user message.
    if (!message || typeof message !== "string" || !message.trim()) {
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
          item.text.trim().length > 0,
      )
      .slice(-10)
      .map((item) => ({
        role: item.role,
        text: item.text.slice(0, 1000),
      }));

    const userMessage = message.trim();
    const feedback = sanitizeFeedback(rawFeedback);
    const feedbackStats = getFeedbackStats(feedback);
    const excludeTracks = sanitizeExcludeTracks(rawExcludeTracks);

    console.log("\n========== MOODIFY AI REQUEST ==========");
    console.log("User message:", userMessage);
    console.log("Conversation history:", validHistory.length);
    console.log("Excluded tracks:", excludeTracks.length);
    console.log("User feedback:", feedbackStats);

    // Step 1: Gemini understands the request and picks songs and artists.
    const geminiStart = Date.now();

    const analysis = await analyzeMood(userMessage, validHistory, excludeTracks);

    const geminiTime = Date.now() - geminiStart;

    console.log(`Gemini completed in: ${geminiTime}ms`);
    console.log("Detected mood:", analysis.mood, `(${analysis.energy})`);
    console.log(
      "Song suggestions:",
      analysis.songSuggestions.map((song) => `${song.title} — ${song.artist}`),
    );
    console.log("Discovery artists:", analysis.discoveryArtists);

    // Step 2: Spotify confirms the songs exist and fills up the list.
    const spotifyStart = Date.now();

    const { tracks, stats } = await buildRecommendations(analysis, {
      feedback,
      excludeTracks,
      // What the user wrote, used to allow remixes, covers, etc. on request.
      requestText: [
        userMessage,
        ...validHistory
          .filter((item) => item.role === "user")
          .map((item) => item.text),
      ].join(" "),
    });

    const spotifyTime = Date.now() - spotifyStart;
    const totalTime = Date.now() - startTime;

    console.log(`Spotify completed in: ${spotifyTime}ms`);
    console.log(
      `Verified ${stats.verified}/${stats.suggested} suggestions, ` +
        `${stats.discoveryTracks} discovery tracks, ` +
        `fallback ${stats.fallbackUsed ? "used" : "not used"}`,
    );
    console.log("Final recommendations:", tracks.length);
    console.log(`Total processing time: ${totalTime}ms`);
    console.log("========== REQUEST COMPLETED ==========\n");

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
        searchQuery: analysis.fallbackQuery,
        searchQueries: stats.queries,
        tracks,

        recommendationStats: {
          suggested: stats.suggested,
          verified: stats.verified,
          discoveryTracks: stats.discoveryTracks,
          fallbackUsed: stats.fallbackUsed,
          candidates: stats.candidates,
          recommended: tracks.length,
          failedQueries: stats.failedQueries,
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
      error.status || error.code || error.response?.status || 500,
    );

    console.error("\n========== MOODIFY AI ERROR ==========");
    console.error("Error:", error.response?.data || error.message);
    console.error(`Failed after: ${totalTime}ms`);
    console.error("=======================================\n");

    if ([408, 429, 500, 502, 503, 504].includes(status)) {
      return res.status(status).json({
        success: false,
        message: "Moodify AI is temporarily busy. Please try again in a moment.",
        performance: { totalTime },
      });
    }

    return res.status(500).json({
      success: false,
      message:
        "Something went wrong while processing your music recommendation.",
      performance: { totalTime },
    });
  }
});

export default router;
