// Get the Spotify track ID from a song object or its Spotify URL.
const getSpotifyTrackId = (song) => {
  if (!song) return null;

  const directId = song.spotifyId || song.id;

  if (typeof directId === "string" && /^[A-Za-z0-9]{22}$/.test(directId)) {
    return directId;
  }

  const url = song.spotifyUrl || song.externalUrl || "";
  const match = String(url).match(/track\/([A-Za-z0-9]{22})/);

  return match ? match[1] : null;
};

// Spotify Embed player. Logged-in Spotify users hear full tracks,
// everyone else hears a 30-second preview.
export default function SpotifyPlayer({ song, compact = false }) {
  const trackId = getSpotifyTrackId(song);

  if (!trackId) {
    return (
      <div className="rounded-xl border border-[#a7b99a]/15 bg-[#17251b]/70 p-4 text-center text-xs text-gray-400">
        This song can't be played here.
      </div>
    );
  }

  return (
    <iframe
      key={trackId}
      title={`Spotify player: ${song.title || song.name || "track"}`}
      src={`https://open.spotify.com/embed/track/${trackId}?utm_source=generator&theme=0`}
      width="100%"
      height={compact ? 80 : 352}
      className="block rounded-xl border-0"
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
      loading="lazy"
    />
  );
}
