const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { initializeChessSocket } = require("./chessSocket");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: ["http://localhost:5173", "http://localhost:3000", "http://127.0.0.1:5173"],
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// Initialize chess socket handlers
initializeChessSocket(io);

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