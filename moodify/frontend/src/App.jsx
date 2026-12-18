import { useState, useEffect } from "react";
import { searchMusic, getMoodRecommendations } from "./services/musicService";

import {
  AudioWaveform,
  House,
  Library,
  Search,
  Sparkles,
  Heart,
  Play,
  Clock3,
  ChevronRight,
  Headphones,
  ExternalLink,
  Bot,
  X,
  Moon,
  Waves,
  Zap,
  CloudRain,
  Flame,
  ArrowRight,
  Music2,
} from "lucide-react";

import SearchPage from "./SearchPage";
import SpotifyPlayer from "./SpotifyPlayer";
import AIAssistant from "./AIAssistant";

// Matches Tailwind's `xl` breakpoint, where the Now playing panel appears.
const WIDE_SCREEN_QUERY = "(min-width: 1280px)";

// Main pages, shown in the sidebar (large screens) and the bottom
// navigation bar (smaller screens).
const NAV_ITEMS = [
  { name: "Listen now", shortName: "Home", icon: House },
  { name: "Search", shortName: "Search", icon: Search },
  { name: "Your library", shortName: "Library", icon: Library },
  { name: "AI Assistant", shortName: "AI", icon: Bot },
];

// ==========================================
// MOOD DATA
// ==========================================

// Every mood has its own colour. The page sets it as the CSS
// variable --mood, so accents, glows and bars follow the chosen mood.
const moods = [
  {
    name: "Dreamy",
    hex: "#dcdfc8",
    icon: Moon,
    tagline: "floaty, hazy, late-night",
    meters: { Energy: 35, Calmness: 70, Vibe: 88 },
  },
  {
    name: "Calm",
    hex: "#a9bfae",
    icon: Waves,
    tagline: "slow down, breathe out",
    meters: { Energy: 20, Calmness: 92, Vibe: 74 },
  },
  {
    name: "Energized",
    hex: "#bccf98",
    icon: Zap,
    tagline: "turn it up, no skips",
    meters: { Energy: 94, Calmness: 18, Vibe: 86 },
  },
  {
    name: "Melancholy",
    hex: "#93a596",
    icon: CloudRain,
    tagline: "in your feels, that's okay",
    meters: { Energy: 28, Calmness: 64, Vibe: 80 },
  },
  {
    name: "Soulful",
    hex: "#cbb394",
    icon: Flame,
    tagline: "warm vocals, deep grooves",
    meters: { Energy: 52, Calmness: 58, Vibe: 92 },
  },
];

const getMood = (name) => moods.find((mood) => mood.name === name) || moods[0];

// ==========================================
// KEYWORD SEARCH (used only if Moodify AI is unavailable)
// ==========================================

const moodQueries = {
  Dreamy: "dreamy indie pop",
  Calm: "calm ambient chill",
  Energized: "upbeat energetic pop",
  Melancholy: "sad indie alternative",
  Soulful: "soul rnb",
};

// Requests sent to Moodify AI when a mood card is picked.
const MOOD_PROMPTS = {
  Dreamy:
    "Recommend dreamy, atmospheric songs such as dream pop, shoegaze and ethereal indie. Mix Indonesian and international artists.",
  Calm:
    "Recommend calm, soothing songs to relax and unwind, such as soft acoustic, chill indie and mellow folk. Mix Indonesian and international artists.",
  Energized:
    "Recommend upbeat, energetic songs that lift my mood, such as feel-good pop, dance and indie rock. Mix Indonesian and international artists.",
  Melancholy:
    "Recommend melancholic, emotional songs for a reflective mood, such as sad indie and heartfelt ballads. Mix Indonesian and international artists.",
  Soulful:
    "Recommend soulful songs with warm vocals, such as R&B, neo soul and soul. Mix Indonesian and international artists.",
};

// ==========================================
// SMALL UI PIECES
// ==========================================

function Artwork({ image, alt = "", size = "large" }) {
  return (
    <div
      className={`group relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-ink-800 ${
        size === "large" ? "aspect-square w-full" : "h-12 w-12"
      }`}
    >
      {image ? (
        <img
          src={image}
          alt={alt}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
      ) : (
        <Music2
          size={size === "large" ? 32 : 18}
          className="text-zinc-600"
          aria-hidden="true"
        />
      )}
    </div>
  );
}

// Animated bars that show something is playing.
function Equalizer() {
  return (
    <span className="equalizer" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

// Small uppercase label above section titles.
function Eyebrow({ children }) {
  return (
    <p className="mb-2 font-display text-[11px] font-semibold uppercase tracking-[0.25em] text-(--mood)">
      {children}
    </p>
  );
}

// ==========================================
// MAIN APP
// ==========================================

export default function App() {
  const [currentSong, setCurrentSong] = useState(null);

  // Wide screens show the player in the side panel, smaller screens
  // in a bottom bar. Only one player is rendered at a time.
  const [isWideScreen, setIsWideScreen] = useState(
    () => window.matchMedia(WIDE_SCREEN_QUERY).matches,
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia(WIDE_SCREEN_QUERY);
    const handleChange = (event) => setIsWideScreen(event.matches);

    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  const [selectedMood, setSelectedMood] = useState("Dreamy");
  const [activeNav, setActiveNav] = useState("Listen now");
  const [moodInput, setMoodInput] = useState("");
  const [customMood, setCustomMood] = useState("");

  // What the home page is showing music for: a mood card or the
  // user's own description.
  const [moodRequest, setMoodRequest] = useState({
    type: "mood",
    value: "Dreamy",
  });

  const [songs, setSongs] = useState([]);
  const [loadingSongs, setLoadingSongs] = useState(true);
  const [musicError, setMusicError] = useState("");

  // ========================================
  // FETCH MOOD MUSIC (MOODIFY AI)
  // ========================================

  useEffect(() => {
    let cancelled = false;

    const fetchMoodMusic = async () => {
      setLoadingSongs(true);
      setMusicError("");

      const cacheKey = `moodify-home-${moodRequest.type}-${moodRequest.value}`;

      try {
        let result;

        // Reuse results within this browser session to save AI quota.
        const cached = sessionStorage.getItem(cacheKey);

        if (cached) {
          result = JSON.parse(cached);
        } else {
          try {
            result = await getMoodRecommendations(
              moodRequest.type === "mood"
                ? MOOD_PROMPTS[moodRequest.value]
                : moodRequest.value,
            );

            sessionStorage.setItem(cacheKey, JSON.stringify(result));
          } catch (error) {
            // If the AI is unavailable, fall back to a keyword search.
            console.error("Mood AI error, using keyword search:", error);

            const fallbackMood =
              moodRequest.type === "mood" ? moodRequest.value : "Dreamy";

            result = {
              mood: fallbackMood,
              tracks: await searchMusic(moodQueries[fallbackMood]),
            };
          }
        }

        if (cancelled) return;

        const formattedSongs = result.tracks.map((track) => ({
          ...track,
          mood: result.mood,

          time: `${Math.floor(track.duration / 60000)}:${String(
            Math.floor((track.duration % 60000) / 1000),
          ).padStart(2, "0")}`,

          color: "from-[#607b58] to-[#17291f]",
          emoji: "🎵",
        }));

        if (moodRequest.type === "text" && result.mood) {
          setSelectedMood(result.mood);
        }

        setSongs(formattedSongs);
      } catch (error) {
        if (cancelled) return;
        console.error("Mood music error:", error);
        setMusicError("Unable to load music from Spotify.");
        setSongs([]);
      } finally {
        if (!cancelled) setLoadingSongs(false);
      }
    };

    fetchMoodMusic();

    return () => {
      cancelled = true;
    };
  }, [moodRequest]);

  // ========================================
  // FAVORITES STATE
  // ========================================

  const [favorites, setFavorites] = useState(() => {
    try {
      const savedFavorites = localStorage.getItem("moodify-favorites");
      return savedFavorites ? JSON.parse(savedFavorites) : [];
    } catch {
      return [];
    }
  });

  // Save favorites to localStorage

  useEffect(() => {
    localStorage.setItem("moodify-favorites", JSON.stringify(favorites));
  }, [favorites]);

  // ========================================
  // FAVORITES FUNCTIONS
  // ========================================

  const toggleFavorite = (song) => {
    setFavorites((prev) => {
      const exists = prev.some((item) => item.id === song.id);

      if (exists) {
        return prev.filter((item) => item.id !== song.id);
      }

      return [...prev, song];
    });
  };

  const isFavorite = (song) => {
    return favorites.some((item) => item.id === song.id);
  };

  // ========================================
  // SELECT SONG
  // ========================================

  // Play the song in the built-in Spotify Embed player.
  const playSong = (song) => {
    setCurrentSong(song);
  };

  // ========================================
  // CUSTOM MOOD SEARCH
  // ========================================

  const handleMoodSearch = (event) => {
    event.preventDefault();

    const text = moodInput.trim();

    if (!text) return;

    // Moodify AI reads the description and picks the mood and songs.
    setCustomMood(text);
    setMoodRequest({ type: "text", value: text });
  };

  // ========================================
  // RECOMMENDED SONGS
  // ========================================

  const recommendedSongs = songs;
  const mood = getMood(selectedMood);

  const pickMood = (name) => {
    setSelectedMood(name);
    setCustomMood("");
    setMoodRequest({ type: "mood", value: name });
  };

  // Shared button styles.
  const favoriteButtonClass = (song) =>
    `rounded-full p-2 transition hover:scale-110 ${
      isFavorite(song)
        ? "text-rose"
        : "text-zinc-500 hover:text-rose"
    }`;

  // ========================================
  // RENDER
  // ========================================

  return (
    <div
      style={{ "--mood": mood.hex }}
      className={`min-h-screen bg-ink-950 text-zinc-100 ${
        currentSong ? "pb-44 lg:pb-28 xl:pb-0" : "pb-20 lg:pb-0"
      }`}
    >
      {/* BACKGROUND: grid + glows in the mood colour */}

      <div
        className="pointer-events-none fixed inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <div className="bg-grid absolute inset-0" />

        <div className="absolute inset-x-0 top-0 h-[520px] bg-gradient-to-b from-(--mood)/[0.06] to-transparent transition-colors duration-700" />

      </div>

      <div className="relative mx-auto flex min-h-screen max-w-[1600px]">
        {/* ================================== */}
        {/* SIDEBAR */}
        {/* ================================== */}

        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-white/[0.06] px-6 py-8 lg:flex">
          {/* LOGO */}

          <div className="mb-12 flex items-center gap-3 px-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sage text-ink-950">
              <AudioWaveform size={22} strokeWidth={2.5} />
            </div>

            <span className="font-display text-2xl font-bold tracking-tight">
              moodify<span className="text-sage">.</span>
            </span>
          </div>

          <p className="mb-4 px-3 font-display text-[10px] font-semibold uppercase tracking-[0.3em] text-fog">
            Discover
          </p>

          {/* NAVIGATION */}

          <nav className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.name;

              return (
                <button
                  key={item.name}
                  onClick={() => setActiveNav(item.name)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative flex w-full items-center gap-4 rounded-xl px-4 py-3 text-sm transition duration-200 ${
                    isActive
                      ? "bg-white/[0.06] font-semibold text-sage"
                      : "text-zinc-400 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  {isActive && (
                    <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-sage" />
                  )}

                  <Icon size={19} />
                  {item.name}
                </button>
              );
            })}
          </nav>

          {/* SIDEBAR CARD */}

          <div className="relative mt-auto overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-900 p-5">

            <Sparkles className="relative mb-3 text-moss" size={22} />

            <h3 className="relative mb-1.5 font-display text-base font-bold">
              Music meets mood.
            </h3>

            <p className="relative text-xs leading-5 text-zinc-400">
              Tell the AI how you feel. It finds the soundtrack.
            </p>

            <button
              onClick={() => setActiveNav("AI Assistant")}
              className="relative mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-moss transition hover:gap-2.5"
            >
              Try Moodify AI <ArrowRight size={14} />
            </button>
          </div>
        </aside>

        {/* ================================== */}
        {/* MAIN CONTENT */}
        {/* ================================== */}

        <main className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-10 lg:py-8">
          {/* HEADER */}

          <header className="mb-10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 lg:hidden">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sage text-ink-950">
                <AudioWaveform size={20} strokeWidth={2.5} />
              </div>

              <span className="font-display text-xl font-bold tracking-tight">
                moodify<span className="text-sage">.</span>
              </span>
            </div>

            {/* TOP NAVIGATION */}

            <div className="hidden items-center gap-1 rounded-full border border-white/[0.08] bg-ink-900/80 p-1 backdrop-blur sm:flex">
              {["Listen now", "Moods", "Library", "Radio"].map((tab) => {
                const isActive =
                  activeNav === tab ||
                  (tab === "Library" && activeNav === "Your library");

                return (
                  <button
                    key={tab}
                    onClick={() => {
                      if (tab === "Library") {
                        setActiveNav("Your library");
                      } else {
                        setActiveNav(
                          tab === "Moods" || tab === "Radio"
                            ? "Listen now"
                            : tab,
                        );
                      }
                    }}
                    className={`rounded-full px-5 py-2 text-xs font-medium transition duration-200 ${
                      isActive
                        ? "bg-sage text-ink-950"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {tab}
                  </button>
                );
              })}
            </div>

            {/* USER ACTIONS */}

            <div className="flex items-center gap-3">
              <button
                onClick={() => setActiveNav("AI Assistant")}
                className="flex items-center gap-2 rounded-full border border-moss/40 bg-moss/10 px-4 py-2 text-xs font-medium text-zinc-100 transition hover:border-moss hover:bg-moss/20"
              >
                <Sparkles size={14} className="text-moss" />
                Mood sync
              </button>

              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sage font-display text-xs font-bold text-ink-950">
                M
              </div>
            </div>
          </header>

          {/* ================================== */}
          {/* PAGE ROUTING */}
          {/* ================================== */}

          {activeNav === "AI Assistant" ? (
            <AIAssistant
              onSelectSong={playSong}
              onToggleFavorite={toggleFavorite}
              isFavorite={isFavorite}
            />
          ) : activeNav === "Search" ? (
            <SearchPage songs={songs} onSelectSong={playSong} />
          ) : activeNav === "Your library" ? (
            /* ================================== */
            /* YOUR LIBRARY PAGE */
            /* ================================== */

            <section>
              <div className="mb-9">
                <Eyebrow>Your personal collection</Eyebrow>

                <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
                  Your <span className="mood-text">library.</span>
                </h1>

                <p className="mt-3 text-sm text-zinc-400">
                  Your favorite sounds, all in one place.
                </p>
              </div>

              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-xl font-bold">
                    Favorite songs
                  </h2>

                  <p className="mt-1 text-xs text-fog">
                    {favorites.length}{" "}
                    {favorites.length === 1 ? "song" : "songs"} saved
                  </p>
                </div>

                <Heart
                  size={22}
                  className="text-rose"
                  fill="currentColor"
                  aria-hidden="true"
                />
              </div>

              {favorites.length > 0 ? (
                <div className="space-y-2.5">
                  {favorites.map((song, index) => (
                    <div
                      key={song.id}
                      className="group flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-ink-900/80 p-2.5 pr-3 transition duration-200 hover:border-(--mood)/50 hover:bg-ink-800"
                    >
                      <span className="hidden w-6 text-center font-display text-sm text-fog sm:block">
                        {String(index + 1).padStart(2, "0")}
                      </span>

                      <button
                        onClick={() => playSong(song)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <Artwork
                          image={song.albumImage}
                          alt={song.album || song.title}
                          size="small"
                        />

                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {song.title}
                          </p>

                          <p className="mt-0.5 truncate text-xs text-fog">
                            {song.artist}
                            {song.mood ? ` · ${song.mood}` : ""}
                          </p>
                        </div>
                      </button>

                      <button
                        onClick={() => toggleFavorite(song)}
                        className={favoriteButtonClass(song)}
                        title="Remove from favorites"
                        aria-label={`Remove ${song.title} from favorites`}
                      >
                        <Heart size={18} fill="currentColor" />
                      </button>

                      <button
                        onClick={() => playSong(song)}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage text-ink-950 transition hover:scale-105"
                        title="Play in Moodify"
                        aria-label={`Play ${song.title}`}
                      >
                        <Play size={16} fill="currentColor" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-3xl border border-dashed border-white/10 bg-ink-900/60 px-5 py-16 text-center">
                  <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose/10">
                    <Heart size={30} className="text-rose" />
                  </div>

                  <h3 className="font-display text-lg font-bold">
                    No favorites yet
                  </h3>

                  <p className="mx-auto mt-2 max-w-xs text-sm text-zinc-400">
                    Tap the heart on any song and it lands here.
                  </p>

                  <button
                    onClick={() => setActiveNav("Listen now")}
                    className="mt-6 inline-flex items-center gap-2 rounded-full bg-sage px-5 py-3 text-sm font-semibold text-ink-950 transition"
                  >
                    Discover music <ArrowRight size={16} />
                  </button>
                </div>
              )}
            </section>
          ) : (
            /* ================================== */
            /* LISTEN NOW DASHBOARD */
            /* ================================== */

            <>
              {/* HERO */}

              <section className="mb-10">
                <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-(--mood)" />
                  {mood.tagline}
                </p>

                <h1 className="font-display text-4xl font-bold uppercase leading-[0.95] tracking-tight sm:text-6xl">
                  Tonight feels{" "}
                  <br />
                  <span className="mood-text">
                    {selectedMood.toLowerCase()}
                  </span>
                </h1>

                <p className="mt-4 max-w-md text-sm text-zinc-400 sm:text-base">
                  Find the soundtrack that feels like you.
                </p>
              </section>

              {/* CUSTOM MOOD SEARCH */}

              <section className="mb-10">
                <form
                  onSubmit={handleMoodSearch}
                  className="group/form rounded-2xl border border-white/10 bg-ink-900/80 p-2 backdrop-blur transition duration-300 focus-within:border-(--mood)/70"
                >
                  <div className="flex items-start gap-3 px-3 pt-3">
                    <span
                      className="mt-0.5 font-display text-lg font-bold text-(--mood)"
                      aria-hidden="true"
                    >
                      &gt;
                    </span>

                    <label htmlFor="mood-input" className="sr-only">
                      Describe your mood
                    </label>

                    <textarea
                      id="mood-input"
                      value={moodInput}
                      onChange={(event) => setMoodInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey) {
                          event.preventDefault();
                          handleMoodSearch(event);
                        }
                      }}
                      rows={2}
                      maxLength={180}
                      placeholder="how are you feeling rn? e.g. lagi kangen rumah, pengen lagu yang hangat"
                      className="w-full resize-none bg-transparent text-base text-white outline-none placeholder:text-zinc-500 sm:text-sm"
                    />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/[0.03] px-3 py-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-fog">
                      <Sparkles size={12} className="text-moss" />
                      AI mood match · {moodInput.length}/180
                    </span>

                    <button
                      type="submit"
                      disabled={!moodInput.trim() || loadingSongs}
                      className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-sage px-5 py-2.5 text-sm font-semibold text-ink-950 transition duration-200 hover:bg-sage-soft disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:shadow-none"
                    >
                      Find my mood
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </form>

                {customMood && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-fog">Vibe check:</span>

                    <span className="rounded-full border border-(--mood)/40 bg-(--mood)/10 px-3 py-1.5 text-zinc-100">
                      "{customMood}"
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        setCustomMood("");
                        setMoodRequest({ type: "mood", value: selectedMood });
                        setMoodInput("");
                      }}
                      className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-zinc-400 transition hover:bg-white/5 hover:text-white"
                    >
                      <X size={13} /> Clear
                    </button>
                  </div>
                )}
              </section>

              {/* MOOD SELECTOR */}

              <section className="mb-11">
                <div className="mb-4 flex items-end justify-between">
                  <h2 className="font-display text-xl font-bold">
                    Pick a mood
                  </h2>

                  <span className="text-xs text-fog sm:hidden">swipe →</span>
                </div>

                <div className="no-scrollbar -mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
                  {moods.map((item) => {
                    const Icon = item.icon;
                    const isActive = selectedMood === item.name;

                    return (
                      <button
                        key={item.name}
                        onClick={() => pickMood(item.name)}
                        aria-pressed={isActive}
                        style={{ "--chip": item.hex }}
                        className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 py-2.5 font-display text-sm font-semibold transition duration-200 ${
                          isActive
                            ? "border-transparent bg-(--chip) text-ink-950"
                            : "border-white/10 bg-ink-900/80 text-zinc-300 hover:border-(--chip) hover:text-white"
                        }`}
                      >
                        <Icon
                          size={16}
                          className={isActive ? "" : "text-(--chip)"}
                        />
                        {item.name}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* RECOMMENDATIONS */}

              <section className="mb-10">
                <div className="mb-5 flex items-end justify-between gap-4">
                  <div className="min-w-0">
                    <Eyebrow>Made for your mood</Eyebrow>

                    <h2 className="truncate font-display text-xl font-bold sm:text-2xl">
                      {customMood
                        ? `Music for "${customMood}"`
                        : `For a ${selectedMood.toLowerCase()} moment`}
                    </h2>
                  </div>

                  <button
                    onClick={() => setActiveNav("Search")}
                    className="flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs text-zinc-400 transition hover:bg-white/5 hover:text-white"
                  >
                    See all
                    <ChevronRight size={15} />
                  </button>
                </div>

                {loadingSongs ? (
                  /* Skeleton cards while the AI is picking songs */
                  <div
                    className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 2xl:grid-cols-5"
                    aria-busy="true"
                    aria-label="Finding songs for your mood"
                  >
                    {Array.from({ length: 8 }).map((_, index) => (
                      <div key={index} className="animate-pulse">
                        <div className="mb-3 aspect-square rounded-2xl bg-ink-800" />
                        <div className="mb-2 h-3.5 w-3/4 rounded bg-ink-800" />
                        <div className="h-3 w-1/2 rounded bg-ink-800/70" />
                      </div>
                    ))}
                  </div>
                ) : musicError ? (
                  <p className="rounded-2xl border border-red-400/20 bg-red-400/5 py-10 text-center text-sm text-red-300">
                    {musicError}
                  </p>
                ) : recommendedSongs.length > 0 ? (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 2xl:grid-cols-5">
                    {recommendedSongs.map((song) => {
                      const isPlaying = currentSong?.id === song.id;

                      return (
                        <div key={song.id} className="group min-w-0">
                          <button
                            onClick={() => playSong(song)}
                            className="block w-full text-left"
                            aria-label={`Play ${song.title} by ${song.artist}`}
                          >
                            <div
                              className={`relative mb-3 overflow-hidden rounded-2xl border bg-ink-900 p-1 transition duration-300 group-hover:-translate-y-1.5 group-hover:border-(--mood)/70 group-hover:shadow-[0_12px_40px_-12px_var(--mood)] ${
                                isPlaying
                                  ? "border-(--mood)"
                                  : "border-white/[0.06]"
                              }`}
                            >
                              <Artwork
                                image={song.albumImage}
                                alt={song.album || song.title}
                              />

                              <div
                                className={`absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-sage text-ink-950 transition duration-300 ${
                                  isPlaying
                                    ? "opacity-100"
                                    : "translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:opacity-100"
                                }`}
                              >
                                {isPlaying ? (
                                  <Equalizer />
                                ) : (
                                  <Play size={18} fill="currentColor" />
                                )}
                              </div>
                            </div>
                          </button>

                          <div className="flex items-start justify-between gap-1">
                            <button
                              onClick={() => playSong(song)}
                              className={`min-w-0 truncate text-left text-sm font-semibold transition hover:text-(--mood) ${
                                isPlaying ? "text-(--mood)" : "text-white"
                              }`}
                            >
                              {song.title}
                            </button>

                            <button
                              onClick={() => toggleFavorite(song)}
                              className={`-mr-2 -mt-1.5 ${favoriteButtonClass(song)}`}
                              title={
                                isFavorite(song)
                                  ? "Remove from favorites"
                                  : "Add to favorites"
                              }
                              aria-label={
                                isFavorite(song)
                                  ? `Remove ${song.title} from favorites`
                                  : `Add ${song.title} to favorites`
                              }
                            >
                              <Heart
                                size={16}
                                fill={
                                  isFavorite(song) ? "currentColor" : "none"
                                }
                              />
                            </button>
                          </div>

                          <p className="truncate text-xs text-fog">
                            {song.artist}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="py-12 text-center text-sm text-zinc-400">
                    No music found for this mood.
                  </p>
                )}
              </section>

              {/* QUICK PICKS */}

              <section className="mb-28">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="font-display text-xl font-bold">
                    Jump back in
                  </h2>

                  <Clock3 size={17} className="text-fog" aria-hidden="true" />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {loadingSongs ? (
                    <>
                      <div className="h-[72px] animate-pulse rounded-2xl bg-ink-900" />
                      <div className="h-[72px] animate-pulse rounded-2xl bg-ink-900" />
                    </>
                  ) : (
                    songs.slice(0, 2).map((song) => (
                      <button
                        key={song.id}
                        onClick={() => playSong(song)}
                        className="group flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-ink-900/80 p-3 text-left transition duration-200 hover:border-(--mood)/50 hover:bg-ink-800"
                      >
                        <Artwork
                          image={song.albumImage}
                          alt={song.album || song.title}
                          size="small"
                        />

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {song.title}
                          </p>

                          <p className="mt-0.5 truncate text-xs text-fog">
                            {song.artist}
                          </p>
                        </div>

                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-zinc-300 transition group-hover:border-transparent group-hover:bg-sage group-hover:text-ink-950">
                          <Play size={14} fill="currentColor" />
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </section>
            </>
          )}
        </main>

        {/* ================================== */}
        {/* NOW PLAYING PANEL */}
        {/* ================================== */}

        <aside className="sticky top-0 hidden h-screen w-[320px] shrink-0 overflow-y-auto border-l border-white/[0.06] px-6 py-8 xl:flex xl:flex-col">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="flex items-center gap-2.5 font-display text-sm font-bold uppercase tracking-[0.2em]">
              {currentSong && <Equalizer />}
              Now playing
            </h2>
          </div>

          {currentSong ? (
            <>
              {isWideScreen && <SpotifyPlayer song={currentSong} />}

              <div className="mt-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-lg font-bold">
                      {currentSong.title}
                    </h3>

                    <p className="mt-0.5 truncate text-xs text-zinc-400">
                      {currentSong.artist}
                    </p>
                  </div>

                  <button
                    onClick={() => toggleFavorite(currentSong)}
                    className={`shrink-0 ${favoriteButtonClass(currentSong)}`}
                    title={
                      isFavorite(currentSong)
                        ? "Remove from favorites"
                        : "Add to favorites"
                    }
                    aria-label={
                      isFavorite(currentSong)
                        ? "Remove from favorites"
                        : "Add to favorites"
                    }
                  >
                    <Heart
                      size={20}
                      fill={isFavorite(currentSong) ? "currentColor" : "none"}
                    />
                  </button>
                </div>

                <a
                  href={currentSong.spotifyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-white/10 px-4 py-3 text-sm font-medium text-zinc-200 transition hover:border-sage/60 hover:text-sage"
                >
                  <ExternalLink size={16} />
                  Open in Spotify
                </a>
              </div>
            </>
          ) : (
            <div className="flex aspect-square flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-ink-900/60 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-(--mood)/15">
                <Headphones size={28} className="text-(--mood)" />
              </div>

              <p className="font-display text-sm font-bold">
                Nothing playing yet
              </p>

              <p className="mt-1.5 max-w-[12rem] text-xs text-fog">
                Tap any song to start listening right here.
              </p>
            </div>
          )}

          {/* MOOD METER */}

          <div className="mt-8 rounded-2xl border border-white/[0.06] bg-ink-900/80 p-4">
            <div className="mb-3 flex items-center gap-2">
              <mood.icon size={15} className="text-(--mood)" />

              <p className="font-display text-xs font-bold uppercase tracking-[0.2em]">
                Mood meter
              </p>
            </div>

            <p className="mb-4 text-xs leading-5 text-zinc-400">
              {customMood
                ? `Based on your words, this is a ${selectedMood.toLowerCase()} kind of moment.`
                : `Your ${selectedMood.toLowerCase()} mix, by the numbers.`}
            </p>

            <div className="space-y-3">
              {Object.entries(mood.meters).map(([label, value]) => (
                <div key={label}>
                  <div className="mb-1.5 flex justify-between text-[11px] text-zinc-400">
                    <span>{label}</span>
                    <span className="font-display font-semibold text-zinc-200">
                      {value}%
                    </span>
                  </div>

                  <div className="h-1.5 rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full bg-(--mood) transition-[width] duration-700"
                      style={{ width: `${value}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-auto flex items-center gap-2 border-t border-white/[0.06] pt-5 text-xs text-fog">
            <Headphones size={15} />
            Listening space
          </div>
        </aside>
      </div>

      {/* ================================== */}
      {/* BOTTOM BAR: PLAYER + MOBILE NAVIGATION */}
      {/* ================================== */}

      <div
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-ink-950/[0.97] backdrop-blur-xl xl:hidden ${
          currentSong ? "" : "lg:hidden"
        }`}
      >
        {currentSong && !isWideScreen && (
          <div className="mx-auto flex max-w-3xl items-center gap-2 px-3 pt-2 lg:pb-2">
            <div className="min-w-0 flex-1">
              <SpotifyPlayer song={currentSong} compact />
            </div>

            <button
              onClick={() => setCurrentSong(null)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/5 hover:text-white"
              title="Close player"
              aria-label="Close player"
            >
              <X size={18} />
            </button>
          </div>
        )}

        <nav
          aria-label="Main navigation"
          className="mx-auto grid max-w-3xl grid-cols-4 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 lg:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.name;

            return (
              <button
                key={item.name}
                onClick={() => {
                  setActiveNav(item.name);
                  window.scrollTo({ top: 0 });
                }}
                aria-current={isActive ? "page" : undefined}
                className={`relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] transition duration-200 ${
                  isActive
                    ? "font-semibold text-sage"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 h-0.5 w-8 rounded-full bg-sage" />
                )}

                <Icon size={20} />
                {item.shortName}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
