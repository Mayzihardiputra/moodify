
import { useEffect, useState } from "react";
import {
  Search,
  TrendingUp,
  Sparkles,
  Play,
  X,
  Music2,
} from "lucide-react";

import { searchMusic } from "./services/musicService";

export default function SearchPage({ onSelectSong }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [exploreSongs, setExploreSongs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [exploreLoading, setExploreLoading] = useState(true);
  const [error, setError] = useState("");

  const trending = [
    "Joji",
    "The Weeknd",
    "Lana Del Rey",
    "Lo-fi",
    "Chill vibes",
  ];

  // Forest Green Mood Palette
  const moods = [
    {
      name: "Dreamy",
      color: "from-[#71866a] to-[#3d5945]",
    },
    {
      name: "Calm",
      color: "from-[#4e8068] to-[#205341]",
    },
    {
      name: "Energized",
      color: "from-[#a4b96f] to-[#5d8049]",
    },
    {
      name: "Melancholy",
      color: "from-[#526b62] to-[#293f38]",
    },
    {
      name: "Soulful",
      color: "from-[#999565] to-[#586744]",
    },
  ];

  // Format Spotify track data
  const formatSong = (track) => ({
    ...track,
    mood: "Spotify",
    time: `${Math.floor(track.duration / 60000)}:${String(
      Math.floor((track.duration % 60000) / 1000)
    ).padStart(2, "0")}`,
    color: "from-[#607b58] to-[#17291f]",
    emoji: "🎵",
  });

  // Search Spotify when query changes
  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setError("");
      setLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");

      try {
        const data = await searchMusic(query.trim());
        setResults(data.map(formatSong));
      } catch (err) {
        setResults([]);
        setError("Unable to search Spotify. Please try again.");
      } finally {
        setLoading(false);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [query]);

  // Load initial Explore music from Spotify
  useEffect(() => {
    const loadExploreMusic = async () => {
      try {
        const data = await searchMusic("indie pop");
        setExploreSongs(data.map(formatSong));
      } catch (err) {
        console.error("Explore music error:", err);
      } finally {
        setExploreLoading(false);
      }
    };

    loadExploreMusic();
  }, []);

  // Play selected song in the Moodify player
  const handleSelectSong = (song) => {
    if (onSelectSong) {
      onSelectSong(song);
    } else if (song.spotifyUrl) {
      window.open(song.spotifyUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div className="animate-in fade-in duration-500">

      {/* Heading */}
      <section className="mb-9">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#b7c8a5]">
          Discover something new
        </p>

        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Find your next{" "}
          <span className="bg-gradient-to-r from-[#d0ddc2] to-[#91aa86] bg-clip-text text-transparent">
            favorite.
          </span>
        </h1>

        <p className="mt-3 text-sm text-gray-400">
          Search for songs, artists, or music that matches your mood.
        </p>
      </section>

      {/* Search Input */}
      <section className="mb-10">
        <div className="group flex items-center gap-4 rounded-2xl border border-[#a7b99a]/15 bg-[#17251b]/70 px-5 py-4 transition focus-within:border-[#a9bd98]/60 focus-within:bg-[#78906b]/[0.07]">
          <Search
            size={22}
            className="shrink-0 text-gray-500 transition group-focus-within:text-[#a9bd98]"
          />

          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="What do you want to listen to?"
            className="w-full bg-transparent text-sm text-white outline-none placeholder:text-gray-500"
          />

          {query && (
            <button
              onClick={() => setQuery("")}
              className="text-gray-500 transition hover:text-white"
            >
              <X size={18} />
            </button>
          )}
        </div>
      </section>

      {/* Search Results */}
      {query ? (
        <section className="mb-12">
          <div className="mb-5">
            <p className="text-xs text-[#b7c8a5]">
              SPOTIFY SEARCH
            </p>

            <h2 className="mt-1 text-lg font-semibold">
              Results for "{query}"
            </h2>
          </div>

          {loading ? (
            <p className="py-10 text-center text-sm text-gray-400">
              Searching Spotify...
            </p>
          ) : error ? (
            <p className="py-10 text-center text-sm text-red-400">
              {error}
            </p>
          ) : results.length > 0 ? (
            <div className="space-y-3">
              {results.map((song) => (
                <div
                  key={song.id}
                  className="group flex items-center gap-4 rounded-xl border border-[#a7b99a]/10 bg-[#17251b]/55 p-3 transition hover:border-[#a9bd98]/30 hover:bg-[#78906b]/[0.08]"
                >
                  <img
                    src={song.albumImage || ""}
                    alt={song.album}
                    className="h-14 w-14 shrink-0 rounded-xl bg-[#9caf8d]/10 object-cover"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold transition group-hover:text-[#b7c8a5]">
                      {song.title}
                    </p>

                    <p className="mt-1 truncate text-xs text-gray-400">
                      {song.artist} · {song.album}
                    </p>
                  </div>

                  <span className="hidden text-xs text-gray-400 sm:block">
                    {song.time}
                  </span>

                  <button
                    onClick={() => handleSelectSong(song)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#b7c8a5] text-[#142018] transition hover:scale-105 hover:bg-[#d0ddc2]"
                    title="Play in Moodify"
                  >
                    <Play size={17} fill="currentColor" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            !loading && (
              <div className="rounded-2xl border border-[#a7b99a]/10 bg-[#17251b]/55 px-5 py-14 text-center">
                <Music2
                  size={35}
                  className="mx-auto mb-4 text-[#91aa86]"
                />

                <h3 className="text-base font-semibold">
                  No results found
                </h3>

                <p className="mt-2 text-sm text-gray-400">
                  Try searching for another song or artist.
                </p>
              </div>
            )
          )}
        </section>
      ) : (
        <>
          {/* Trending Searches */}
          <section className="mb-12">
            <div className="mb-5 flex items-center gap-2">
              <TrendingUp
                size={19}
                className="text-[#a9bd98]"
              />

              <h2 className="text-lg font-semibold">
                Trending searches
              </h2>
            </div>

            <div className="flex flex-wrap gap-3">
              {trending.map((item, index) => (
                <button
                  key={item}
                  onClick={() => setQuery(item)}
                  className="flex items-center gap-2 rounded-full border border-[#a7b99a]/15 bg-[#17251b]/70 px-4 py-2.5 text-xs text-gray-300 transition hover:border-[#a9bd98]/40 hover:bg-[#78906b]/10 hover:text-white"
                >
                  <span className="text-[#91aa86]">
                    0{index + 1}
                  </span>

                  {item}
                </button>
              ))}
            </div>
          </section>

          {/* Browse by Mood */}
          <section className="mb-12">
            <div className="mb-5 flex items-center gap-2">
              <Sparkles
                size={18}
                className="text-[#a9bd98]"
              />

              <h2 className="text-lg font-semibold">
                Browse by mood
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {moods.map((mood) => (
                <button
                  key={mood.name}
                  onClick={() => setQuery(mood.name)}
                  className={`relative flex h-28 flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br ${mood.color} p-4 text-left transition duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-[#263a2a]/30`}
                >
                  <span className="text-2xl">
                    {mood.emoji}
                  </span>

                  <span className="text-sm font-semibold text-white">
                    {mood.name}
                  </span>

                  <div className="absolute -right-5 -top-5 h-20 w-20 rounded-full border border-white/20" />
                </button>
              ))}
            </div>
          </section>

          {/* Explore Music */}
          <section className="mb-12">
            <div className="mb-5">
              <p className="mb-1 text-xs font-semibold text-[#b7c8a5]">
                HANDPICKED FOR YOU
              </p>

              <h2 className="text-lg font-semibold">
                Explore music
              </h2>
            </div>

            {exploreLoading ? (
              <p className="py-8 text-sm text-gray-400">
                Loading music from Spotify...
              </p>
            ) : exploreSongs.length > 0 ? (
              <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
                {exploreSongs.map((song) => (
                  <button
                    key={song.id}
                    onClick={() => handleSelectSong(song)}
                    className="group min-w-0 text-left"
                  >
                    <div className="relative mb-3 overflow-hidden rounded-2xl border border-[#a7b99a]/10 bg-[#17251b]/55 p-1 transition duration-300 group-hover:-translate-y-1 group-hover:border-[#a9bd98]/40">
                      <img
                        src={song.albumImage || ""}
                        alt={song.album}
                        className="aspect-square w-full rounded-xl object-cover"
                      />

                      <div className="absolute bottom-4 right-4 flex h-10 w-10 items-center justify-center rounded-full bg-[#d0ddc2] text-[#142018] opacity-0 shadow-lg transition group-hover:opacity-100">
                        <Play size={17} fill="currentColor" />
                      </div>
                    </div>

                    <p className="truncate text-sm font-semibold transition group-hover:text-[#b7c8a5]">
                      {song.title}
                    </p>

                    <p className="mt-1 truncate text-xs text-gray-400">
                      {song.artist}
                    </p>
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-8 text-sm text-gray-400">
                Music is currently unavailable. Please try again later.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
