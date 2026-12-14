import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation, useSearchParams } from "react-router-dom";
import {
  ACHIEVEMENTS,
  acceptedMixes,
  combineElements,
  createEmptyProgress,
  loadProgress,
  SAVE_KEY,
  sanitizeProgress,
} from "./progress.js";
import { startReactionFx } from "./reactionFx.js";

const API_URL = import.meta.env.VITE_API_URL || "";
const navigation = [
  ["Home", "/"],
  ["Play game", "/play"],
  ["Discoveries", "/discoveries"],
  ["Periodic table", "/periodic-table"],
  ["Missions", "/missions"],
];

function App() {
  const [catalog, setCatalog] = useState(null);
  const [progress, setProgress] = useState(createEmptyProgress);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [saveError, setSaveError] = useState("");
  const location = useLocation();

  useEffect(() => {
    let active = true;
    fetch(`${API_URL}/api/game-data`)
      .then((response) => {
        if (!response.ok) throw new Error(`Game data request failed (${response.status}).`);
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        if (!Array.isArray(data.elements) || data.elements.length !== 118 || !Array.isArray(data.discoveries) || !Array.isArray(data.missions)) {
          throw new Error("The game data response is incomplete.");
        }
        setCatalog(data);
        const saved = loadProgress(data);
        setProgress(saved.progress);
        setNotice(saved.notice);
        setReady(true);
      })
      .catch((error) => {
        if (active) setSaveError(`The game couldn't load: ${error.message} Check the connection and try again.`);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
      setSaveError("");
    } catch (error) {
      setSaveError(`Progress could not be saved in this browser: ${error.message}`);
    }
  }, [progress, ready]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const game = useMemo(() => catalog && ({
    ...catalog,
    elementsBySymbol: Object.fromEntries(catalog.elements.map((element) => [element.symbol, element])),
    discoveriesById: Object.fromEntries(catalog.discoveries.map((discovery) => [discovery.id, discovery])),
  }), [catalog]);

  if (!game) {
    return (
      <div className="loading-screen">
        <span className="brand-mark">✳</span>
        <p>{saveError || "Opening your world…"}</p>
        {saveError && <button className="button button-outline" onClick={() => window.location.reload()}>Try again</button>}
      </div>
    );
  }

  const updateProgress = (updater) => {
    setProgress((current) => updater(current));
  };

  const resetProgress = () => {
    if (!window.confirm("Reset all progress saved in this browser? This cannot be undone.")) return;
    setProgress(createEmptyProgress());
    setNotice("Progress reset for this browser.");
  };

  const exportProgress = () => {
    try {
      const blob = new Blob([JSON.stringify(progress, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "elemental-world-progress.json";
      link.click();
      URL.revokeObjectURL(url);
      setNotice("Progress exported. Keep the file somewhere safe to move it to another browser.");
    } catch (error) {
      setSaveError(`Progress could not be exported: ${error.message}`);
    }
  };

  const importProgress = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 1024 * 1024) throw new Error("Save files must be smaller than 1 MB.");
      const imported = sanitizeProgress(JSON.parse(await file.text()), game);
      if (!window.confirm("Replace progress in this browser with the imported save?")) return;
      setProgress(imported);
      setNotice("Progress imported and saved in this browser.");
    } catch (error) {
      setSaveError(`Progress could not be imported: ${error.message}`);
    }
  };

  const combine = (ingredients) => {
    const outcome = combineElements(progress, ingredients, game);
    if (outcome.result.status === "unknown") {
      return { status: "unknown", nearMiss: outcome.result.nearMiss };
    }
    if (outcome.result.status === "known") {
      return { status: "known", discovery: outcome.result.discovery };
    }
    updateProgress(() => outcome.progress);
    return {
      status: "new",
      discovery: outcome.result.discovery,
      xpEarned: outcome.progress.xp - progress.xp,
      coinsEarned: outcome.progress.coins - progress.coins,
      foundCount: outcome.progress.discoveredCompounds.length,
      totalCount: game.discoveries.length,
      newLevel: outcome.progress.level > progress.level ? outcome.progress.level : null,
    };
  };

  return (
    <div className="app-shell">
      <header className="site-header">
        <Link className="brand" to="/" aria-label="Elemental World home">
          <span className="brand-mark">✳</span>
          <span>elemental<span className="brand-light">world</span></span>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          {navigation.map(([label, path]) => (
            <NavLink key={path} to={path} end={path === "/"}>{label}</NavLink>
          ))}
          <NavLink to="/about">About</NavLink>
        </nav>
        <div className="header-actions">
          <span className="saved-badge"><span /> Saved on this device</span>
          <Link className="button button-small button-primary" to="/play">Play now <span aria-hidden="true">↗</span></Link>
        </div>
      </header>

      <main>
        {saveError && <div className="notice notice-error" role="alert">{saveError}<button onClick={() => setSaveError("")} aria-label="Dismiss error">×</button></div>}
        {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notice">×</button></div>}
        <Routes>
          <Route path="/" element={<HomePage progress={progress} />} />
          <Route path="/play" element={<PlayPage game={game} progress={progress} onCombine={combine} showHints={progress.settings.showHints} sound={progress.settings.sound} />} />
          <Route path="/discoveries" element={<DiscoveriesPage game={game} progress={progress} />} />
          <Route path="/periodic-table" element={<PeriodicTablePage game={game} progress={progress} />} />
          <Route path="/missions" element={<MissionsPage game={game} progress={progress} />} />
          <Route path="/about" element={<InfoPage title="A world made of elements" eyebrow="ABOUT THE GAME">Elemental World is a free, open chemistry discovery game. Explore the periodic table, experiment with combinations, and build a collection at your own pace.</InfoPage>} />
          <Route path="/how-to-play" element={<InfoPage title="How to play" eyebrow="YOUR FIRST DISCOVERY"><ol className="how-list"><li>Open <Link to="/play">Play game</Link> and tap 2 to 6 element tiles.</li><li>Tap the same tile again to add another copy—for example, H + H + O makes H₂O.</li><li>Press <strong>Mix them!</strong> to see what your ingredients make. Remove any tile with its × button.</li><li>Everything you make is kept under <strong>🧪 My creations</strong>. Mix your creations with elements or with each other: sodium + water, ammonia + hydrogen chloride… Some compounds can only be made this way!</li><li>Need an idea? Press <strong>Suggest a reaction</strong> and we'll load a recipe for you.</li><li>Discover new recipes to collect badges and earn experience and bonus coins. There is nothing to buy—just play.</li><li>Your progress saves automatically on this device. Export it in Settings to move it to another browser.</li></ol></InfoPage>} />
          <Route path="/privacy" element={<InfoPage title="Privacy, plainly" eyebrow="PRIVACY POLICY">Your discoveries and settings stay in this browser's local storage. The game-data API only serves shared chemistry reference data; no player save is sent to it. There are no accounts, analytics, ads, or public score submissions in this release. Your browser or hosting provider may independently process standard connection information.</InfoPage>} />
          <Route path="/terms" element={<InfoPage title="Terms of use" eyebrow="TERMS & CONDITIONS">Elemental World is provided free for personal, educational play. Game data is for general learning and is not professional scientific, laboratory, medical, or safety advice. Progress is stored on your device; export it before clearing browser data. The game is provided as available, without a guarantee that local saves will be recoverable.</InfoPage>} />
          <Route path="*" element={<InfoPage title="That world isn't here" eyebrow="404"><Link to="/">Head back home</Link> and start exploring.</InfoPage>} />
        </Routes>
      </main>

      <footer className="site-footer">
        <Link className="footer-brand" to="/">✳ Elemental World</Link>
        <span>Free to play. No account. Just curiosity.</span>
        <div className="footer-links">
          <Link to="/how-to-play">How to play</Link><Link to="/about">About</Link><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link>
        </div>
      </footer>

      <SettingsPanel progress={progress} updateProgress={updateProgress} onReset={resetProgress} onExport={exportProgress} onImport={importProgress} />
    </div>
  );
}

// All game sounds go through one loud-but-safe output: a make-up gain lifts the level, then a
// fast, hard compressor at the very end acts as a limiter so loud moments (a boom plus a chime) never distort.
const MASTER_VOLUME = 1.3;
function createOutput(audio) {
  const master = audio.createGain();
  master.gain.value = MASTER_VOLUME;
  const limiter = audio.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0;
  limiter.release.value = 0.15;
  master.connect(limiter).connect(audio.destination);
  return master;
}

function playChime(audio, start, out) {
  // A short, bright rising arpeggio: C6, E6, G6, C7.
  [1047, 1319, 1568, 2093].forEach((frequency, index) => {
    const at = start + index * 0.07;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = "triangle";
    tone.frequency.setValueAtTime(frequency, at);
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.22, at + 0.015);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.28);
    tone.connect(volume);
    volume.connect(out);
    tone.start(at);
    tone.stop(at + 0.3);
  });
}

function noiseSource(audio, seconds, shape) {
  const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * seconds), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = shape(index / data.length);
  const source = audio.createBufferSource();
  source.buffer = buffer;
  return source;
}

function playDiscoverySound() {
  const audio = new window.AudioContext();
  playChime(audio, audio.currentTime, createOutput(audio));
  window.setTimeout(() => audio.close(), 800);
}

function playReactionSound(kind) {
  const audio = new window.AudioContext();
  const now = audio.currentTime;
  const out = createOutput(audio);
  if (kind === "explode") {
    // Rumbling boom: low-passed noise that closes down, plus a falling sub thump.
    const boom = noiseSource(audio, 1.4, (t) => (Math.random() * 2 - 1) * Math.pow(1 - t, 2.5));
    const filter = audio.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 1.2);
    const boomGain = audio.createGain();
    boomGain.gain.setValueAtTime(1.4, now);
    boom.connect(filter).connect(boomGain).connect(out);
    boom.start(now);
    const thump = audio.createOscillator();
    const thumpGain = audio.createGain();
    thump.frequency.setValueAtTime(110, now);
    thump.frequency.exponentialRampToValueAtTime(35, now + 0.5);
    thumpGain.gain.setValueAtTime(1.2, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
    thump.connect(thumpGain).connect(out);
    thump.start(now);
    thump.stop(now + 0.65);
    playChime(audio, now + 0.55, out);
  } else if (kind === "burn") {
    // Whoosh of ignition followed by crackling.
    const whoosh = noiseSource(audio, 0.7, (t) => (Math.random() * 2 - 1) * Math.sin(Math.PI * t));
    const band = audio.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.setValueAtTime(300, now);
    band.frequency.exponentialRampToValueAtTime(2400, now + 0.6);
    const whooshGain = audio.createGain();
    whooshGain.gain.value = 1.0;
    whoosh.connect(band).connect(whooshGain).connect(out);
    whoosh.start(now);
    const crackle = noiseSource(audio, 1.6, (t) => (Math.random() < 0.0016 ? (Math.random() * 2 - 1) : 0) * (1 - t));
    const crackleGain = audio.createGain();
    crackleGain.gain.value = 0.8;
    crackle.connect(crackleGain).connect(out);
    crackle.start(now + 0.15);
    playChime(audio, now + 0.45, out);
  } else if (kind === "glow") {
    // Soft swelling shimmer, then the chime.
    [523, 659, 784].forEach((frequency) => {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.type = "sine";
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, now);
      volume.gain.exponentialRampToValueAtTime(0.13, now + 0.1);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
      tone.connect(volume).connect(out);
      tone.start(now);
      tone.stop(now + 1.15);
    });
    playChime(audio, now + 0.2, out);
  } else if (kind === "unknown") {
    // A sad little fizzle.
    const fizz = noiseSource(audio, 0.6, (t) => (Math.random() * 2 - 1) * (1 - t) * 0.5);
    const high = audio.createBiquadFilter();
    high.type = "highpass";
    high.frequency.value = 3000;
    const fizzGain = audio.createGain();
    fizzGain.gain.value = 0.55;
    fizz.connect(high).connect(fizzGain).connect(out);
    fizz.start(now);
  }
  window.setTimeout(() => audio.close(), 2000);
}

function HomePage({ progress }) {
  const [hydrogenAtoms, setHydrogenAtoms] = useState(0);
  const [reactionPhase, setReactionPhase] = useState("ready");
  const reactionTimer = useRef(null);

  useEffect(() => () => {
    if (reactionTimer.current !== null) window.clearTimeout(reactionTimer.current);
  }, []);

  const addHydrogen = () => {
    if (reactionPhase !== "ready") return;
    setHydrogenAtoms((count) => Math.min(2, count + 1));
  };

  const mixHydrogen = () => {
    if (hydrogenAtoms !== 2 || reactionPhase !== "ready") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setReactionPhase("made");
      return;
    }
    setReactionPhase("mixing");
    reactionTimer.current = window.setTimeout(() => {
      setReactionPhase("made");
      reactionTimer.current = null;
    }, 800);
  };

  const resetHydrogen = () => {
    if (reactionTimer.current !== null) window.clearTimeout(reactionTimer.current);
    reactionTimer.current = null;
    setHydrogenAtoms(0);
    setReactionPhase("ready");
  };

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow"><span className="eyebrow-dot" /> A little chemistry. A lot of wonder.</span>
          <h1>Everything in<br />the world <span>connects.</span></h1>
          <p>Add two or more element tiles—repeats are welcome—then press <strong>Mix them!</strong> See what you make. No chemistry experience needed.</p>
          <div className="hero-actions"><Link className="button button-primary button-large" to="/play">Play now <span aria-hidden="true">→</span></Link><Link className="button button-quiet button-large" to="/how-to-play">How to play <span aria-hidden="true">↗</span></Link></div>
          <div className="hero-proof"><span>✦</span> Free forever <i /> No sign-up <i /> Saves on your device</div>
        </div>
        <div className="hero-art" aria-label="Illustration of connected chemical elements">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="element-orbit"><div className="orb orb-h">H</div><div className="orb orb-o">O</div><div className="orb orb-c">C</div><div className="orb orb-na">Na</div></div>
          <div className="orbit-dot dot-a" /><div className="orbit-dot dot-b" /><div className="orbit-dot dot-c" />
          <div className="art-caption"><span className="caption-pip" /> YOUR NEXT DISCOVERY IS OUT THERE</div>
        </div>
      </section>
      <section className="home-reaction" aria-labelledby="home-reaction-title">
        <div className="home-reaction-copy">
          <span className="eyebrow">YOUR FIRST REACTION</span>
          <h2 id="home-reaction-title">Two H atoms make a molecule.</h2>
          <p>Add Hydrogen twice, then mix. Watch two atoms bond into hydrogen gas.</p>
        </div>
        <div className={`home-reaction-demo${reactionPhase === "mixing" ? " is-mixing" : ""}${reactionPhase === "made" ? " is-made" : ""}`}>
          <div className="home-reaction-slots" aria-label="Hydrogen reaction">
            <div className="home-reaction-slot">{hydrogenAtoms > 0 ? <span className="home-reaction-atom">H</span> : <span className="home-reaction-empty">add H</span>}</div>
            <span className="home-reaction-mark home-reaction-plus">+</span>
            <div className="home-reaction-slot">{hydrogenAtoms > 1 ? <span className="home-reaction-atom">H</span> : <span className="home-reaction-empty">add H</span>}</div>
            <span className="home-reaction-mark">→</span>
            <div className="home-reaction-product">{reactionPhase === "made" ? "H₂" : "?"}</div>
          </div>
          <div className="home-reaction-controls">
            <button className="button button-outline" onClick={addHydrogen} disabled={hydrogenAtoms === 2 || reactionPhase !== "ready"}>Add H atom <span>{hydrogenAtoms}/2</span></button>
            <button className="button button-primary" onClick={mixHydrogen} disabled={hydrogenAtoms !== 2 || reactionPhase !== "ready"}>Mix them <span aria-hidden="true">✦</span></button>
            {reactionPhase === "made" && <button className="button button-quiet" onClick={resetHydrogen}>Try again</button>}
          </div>
          <p className="home-reaction-status" role="status" aria-live="polite">
            {reactionPhase === "mixing" ? "Atoms are coming together…" : reactionPhase === "made" ? "H + H → H₂ · You made a hydrogen molecule!" : "Add two H atoms to get started."}
          </p>
        </div>
      </section>
      <section className="feature-strip" aria-label="Your world at a glance">
        <div className="feature-stat"><strong>118</strong><span>elements to explore</span></div>
        <div className="stat-divider" /><div className="feature-stat"><strong>∞</strong><span>ways to get curious</span></div>
        <div className="stat-divider" /><div className="feature-stat"><strong>{progress.discoveredCompounds.length}</strong><span>things you've made</span></div>
        <div className="stat-divider" /><div className="feature-stat"><strong>0</strong><span>accounts. Ever.</span></div>
      </section>
      <section className="home-section">
        <div className="section-heading"><div><span className="eyebrow">YOUR NEXT STEP</span><h2>Curiosity looks good on you.</h2></div><Link className="text-link" to="/play">Jump right in <span>→</span></Link></div>
        <div className="feature-cards">
          <Link to="/play" className="feature-card"><span className="feature-icon icon-combine">✳</span><span className="card-kicker">01 — EXPERIMENT</span><h3>Mix things up.</h3><p>Combine elements and see what the building blocks can become.</p><span className="card-arrow">↗</span></Link>
          <Link to="/periodic-table" className="feature-card"><span className="feature-icon icon-table">▦</span><span className="card-kicker">02 — EXPLORE</span><h3>Meet all 118.</h3><p>Get to know the complete periodic table, at your own pace.</p><span className="card-arrow">↗</span></Link>
          <Link to="/discoveries" className="feature-card"><span className="feature-icon icon-collect">✧</span><span className="card-kicker">03 — COLLECT</span><h3>Keep the wonder.</h3><p>Build your discovery collection as you learn and play.</p><span className="card-arrow">↗</span></Link>
        </div>
      </section>
    </>
  );
}

const confettiColors = ["#c8f36a", "#ff8a65", "#ffc857", "#6ec6ff", "#f783ac", "#b197fc", "#4dd4ac"];

// Reaction "movie" timings in ms. burst = the big moment (explosion, ignition, full glow); done = hand over to the result card.
const REACTION_TIMING = {
  explode: { burst: 1050, done: 2800 },
  burn: { burst: 850, done: 2800 },
  glow: { burst: 950, done: 2500 },
  known: { burst: 750, done: 1650 },
  unknown: { burst: 800, done: 1800 },
};
const REACTION_LABELS = {
  explode: "💥 Explosive reaction!",
  burn: "🔥 It burns brightly!",
  glow: "✨ A slow, glowing reaction",
  known: "💡 Already in your collection",
  unknown: "💨 No reaction this time",
};
function PlayPage({ game, progress, onCombine, showHints, sound }) {
  const maxIngredients = 6;
  const [selected, setSelected] = useState([]);
  const [filter, setFilter] = useState("");
  const [result, setResult] = useState(null);
  const [suggestion, setSuggestion] = useState(null);
  const [isMixing, setIsMixing] = useState(false);
  const [shelf, setShelf] = useState("lab");
  const [reaction, setReaction] = useState(null);
  const mixTimer = useRef(null);
  const soundTimer = useRef(null);
  const finishRef = useRef(null);
  const stageRef = useRef(null);
  const labSymbols = useMemo(() => new Set(game.discoveries.flatMap((item) => acceptedMixes(item).flat()).filter((token) => game.elementsBySymbol[token])), [game]);
  // Compounds you've made, newest first, ready to use as ingredients.
  const creations = [...progress.discoveredCompounds].reverse().map((id) => game.discoveriesById[id]).filter(Boolean);
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    // Arriving from "Mix with it" on the Discoveries page: put that creation on the desk.
    const use = searchParams.get("use");
    if (!use) return;
    if (progress.discoveredCompounds.includes(use)) {
      setSelected([use]);
      setShelf("mine");
    }
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams, progress.discoveredCompounds]);

  useEffect(() => () => {
    if (mixTimer.current !== null) window.clearTimeout(mixTimer.current);
    if (soundTimer.current !== null) window.clearTimeout(soundTimer.current);
  }, []);

  const choose = (symbol) => {
    if (isMixing || mixTimer.current !== null) return;
    setSelected((current) => current.length >= maxIngredients ? current : [...current, symbol]);
    setResult(null);
    setSuggestion(null);
  };
  const removeIngredient = (index) => {
    setSelected((items) => items.filter((_, itemIndex) => itemIndex !== index));
    setResult(null);
    setSuggestion(null);
  };
  const combine = () => {
    if (selected.length < 2 || isMixing || mixTimer.current !== null) return;
    const ingredients = [...selected];
    const pendingResult = onCombine(ingredients);
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const kind = pendingResult.status === "new" ? pendingResult.discovery.reaction?.style || "glow" : pendingResult.status;
    const timing = REACTION_TIMING[kind] || REACTION_TIMING.glow;
    const wantsSound = sound && window.AudioContext && (pendingResult.status === "new" || pendingResult.status === "unknown");

    // Start each flying atom exactly where its tile sits, measured from the middle of the screen.
    let nextReaction = null;
    if (!reduceMotion && stageRef.current) {
      const middleX = window.innerWidth / 2;
      const middleY = window.innerHeight / 2;
      const slots = [...stageRef.current.querySelectorAll(".selection-slot")];
      nextReaction = {
        kind,
        color: kind === "known" ? "#b197fc" : kind === "unknown" ? "#a39686" : pendingResult.discovery.reaction?.color || "#c8f36a",
        formula: pendingResult.discovery?.formula,
        name: pendingResult.discovery?.name,
        timing,
        atoms: slots.map((slot, index) => {
          const box = slot.getBoundingClientRect();
          const element = game.elementsBySymbol[ingredients[index]];
          const creation = !element && game.discoveriesById[ingredients[index]];
          const position = { x: Math.round(box.left + box.width / 2 - middleX), y: Math.round(box.top + box.height / 2 - middleY) };
          return element
            ? { symbol: element.symbol, category: element.category, ...position }
            : { symbol: creation.formula, color: creation.reaction?.color, ...position };
        }),
      };
    }

    const finish = () => {
      if (mixTimer.current !== null) window.clearTimeout(mixTimer.current);
      if (soundTimer.current !== null) {
        // Skipped before the big moment: still give a short chime for a new discovery.
        window.clearTimeout(soundTimer.current);
        if (wantsSound && pendingResult.status === "new") playDiscoverySound();
      }
      mixTimer.current = null;
      soundTimer.current = null;
      finishRef.current = null;
      setResult(pendingResult);
      setSelected([]);
      setSuggestion(null);
      setReaction(null);
      setIsMixing(false);
    };
    finishRef.current = finish;
    setReaction(nextReaction);
    setResult(null);
    setIsMixing(true);
    if (wantsSound) {
      const play = () => { soundTimer.current = null; playReactionSound(kind); };
      if (reduceMotion) play();
      else soundTimer.current = window.setTimeout(play, timing.burst);
    }
    mixTimer.current = window.setTimeout(finish, reduceMotion ? 0 : timing.done);
  };
  useEffect(() => {
    if (!reaction) return undefined;
    const onKey = (event) => { if (event.key === "Escape" || event.key === " " || event.key === "Enter") { event.preventDefault(); finishRef.current?.(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reaction]);
  const suggestReaction = () => {
    if (isMixing) return;
    const owned = new Set(progress.discoveredCompounds);
    const usable = (mix) => mix.length <= maxIngredients && mix.every((token) => game.elementsBySymbol[token] || owned.has(token));
    const options = game.discoveries
      .filter((item) => !owned.has(item.id))
      .map((item) => {
        const creationMix = (item.routes || []).find(usable);
        return { item, mix: creationMix || acceptedMixes(item).find(usable), usesCreation: Boolean(creationMix) };
      })
      .filter((option) => option.mix);
    if (!options.length) {
      setSuggestion({ exhausted: owned.size === game.discoveries.length });
      setResult(null);
      return;
    }
    const ordered = [...options.filter((option) => option.usesCreation), ...options.filter((option) => !option.usesCreation)];
    const next = ordered.find((option) => option.item.id !== suggestion?.item?.id) || ordered[0];
    setSuggestion(next);
    setSelected([...next.mix]);
    setResult(null);
  };
  const ingredientName = (token) => game.elementsBySymbol[token]?.name || game.discoveriesById[token]?.name || token;
  const filteredCreations = creations.filter((item) => !filter || `${item.name} ${item.formula}`.toLowerCase().includes(filter.toLowerCase()));
  // Searching always looks through all 118; otherwise show the chosen shelf.
  const filteredElements = filter
    ? game.elements.filter((element) => `${element.name} ${element.symbol}`.toLowerCase().includes(filter.toLowerCase()))
    : game.elements.filter((element) => shelf === "all" || labSymbols.has(element.symbol));
  return (
    <div className="page-wrap play-page">
      <div className="page-title-row"><div><span className="eyebrow">THE ELEMENT LAB</span><h1>Let's make something!</h1><p>Pick 2 to 6 tiles below—including repeats—then press <strong>Mix them!</strong></p></div><ProgressPill progress={progress} /></div>
      <div className="game-layout">
        <section className="lab-card">
          <div className="lab-topline"><span className="live-dot" /> YOUR MIXING DESK <span className="element-count">{progress.discoveredElements.length} of 118 found</span></div>
          <div className="first-play-guide"><span className="guide-sparkle">✦</span><div><strong>Build your mix</strong><p>Tap at least two tiles. Add more—or tap one tile again to use it twice. Then press <b>Mix them!</b></p></div><span className="guide-count">2–6 TILES</span></div>
          <div ref={stageRef} className={`mix-stage${isMixing ? " mixing" : ""}${reaction ? " reacting" : ""}`} aria-busy={isMixing}>
            {selected.length === 0
              ? <div className="empty-ingredients"><span>🧪</span><strong>Your mixing desk is empty</strong><small>Tap 2–6 tiles below to add ingredients.</small></div>
              : selected.map((symbol, index) => <Fragment key={`${symbol}-${index}`}>{index > 0 && <span className="plus-sign">+</span>}<SelectionSlot number={index + 1} element={game.elementsBySymbol[symbol]} creation={game.discoveriesById[symbol]} disabled={isMixing} onClear={() => removeIngredient(index)} /></Fragment>)}
            {reaction && <ReactionTheater reaction={reaction} onSkip={() => finishRef.current?.()} />}<div className="ingredient-count">{selected.length} / {maxIngredients} ingredients</div>
            <button className="button button-primary combine-button" disabled={selected.length < 2 || isMixing} onClick={combine} aria-live="polite">{isMixing ? "Mixing…" : selected.length >= 2 ? `Mix ${selected.length} ingredients! ✨` : `Pick ${2 - selected.length} more`} <span aria-hidden="true">→</span></button>
          </div>
          {isMixing && <p className="mixing-announcement" role="status">A little chemistry is happening…</p>}
          {result && <MixResult result={result} />}
          <div className="table-controls"><div><h2>Add ingredients</h2><p>Tap any tile to add it. Repeats are welcome!</p></div><div className="shelf-tabs" role="group" aria-label="Which ingredients to show"><button className={shelf === "lab" ? "is-active" : ""} aria-pressed={shelf === "lab"} onClick={() => setShelf("lab")}>⭐ Lab favourites <small>{labSymbols.size}</small></button><button className={shelf === "mine" ? "is-active" : ""} aria-pressed={shelf === "mine"} onClick={() => setShelf("mine")}>🧪 My creations <small>{creations.length}</small></button><button className={shelf === "all" ? "is-active" : ""} aria-pressed={shelf === "all"} onClick={() => setShelf("all")}>All elements <small>118</small></button></div><label className="search-field"><span aria-hidden="true">⌕</span><input aria-label="Search elements" placeholder="Search by name…" value={filter} onChange={(event) => setFilter(event.target.value)} /></label></div>
          {shelf === "mine"
            ? creations.length === 0
              ? <div className="creations-empty"><span>🧪</span><strong>Nothing here yet</strong><p>Every compound you make lands here. Then you can mix it with elements, or with other creations, to make something new.</p></div>
              : <>{filter && filteredCreations.length === 0 && <p className="table-hint">No creation matches “{filter}”.</p>}<CreationGrid creations={filteredCreations} selected={selected} onSelect={choose} disabled={isMixing || selected.length >= maxIngredients} /></>
            : <>{filter && filteredElements.length === 0 && <p className="table-hint">No element matches “{filter}”.</p>}<PeriodicGrid elements={filteredElements} progress={progress} selected={selected} onSelect={choose} disabled={isMixing || selected.length >= maxIngredients} compact /></>}
          <p className="table-hint">{selected.length >= maxIngredients ? "That's six ingredients! Remove one from your mix to add another." : shelf === "mine" ? "Your creations are real ingredients: try sodium + water, or ammonia + hydrogen chloride." : shelf === "lab" && !filter ? "Lab favourites are the elements used in recipes. Every other element lives under All elements." : "Tap a tile to add it. Tap the same tile again to add a copy. Remove any ingredient with its × button."}</p>
        </section>
        <aside className="game-sidebar">
          <div className="sidebar-card progress-card"><span className="eyebrow">YOUR PRIZES</span><div className="level-row"><span className="level-badge">{progress.level}</span><div><strong>Level {progress.level}</strong><span>Keep discovering!</span></div></div><div className="xp-line"><span title="Experience points">{progress.xp} XP</span><span>{100 - progress.xp % 100} XP to level {progress.level + 1}</span></div><div className="progress-track"><span style={{ width: `${progress.xp % 100}%` }} /></div><div className="reward-row"><span>◈ {progress.coins} bonus coins</span><span>✧ {progress.achievements.length} badges</span></div></div>
          <div className="sidebar-card suggestion-card">
            <div className="sidebar-title"><span>✦</span><strong>Want an idea?</strong></div>
            <p className="sidebar-copy">Ask for a recipe and we'll put the ingredients on your mixing desk.</p>
            <button className="button button-outline suggestion-button" onClick={suggestReaction} disabled={isMixing}>Suggest a reaction <span aria-hidden="true">✨</span></button>
            {suggestion && (suggestion.exhausted
              ? <p className="suggestion-note">You've found every recipe in this collection. Nice work!</p>
              : suggestion.item === undefined
              ? <p className="suggestion-note">Make a few more compounds first. Some recipes need your creations as ingredients.</p>
              : <div className="suggestion-note"><span>{suggestion.usesCreation ? "🧪 Use your creations: " : "Try "}{suggestion.mix.map(ingredientName).join(" + ")}</span><strong>→ {suggestion.item.name} ({suggestion.item.formula})</strong><small>Ingredients are ready above. Press <b>Mix them!</b></small></div>)}
          </div>
          {showHints && <div className="tip-card"><span>☼</span><p><strong>A small reminder</strong>Your discoveries save automatically in this browser. No account needed.</p></div>}
        </aside>
      </div>
    </div>
  );
}

const confettiPieces = Array.from({ length: 28 }, (_, index) => ({
  color: confettiColors[index % confettiColors.length],
  x: Math.round(Math.cos(index * 2.4) * (90 + (index * 37) % 140)),
  y: Math.round(-60 - (index * 53) % 150),
  spin: (index * 97) % 720 - 360,
  delay: (index % 7) * 0.025,
}));

function MixResult({ result }) {
  if (result.status === "unknown") {
    return result.nearMiss
      ? <div className="mix-result result-not-yet" role="status"><span className="result-emoji">🔍</span><div><strong>So close! These elements do combine.</strong><p>You have the right elements, but not the right amounts. Try adding or removing a copy of one of them.</p></div></div>
      : <div className="mix-result result-not-yet" role="status"><span className="result-emoji">🧪</span><div><strong>Hmm, nothing happened this time.</strong><p>That's part of experimenting! Try a different mix, or ask for a reaction suggestion.</p></div></div>;
  }
  if (result.status === "known") {
    return <div className="mix-result result-known" role="status"><span className="result-emoji">💡</span><div className="result-copy"><strong>{result.discovery.name} is already in your collection!</strong><span className="result-formula">{result.discovery.formula}</span><p>Nice memory. Try something new to grow your collection.</p></div></div>;
  }
  return <div className="discovery-celebration" role="status">
    <div className="confetti" aria-hidden="true">{confettiPieces.map((piece, index) => <i key={index} style={{ "--x": `${piece.x}px`, "--y": `${piece.y}px`, "--spin": `${piece.spin}deg`, "--delay": `${piece.delay}s`, background: piece.color }} />)}</div>
    <span className="celebration-kicker">✨ New discovery! ✨</span>
    <div className="celebration-formula">{result.discovery.formula}</div>
    <h2>You made {result.discovery.name}!</h2>
    <p>{result.discovery.description}</p>
    <div className="celebration-chips"><span>+{result.xpEarned} XP</span><span>+{result.coinsEarned} coins</span><span>📖 {result.foundCount} of {result.totalCount} recipes</span></div>
    <small className="celebration-hint">🧪 Saved to My creations. Mix it with other elements to make something new!</small>
    {result.newLevel && <div className="level-up">🎉 Level up! You're now level {result.newLevel}.</div>}
  </div>;
}

function ReactionTheater({ reaction, onSkip }) {
  const { kind, color, name, timing } = reaction;
  const canvasRef = useRef(null);
  useEffect(() => startReactionFx(canvasRef.current, reaction), [reaction]);
  return <div className={`theater theater-${kind}`} style={{ "--fx": color, "--burst": `${timing.burst}ms`, "--done": `${timing.done}ms` }} onClick={onSkip} aria-hidden="true">
    <div className="theater-backdrop" />
    <canvas ref={canvasRef} className="theater-canvas" />
    <div className="theater-stage">
      <div className="theater-caption"><span>{REACTION_LABELS[kind]}</span>{kind !== "unknown" && name && <strong>{name}</strong>}</div>
    </div>
    <button className="theater-skip" onClick={(event) => { event.stopPropagation(); onSkip(); }}>Skip ▸</button>
  </div>;
}

function SelectionSlot({ number, element, creation, disabled, onClear, style }) {
  if (!element && creation) {
    return <div className="selection-slot slot-filled" style={style}><button className="element-tile creation-tile" style={{ "--tc": creation.reaction?.color }} disabled={disabled} onClick={onClear} aria-label={`Remove ${creation.name}, ingredient ${number}`}><small>🧪</small><strong>{creation.formula}</strong><span>{creation.name}</span></button><button className="clear-slot" disabled={disabled} onClick={onClear} aria-label={`Remove ${creation.name}, ingredient ${number}`}>×</button></div>;
  }
  return <div className="selection-slot slot-filled" style={style}><button className={`element-tile tile-${categorySlug(element.category)}`} disabled={disabled} onClick={onClear} aria-label={`Remove ${element.name}, ingredient ${number}`}><small>{element.atomicNumber}</small><strong>{element.symbol}</strong><span>{element.name}</span></button><button className="clear-slot" disabled={disabled} onClick={onClear} aria-label={`Remove ${element.name}, ingredient ${number}`}>×</button></div>;
}

function CreationGrid({ creations, selected, onSelect, disabled }) {
  return (
    <div className="periodic-grid creation-grid">
      {creations.map((creation) => {
        const selectedCount = selected.filter((token) => token === creation.id).length;
        return <button key={creation.id} className={`element-tile creation-tile ${selectedCount ? "tile-selected" : ""}`} style={{ "--tc": creation.reaction?.color }} disabled={disabled} onClick={() => onSelect(creation.id)} title={creation.name} aria-label={`${creation.name}, ${creation.formula}${selectedCount ? `, selected ${selectedCount} time${selectedCount === 1 ? "" : "s"}` : ""}`} aria-pressed={selectedCount > 0}>
          <small>🧪 yours</small>{selectedCount > 0 && <b className="tile-pick-count">×{selectedCount}</b>}<strong>{creation.formula}</strong><span>{creation.name}</span>
        </button>;
      })}
    </div>
  );
}

function PeriodicGrid({ elements, progress, selected = [], onSelect, disabled = false, compact = false }) {
  return (
    <div className={`periodic-grid ${compact ? "periodic-grid-compact" : ""}`}>
      {elements.map((element) => {
        const isSelected = selected.includes(element.symbol);
        const selectedCount = selected.filter((symbol) => symbol === element.symbol).length;
        const isDiscovered = progress.discoveredElements.includes(element.symbol);
        return <button key={element.symbol} className={`element-tile tile-${categorySlug(element.category)} ${isSelected ? "tile-selected" : ""} ${isDiscovered ? "tile-discovered" : ""}`} disabled={disabled} onClick={() => onSelect?.(element.symbol)} title={`${element.name} — ${element.category}`} aria-label={`${element.name}, ${element.symbol}${selectedCount ? `, selected ${selectedCount} time${selectedCount === 1 ? "" : "s"}` : ""}${isDiscovered ? ", discovered" : ""}`} aria-pressed={isSelected}>
          <small>{element.atomicNumber}</small>{selectedCount > 0 && <b className="tile-pick-count">×{selectedCount}</b>}<strong>{element.symbol}</strong><span>{element.name}</span>
        </button>;
      })}
    </div>
  );
}

function DiscoveriesPage({ game, progress }) {
  const found = game.discoveries.filter((item) => progress.discoveredCompounds.includes(item.id));
  return <div className="page-wrap"><PageHeading eyebrow="YOUR COLLECTION" title="Look what you made." subtitle={`${found.length} of ${game.discoveries.length} recipes found. Every new mix adds something to your collection.`} /><div className="collection-summary"><span>✧</span><strong>{found.length}</strong><div><b>things you've made</b><small>and plenty more to find</small></div></div>{found.length ? <div className="discovery-grid">{found.map((item) => <DiscoveryCard key={item.id} discovery={item} game={game} />)}</div> : <EmptyState icon="✧" title="Your collection starts here." text="Add two or more tiles in the element lab, press Mix them, and your first find will show up here." link="/play" linkLabel="Go to the lab" />}</div>;
}

function DiscoveryCard({ discovery, game }) {
  const nameOf = (token) => game.elementsBySymbol[token]?.name || game.discoveriesById[token]?.name || token;
  const routes = discovery.routes || [];
  return <article className="discovery-card"><div className="discovery-card-top"><span className="discovery-icon">✳</span><span className="formula">{discovery.formula}</span></div><span className="card-kicker">{discovery.creationOnly ? "MADE FROM YOUR CREATIONS" : "A NEW RECIPE"}</span><h3>{discovery.name}</h3><p>{discovery.description}</p>
    {discovery.creationOnly
      ? <div className="discovery-elements">{routes[0].map((token, index) => <span key={`${token}-${index}`}>{nameOf(token)}</span>)}</div>
      : <div className="discovery-elements">{discovery.elements.map((element, index) => <span key={`${element.symbol}-${index}`} title={element.name}>{element.name}</span>)}</div>}
    {!discovery.creationOnly && routes.length > 0 && <small className="discovery-route">Also: {routes.map((route) => route.map(nameOf).join(" + ")).join(" · ")}</small>}
    <Link className="discovery-use" to={`/play?use=${discovery.id}`}>🧪 Mix with it →</Link>
  </article>;
}

function PeriodicTablePage({ game, progress }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const results = game.elements.filter((element) => !query || `${element.name} ${element.symbol} ${element.category}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="page-wrap"><PageHeading eyebrow="THE BUILDING BLOCKS" title="The periodic table." subtitle="All 118 elements, open to everyone. Tap one to learn a little more." /><label className="search-field page-search"><span aria-hidden="true">⌕</span><input aria-label="Search periodic table" placeholder="Search by name, symbol, or type…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>{selected && <div className="element-detail"><div className={`detail-symbol tile-${categorySlug(selected.category)}`}><small>{selected.atomicNumber}</small><strong>{selected.symbol}</strong></div><div><span className="eyebrow">{selected.category} · PERIOD {selected.period}</span><h2>{selected.name}</h2><p>{selected.description}</p></div><button className="detail-close" onClick={() => setSelected(null)} aria-label="Close element details">×</button></div>}  <div className="table-page-grid">{results.map((element) => {
    const discovered = progress.discoveredElements.includes(element.symbol);
    return <button key={element.symbol} className={`element-tile tile-${categorySlug(element.category)} ${discovered ? "tile-discovered" : ""}`} style={{ gridColumn: element.tableColumn, gridRow: element.tableRow }} onClick={() => setSelected(element)} aria-label={`Learn about ${element.name}`}><small>{element.atomicNumber}</small><strong>{element.symbol}</strong><span>{element.name}</span></button>;
  })}</div><p className="muted-note">{progress.discoveredElements.length} elements discovered by you · {results.length} shown</p></div>;
}

function MissionsPage({ game, progress }) {
  return <div className="page-wrap"><PageHeading eyebrow="LITTLE GOALS, LOVELY REWARDS" title="Missions." subtitle="Small experiments add up. Finish a challenge to earn bonus coins. Nothing to buy—just play!" /><div className="mission-list">{game.missions.map((mission) => {
    const done = progress.completedMissions.includes(mission.id);
    const value = mission.kind === "elements" ? progress.discoveredElements.length : progress.discoveredCompounds.length;
    const amount = Math.min(value, mission.target);
    return <article className={`mission-card ${done ? "mission-done" : ""}`} key={mission.id}><div className="mission-icon">{done ? "✓" : "✧"}</div><div className="mission-body"><span className="card-kicker">{done ? "COMPLETED" : "YOUR NEXT CHALLENGE"}</span><h2>{mission.name}</h2><p>{mission.description}</p><div className="progress-track"><span style={{ width: `${amount / mission.target * 100}%` }} /></div><small>{amount} / {mission.target}</small></div><div className="mission-reward"><span>◈ {mission.reward}</span><small>coins</small></div></article>;
  })}</div><Achievements progress={progress} /></div>;
}

function Achievements({ progress }) {
  return <section className="achievements"><div className="section-heading"><div><span className="eyebrow">MEMENTOS OF WONDER</span><h2>Your achievements.</h2></div><span className="achievement-count">{progress.achievements.length} unlocked</span></div><div className="achievement-row">{ACHIEVEMENTS.map(({ id, name, description }) => <div className={`achievement ${progress.achievements.includes(id) ? "achievement-unlocked" : ""}`} key={id}><span>✧</span><strong>{name}</strong><small>{progress.achievements.includes(id) ? "Unlocked" : description}</small></div>)}</div></section>;
}

function SettingsPanel({ progress, updateProgress, onReset, onExport, onImport }) {
  return <details className="settings-panel"><summary><span>⚙</span> Settings &amp; progress</summary><div className="settings-content"><div><span className="eyebrow">YOUR SAVE LIVES HERE</span><p>Progress is stored automatically in this browser on this device. It isn't linked to an account or sent to the game server.</p></div><label className="setting-toggle">  <span>Discovery sounds</span><input type="checkbox" checked={progress.settings.sound} onChange={(event) => updateProgress((current) => ({ ...current, settings: { ...current.settings, sound: event.target.checked } }))} /><span className="toggle-track" /></label><label className="setting-toggle"><span>Show playing tips</span><input type="checkbox" checked={progress.settings.showHints} onChange={(event) => updateProgress((current) => ({ ...current, settings: { ...current.settings, showHints: event.target.checked } }))} /><span className="toggle-track" /></label><div className="settings-actions"><button className="button button-outline button-small" onClick={onExport}>Export progress</button><label className="button button-outline button-small file-button">Import progress<input type="file" accept="application/json,.json" onChange={onImport} /></label><button className="button button-danger button-small" onClick={onReset}>Reset progress</button></div></div></details>;
}

function ProgressPill({ progress }) {
  return <div className="progress-pill"><span>Level {progress.level}</span><span title="Experience points">✧ {progress.xp} experience</span><span>◈ {progress.coins} coins</span></div>;
}

function PageHeading({ eyebrow, title, subtitle }) {
  return <div className="page-heading"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p></div>;
}

function EmptyState({ icon, title, text, link, linkLabel }) {
  return <div className="empty-state"><span>{icon}</span><h2>{title}</h2><p>{text}</p><Link className="button button-primary" to={link}>{linkLabel} →</Link></div>;
}

function InfoPage({ eyebrow, title, children }) {
  return <div className="page-wrap info-page"><PageHeading eyebrow={eyebrow} title={title} subtitle="" /><div className="info-copy">{children}</div>{eyebrow === "ABOUT THE GAME" && <div className="info-link-row"><Link to="/how-to-play">How to play →</Link><Link to="/privacy">Privacy →</Link><Link to="/terms">Terms →</Link></div>}</div>;
}

function categorySlug(category) {
  return category.toLowerCase().replace(/[^a-z]+/g, "-");
}

export default App;
