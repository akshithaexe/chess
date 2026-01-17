import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Chessboard } from "react-chessboard";
import { Chess } from "chess.js";
import io from "socket.io-client";

const SOCKET_URL = "http://localhost:3001";

function App() {
  const [game, setGame] = useState(new Chess());
  const [roomId, setRoomId] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [playerColor, setPlayerColor] = useState(null);
  const [gameStarted, setGameStarted] = useState(false);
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
    socketRef.current.on("waiting_for_opponent", (data) => {
      setRoomId(data.roomId);
      setPlayerColor(data.color);
      setGameStatus("waiting");
    });

    // Game starts when both players are ready
    socketRef.current.on("game_start", (data) => {
      setRoomId(data.roomId);
      setPlayerColor(data.color);
      setGameStarted(true);
      setGameStatus("playing");
      setIsSearching(false);
      setGame(new Chess());
      setMoveHistory([]);
      setCapturedPieces({ white: [], black: [] });
      setWhiteTime(600);
      setBlackTime(600);
    });

    socketRef.current.on("receive_move", (data) => {
      setGame((prevGame) => {
        const newGame = new Chess(prevGame.fen());
        const move = newGame.move(data.move);
        if (move && move.captured) {
          setCapturedPieces((prev) => ({
            ...prev,
            [move.color === "w" ? "white" : "black"]: [
              ...prev[move.color === "w" ? "white" : "black"],
              move.captured,
            ],
          }));
        }
        return newGame;
      });
      setMoveHistory((prev) => [...prev, data.move]);
    });

    socketRef.current.on("game_reset", () => {
      setGame(new Chess());
      setMoveHistory([]);
      setCapturedPieces({ white: [], black: [] });
      setWhiteTime(600);
      setBlackTime(600);
      setGameStatus("playing");
    });

    socketRef.current.on("game_over", (data) => {
      setGameStatus(data.reason);
      clearInterval(timerRef.current);
    });

    socketRef.current.on("chat_message", (data) => {
      setMessages((prev) => [...prev, data]);
    });

    socketRef.current.on("opponent_disconnected", () => {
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
    socketRef.current?.emit("find_game");
  };

  const cancelSearch = () => {
    setIsSearching(false);
    setGameStatus("idle");
    socketRef.current?.emit("cancel_search");
  };

  const makeAMove = useCallback(
    (move) => {
      try {
        const gameCopy = new Chess(game.fen());
        const result = gameCopy.move(move);
        if (result) {
          setGame(gameCopy);
          setMoveHistory((prev) => [...prev, move]);
          
          if (result.captured) {
            setCapturedPieces((prev) => ({
              ...prev,
              [result.color === "w" ? "white" : "black"]: [
                ...prev[result.color === "w" ? "white" : "black"],
                result.captured,
              ],
            }));
          }

          socketRef.current?.emit("send_move", { move, roomId });

          // Check game end conditions
          if (gameCopy.isCheckmate()) {
            setGameStatus(gameCopy.turn() === "w" ? "black_wins" : "white_wins");
          } else if (gameCopy.isDraw()) {
            setGameStatus("draw");
          } else if (gameCopy.isStalemate()) {
            setGameStatus("stalemate");
          }

          return result;
        }
      } catch (e) {
        return null;
      }
    },
    [game, roomId]
  );

  // Get legal moves for a square and highlight them
  const getMoveOptions = useCallback((square) => {
    const moves = game.moves({
      square,
      verbose: true,
    });
    if (moves.length === 0) {
      return {};
    }

    const newSquares = {};
    moves.forEach((move) => {
      newSquares[move.to] = {
        background:
          game.get(move.to) && game.get(move.to).color !== game.get(square).color
            ? "radial-gradient(circle, rgba(255,0,0,.4) 85%, transparent 85%)"
            : "radial-gradient(circle, rgba(0,255,0,.3) 25%, transparent 25%)",
        borderRadius: "50%",
      };
    });
    newSquares[square] = {
      background: "rgba(255, 255, 0, 0.4)",
    };
    return newSquares;
  }, [game]);

  const onSquareClick = useCallback((square) => {
    // Get current turn info
    const currentTurn = game.turn(); // 'w' or 'b'
    const playerTurn = playerColor === "white" ? "w" : "b";
    const piece = game.get(square);

    // If no piece is selected yet, try to select one
    if (!moveFrom) {
      // Can only select your own pieces on your turn
      if (piece && piece.color === currentTurn) {
        // Check if it's player's turn (for multiplayer)
        if (gameStarted && gameStatus === "playing" && currentTurn !== playerTurn) {
          return; // Not your turn in multiplayer
        }
        const moveOptions = getMoveOptions(square);
        if (Object.keys(moveOptions).length > 0) {
          setOptionSquares(moveOptions);
          setMoveFrom(square);
        }
      }
      return;
    }

    // If clicking the same square, deselect
    if (moveFrom === square) {
      setMoveFrom("");
      setOptionSquares({});
      return;
    }

    // Check if the clicked square is a valid move destination
    const moves = game.moves({
      square: moveFrom,
      verbose: true,
    });

    const foundMove = moves.find((m) => m.from === moveFrom && m.to === square);

    if (foundMove) {
      // Valid move - make it
      const moveResult = makeAMove({
        from: moveFrom,
        to: square,
        promotion: "q",
      });

      if (moveResult) {
        setMoveFrom("");
        setOptionSquares({});
      }
      return;
    }

    // Not a valid move destination
    // Check if clicking another own piece to select it instead
    if (piece && piece.color === currentTurn) {
      if (gameStarted && gameStatus === "playing" && currentTurn !== playerTurn) {
        setMoveFrom("");
        setOptionSquares({});
        return;
      }
      const moveOptions = getMoveOptions(square);
      if (Object.keys(moveOptions).length > 0) {
        setOptionSquares(moveOptions);
        setMoveFrom(square);
      } else {
        setMoveFrom("");
        setOptionSquares({});
      }
    } else {
      // Clicked on empty square or opponent's piece that's not a valid move
      setMoveFrom("");
      setOptionSquares({});
    }
  }, [game, moveFrom, playerColor, gameStarted, gameStatus, getMoveOptions, makeAMove]);

  const onPieceDragBegin = (piece, sourceSquare) => {
    const currentTurn = game.turn();
    const playerTurn = playerColor === "white" ? "w" : "b";
    
    // Only allow dragging own pieces on your turn
    const pieceColor = piece[0]; // 'w' or 'b'
    if (pieceColor !== currentTurn) {
      return false;
    }
    
    // In multiplayer, check if it's your turn
    if (gameStarted && gameStatus === "playing" && currentTurn !== playerTurn) {
      return false;
    }

    const moveOptions = getMoveOptions(sourceSquare);
    setOptionSquares(moveOptions);
    setMoveFrom(sourceSquare);
    return true;
  };

  const onPieceDragEnd = () => {
    setOptionSquares({});
    setMoveFrom("");
  };

  const onDrop = useCallback((sourceSquare, targetSquare, piece) => {
    const currentTurn = game.turn();
    const playerTurn = playerColor === "white" ? "w" : "b";
    const pieceColor = piece[0];

    // Only allow moving pieces of the current turn
    if (pieceColor !== currentTurn) {
      return false;
    }

    // In multiplayer, check if it's your turn
    if (gameStarted && gameStatus === "playing" && currentTurn !== playerTurn) {
      return false;
    }

    const move = makeAMove({
      from: sourceSquare,
      to: targetSquare,
      promotion: "q",
    });

    setMoveFrom("");
    setOptionSquares({});

    return move !== null;
  }, [game, playerColor, gameStarted, gameStatus, makeAMove]);

  const onSquareRightClick = (square) => {
    const colour = "rgba(255, 0, 0, 0.5)";
    setRightClickedSquares({
      ...rightClickedSquares,
      [square]:
        rightClickedSquares[square] &&
        rightClickedSquares[square].backgroundColor === colour
          ? undefined
          : { backgroundColor: colour },
    });
  };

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
      socketRef.current?.emit("chat_message", { roomId, message });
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

  // Lobby screen - Find Game
  if (!gameStarted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
        <div className="bg-slate-800/80 backdrop-blur-lg p-8 rounded-2xl shadow-2xl border border-slate-700 max-w-md w-full">
          <div className="text-center mb-8">
            <h1 className="text-5xl font-bold bg-gradient-to-r from-blue-400 via-purple-400 to-pink-400 bg-clip-text text-transparent mb-2">
              ♛ Chess Arena
            </h1>
            <p className="text-slate-400">Play chess with players online</p>
          </div>

          <div className="space-y-6">
            {!isSearching ? (
              <button
                className="w-full bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-500 hover:to-emerald-500 text-white font-bold py-5 px-6 rounded-xl transition-all transform hover:scale-[1.02] active:scale-[0.98] shadow-lg text-xl"
                onClick={findGame}
              >
                ⚔️ Play Now
              </button>
            ) : (
              <div className="text-center space-y-4">
                <div className="flex items-center justify-center gap-3">
                  <div className="w-4 h-4 bg-purple-500 rounded-full animate-bounce"></div>
                  <div className="w-4 h-4 bg-purple-500 rounded-full animate-bounce" style={{ animationDelay: "0.1s" }}></div>
                  <div className="w-4 h-4 bg-purple-500 rounded-full animate-bounce" style={{ animationDelay: "0.2s" }}></div>
                </div>
                <p className="text-slate-300 text-lg">
                  {gameStatus === "waiting" ? "Waiting for opponent..." : "Finding a worthy opponent..."}
                </p>
                {playerColor && (
                  <p className="text-slate-400">
                    You will play as <span className={`font-bold ${playerColor === "white" ? "text-white" : "text-slate-900 bg-white px-2 rounded"}`}>{playerColor}</span>
                  </p>
                )}
                <button
                  className="mt-4 text-slate-400 hover:text-white underline"
                  onClick={cancelSearch}
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="border-t border-slate-700 pt-6 mt-6">
              <p className="text-center text-slate-500 text-sm">
                Click "Play Now" to be matched with another player automatically
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Game screen
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 p-4">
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
              <Chessboard
                id="PlayableBoard"
                position={game.fen()}
                onPieceDrop={onDrop}
                onSquareClick={onSquareClick}
                onSquareRightClick={onSquareRightClick}
                onPieceDragBegin={onPieceDragBegin}
                onPieceDragEnd={onPieceDragEnd}
                boardOrientation={playerColor || "white"}
                customBoardStyle={{
                  borderRadius: "8px",
                  boxShadow: "0 10px 40px rgba(0, 0, 0, 0.4)",
                }}
                customSquareStyles={optionSquares}
                customDarkSquareStyle={{ backgroundColor: "#7c3aed" }}
                customLightSquareStyle={{ backgroundColor: "#c4b5fd" }}
                animationDuration={200}
                arePiecesDraggable={true}
                areArrowsAllowed={true}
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