const { Chess } = require('chess.js');

// In-memory storage for games
const activeGames = new Map();
const waitingQueue = [];
const playerSockets = new Map();

function initializeChessSocket(io) {
  io.on('connection', (socket) => {
    console.log('🔌 Player connected:', socket.id);

    socket.on('join-game-queue', (playerData) => {
      console.log('🎮 Player joining queue:', playerData);
      
      const player = {
        ...playerData,
        socketId: socket.id
      };

      // Store socket reference
      playerSockets.set(socket.id, socket);
      
      // Check if there's someone waiting
      if (waitingQueue.length === 0) {
        // First player - add to queue
        waitingQueue.push(player);
        socket.emit('waiting-for-opponent');
        console.log('⏳ Player added to waiting queue');
      } else {
        // Second player - create game
        const opponent = waitingQueue.shift();
        const gameId = generateGameId();
        
        // Randomly assign colors
        const isWhite = Math.random() > 0.5;
        const whitePlayer = isWhite ? player : opponent;
        const blackPlayer = isWhite ? opponent : player;

        const game = {
          id: gameId,
          white: whitePlayer,
          black: blackPlayer,
          chess: new Chess(),
          turn: 'white',
          status: 'active',
          whiteReady: false,
          blackReady: false,
          createdAt: new Date()
        };

        activeGames.set(gameId, game);

        // Join both players to game room
        socket.join(gameId);
        const opponentSocket = playerSockets.get(opponent.socketId);
        if (opponentSocket) {
          opponentSocket.join(gameId);
        }

        // Notify both players
        socket.emit('game-found', {
          gameId,
          playerColor: isWhite ? 'white' : 'black',
          opponent: opponent,
          board: game.chess.fen()
        });

        if (opponentSocket) {
          opponentSocket.emit('game-found', {
            gameId,
            playerColor: isWhite ? 'black' : 'white',
            opponent: player,
            board: game.chess.fen()
          });
        }

        console.log('🎯 Game created:', gameId, 'White:', whitePlayer.name, 'Black:', blackPlayer.name);
      }
    });

    // Tournament game joining
    socket.on('join-tournament-game', async (data) => {
      console.log('🏆 Player joining tournament game:', data.gameId, data.player.name);
      
      const { gameId, player: playerData } = data;
      const player = {
        ...playerData,
        socketId: socket.id
      };

      // Store socket reference
      playerSockets.set(socket.id, socket);
      
      try {
        // Check if game already exists in activeGames
        let game = activeGames.get(gameId);
        
        if (!game) {
          console.log('🆕 Creating new tournament game for ID:', gameId);
          // Create new game for tournament with proper initialization
          game = {
            id: gameId,
            white: null,
            black: null,
            chess: new Chess(),
            turn: 'white',
            status: 'waiting',
            whiteReady: false,
            blackReady: false,
            createdAt: new Date()
          };
          activeGames.set(gameId, game);
          console.log('✅ Game created and stored in activeGames');
        } else {
          console.log('🔄 Found existing game for ID:', gameId, 'Status:', game.status);
        }

        // Join player to game room
        socket.join(gameId);
        console.log('🏠 Player joined game room:', gameId);

        // Assign player color based on player data
        // For now, assign first player as white, second as black
        if (!game.white) {
          game.white = player;
          console.log('🤍 White player connected:', player.name);
        } else if (!game.black) {
          game.black = player;
          console.log('🖤 Black player connected:', player.name);
        } else {
          socket.emit('error', { message: 'Game is full' });
          return;
        }

        // Check if both players are connected
        if (game.white && game.black) {
          game.status = 'ready';
          
          // Notify both players that they can now start
          const whiteSocket = playerSockets.get(game.white.socketId);
          const blackSocket = playerSockets.get(game.black.socketId);

          if (whiteSocket) {
            whiteSocket.emit('tournament-game-ready', {
              gameId,
              playerColor: 'white',
              opponent: game.black,
              status: 'ready',
              whiteReady: game.whiteReady,
              blackReady: game.blackReady,
              board: game.chess.fen(),
              turn: game.turn
            });
          }

          if (blackSocket) {
            blackSocket.emit('tournament-game-ready', {
              gameId,
              playerColor: 'black',
              opponent: game.white,
              status: 'ready',
              whiteReady: game.whiteReady,
              blackReady: game.blackReady,
              board: game.chess.fen(),
              turn: game.turn
            });
          }

          console.log('🎯 Tournament game ready for both players:', gameId);
        } else {
          // Still waiting for the other player
          socket.emit('waiting-for-opponent');
          console.log('⏳ Tournament game waiting for other player:', gameId);
        }
        
      } catch (error) {
        console.error('Error joining tournament game:', error);
        socket.emit('error', { message: 'Failed to join tournament game' });
      }
    });

    // Player ready for tournament game
    socket.on('tournament-ready', (data) => {
      const { gameId } = data;
      const game = activeGames.get(gameId);

      if (!game) {
        socket.emit('error', { message: 'Game not found' });
        return;
      }

      // Determine player color
      const isWhitePlayer = game.white?.socketId === socket.id;
      const isBlackPlayer = game.black?.socketId === socket.id;

      if (!isWhitePlayer && !isBlackPlayer) {
        socket.emit('error', { message: 'You are not in this game' });
        return;
      }

      // Set ready state
      if (isWhitePlayer) {
        game.whiteReady = true;
        console.log('🤍 White player ready:', game.white?.name);
      } else {
        game.blackReady = true;
        console.log('🖤 Black player ready:', game.black?.name);
      }

      // Check if both players are ready
      if (game.whiteReady && game.blackReady) {
        game.status = 'active';
        
        // Notify both players that the game has started
        io.to(gameId).emit('tournament-game-started', {
          gameId,
          board: game.chess.fen(),
          turn: game.turn
        });

        console.log('🚀 Tournament game started:', gameId);
      } else {
        // Notify both players about ready state update
        io.to(gameId).emit('tournament-ready-update', {
          gameId,
          whiteReady: game.whiteReady,
          blackReady: game.blackReady
        });
      }
    });

    socket.on('make-move', (data) => {
      const { gameId, move } = data;
      const game = activeGames.get(gameId);

      if (!game) {
        socket.emit('error', { message: 'Game not found' });
        return;
      }

      // Verify it's the player's turn
      const isWhitePlayer = game.white?.socketId === socket.id;
      const isBlackPlayer = game.black?.socketId === socket.id;
      
      if (!isWhitePlayer && !isBlackPlayer) {
        socket.emit('error', { message: 'You are not in this game' });
        return;
      }

      const playerColor = isWhitePlayer ? 'white' : 'black';
      if (game.turn !== playerColor) {
        socket.emit('error', { message: 'Not your turn' });
        return;
      }

      try {
        // Validate and make the move using chess.js
        const chessMove = game.chess.move({
          from: move.from,
          to: move.to,
          promotion: move.promotion || undefined
        });

        if (!chessMove) {
          socket.emit('error', { message: 'Invalid move' });
          return;
        }

        console.log('📝 Valid move made:', chessMove.san, 'from player:', playerColor);

        // Switch turns
        game.turn = game.turn === 'white' ? 'black' : 'white';

        // Check for game end conditions
        let gameEnded = false;
        let winner = 'Draw';
        let winReason = '';
        let result = 'Draw';

        if (game.chess.isGameOver()) {
          gameEnded = true;
          game.status = 'completed';

          if (game.chess.isCheckmate()) {
            winner = playerColor === 'white' ? game.white?.name || 'White' : game.black?.name || 'Black';
            winReason = 'Checkmate';
            result = playerColor === 'white' ? `White won` : `Black won`;
          } else if (game.chess.isStalemate()) {
            winReason = 'Stalemate';
            result = 'Draw - Stalemate';
          } else if (game.chess.isThreefoldRepetition()) {
            winReason = 'Threefold Repetition';
            result = 'Draw - Threefold Repetition';
          } else if (game.chess.isInsufficientMaterial()) {
            winReason = 'Insufficient Material';
            result = 'Draw - Insufficient Material';
          } else if (game.chess.isDraw()) {
            winReason = 'Draw';
            result = 'Draw';
          }

          game.winner = winner;
          game.winReason = winReason;
        }

        // Broadcast move to both players
        io.to(gameId).emit('move-made', {
          move: chessMove,
          turn: game.turn,
          board: game.chess.fen(),
          moveHistory: game.chess.history(),
          check: game.chess.inCheck()
        });

        // If game ended, broadcast completion
        if (gameEnded) {
          io.to(gameId).emit('game-completed', {
            winner,
            reason: winReason,
            result: result,
            moveHistory: game.chess.history(),
            finalBoard: game.chess.fen()
          });

          console.log('🏆 Game completed:', gameId, 'Winner:', winner, 'Reason:', winReason);

          // Clean up after 5 minutes
          setTimeout(() => {
            activeGames.delete(gameId);
            console.log('🧹 Game cleaned up:', gameId);
          }, 5 * 60 * 1000);
        }

        console.log('📤 Move broadcasted to game:', gameId);

      } catch (error) {
        console.error('Error processing move:', error);
        socket.emit('error', { message: 'Invalid move format' });
      }
    });

    socket.on('game-ended', (data) => {
      const { gameId, winner, reason } = data;
      const game = activeGames.get(gameId);

      if (game) {
        game.status = 'completed';
        game.winner = winner;
        game.winReason = reason;

        // Broadcast game end to both players
        io.to(gameId).emit('game-completed', {
          winner,
          reason,
          result: `${winner} - ${reason}`,
          moveHistory: game.chess.history(),
          finalBoard: game.chess.fen()
        });

        console.log('🏆 Game manually ended:', gameId, 'Winner:', winner, 'Reason:', reason);

        // Clean up after 5 minutes
        setTimeout(() => {
          activeGames.delete(gameId);
          console.log('🧹 Game cleaned up:', gameId);
        }, 5 * 60 * 1000);
      }
    });

    // Handle chat messages
    socket.on('chat-message', (data) => {
      const { gameId, message } = data;
      console.log('💬 Chat message in game:', gameId, message.text);
      
      // Broadcast message to other players in the game room
      socket.to(gameId).emit('chat-message', message);
    });

    socket.on('disconnect', () => {
      console.log('🔌 Player disconnected:', socket.id);
      
      // Remove from waiting queue
      const queueIndex = waitingQueue.findIndex(player => player.socketId === socket.id);
      if (queueIndex !== -1) {
        waitingQueue.splice(queueIndex, 1);
        console.log('❌ Player removed from queue');
      }

      // Handle active games
      for (const [gameId, game] of activeGames.entries()) {
        if (game.white?.socketId === socket.id || game.black?.socketId === socket.id) {
          if (game.status === 'active') {
            // Notify opponent of disconnection
            socket.to(gameId).emit('opponent-disconnected');
            console.log('⚠️ Player disconnected from active game:', gameId);
          }
        }
      }

      // Clean up socket reference
      playerSockets.delete(socket.id);
    });
  });

  console.log('🚀 Chess socket handlers initialized');
}

function generateGameId() {
  return 'game_' + Math.random().toString(36).substring(2) + Date.now().toString(36);
}

module.exports = {
  initializeChessSocket,
  activeGames,
  waitingQueue,
  generateGameId
};
