const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: ["http://localhost:5173", "http://localhost:3000", "http://127.0.0.1:5173"],
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// Store room data and matchmaking queue
const rooms = new Map();
let waitingPlayer = null; // Player waiting for a match

io.on("connection", (socket) => {
  console.log(`✅ User connected: ${socket.id}`);

  // Handle matchmaking - find a game
  socket.on("find_game", () => {
    console.log(`🔍 Player ${socket.id} looking for a game`);

    if (waitingPlayer && waitingPlayer.id !== socket.id) {
      // Match found! Create a new room
      const roomId = `game_${Date.now()}`;
      
      // Randomly assign colors
      const firstPlayerColor = Math.random() < 0.5 ? "white" : "black";
      const secondPlayerColor = firstPlayerColor === "white" ? "black" : "white";

      // Create room
      rooms.set(roomId, {
        players: [
          { id: waitingPlayer.id, color: firstPlayerColor },
          { id: socket.id, color: secondPlayerColor }
        ],
        moves: [],
        whiteTime: 600,
        blackTime: 600,
        currentTurn: "w",
      });

      // Join both players to the room
      waitingPlayer.join(roomId);
      socket.join(roomId);

      // Store room reference
      waitingPlayer.roomId = roomId;
      waitingPlayer.playerColor = firstPlayerColor;
      socket.roomId = roomId;
      socket.playerColor = secondPlayerColor;

      // Notify both players that game is starting
      waitingPlayer.emit("game_start", {
        roomId,
        color: firstPlayerColor,
      });
      socket.emit("game_start", {
        roomId,
        color: secondPlayerColor,
      });

      console.log(`🎮 Game started! Room: ${roomId}`);
      console.log(`   Player 1: ${waitingPlayer.id} (${firstPlayerColor})`);
      console.log(`   Player 2: ${socket.id} (${secondPlayerColor})`);

      // Clear waiting player
      waitingPlayer = null;
    } else {
      // No one waiting, this player waits
      waitingPlayer = socket;
      
      // Create a temporary room for the waiting player
      const roomId = `waiting_${socket.id}`;
      socket.roomId = roomId;
      socket.playerColor = "white"; // First player gets white
      
      socket.emit("waiting_for_opponent", {
        roomId,
        color: "white",
      });
      
      console.log(`⏳ Player ${socket.id} is waiting for an opponent`);
    }
  });

  // Cancel matchmaking search
  socket.on("cancel_search", () => {
    if (waitingPlayer && waitingPlayer.id === socket.id) {
      waitingPlayer = null;
      console.log(`❌ Player ${socket.id} cancelled search`);
    }
  });

  // Handle leaving game
  socket.on("leave_game", () => {
    if (socket.roomId) {
      const room = rooms.get(socket.roomId);
      if (room) {
        socket.to(socket.roomId).emit("opponent_disconnected");
        room.players = room.players.filter((p) => p.id !== socket.id);
        if (room.players.length === 0) {
          rooms.delete(socket.roomId);
        }
      }
      socket.leave(socket.roomId);
      socket.roomId = null;
      socket.playerColor = null;
    }
  });

  // Handle moves
  socket.on("send_move", (data) => {
    const { move, roomId } = data;
    
    console.log(`♟️ Move in room ${roomId}:`, move);
    
    // Broadcast move to other players in the room
    socket.to(roomId).emit("receive_move", { move });

    // Update room state
    const room = rooms.get(roomId);
    if (room) {
      room.moves.push(move);
      room.currentTurn = room.currentTurn === "w" ? "b" : "w";
    }
  });

  // Handle game reset
  socket.on("reset_game", (data) => {
    const { roomId } = data;
    
    const room = rooms.get(roomId);
    if (room) {
      room.moves = [];
      room.whiteTime = 600;
      room.blackTime = 600;
      room.currentTurn = "w";
    }

    socket.to(roomId).emit("game_reset");
    console.log(`🔄 Game reset in room ${roomId}`);
  });

  // Handle resignation
  socket.on("resign", (data) => {
    const { roomId, winner } = data;
    socket.to(roomId).emit("game_over", { reason: winner });
    console.log(`🏳️ Player resigned in room ${roomId}`);
  });

  // Handle chat messages
  socket.on("chat_message", (data) => {
    const { roomId, message } = data;
    socket.to(roomId).emit("chat_message", message);
    console.log(`💬 Chat in room ${roomId}:`, message.text);
  });

  // Handle disconnection
  socket.on("disconnect", () => {
    console.log(`❌ User disconnected: ${socket.id}`);
    
    // Remove from waiting queue if they were waiting
    if (waitingPlayer && waitingPlayer.id === socket.id) {
      waitingPlayer = null;
      console.log(`🗑️ Removed ${socket.id} from waiting queue`);
    }
    
    if (socket.roomId) {
      const room = rooms.get(socket.roomId);
      if (room) {
        // Remove player from room
        room.players = room.players.filter((p) => p.id !== socket.id);
        
        // Notify other players
        socket.to(socket.roomId).emit("opponent_disconnected");
        
        // Clean up empty rooms
        if (room.players.length === 0) {
          rooms.delete(socket.roomId);
          console.log(`🗑️ Room ${socket.roomId} deleted (empty)`);
        }
      }
    }
  });
});

// Health check endpoint
app.get("/", (req, res) => {
  res.json({ 
    status: "Chess server running",
    rooms: rooms.size,
    waitingPlayers: waitingPlayer ? 1 : 0,
    connections: io.engine.clientsCount,
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`
  ♛ ═══════════════════════════════════════ ♛
  
     Chess Server running on port ${PORT}
     
     Open http://localhost:5173 to play!
     
  ♛ ═══════════════════════════════════════ ♛
  `);
});