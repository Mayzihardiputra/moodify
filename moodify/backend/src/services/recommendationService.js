import { searchSpotifyTracks } from "./spotifyService.js";

// How many songs one artist may have in the final list.
const MAX_SONGS_PER_ARTIST = 2;

// Base scores. Songs picked by the AI and found on Spotify are the most
// reliable signal; tracks from a fitting artist come next; a plain
// keyword search is only a last resort.
const SCORE_SUGGESTION = 100;
const SCORE_DISCOVERY = 60;
const SCORE_FALLBACK = 20;

// Versions people rarely want unless they ask for them.
const UNWANTED_VERSION =
  /\b(karaoke|sped up|speed up|slowed|reverb|8d|nightcore|ringtone)\b/;
const ALTERNATE_VERSION = /\b(remix|cover|acoustic version|versi akustik)\b/;

// Lowercase, strip punctuation and collapse whitespace.
export const normalize = (value = "") =>
  String(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

// Strip "(feat. X)", "[Live]" and " - Remastered 2011" style suffixes.
const normalizeTitle = (title = "") =>
  normalize(
    String(title)
      .replace(/\s[-–—]\s.*$/, "")
      .replace(/[([].*?[)\]]/g, ""),
  );

const splitArtists = (value = "") =>
  String(value)
    .split(/,|&|\bfeat\.?|\bft\.?|\bx\b|\band\b|\bdan\b/i)
    .map(normalize)
    .filter(Boolean);

const getArtistNames = (track) =>
  String(track.artist || "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

const titlesMatch = (found, wanted) => {
  const a = normalizeTitle(found);
  const b = normalizeTitle(wanted);

  if (!a || !b) return false;
  if (a === b) return true;

  const shorter = a.length < b.length ? a : b;
  const longer = a.length < b.length ? b : a;

  return shorter.length >= 4 && longer.startsWith(shorter);
};

const artistsMatch = (track, wantedArtist) => {
  const wanted = splitArtists(wantedArtist);
  const found = getArtistNames(track).map(normalize);

  return wanted.some((name) =>
    found.some(
      (foundName) =>
        foundName === name ||
        (name.length >= 4 && foundName.includes(name)) ||
        (foundName.length >= 4 && name.includes(foundName)),
    ),
  );
};

const trackKey = (track) =>
  track.spotifyId
    ? `id:${track.spotifyId}`
    : `name:${normalizeTitle(track.name)}-${normalize(track.artist)}`;

const quote = (value) => `"${String(value).replace(/"/g, "")}"`;

// Search Spotify without letting one failed request break the whole list.
const safeSearch = async (query, stats) => {
  stats.queries.push(query);

  try {
    return await searchSpotifyTracks(query);
  } catch (error) {
    stats.failedQueries += 1;
    console.error(`Spotify query failed (${query}):`, error.message);
    return [];
  }
};

// Find the AI's suggested song on Spotify. Returns null when the song
// cannot be found, which drops songs the AI made up.
const verifySuggestion = async (song, stats) => {
  const exact = await safeSearch(
    `track:${quote(song.title)} artist:${quote(song.artist)}`,
    stats,
  );

  const isMatch = (track) =>
    titlesMatch(track.name, song.title) && artistsMatch(track, song.artist);

  const match = exact.find(isMatch);
  if (match) return match;

  // Spotify's field filters are strict about spelling, so try once more
  // with a plain search before giving up.
  const loose = await safeSearch(`${song.title} ${song.artist}`, stats);
  return loose.find(isMatch) || null;
};

// Fetch tracks by one artist, keeping only tracks really by that artist.
const findArtistTracks = async (artist, stats) => {
  const tracks = await safeSearch(`artist:${quote(artist)}`, stats);
  return tracks.filter((track) => artistsMatch(track, artist));
};

const scoreTrack = (track, baseScore, { analysis, feedback, requestText }) => {
  let score = baseScore;

  const title = normalize(track.name);
  const artistNames = getArtistNames(track).map(normalize);
  const askedForVersion = (pattern) => pattern.test(requestText);

  // Artists the user asked for.
  for (const artist of analysis.artists || []) {
    if (artistsMatch(track, artist)) score += 15;
  }

  // Unusual versions.
  if (UNWANTED_VERSION.test(title) && !askedForVersion(UNWANTED_VERSION)) {
    score -= 50;
  }

  if (ALTERNATE_VERSION.test(title) && !askedForVersion(ALTERNATE_VERSION)) {
    score -= 15;
  }

  // Likes and dislikes from the user.
  for (const item of feedback) {
    const sameTrack =
      (item.spotifyId && item.spotifyId === track.spotifyId) ||
      (item.title &&
        titlesMatch(track.name, item.title) &&
        artistsMatch(track, item.artist));

    const sameArtist =
      item.artist &&
      splitArtists(item.artist).some((name) => artistNames.includes(name));

    if (item.value === "dislike") {
      if (sameTrack) return -Infinity;
      if (sameArtist) score -= 40;
    }

    if (item.value === "like") {
      if (sameTrack) score += 10;
      else if (sameArtist) score += 12;
    }
  }

  return score;
};

// Pick the best tracks while keeping the list varied.
const pickDiverseTracks = (candidates, limit) => {
  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  const selected = [];
  const artistCounts = new Map();

  const primaryArtist = (track) => normalize(getArtistNames(track)[0] || "");

  for (const candidate of sorted) {
    if (selected.length >= limit) break;

    const artist = primaryArtist(candidate.track);
    const count = artistCounts.get(artist) || 0;

    if (count >= MAX_SONGS_PER_ARTIST) continue;

    selected.push(candidate);
    artistCounts.set(artist, count + 1);
  }

  // If the per-artist cap left the list short, fill it with the rest.
  for (const candidate of sorted) {
    if (selected.length >= limit) break;
    if (!selected.includes(candidate)) selected.push(candidate);
  }

  return selected;
};

export const buildRecommendations = async (
  analysis,
  { feedback = [], excludeTracks = [], requestText = "", limit = 10 } = {},
) => {
  const stats = {
    suggested: analysis.songSuggestions.length,
    verified: 0,
    discoveryTracks: 0,
    fallbackUsed: false,
    failedQueries: 0,
    queries: [],
  };

  const excluded = new Set(excludeTracks.map(trackKey));
  const excludedByName = excludeTracks.filter((track) => track.name);

  const isExcluded = (track) =>
    excluded.has(trackKey(track)) ||
    excludedByName.some(
      (item) =>
        titlesMatch(track.name, item.name) && artistsMatch(track, item.artist),
    );

  const candidates = new Map();
  const context = {
    analysis,
    feedback,
    requestText: normalize(requestText),
  };

  const addCandidate = (track, baseScore) => {
    if (!track || isExcluded(track)) return;

    const score = scoreTrack(track, baseScore, context);
    if (score === -Infinity) return;

    const key = trackKey(track);
    const existing = candidates.get(key);

    if (!existing || existing.score < score) {
      candidates.set(key, { track, score });
    }
  };

  // Step 1: look up the AI's song picks and the discovery artists at once.
  const discoveryArtists = [
    ...new Set([...(analysis.artists || []), ...analysis.discoveryArtists]),
  ].slice(0, 4);

  const [verifiedSongs, artistTracks] = await Promise.all([
    Promise.all(
      analysis.songSuggestions.map((song) => verifySuggestion(song, stats)),
    ),
    Promise.all(
      discoveryArtists.map((artist) => findArtistTracks(artist, stats)),
    ),
  ]);

  verifiedSongs.forEach((track, index) => {
    if (!track) return;
    stats.verified += 1;
    // Keep a slight preference for the AI's own order.
    addCandidate(track, SCORE_SUGGESTION - index * 2);
  });

  artistTracks.forEach((tracks) => {
    stats.discoveryTracks += tracks.length;
    tracks.forEach((track, rank) => {
      addCandidate(track, SCORE_DISCOVERY - rank * 3);
    });
  });

  // Step 2: only when the list is still short, use a keyword search.
  if (candidates.size < limit && analysis.fallbackQuery) {
    stats.fallbackUsed = true;

    const fallbackTracks = await safeSearch(analysis.fallbackQuery, stats);
    fallbackTracks.forEach((track, rank) => {
      addCandidate(track, SCORE_FALLBACK - rank);
    });
  }

  // Step 3: rank and keep the list varied.
  const tracks = pickDiverseTracks([...candidates.values()], limit).map(
    (candidate) => candidate.track,
  );

  return {
    tracks,
    stats: { ...stats, candidates: candidates.size },
  };
};
