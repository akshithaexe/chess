import React, { useState, useEffect, useCallback, useRef } from "react";
import { Chess } from "chess.js";
import io from "socket.io-client";
import { ChessBoard } from "./components/ChessBoardGame";

const SOCKET_URL = "http://localhost:3001";

function App() {
  const [game, setGame] = useState(new Chess());
  const [roomId, setRoomId] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [playerColor, setPlayerColor] = useState(null);
  const [gameStarted, setGameStarted] = useState(false);
  const [showGameLoading, setShowGameLoading] = useState(false);
  const [gameStatus, setGameStatus] = useState("idle");
  const [moveHistory, setMoveHistory] = useState([]);
  const [capturedPieces, setCapturedPieces] = useState({ white: [], black: [] });
  const [whiteTime, setWhiteTime] = useState(600);
  const [blackTime, setBlackTime] = useState(600);
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [moveFrom, setMoveFrom] = useState("");
  const [moveTo, setMoveTo] = useState(null);
  const [showPromotionDialog, setShowPromotionDialog] = useState(false);
  const [optionSquares, setOptionSquares] = useState({});
  const [rightClickedSquares, setRightClickedSquares] = useState({});
  const socketRef = useRef(null);
  const timerRef = useRef(null);

  // Initialize socket connection
  useEffect(() => {
    socketRef.current = io(SOCKET_URL, {
      transports: ["websocket", "polling"],
    });

    socketRef.current.on("connect", () => {
      console.log("Connected to server");
    });

    // Waiting for opponent
    socketRef.current.on("waiting-for-opponent", (data) => {
      setRoomId(data.roomId);
      setPlayerColor(data.color);
      setGameStatus("waiting");
    });

    // Game found - starting soon
    socketRef.current.on("game-found", (data) => {
      setRoomId(data.gameId);
      setPlayerColor(data.playerColor);
      setShowGameLoading(true);
      setIsSearching(false);
      // Start game after loading animation
      setTimeout(() => {
        setShowGameLoading(false);
        setGameStarted(true);
      }, 3000);
      setGameStatus("playing");
      setIsSearching(false);
      setGame(new Chess(data.board));
      setMoveHistory([]);
      setCapturedPieces({ white: [], black: [] });
    });

    // Move made by opponent
    socketRef.current.on("move-made", (data) => {
      setGame(new Chess(data.board));
      setMoveHistory(data.moveHistory);
    });

    // Game completed
    socketRef.current.on("game-completed", (data) => {
      setGameStatus(`game_over_${data.reason}`);
      clearInterval(timerRef.current);
    });

    // Chat message
    socketRef.current.on("chat-message", (data) => {
      setMessages((prev) => [...prev, data]);
    });

    // Opponent disconnected
    socketRef.current.on("opponent-disconnected", () => {
      setGameStatus("opponent_disconnected");
      setGameStarted(false);
    });

    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  // Timer logic
  useEffect(() => {
    if (gameStatus === "playing" && gameStarted) {
      timerRef.current = setInterval(() => {
        const currentTurn = game.turn();
        if (currentTurn === "w") {
          setWhiteTime((prev) => {
            if (prev <= 1) {
              setGameStatus("timeout_black_wins");
              return 0;
            }
            return prev - 1;
          });
        } else {
          setBlackTime((prev) => {
            if (prev <= 1) {
              setGameStatus("timeout_white_wins");
              return 0;
            }
            return prev - 1;
          });
        }
      }, 1000);
    }
    return () => clearInterval(timerRef.current);
  }, [gameStatus, gameStarted, game]);

  const findGame = () => {
    setIsSearching(true);
    setGameStatus("searching");
    socketRef.current?.emit("join-game-queue", {
      id: socketRef.current.id,
      name: "Anonymous",
      walletAddress: "0x" + Math.random().toString(16).slice(2)
    });
  };

  const cancelSearch = () => {
    setIsSearching(false);
    setGameStatus("idle");
    socketRef.current?.emit("cancel_search");
  };

  const makeAMove = useCallback(
    (move) => {
      try {
        // Send move to server - server validates and broadcasts
        socketRef.current?.emit("make-move", { 
          gameId: roomId,
          move 
        });
        return true;
      } catch (e) {
        console.error("Error sending move:", e);
        return null;
      }
    },
    [roomId]
  );
  const resetGame = () => {
    const newGame = new Chess();
    setGame(newGame);
    setMoveHistory([]);
    setCapturedPieces({ white: [], black: [] });
    setWhiteTime(600);
    setBlackTime(600);
    setGameStatus("playing");
    socketRef.current?.emit("reset_game", { roomId });
  };

  const resign = () => {
    const winner = playerColor === "white" ? "black_wins" : "white_wins";
    setGameStatus(winner);
    socketRef.current?.emit("resign", { roomId, winner });
  };

  const leaveGame = () => {
    socketRef.current?.emit("leave_game");
    setGameStarted(false);
    setGameStatus("idle");
    setPlayerColor(null);
    setRoomId("");
    setGame(new Chess());
    setMoveHistory([]);
    setCapturedPieces({ white: [], black: [] });
    setWhiteTime(600);
    setBlackTime(600);
    setMessages([]);
  };

  const sendMessage = () => {
    if (chatInput.trim()) {
      const message = {
        text: chatInput,
        sender: playerColor,
        timestamp: Date.now(),
      };
      socketRef.current?.emit("chat-message", { gameId: roomId, message });
      setMessages((prev) => [...prev, message]);
      setChatInput("");
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const getPieceSymbol = (piece) => {
    const symbols = {
      p: "♟",
      n: "♞",
      b: "♝",
      r: "♜",
      q: "♛",
      k: "♚",
    };
    return symbols[piece] || piece;
  };

  const getStatusMessage = () => {
    switch (gameStatus) {
      case "idle":
        return "Click Play to find a game";
      case "searching":
        return "Searching for opponent...";
      case "waiting":
        return "Waiting for opponent to join...";
      case "playing":
        if (game.isCheck()) return "⚠️ Check!";
        const isMyTurn = (game.turn() === "w" && playerColor === "white") || 
                         (game.turn() === "b" && playerColor === "black");
        return isMyTurn ? "🟢 Your turn" : "⏳ Opponent's turn";
      case "white_wins":
        return "🏆 White wins by checkmate!";
      case "black_wins":
        return "🏆 Black wins by checkmate!";
      case "timeout_white_wins":
        return "⏰ White wins on time!";
      case "timeout_black_wins":
        return "⏰ Black wins on time!";
      case "draw":
        return "🤝 Game ended in a draw";
      case "stalemate":
        return "🤝 Stalemate - Game drawn";
      case "opponent_disconnected":
        return "⚠️ Opponent disconnected - You win!";
      default:
        return "";
    }
  };

  // Loading screen - Game found, preparing...
  if (showGameLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center relative overflow-hidden">
        {/* Animated background */}
        <div className="absolute inset-0">
          <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-800"></div>
          <div className="absolute inset-0 opacity-20">
            <div className="grid grid-cols-8 gap-4 p-8 h-full">
              {Array.from({ length: 64 }).map((_, i) => (
                <div 
                  key={i} 
                  className={`aspect-square rounded ${
                    (Math.floor(i / 8) + i) % 2 === 0 ? 'bg-amber-600' : 'bg-amber-800'
                  } animate-pulse`}
                  style={{ animationDelay: `${i * 50}ms` }}
                ></div>
              ))}
            </div>
          </div>
        </div>

        {/* Loading content */}
        <div className="relative z-10 text-center text-white">
          <div className="mb-8">
            <div className="w-24 h-24 mx-auto mb-6 relative">
              <div className="absolute inset-0 border-4 border-amber-600/30 rounded-full"></div>
              <div className="absolute inset-0 border-4 border-transparent border-t-amber-600 rounded-full animate-spin"></div>
              <div className="absolute inset-2 border-4 border-transparent border-t-amber-400 rounded-full animate-spin" style={{ animationDirection: 'reverse', animationDuration: '1.5s' }}></div>
              <div className="absolute inset-0 flex items-center justify-center text-3xl">♔</div>
            </div>
          </div>
          
          <h2 className="text-4xl font-bold mb-4">Game Found!</h2>
          <p className="text-xl text-slate-300 mb-6">Preparing your chess board...</p>
          
          {playerColor && (
            <div className="inline-flex items-center gap-3 px-6 py-3 bg-slate-800/60 backdrop-blur-lg rounded-lg border border-slate-700">
              <span className="text-slate-300">You will play as</span>
              <span className={`px-4 py-2 rounded font-semibold ${
                playerColor === "white" 
                  ? "bg-white text-slate-900" 
                  : "bg-slate-900 text-white border border-slate-600"
              }`}>
                {playerColor === "white" ? "♔ White" : "♚ Black"}
              </span>
            </div>
          )}
          
          <div className="mt-8">
            <div className="flex justify-center space-x-2">
              <div className="w-3 h-3 bg-amber-600 rounded-full animate-bounce"></div>
              <div className="w-3 h-3 bg-amber-600 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
              <div className="w-3 h-3 bg-amber-600 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
            </div>
            <p className="text-slate-400 text-sm mt-4">Setting up pieces and board...</p>
          </div>
        </div>
      </div>
    );
  }

  // Loading screen - Game found, preparing...
  if (showGameLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center relative overflow-hidden">
        {/* Animated background */}
        <div className="absolute inset-0">
          <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-800"></div>
          <div className="absolute inset-0 opacity-20">
            <div className="grid grid-cols-8 gap-4 p-8 h-full">
              {Array.from({ length: 64 }).map((_, i) => (
                <div 
                  key={i} 
                  className={`aspect-square rounded ${
                    (Math.floor(i / 8) + i) % 2 === 0 ? 'bg-amber-600' : 'bg-amber-800'
                  } animate-pulse`}
                  style={{ animationDelay: `${i * 50}ms` }}
                ></div>
              ))}
            </div>
          </div>
        </div>

        {/* Loading content */}
        <div className="relative z-10 text-center text-white">
          <div className="mb-8">
            <div className="w-24 h-24 mx-auto mb-6 relative">
              <div className="absolute inset-0 border-4 border-amber-600/30 rounded-full"></div>
              <div className="absolute inset-0 border-4 border-transparent border-t-amber-600 rounded-full animate-spin"></div>
              <div className="absolute inset-2 border-4 border-transparent border-t-amber-400 rounded-full animate-spin" style={{ animationDirection: 'reverse', animationDuration: '1.5s' }}></div>
              <div className="absolute inset-0 flex items-center justify-center text-3xl">♔</div>
            </div>
          </div>
          
          <h2 className="text-4xl font-bold mb-4">Game Found!</h2>
          <p className="text-xl text-slate-300 mb-6">Preparing your chess board...</p>
          
          {playerColor && (
            <div className="inline-flex items-center gap-3 px-6 py-3 bg-slate-800/60 backdrop-blur-lg rounded-lg border border-slate-700">
              <span className="text-slate-300">You will play as</span>
              <span className={`px-4 py-2 rounded font-semibold ${
                playerColor === "white" 
                  ? "bg-white text-slate-900" 
                  : "bg-slate-900 text-white border border-slate-600"
              }`}>
                {playerColor === "white" ? "♔ White" : "♚ Black"}
              </span>
            </div>
          )}
          
          <div className="mt-8">
            <div className="flex justify-center space-x-2">
              <div className="w-3 h-3 bg-amber-600 rounded-full animate-bounce"></div>
              <div className="w-3 h-3 bg-amber-600 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
              <div className="w-3 h-3 bg-amber-600 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
            </div>
            <p className="text-slate-400 text-sm mt-4">Setting up pieces and board...</p>
          </div>
        </div>
      </div>
    );
  }

  // Lobby screen - Find Game
  if (!gameStarted) {
    return (
      <div className="min-h-screen bg-white">
        {/* Header */}
        <header className="bg-gradient-to-r from-slate-900 via-blue-900 to-purple-900 text-white shadow-2xl">
          <div className="max-w-6xl mx-auto px-6 py-6">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-gradient-to-br from-amber-400 to-yellow-500 rounded-xl flex items-center justify-center text-white text-2xl font-bold shadow-lg">
                  ♔
                </div>
                <span className="text-2xl font-bold bg-gradient-to-r from-white to-blue-200 bg-clip-text text-transparent">Chess Master</span>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-green-400 flex items-center gap-2 text-sm">
                  <div className="w-2 h-2 bg-green-400 rounded-full"></div>
                  <span>Online</span>
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="max-w-6xl mx-auto px-6 py-12">
          {/* Hero Section */}
          <div className="text-center mb-16">
            <h1 className="text-6xl md:text-7xl font-bold mb-8 bg-gradient-to-r from-slate-900 via-blue-900 to-purple-900 bg-clip-text text-transparent drop-shadow-lg">
              Professional Chess Platform
            </h1>
            <p className="text-2xl text-slate-700 mb-12 max-w-4xl mx-auto leading-relaxed">
              Play competitive chess matches with players worldwide. Enhance your strategic thinking and climb the global rankings in a professional gaming environment.
            </p>
          </div>

          {/* Game State */}
          <div className="max-w-2xl mx-auto">
            {!isSearching ? (
              <div className="text-center space-y-12">
                {/* Play Button */}
                <button
                  className="bg-gradient-to-r from-slate-900 via-blue-900 to-purple-900 hover:from-slate-800 hover:via-blue-800 hover:to-purple-800 text-white font-bold py-6 px-16 rounded-xl text-2xl
                            transition-all duration-300 shadow-2xl hover:shadow-3xl transform hover:scale-105 active:scale-95"
                  onClick={findGame}
                >
                  Start New Game
                </button>

                {/* Features Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-16">
                  <div className="bg-gradient-to-br from-blue-50 to-blue-100 p-10 rounded-2xl border border-blue-200 text-center shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:scale-105">
                    <div className="w-20 h-20 bg-gradient-to-br from-blue-400 to-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg">
                      <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                    </div>
                    <h3 className="text-2xl font-bold text-slate-900 mb-4">Real-time Play</h3>
                    <p className="text-slate-700 text-lg">Instant matchmaking with players of similar skill levels worldwide</p>
                  </div>
                  
                  <div className="bg-gradient-to-br from-amber-50 to-amber-100 p-10 rounded-2xl border border-amber-200 text-center shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:scale-105">
                    <div className="w-20 h-20 bg-gradient-to-br from-amber-400 to-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg">
                      <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <h3 className="text-2xl font-bold text-slate-900 mb-4">Competitive Rankings</h3>
                    <p className="text-slate-700 text-lg">Track your progress with comprehensive statistics and leaderboards</p>
                  </div>
                  
                  <div className="bg-gradient-to-br from-green-50 to-green-100 p-10 rounded-2xl border border-green-200 text-center shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:scale-105">
                    <div className="w-20 h-20 bg-gradient-to-br from-green-400 to-green-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg">
                      <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8h2a2 2 0 012 2v6a2 2 0 01-2 2h-2v4l-4-4H9a1.994 1.994 0 01-2-2V10a2 2 0 012-2h2m2-4h6a2 2 0 012 2v6a2 2 0 01-2 2h-6l-4 4V8a2 2 0 012-2z" />
                      </svg>
                    </div>
                    <h3 className="text-2xl font-bold text-slate-900 mb-4">Game Analysis</h3>
                    <p className="text-slate-700 text-lg">Review and analyze your games with built-in tools and chat features</p>
                  </div>
                </div>

                {/* Stats */}
                <div className="border-t border-slate-200 pt-12">
                  <div className="grid grid-cols-3 gap-8 text-center">
                    <div>
                      <div className="text-3xl font-bold text-slate-900">1,247</div>
                      <div className="text-slate-600 text-sm mt-1">Active Players</div>
                    </div>
                    <div>
                      <div className="text-3xl font-bold text-slate-900">8,234</div>
                      <div className="text-slate-600 text-sm mt-1">Games Today</div>
                    </div>
                    <div>
                      <div className="text-3xl font-bold text-slate-900">99.9%</div>
                      <div className="text-slate-600 text-sm mt-1">Uptime</div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Searching State */
              <div className="bg-slate-50 border border-slate-200 p-12 rounded-lg text-center">
                <div className="space-y-6">
                  {/* Loading Animation */}
                  <div className="flex justify-center">
                    <div className="w-16 h-16 border-4 border-slate-200 border-t-slate-900 rounded-full animate-spin"></div>
                  </div>

                  <div>
                    <h2 className="text-2xl font-semibold text-slate-900 mb-3">
                      {gameStatus === "waiting" ? "Waiting for Opponent" : "Finding Match"}
                    </h2>
                    <p className="text-slate-600 mb-6">
                      {gameStatus === "waiting" 
                        ? "Another player will join the game shortly." 
                        : "Connecting you with a suitable opponent..."
                      }
                    </p>

                    {playerColor && (
                      <div className="inline-flex items-center gap-3 px-6 py-3 bg-white border border-slate-200 rounded-lg">
                        <span className="text-slate-600">Assigned Color:</span>
                        <span className={`px-3 py-1 rounded font-semibold ${
                          playerColor === "white" 
                            ? "bg-slate-100 text-slate-900" 
                            : "bg-slate-900 text-white"
                        }`}>
                          {playerColor === "white" ? "White" : "Black"}
                        </span>
                      </div>
                    )}

                    <button
                      className="mt-6 text-slate-600 hover:text-slate-900 underline"
                      onClick={cancelSearch}
                    >
                      Cancel Search
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Footer */}
        <footer className="bg-slate-100 border-t border-slate-200 mt-16">
          <div className="max-w-6xl mx-auto px-6 py-8 text-center">
            <p className="text-slate-600 text-sm">
              Professional chess platform • Secure connections • Fair play guaranteed
            </p>
          </div>
        </footer>
      </div>
    );
  }

  // Game screen
  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 p-6 animate-fadeInGame">
      <style jsx>{`
        @keyframes fadeInGame {
          from {
            opacity: 0;
            transform: scale(0.95);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }
        .animate-fadeInGame {
          animation: fadeInGame 0.8s ease-out;
        }
      `}</style>
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="text-center mb-6">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">
            ♛ Chess Arena
          </h1>
          <div className="flex items-center justify-center gap-4 mt-2">
            <span className={`px-4 py-1 rounded-full text-sm font-medium ${
              playerColor === "white" 
                ? "bg-white text-slate-900" 
                : "bg-slate-800 text-white border border-slate-600"
            }`}>
              Playing as: {playerColor?.toUpperCase()}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Left Panel - Game Info */}
          <div className="lg:col-span-1 space-y-4">
            {/* Opponent Timer & Info */}
            <div className={`bg-slate-800/80 backdrop-blur rounded-xl p-4 border ${
              game.turn() === (playerColor === "white" ? "b" : "w") 
                ? "border-green-500 shadow-lg shadow-green-500/20" 
                : "border-slate-700"
            }`}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-slate-400 text-sm">
                  Opponent ({playerColor === "white" ? "Black" : "White"})
                </span>
                <span className="w-3 h-3 rounded-full bg-green-500"></span>
              </div>
              <div className={`text-4xl font-mono font-bold text-center py-3 rounded-lg ${
                (playerColor === "white" ? blackTime : whiteTime) < 60 
                  ? "text-red-400 bg-red-900/30" 
                  : "text-white bg-slate-700/50"
              }`}>
                {formatTime(playerColor === "white" ? blackTime : whiteTime)}
              </div>
              <div className="flex gap-1 mt-3 min-h-[28px] flex-wrap">
                {capturedPieces[playerColor === "white" ? "black" : "white"].map((piece, i) => (
                  <span key={i} className="text-xl opacity-70">
                    {getPieceSymbol(piece)}
                  </span>
                ))}
              </div>
            </div>

            {/* Game Status */}
            <div className={`bg-slate-800/80 backdrop-blur rounded-xl p-4 border border-slate-700 text-center ${
              gameStatus !== "playing" && gameStatus !== "waiting" 
                ? "bg-gradient-to-r from-amber-900/50 to-orange-900/50 border-amber-600" 
                : ""
            }`}>
              <p className={`font-semibold ${
                game.isCheck() ? "text-red-400" : "text-slate-200"
              }`}>
                {getStatusMessage()}
              </p>
            </div>

            {/* Your Timer & Info */}
            <div className={`bg-slate-800/80 backdrop-blur rounded-xl p-4 border ${
              game.turn() === (playerColor === "white" ? "w" : "b") 
                ? "border-green-500 shadow-lg shadow-green-500/20" 
                : "border-slate-700"
            }`}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-slate-400 text-sm">You ({playerColor})</span>
                <span className="w-3 h-3 rounded-full bg-green-500"></span>
              </div>
              <div className={`text-4xl font-mono font-bold text-center py-3 rounded-lg ${
                (playerColor === "white" ? whiteTime : blackTime) < 60 
                  ? "text-red-400 bg-red-900/30" 
                  : "text-white bg-slate-700/50"
              }`}>
                {formatTime(playerColor === "white" ? whiteTime : blackTime)}
              </div>
              <div className="flex gap-1 mt-3 min-h-[28px] flex-wrap">
                {capturedPieces[playerColor].map((piece, i) => (
                  <span key={i} className="text-xl opacity-70">
                    {getPieceSymbol(piece)}
                  </span>
                ))}
              </div>
            </div>

            {/* Controls */}
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <button
                  onClick={resetGame}
                  className="flex-1 bg-slate-700 hover:bg-slate-600 text-white py-2 px-4 rounded-lg transition-colors text-sm font-medium"
                >
                  🔄 New Game
                </button>
                <button
                  onClick={resign}
                  className="flex-1 bg-red-900/50 hover:bg-red-800/50 text-red-300 py-2 px-4 rounded-lg transition-colors text-sm font-medium border border-red-800"
                >
                  🏳️ Resign
                </button>
              </div>
              <button
                onClick={leaveGame}
                className="w-full bg-slate-700 hover:bg-slate-600 text-slate-300 py-2 px-4 rounded-lg transition-colors text-sm font-medium"
              >
                ← Leave Game
              </button>
            </div>
          </div>

          {/* Center - Chessboard */}
          <div className="lg:col-span-2 flex items-center justify-center">
            <div className="w-full max-w-[600px] bg-slate-800/80 backdrop-blur p-4 rounded-2xl shadow-2xl border border-slate-700">
              <ChessBoard
                position={game.fen()}
                playerColor={playerColor}
                moveHistory={moveHistory}
                onMove={makeAMove}
                onGameEnd={(winner, reason, finalBoard, moveHistory) => {
                  setGameStatus(`game_over_${reason}`);
                }}
              />
            </div>
          </div>

          {/* Right Panel - Move History & Chat */}
          <div className="lg:col-span-1 space-y-4">
            {/* Move History */}
            <div className="bg-slate-800/80 backdrop-blur rounded-xl p-4 border border-slate-700">
              <h3 className="text-lg font-semibold text-slate-200 mb-3 flex items-center gap-2">
                📜 Move History
              </h3>
              <div className="bg-slate-900/50 rounded-lg p-3 max-h-[200px] overflow-y-auto">
                {moveHistory.length === 0 ? (
                  <p className="text-slate-500 text-sm text-center">No moves yet</p>
                ) : (
                  <div className="grid grid-cols-2 gap-1 text-sm font-mono">
                    {moveHistory.map((move, index) => (
                      <div
                        key={index}
                        className={`px-2 py-1 rounded ${
                          index % 2 === 0 
                            ? "bg-slate-800 text-slate-300" 
                            : "bg-slate-700 text-slate-200"
                        }`}
                      >
                        {Math.floor(index / 2) + 1}.{index % 2 === 0 ? "" : ".."} {move.from}-{move.to}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Chat */}
            <div className="bg-slate-800/80 backdrop-blur rounded-xl p-4 border border-slate-700 flex flex-col">
              <h3 className="text-lg font-semibold text-slate-200 mb-3 flex items-center gap-2">
                💬 Chat
              </h3>
              <div className="bg-slate-900/50 rounded-lg p-3 h-[200px] overflow-y-auto mb-3 flex flex-col gap-2">
                {messages.length === 0 ? (
                  <p className="text-slate-500 text-sm text-center">No messages</p>
                ) : (
                  messages.map((msg, index) => (
                    <div
                      key={index}
                      className={`p-2 rounded-lg text-sm max-w-[85%] ${
                        msg.sender === playerColor
                          ? "bg-purple-600 text-white self-end"
                          : "bg-slate-700 text-slate-200 self-start"
                      }`}
                    >
                      {msg.text}
                    </div>
                  ))
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyPress={(e) => e.key === "Enter" && sendMessage()}
                  placeholder="Type a message..."
                  className="flex-1 bg-slate-700/50 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
                <button
                  onClick={sendMessage}
                  className="bg-purple-600 hover:bg-purple-500 text-white px-4 py-2 rounded-lg transition-colors"
                >
                  Send
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;