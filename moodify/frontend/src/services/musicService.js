// Same-origin /api is forwarded to the Worker by Vercel (vercel.json)
// and by the Vite dev server. Set VITE_API_URL to use another backend.
const API_URL =
  import.meta.env.VITE_API_URL || "/api";

const formatTrack = (track) => ({
  id: track.spotifyId,
  spotifyId: track.spotifyId,
  title: track.name,
  artist: track.artist,
  album: track.album,
  albumImage: track.albumImage,
  duration: track.duration,
  spotifyUrl: track.spotifyUrl,
});

// Plain Spotify keyword search (Search page).
export const searchMusic = async (query) => {
  const response = await fetch(
    `${API_URL}/music/search?q=${encodeURIComponent(query)}`
  );

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(result.message || "Failed to search music");
  }

  return result.data.map(formatTrack);
};

// Mood-based recommendations from Moodify AI (AI picks the songs,
// Spotify confirms they exist).
export const getMoodRecommendations = async (message) => {
  const response = await fetch(`${API_URL}/ai/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(result.message || "Failed to get recommendations");
  }

  return {
    mood: result.data.mood,
    tracks: (result.data.tracks || []).map(formatTrack),
  };
};
