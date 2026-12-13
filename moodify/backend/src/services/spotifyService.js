
import axios from "axios";

let accessToken = null;
let tokenExpiresAt = 0;

const SPOTIFY_API_URL = "https://api.spotify.com/v1";
const SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token";

// Mendapatkan Spotify Access Token.
export const getSpotifyToken = async () => {
  if (accessToken && Date.now() < tokenExpiresAt) {
    return accessToken;
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("Spotify credentials are missing.");
  }

  const credentials = Buffer.from(
    `${clientId}:${clientSecret}`
  ).toString("base64");

  try {
    const response = await axios.post(
      SPOTIFY_TOKEN_URL,
      new URLSearchParams({
        grant_type: "client_credentials",
      }),
      {
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        timeout: 10000,
      }
    );

    accessToken = response.data.access_token;

    // Refresh token 60 seconds before expiration.
    tokenExpiresAt =
      Date.now() + (response.data.expires_in - 60) * 1000;

    return accessToken;

  } catch (error) {
    console.error(
      "Spotify authentication failed:",
      error.response?.data || error.message
    );

    throw error;
  }
};

// Mencari lagu melalui Spotify.
export const searchSpotifyTracks = async (
  query,
  options = {}
) => {
  if (
    typeof query !== "string" ||
    !query.trim()
  ) {
    return [];
  }

  const token = await getSpotifyToken();

  const {
    limit = 10,
    market = process.env.SPOTIFY_MARKET || "ID",
  } = options;

  try {
    const response = await axios.get(
      `${SPOTIFY_API_URL}/search`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },

        params: {
          q: query.trim(),
          type: "track",
          // Spotify rejects a limit above 10 for this app.
          limit: Math.min(Math.max(limit, 1), 10),
          market,
        },

        timeout: 12000,
      }
    );

    const tracks = response.data?.tracks?.items || [];

    return tracks.map((track) => ({
      spotifyId: track.id,
      name: track.name,

      artist: track.artists
        .map((artist) => artist.name)
        .join(", "),

      album: track.album.name,

      albumImage:
        track.album.images?.[0]?.url || null,

      duration: track.duration_ms,

      spotifyUrl:
        track.external_urls?.spotify || null,
    }));

  } catch (error) {
    console.error(
      `Spotify search failed for "${query}":`,
      error.response?.data || error.message
    );

    throw error;
  }
};
