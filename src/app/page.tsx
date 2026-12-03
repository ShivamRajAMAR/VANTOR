"use client";

import { Chess, type Square } from "chess.js";
import {
  Activity,
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Clock3,
  CloudUpload,
  Command,
  Crown,
  Download,
  FileText,
  FolderOpen,
  Gauge,
  Layers3,
  LoaderCircle,
  Moon,
  MoreHorizontal,
  Play,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Shield,
  Sparkles,
  Sun,
  Swords,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type View = "overview" | "analysis" | "games";
type EngineLine = {
  depth: number;
  multipv: number;
  score: string;
  evaluation: number | null;
  pv: string[];
};
type SavedPosition = { id: string; label: string; fen: string; savedAt: string };
type ImportedGame = { id: string; pgn: string; white: string; black: string; result: string; date: string };

const PIECES: Record<string, string> = {
  wk: "♔", wq: "♕", wr: "♖", wb: "♗", wn: "♘", wp: "♙",
  bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟",
};
const DEFAULT_FEN = new Chess().fen();
const FILES = "abcdefgh";
const RANKS = "87654321";
const LEVELS = [12, 16, 20, 24];

function readStored<T>(key: string, fallback: T, onError: (message: string) => void): T {
  try {
    const stored = window.localStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T) : fallback;
  } catch (error) {
    console.error(`Could not read local preference "${key}".`, error);
    onError(`Could not read saved ${key.replace("vantor-", "")}; using defaults for this session.`);
    return fallback;
  }
}

function writeStored<T>(key: string, value: T, onError: (message: string) => void) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error(`Could not save local preference "${key}".`, error);
    onError(`Could not save ${key.replace("vantor-", "")}. Check available browser storage.`);
  }
}

function scoreLabel(line: EngineLine | undefined) {
  if (!line) return "—";
  if (line.evaluation === null) return line.score;
  const score = line.evaluation / 100;
  return `${score > 0 ? "+" : ""}${score.toFixed(2)}`;
}

function buildPositions(pgn: string) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const headers = chess.getHeaders();
  const startFen = headers.SetUp === "1" && headers.FEN ? headers.FEN : DEFAULT_FEN;
  const replay = new Chess(startFen);
  const positions = [replay.fen()];
  for (const move of chess.history({ verbose: true })) {
    replay.move({ from: move.from, to: move.to, promotion: move.promotion });
    positions.push(replay.fen());
  }
  return { chess, moves: chess.history(), positions };
}

function getGameMeta(pgn: string): ImportedGame {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const headers = chess.getHeaders();
  const rawDate = headers.UTCDate || headers.Date || "";
  const date = /^\d{4}[.-]\d{2}[.-]\d{2}$/.test(rawDate)
    ? rawDate.replaceAll(".", "-")
    : "Date unknown";
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    pgn: chess.pgn(),
    white: headers.White || "White",
    black: headers.Black || "Black",
    result: headers.Result || "*",
    date,
  };
}

export default function Home() {
  const [view, setView] = useState<View>("overview");
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [hydrated, setHydrated] = useState(false);
  const [positions, setPositions] = useState<string[]>([DEFAULT_FEN]);
  const [moves, setMoves] = useState<string[]>([]);
  const [selected, setSelected] = useState<Square | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [engineReady, setEngineReady] = useState(false);
  const [engineBusy, setEngineBusy] = useState(false);
  const [engineError, setEngineError] = useState("");
  const [engineLines, setEngineLines] = useState<EngineLine[]>([]);
  const [depth, setDepth] = useState(16);
  const [multiPv, setMultiPv] = useState(3);
  const [fenDraft, setFenDraft] = useState(DEFAULT_FEN);
  const [pgnDraft, setPgnDraft] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [importError, setImportError] = useState("");
  const [savedPositions, setSavedPositions] = useState<SavedPosition[]>([]);
  const [importedGames, setImportedGames] = useState<ImportedGame[]>([]);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const workerRef = useRef<Worker | null>(null);
  const activeFenRef = useRef(DEFAULT_FEN);
  const engineReadyRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fen = positions[positions.length - 1] || DEFAULT_FEN;
  const chess = useMemo(() => new Chess(fen), [fen]);
  const board = chess.board();
  const legalTargets = useMemo(() => {
    if (!selected) return [];
    return chess.moves({ square: selected, verbose: true }).map((move) => move.to);
  }, [chess, selected]);
  const sideToMove = chess.turn() === "w" ? "White" : "Black";
  const latestLine = engineLines[0];
  const shownGames = importedGames.filter((game) =>
    `${game.white} ${game.black} ${game.date}`.toLowerCase().includes(search.toLowerCase()),
  );
  const lastMoveSquares = useMemo(() => {
    if (moves.length < 1 || positions.length < 2) return [];
    const previousPosition = new Chess(positions[positions.length - 2]);
    const lastMove = previousPosition.moves({ verbose: true }).find((move) => move.san === moves[moves.length - 1]);
    return lastMove ? [lastMove.from, lastMove.to] : [];
  }, [moves, positions]);
  const evaluationCaption = latestLine
    ? latestLine.evaluation === null
      ? "MATE FOUND"
      : latestLine.evaluation > 25
        ? "WHITE ADVANTAGE"
        : latestLine.evaluation < -25
          ? "BLACK ADVANTAGE"
          : "POSITION EQUAL"
    : "AWAITING ANALYSIS";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setTheme(readStored<"dark" | "light">("vantor-theme", "light", setNotice));
      setSavedPositions(readStored<SavedPosition[]>("vantor-positions", [], setNotice));
      setImportedGames(readStored<ImportedGame[]>("vantor-games", [], setNotice));
      setHydrated(true);
    }, 0);

    const worker = new Worker("/engine/stockfish-19-lite-single.js");
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<string>) => {
      const message = String(event.data);
      if (message === "uciok") {
        worker.postMessage("isready");
        return;
      }
      if (message === "readyok") {
        engineReadyRef.current = true;
        setEngineReady(true);
        return;
      }
      if (message.startsWith("info ")) {
        const depthMatch = message.match(/(?:^|\s)depth\s+(\d+)/);
        const pvMatch = message.match(/(?:^|\s)pv\s+(.+)$/);
        const multipvMatch = message.match(/(?:^|\s)multipv\s+(\d+)/);
        const scoreMatch = message.match(/(?:^|\s)score\s+(cp|mate)\s+(-?\d+)/);
        if (!depthMatch || !pvMatch || !scoreMatch) return;
        const scoreValue = Number(scoreMatch[2]);
        const cp = scoreMatch[1] === "cp" ? scoreValue : null;
        const side = activeFenRef.current.split(" ")[1];
        const line: EngineLine = {
          depth: Number(depthMatch[1]),
          multipv: Number(multipvMatch?.[1] || 1),
          score: scoreMatch[1] === "mate" ? `M${scoreValue}` : "—",
          evaluation: cp === null ? null : side === "b" ? -cp : cp,
          pv: pvMatch[1].trim().split(/\s+/).slice(0, 8),
        };
        setEngineLines((current) => {
          const next = current.filter((entry) => entry.multipv !== line.multipv);
          next.push(line);
          return next.sort((a, b) => a.multipv - b.multipv);
        });
      }
      if (message.startsWith("bestmove")) setEngineBusy(false);
      if (message.startsWith("info string") && /error/i.test(message)) {
        setEngineError(message.replace(/^info string\s*/, ""));
        setEngineBusy(false);
      }
    };
    worker.onerror = () => {
      setEngineError("Stockfish could not be loaded. Check that the engine files are available in /public/engine.");
      setEngineBusy(false);
    };
    worker.postMessage("uci");
    return () => {
      window.clearTimeout(timer);
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.dataset.theme = theme;
    writeStored("vantor-theme", theme, setNotice);
  }, [hydrated, theme]);

  useEffect(() => {
    if (!hydrated) return;
    writeStored("vantor-positions", savedPositions, setNotice);
  }, [hydrated, savedPositions]);

  useEffect(() => {
    if (!hydrated) return;
    writeStored("vantor-games", importedGames, setNotice);
  }, [hydrated, importedGames]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const runAnalysis = useCallback((targetFen = fen) => {
    const worker = workerRef.current;
    if (!worker || !engineReadyRef.current) {
      setEngineError("Stockfish is still starting. Try again in a moment.");
      return;
    }
    activeFenRef.current = targetFen;
    setEngineError("");
    setEngineLines([]);
    setEngineBusy(true);
    worker.postMessage("stop");
    worker.postMessage("ucinewgame");
    worker.postMessage(`setoption name MultiPV value ${multiPv}`);
    worker.postMessage(`position fen ${targetFen}`);
    worker.postMessage(`go depth ${depth}`);
  }, [depth, fen, multiPv]);

  const clearEngine = () => {
    workerRef.current?.postMessage("stop");
    setEngineBusy(false);
    setEngineLines([]);
    setEngineError("");
  };

  const makeMove = (from: Square, to: Square) => {
    const next = new Chess(fen);
    try {
      const move = next.move({ from, to, promotion: "q" });
      if (!move) return;
      setPositions((current) => [...current, next.fen()]);
      setMoves((current) => [...current, move.san]);
      setSelected(null);
      setFenDraft(next.fen());
      clearEngine();
    } catch {
      setSelected(null);
    }
  };

  const onSquareClick = (square: Square) => {
    if (selected && legalTargets.includes(square)) {
      makeMove(selected, square);
      return;
    }
    const piece = chess.get(square);
    if (piece?.color === chess.turn()) setSelected(square);
    else setSelected(null);
  };

  const resetBoard = () => {
    setPositions([DEFAULT_FEN]);
    setMoves([]);
    setSelected(null);
    setFenDraft(DEFAULT_FEN);
    clearEngine();
  };

  const undoMove = () => {
    if (positions.length < 2) return;
    const nextPositions = positions.slice(0, -1);
    setPositions(nextPositions);
    setMoves((current) => current.slice(0, -1));
    setFenDraft(nextPositions[nextPositions.length - 1]);
    setSelected(null);
    clearEngine();
  };

  const loadFen = () => {
    try {
      const next = new Chess(fenDraft.trim());
      setPositions([next.fen()]);
      setMoves([]);
      setSelected(null);
      clearEngine();
      setNotice("Position loaded");
    } catch (error) {
      setEngineError(error instanceof Error ? `Invalid FEN: ${error.message}` : "Invalid FEN position.");
    }
  };

  const importPgn = (value: string) => {
    try {
      const { chess: importedChess, moves: importedMoves, positions: importedPositions } = buildPositions(value);
      if (importedMoves.length === 0) throw new Error("This PGN does not contain any moves.");
      const importedGame = getGameMeta(value);
      setPositions(importedPositions);
      setMoves(importedMoves);
      setFenDraft(importedChess.fen());
      setImportedGames((current) => [importedGame, ...current.filter((game) => game.pgn !== importedGame.pgn)]);
      setPgnDraft("");
      setShowImport(false);
      setImportError("");
      setView("analysis");
      clearEngine();
      setNotice(`Imported ${importedGame.white} vs ${importedGame.black}`);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Could not read this PGN.");
    }
  };

  const savePosition = () => {
    const label = moves.length ? `Position after ${moves.length} half-moves` : "Saved analysis position";
    const saved: SavedPosition = {
      id: `${Date.now()}`,
      label,
      fen,
      savedAt: new Date().toISOString(),
    };
    setSavedPositions((current) => [saved, ...current].slice(0, 100));
    setNotice("Position saved on this device");
  };

  const copyFen = async () => {
    try {
      await navigator.clipboard.writeText(fen);
      setNotice("FEN copied to clipboard");
    } catch {
      setEngineError("Clipboard access was denied by your browser.");
    }
  };

  const loadSavedPosition = (saved: SavedPosition) => {
    setPositions([saved.fen]);
    setMoves([]);
    setFenDraft(saved.fen);
    setView("analysis");
    clearEngine();
  };

  const downloadPgn = () => {
    const startFen = positions[0] || DEFAULT_FEN;
    const game = new Chess(startFen);
    for (const san of moves) game.move(san);
    if (startFen !== DEFAULT_FEN) {
      game.setHeader("SetUp", "1");
      game.setHeader("FEN", startFen);
    }
    const pgn = game.pgn();
    const blob = new Blob([pgn], { type: "application/x-chess-pgn" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vantor-analysis.pgn";
    link.click();
    URL.revokeObjectURL(url);
  };

  const squares = flipped
    ? [...RANKS].reverse().flatMap((rank) => [...FILES].reverse().map((file) => `${file}${rank}` as Square))
    : [...RANKS].flatMap((rank) => [...FILES].map((file) => `${file}${rank}` as Square));

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark"><Crown size={18} strokeWidth={1.8} /></div>
          <div>
            <div className="brand-name">VANTOR<span>®</span></div>
            <div className="brand-tagline">CALCULATE. ANALYSE. DOMINATE.</div>
          </div>
        </div>

        <div className="workspace-label">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Main navigation">
          <button className={`nav-item ${view === "overview" ? "active" : ""}`} onClick={() => setView("overview")}>
            <Layers3 size={17} /> <span>Overview</span>
          </button>
          <button className={`nav-item ${view === "analysis" ? "active" : ""}`} onClick={() => setView("analysis")}>
            <Activity size={17} /> <span>Analysis board</span>
          </button>
          <button className={`nav-item ${view === "games" ? "active" : ""}`} onClick={() => setView("games")}>
            <FolderOpen size={17} /> <span>Game library</span>
            {importedGames.length > 0 && <span className="nav-count">{importedGames.length}</span>}
          </button>
        </nav>

        <div className="sidebar-divider" />
        <div className="workspace-label">YOUR WORK</div>
        <div className="saved-heading"><span>Saved positions</span><span>{savedPositions.length}</span></div>
        <div className="saved-list">
          {savedPositions.length ? savedPositions.slice(0, 4).map((saved) => (
            <button key={saved.id} className="saved-item" onClick={() => loadSavedPosition(saved)}>
              <span className="saved-dot" /> <span>{saved.label}</span>
            </button>
          )) : <p className="sidebar-empty">Positions you save will appear here.</p>}
        </div>

        <div className="sidebar-spacer" />
        <div className="engine-status">
          <span className={`status-pulse ${engineReady ? "ready" : ""}`} />
          <div><strong>{engineReady ? "Engine ready" : "Loading engine"}</strong><small>Stockfish 19 · WASM</small></div>
          {!engineReady && <LoaderCircle className="spin" size={14} />}
        </div>
        <div className="sidebar-bottom">
          <button className="nav-item appearance-button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            <span>{theme === "dark" ? "Light appearance" : "Dark appearance"}</span>
          </button>
          <div className="user-profile">
            <div className="avatar">V</div>
            <div className="profile-copy"><strong>Local workspace</strong><small>Data stays on this device</small></div>
            <Shield size={15} className="profile-shield" />
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumbs"><span>VANTOR</span><span className="crumb-slash">/</span><strong>{view === "overview" ? "Overview" : view === "games" ? "Game library" : "Analysis board"}</strong></div>
          <div className="topbar-actions">
            <div className="engine-chip"><span className={`status-pulse ${engineReady ? "ready" : ""}`} /> {engineReady ? "ENGINE ONLINE" : "INITIALIZING"}</div>
            <button className="icon-button" aria-label="Toggle theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}</button>
            <div className="top-avatar">V</div>
          </div>
        </header>

        {view === "overview" && (
          <section className="welcome-row">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> YOUR CHESS INTELLIGENCE</div>
              <h1>Think deeper.<br /><span>Play with purpose.</span></h1>
              <p className="welcome-copy">Your analysis workspace is ready. Import a game or explore a position with Stockfish.</p>
            </div>
            <div className="welcome-actions">
              <button className="button button-muted" onClick={() => setShowImport(true)}><CloudUpload size={16} /> Import a game</button>
              <button className="button button-primary" onClick={() => setView("analysis")}><Swords size={16} /> Open analysis board</button>
            </div>
          </section>
        )}

        {view === "games" && (
          <section className="page-heading-row">
            <div><div className="eyebrow"><span className="eyebrow-line" /> YOUR COLLECTION</div><h1>Game library</h1><p className="welcome-copy">Review games you import from PGN files. Your library is stored locally in this browser.</p></div>
            <button className="button button-primary" onClick={() => setShowImport(true)}><Upload size={16} /> Import PGN</button>
          </section>
        )}

        {(view === "overview" || view === "games") && (
          <section className="stats-row" aria-label="Workspace statistics">
            <div className="stat-card"><div className="stat-icon gold"><FileText size={17} /></div><div><span className="stat-label">IMPORTED GAMES</span><strong>{importedGames.length}</strong><small>{importedGames.length ? "Stored in this browser" : "No games imported yet"}</small></div></div>
            <div className="stat-card"><div className="stat-icon blue"><Gauge size={17} /></div><div><span className="stat-label">SAVED POSITIONS</span><strong>{savedPositions.length}</strong><small>{savedPositions.length ? "Ready to revisit" : "Save a position to begin"}</small></div></div>
            <div className="stat-card"><div className="stat-icon green"><Activity size={17} /></div><div><span className="stat-label">ENGINE</span><strong className="stat-engine">{engineReady ? "ONLINE" : "LOADING"}</strong><small>Stockfish 19 · local WASM</small></div></div>
          </section>
        )}

        <div className="workspace-grid">
          <section className="board-column">
            <div className="panel board-panel">
              <div className="panel-heading board-heading">
                <div><div className="panel-kicker">LIVE POSITION</div><h2>{moves.length ? "Game analysis" : "Analysis board"}</h2></div>
                <div className="board-heading-actions">
                  <button className="icon-button" title="Flip board" aria-label="Flip board" onClick={() => setFlipped(!flipped)}><ArrowDownUp size={16} /></button>
                  <button className="icon-button" title="Save position" aria-label="Save position" onClick={savePosition}><Save size={16} /></button>
                  <button className="icon-button" title="More board actions" aria-label="Copy FEN" onClick={copyFen}><MoreHorizontal size={17} /></button>
                </div>
              </div>
              <div className="board-layout">
                <div className="board-coordinate-file board-files-top">{(flipped ? [...FILES].reverse() : [...FILES]).map((file) => <span key={file}>{file}</span>)}</div>
                <div className="board-with-ranks">
                  <div className="board-coordinate-rank">{(flipped ? [...RANKS].reverse() : [...RANKS]).map((rank) => <span key={rank}>{rank}</span>)}</div>
                  <div className="chessboard" role="grid" aria-label="Interactive chessboard">
                    {squares.map((square) => {
                      const fileIndex = FILES.indexOf(square[0]);
                      const rankIndex = Number(square[1]);
                      const piece = board[8 - rankIndex][fileIndex];
                      const lightSquare = (fileIndex + rankIndex) % 2 === 0;
                      const isSelected = selected === square;
                      const isTarget = legalTargets.includes(square);
                      return (
                        <button
                          key={square}
                          role="gridcell"
                          aria-label={`${square}${piece ? ` ${piece.color === "w" ? "white" : "black"} ${piece.type}` : ""}`}
                          className={`square ${lightSquare ? "light-square" : "dark-square"} ${isSelected ? "selected-square" : ""} ${isTarget ? "target-square" : ""} ${lastMoveSquares.includes(square) ? "last-move-square" : ""}`}
                          onClick={() => onSquareClick(square)}
                          onDragOver={(event) => event.preventDefault()}
                          onDrop={(event) => {
                            event.preventDefault();
                            const from = event.dataTransfer.getData("text/plain") as Square;
                            if (from) makeMove(from, square);
                          }}
                        >
                          {piece && <span className={`piece ${piece.color === "w" ? "white-piece" : "black-piece"}`} draggable onDragStart={(event) => {
                            if (piece.color !== chess.turn()) { event.preventDefault(); return; }
                            event.dataTransfer.setData("text/plain", square);
                            setSelected(square);
                          }}>{PIECES[`${piece.color}${piece.type}`]}</span>}
                          {isTarget && <span className={`move-indicator ${piece ? "capture-indicator" : ""}`} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="board-coordinate-file board-files-bottom">{(flipped ? [...FILES].reverse() : [...FILES]).map((file) => <span key={file}>{file}</span>)}</div>
              </div>
              <div className="board-footer">
                <div className="turn-indicator"><span className={`turn-piece ${chess.turn() === "b" ? "black-turn" : ""}`} /> <span>{sideToMove} to move</span></div>
                <div className="board-tools">
                  <button className="tool-button" title="Undo move" onClick={undoMove} disabled={moves.length === 0}><ArrowLeft size={15} /></button>
                  <button className="tool-button" title="Reset position" onClick={resetBoard}><RotateCcw size={15} /></button>
                  <button className="tool-button" title="Export PGN" onClick={downloadPgn}><Download size={15} /></button>
                </div>
              </div>
            </div>

            <div className="panel moves-panel">
              <div className="panel-heading compact-heading"><div><div className="panel-kicker">NOTATION</div><h2>Move history</h2></div><span className="move-count">{moves.length} plies</span></div>
              {moves.length ? (
                <div className="move-list">
                  {Array.from({ length: Math.ceil(moves.length / 2) }, (_, index) => (
                    <div className="move-row" key={index}>
                      <span className="move-number">{index + 1}.</span><span>{moves[index * 2]}</span><span>{moves[index * 2 + 1] || "…"}</span>
                    </div>
                  ))}
                </div>
              ) : <div className="empty-moves"><span className="empty-board-icon">♞</span><span>Make a move, load a FEN, or import a PGN to get started.</span></div>}
            </div>
          </section>

          <aside className="right-column">
            <section className="panel engine-panel">
              <div className="panel-heading">
                <div><div className="panel-kicker">POSITION EVALUATION</div><h2>Engine analysis</h2></div>
                <span className={`engine-indicator ${engineReady ? "online" : ""}`} title={engineReady ? "Engine ready" : "Engine loading"}><Activity size={15} /></span>
              </div>
              <div className="evaluation-display">
                <div className="evaluation-number">{scoreLabel(latestLine)}</div>
                <span className="evaluation-caption">{evaluationCaption}</span>
                <div className="eval-bar"><div className="eval-bar-black" style={{ width: `${latestLine?.evaluation === null || latestLine?.evaluation === undefined ? 50 : Math.max(9, Math.min(91, 50 - latestLine.evaluation / 18))}%` }} /></div>
              </div>
              <div className="engine-settings">
                <label><span>Search depth</span><span className="select-wrap"><select value={depth} onChange={(event) => setDepth(Number(event.target.value))}>{LEVELS.map((level) => <option key={level} value={level}>{level} ply</option>)}</select><ChevronDown size={13} /></span></label>
                <label><span>Candidate lines</span><span className="select-wrap"><select value={multiPv} onChange={(event) => setMultiPv(Number(event.target.value))}>{[1, 3, 5].map((count) => <option key={count} value={count}>{count} lines</option>)}</select><ChevronDown size={13} /></span></label>
              </div>
              <button className={`button analyze-button ${engineBusy ? "button-stop" : "button-primary"}`} onClick={() => engineBusy ? clearEngine() : runAnalysis()} disabled={!engineReady}>
                {engineBusy ? <><X size={15} /> Stop analysis</> : <><Play size={15} fill="currentColor" /> {engineReady ? "Analyse position" : "Starting Stockfish…"}</>}
              </button>
              {engineError && <div className="inline-error" role="alert">{engineError}</div>}
              <div className="engine-lines">
                <div className="section-label"><span>PRINCIPAL VARIATIONS</span>{latestLine && <span>DEPTH {latestLine.depth}</span>}</div>
                {engineLines.length ? engineLines.map((line) => (
                  <div className="variation-row" key={line.multipv}>
                    <span className="variation-score">{scoreLabel(line)}</span>
                    <span className="variation-moves">{line.pv.join(" ")}</span>
                  </div>
                )) : <div className="variation-empty">{engineBusy ? <><LoaderCircle size={14} className="spin" /> Calculating lines…</> : "Run analysis to see best lines."}</div>}
              </div>
            </section>

            <section className="panel position-panel">
              <div className="panel-heading compact-heading"><div><div className="panel-kicker">POSITION TOOLS</div><h2>FEN &amp; PGN</h2></div><Settings2 size={16} className="subtle-icon" /></div>
              <label className="field-label" htmlFor="fen-input">FEN position</label>
              <div className="fen-input-row"><input id="fen-input" value={fenDraft} onChange={(event) => setFenDraft(event.target.value)} onKeyDown={(event) => event.key === "Enter" && loadFen()} /><button className="small-action" onClick={loadFen}>Load</button></div>
              <div className="position-actions">
                <button className="text-action" onClick={() => setShowImport(true)}><Upload size={14} /> Import PGN</button>
                <button className="text-action" onClick={copyFen}><Command size={14} /> Copy FEN</button>
              </div>
            </section>

            {view === "games" ? (
              <section className="panel recent-panel">
                <div className="panel-heading compact-heading"><div><div className="panel-kicker">LOCAL COLLECTION</div><h2>Imported games</h2></div><button className="text-action" onClick={() => setShowImport(true)}>+ Import</button></div>
                <div className="game-search"><Search size={14} /><input placeholder="Search players or date" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
                {shownGames.length ? shownGames.slice(0, 8).map((game) => (
                  <button className="game-row" key={game.id} onClick={() => importPgn(game.pgn)}>
                    <span className="game-result">{game.result}</span><span className="game-names">{game.white}<small>vs {game.black}</small></span><span className="game-date">{game.date}</span>
                  </button>
                )) : <div className="empty-card"><BookOpen size={19} /><strong>No games in your library</strong><span>Import a PGN to start a review.</span></div>}
              </section>
            ) : (
              <section className="panel recent-panel">
                <div className="panel-heading compact-heading"><div><div className="panel-kicker">YOUR WORKSPACE</div><h2>Recent activity</h2></div><Clock3 size={16} className="subtle-icon" /></div>
                {importedGames.length ? importedGames.slice(0, 3).map((game) => (
                  <button className="game-row" key={game.id} onClick={() => importPgn(game.pgn)}>
                    <span className="game-result">{game.result}</span><span className="game-names">{game.white}<small>vs {game.black}</small></span><span className="game-date">{game.date}</span>
                  </button>
                )) : <div className="empty-card"><Sparkles size={19} /><strong>Your board is ready</strong><span>Import a real game or explore a position.</span><button className="text-action" onClick={() => setShowImport(true)}>Import your first PGN <ArrowRight size={13} /></button></div>}
              </section>
            )}

            <div className="privacy-note"><Shield size={14} /><span>Analysis runs in your browser. This workspace stores data only on this device.</span></div>
          </aside>
        </div>

        <footer className="app-footer"><span>VANTOR ANALYSIS WORKSPACE</span><span>STOCKFISH 19 · LOCAL WASM ENGINE</span><span>MADE FOR THE NEXT MOVE</span></footer>
      </main>

      {showImport && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setShowImport(false)}>
          <section className="import-modal" role="dialog" aria-modal="true" aria-labelledby="import-title">
            <div className="modal-heading"><div><div className="panel-kicker">ADD TO YOUR LIBRARY</div><h2 id="import-title">Import a chess game</h2></div><button className="icon-button" onClick={() => { setShowImport(false); setImportError(""); }} aria-label="Close import dialog"><X size={18} /></button></div>
            <p className="modal-copy">Paste a PGN or choose a .pgn file. Games are parsed and saved locally in this browser.</p>
            <textarea className="pgn-textarea" value={pgnDraft} onChange={(event) => { setPgnDraft(event.target.value); setImportError(""); }} placeholder={'[Event "Example"]\n[White "Player A"]\n[Black "Player B"]\n\n1. e4 e5 2. Nf3 Nc6 *'} rows={9} />
            {importError && <div className="inline-error" role="alert">{importError}</div>}
            <div className="modal-actions">
              <input ref={fileInputRef} className="visually-hidden" type="file" accept=".pgn,.txt,text/plain" onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                try { setPgnDraft(await file.text()); setImportError(""); } catch { setImportError("Could not read the selected file."); }
                event.target.value = "";
              }} />
              <button className="button button-muted" onClick={() => fileInputRef.current?.click()}><FolderOpen size={15} /> Choose PGN file</button>
              <button className="button button-primary" onClick={() => importPgn(pgnDraft)} disabled={!pgnDraft.trim()}><Check size={15} /> Import game</button>
            </div>
            <div className="modal-footnote"><Shield size={13} /> PGN is parsed on-device. No upload is performed.</div>
          </section>
        </div>
      )}

      {notice && <div className="toast"><Check size={15} /> {notice}</div>}
    </div>
  );
}
