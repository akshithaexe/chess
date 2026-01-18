import React, { useState, useEffect, useCallback } from 'react';
import { Chess } from 'chess.js';

// Beautiful, clean chess pieces using Unicode with consistent styling
const getPieceEmoji = (type, color) => {
  const pieces = {
    'w': {
      'p': '♙',
      'n': '♘',
      'b': '♗',
      'r': '♖',
      'q': '♕',
      'k': '♔'
    },
    'b': {
      'p': '♙', // Same as white pawn for consistent look
      'n': '♘', // Same as white knight
      'b': '♗', // Same as white bishop
      'r': '♖', // Same as white rook
      'q': '♕', // Same as white queen
      'k': '♔'  // Same as white king
    }
  };
  return pieces[color]?.[type] || '';
};

export function ChessBoard({ position, playerColor, onMove, onGameEnd, moveHistory: externalMoveHistory }) {
  const [game, setGame] = useState(new Chess());
  const [selectedSquare, setSelectedSquare] = useState(null);
  const [validMoves, setValidMoves] = useState([]);
  const [lastMove, setLastMove] = useState(null);
  const [moveHistory, setMoveHistory] = useState([]);

  // Initialize game with position and update when position changes
  useEffect(() => {
    if (position) {
      console.log('🔄 Updating chess board with new position:', position);
      const newGame = new Chess(position);
      setGame(newGame);
      
      // Use external move history if provided, otherwise use internal
      const historyToUse = externalMoveHistory || newGame.history();
      setMoveHistory(historyToUse);
      
      // Clear selection when position updates from server
      setSelectedSquare(null);
      setValidMoves([]);
      
      // Update last move highlighting if we have move history
      const verboseHistory = newGame.history({ verbose: true });
      if (verboseHistory.length > 0) {
        const lastMoveData = verboseHistory[verboseHistory.length - 1];
        setLastMove({ from: lastMoveData.from, to: lastMoveData.to });
      }
    }
  }, [position, externalMoveHistory]);

  const getSquareColor = (row, col) => {
    const isLight = (row + col) % 2 === 0;
    
    // Calculate the square name
    const file = String.fromCharCode(97 + col); // 'a' to 'h'
    const rank = playerColor === 'black' ? row + 1 : 8 - row;
    const square = `${file}${rank}`;
    
    // Highlight selected square
    if (selectedSquare === square) {
      return 'bg-gradient-to-br from-yellow-400 to-amber-500 shadow-2xl ring-4 ring-yellow-300';
    }
    
    // Highlight last move
    if (lastMove && (lastMove.from === square || lastMove.to === square)) {
      return isLight 
        ? 'bg-gradient-to-br from-yellow-200 to-yellow-300 shadow-lg' 
        : 'bg-gradient-to-br from-yellow-400 to-yellow-500 shadow-lg';
    }
    
    // Highlight valid moves
    if (validMoves.includes(square)) {
      return isLight 
        ? 'bg-gradient-to-br from-green-200 to-green-300 shadow-lg ring-2 ring-green-400' 
        : 'bg-gradient-to-br from-green-400 to-green-500 shadow-lg ring-2 ring-green-300';
    }
    
    // Default colors - luxurious look with rich gradients
    return isLight 
      ? 'bg-gradient-to-br from-amber-100 to-amber-200 hover:from-amber-200 hover:to-amber-300 transition-all duration-200' 
      : 'bg-gradient-to-br from-amber-700 to-amber-800 hover:from-amber-600 hover:to-amber-700 transition-all duration-200';
  };

  const getPiece = (row, col) => {
    const file = String.fromCharCode(97 + col);
    const rank = playerColor === 'black' ? row + 1 : 8 - row;
    const square = `${file}${rank}`;
    
    const piece = game.get(square);
    return piece || null;
  };

  const handleSquareClick = useCallback((row, col) => {
    const file = String.fromCharCode(97 + col);
    const rank = playerColor === 'black' ? row + 1 : 8 - row;
    const square = `${file}${rank}`;

    // If it's not the player's turn, ignore the click
    const currentTurn = game.turn();
    if ((playerColor === 'white' && currentTurn !== 'w') || 
        (playerColor === 'black' && currentTurn !== 'b')) {
      return;
    }

    if (selectedSquare === null) {
      // Select a piece
      const piece = game.get(square);
      if (piece && piece.color === (playerColor === 'white' ? 'w' : 'b')) {
        setSelectedSquare(square);
        const moves = game.moves({ square, verbose: true });
        setValidMoves(moves.map((move) => move.to));
      }
    } else {
      // Try to make a move
      if (selectedSquare === square) {
        // Deselect if clicking the same square
        setSelectedSquare(null);
        setValidMoves([]);
      } else {
        // Try to make a move
        try {
          // Check if it's a pawn promotion
          const piece = game.get(selectedSquare);
          const isPromotion = piece?.type === 'p' && 
                             ((piece.color === 'w' && square[1] === '8') || 
                              (piece.color === 'b' && square[1] === '1'));

          let promotion = undefined;
          if (isPromotion) {
            promotion = 'q'; // Default to queen
          }

          // Test the move locally first to validate
          const tempGame = new Chess(game.fen());
          const testMove = tempGame.move({
            from: selectedSquare,
            to: square,
            promotion
          });

          if (testMove) {
            // Valid move - send to server
            console.log('📤 Sending move to server:', { from: selectedSquare, to: square, promotion });
            
            // Clear selection immediately
            setSelectedSquare(null);
            setValidMoves([]);
            
            // Notify parent component to send to server
            onMove({
              from: selectedSquare,
              to: square,
              promotion: promotion || undefined
            });
          } else {
            // Invalid move, try to select new piece
            const newPiece = game.get(square);
            if (newPiece && newPiece.color === (playerColor === 'white' ? 'w' : 'b')) {
              setSelectedSquare(square);
              const moves = game.moves({ square, verbose: true });
              setValidMoves(moves.map((move) => move.to));
            } else {
              setSelectedSquare(null);
              setValidMoves([]);
            }
          }
        } catch (error) {
          console.error('Error making move:', error);
          // Invalid move, try to select new piece
          const newPiece = game.get(square);
          if (newPiece && newPiece.color === (playerColor === 'white' ? 'w' : 'b')) {
            setSelectedSquare(square);
            const moves = game.moves({ square, verbose: true });
            setValidMoves(moves.map((move) => move.to));
          } else {
            setSelectedSquare(null);
            setValidMoves([]);
          }
        }
      }
    }
  }, [game, selectedSquare, playerColor, onMove]);

  const renderSquare = (row, col) => {
    const piece = getPiece(row, col);
    const file = String.fromCharCode(97 + col);
    const rank = playerColor === 'black' ? row + 1 : 8 - row;
    const square = `${file}${rank}`;

    return (
      <div
        key={`${row}-${col}`}
        className={`
          aspect-square flex items-center justify-center cursor-pointer
          transition-all duration-300 hover:shadow-2xl relative
          select-none border border-amber-900/20 rounded-lg
          hover:scale-105 active:scale-95
          ${getSquareColor(row, col)}
        `}
        onClick={() => handleSquareClick(row, col)}
      >
        {/* Coordinates */}
        <div className="absolute inset-0 flex justify-between items-between p-1 text-xs font-bold opacity-40 pointer-events-none">
          {col === 0 && (
            <div className="absolute top-0 left-1">
              {rank}
            </div>
          )}
          {row === 7 && (
            <div className="absolute bottom-0 right-1">
              {file}
            </div>
          )}
        </div>

        {/* Piece - Clean & Modern */}
        {piece && (
          <div className="relative w-16 h-16 flex items-center justify-center group">
            {/* Glow effect on hover */}
            <div className={`absolute inset-0 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-200 ${
              piece.color === 'w' 
                ? 'bg-gradient-to-br from-blue-300/30 via-white/20 to-purple-300/30' 
                : 'bg-gradient-to-br from-amber-400/30 via-yellow-200/20 to-orange-400/30'
            }`}></div>
            
            {/* 3D Shadow base */}
            <div className={`absolute bottom-1 left-1/2 transform -translate-x-1/2 w-12 h-1.5 rounded-full blur-md ${
              piece.color === 'w' ? 'bg-black/40' : 'bg-black/60'
            }`}></div>
            
            {/* Piece Text with clean styling */}
            <span className={`
              select-none text-6xl transition-all duration-200 transform
              group-hover:scale-125 group-hover:drop-shadow-[0_10px_20px_rgba(0,0,0,0.6)]
              ${piece.color === 'w' 
                ? 'text-white drop-shadow-[0_4px_8px_rgba(0,0,0,0.7),0_1px_2px_rgba(0,0,0,0.5)] filter brightness-110' 
                : 'text-slate-900 drop-shadow-[0_4px_8px_rgba(0,0,0,0.7),0_1px_2px_rgba(255,255,255,0.3)] filter brightness-95'
              }
            `}>
              {getPieceEmoji(piece.type, piece.color)}
            </span>
          </div>
        )}

        {/* Valid move indicator - Glowing circle */}
        {validMoves.includes(square) && !piece && (
          <div className="absolute w-6 h-6 bg-gradient-to-br from-emerald-400 via-green-400 to-teal-500 rounded-full opacity-90 shadow-xl shadow-emerald-500/60 animate-pulse ring-2 ring-emerald-300/50"></div>
        )}

        {/* Valid capture indicator - Ring */}
        {validMoves.includes(square) && piece && (
          <div className="absolute inset-1 border-4 border-red-500 rounded-full opacity-60 animate-pulse"></div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col items-center gap-6">
      {/* Chess Board */}
      <div className="relative">
        {/* Board Shadow */}
        <div className="absolute -inset-4 bg-gradient-to-br from-black/40 to-black/20 rounded-2xl blur-2xl"></div>
        
        {/* Actual Board */}
        <div className="relative grid grid-cols-8 border-8 border-amber-900 rounded-xl overflow-hidden shadow-2xl bg-amber-900"
             style={{
               boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5), inset 0 2px 5px rgba(255, 255, 255, 0.1)'
             }}>
          {Array.from({ length: 8 }, (_, row) =>
            Array.from({ length: 8 }, (_, col) => renderSquare(row, col))
          )}
        </div>
      </div>

      {/* Game Info - Styled */}
      <div className="w-full max-w-md bg-gradient-to-r from-slate-800/80 to-slate-900/80 backdrop-blur-sm rounded-lg p-4 border border-slate-700/50 shadow-xl">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-slate-300 font-medium">Playing as</span>
            <span className={`px-4 py-1 rounded-full font-bold text-sm ${
              playerColor === 'white' 
                ? 'bg-gradient-to-r from-yellow-400 to-amber-300 text-slate-900'
                : 'bg-gradient-to-r from-slate-700 to-slate-800 text-white'
            }`}>
              {playerColor?.toUpperCase()}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-300 font-medium">Turn</span>
            <span className="px-4 py-1 rounded-full font-bold text-sm bg-blue-500/30 border border-blue-400/50 text-blue-200">
              {game.turn() === 'w' ? '♔ White' : '♚ Black'}
            </span>
          </div>

          {game.inCheck() && (
            <div className="px-4 py-2 rounded-lg bg-red-500/30 border border-red-400/50 text-red-200 font-bold text-center animate-pulse">
              ⚠️ CHECK!
            </div>
          )}

          {game.isCheckmate() && (
            <div className="px-4 py-2 rounded-lg bg-purple-500/30 border border-purple-400/50 text-purple-200 font-bold text-center">
              🏆 CHECKMATE!
            </div>
          )}
        </div>
      </div>

      {/* Move History - Styled */}
      <div className="w-full max-w-md bg-gradient-to-r from-slate-800/80 to-slate-900/80 backdrop-blur-sm rounded-lg p-4 border border-slate-700/50 shadow-xl">
        <h3 className="text-sm font-bold text-slate-300 mb-3 flex items-center gap-2">
          📜 Move History
        </h3>
        <div className="flex flex-wrap gap-2">
          {moveHistory.length === 0 ? (
            <p className="text-slate-500 text-sm">No moves yet</p>
          ) : (
            moveHistory.map((move, index) => (
              <span 
                key={index} 
                className="px-3 py-1 rounded-lg bg-slate-700/50 border border-slate-600/50 text-slate-200 text-sm font-mono hover:bg-slate-600/50 transition-colors"
              >
                {Math.floor(index / 2) + 1}{index % 2 === 0 ? '.' : '...'} {move}
              </span>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
