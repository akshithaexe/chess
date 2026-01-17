const { v4: uuidv4 } = require('uuid');

class GameManager {
  constructor() {
    this.rooms = new Map();
    this.waitingPlayers = [];
    this.playerToRoom = new Map();
  }

  addPlayer(playerId, playerName = 'Anonymous') {
    // Check if player is already in a room
    if (this.playerToRoom.has(playerId)) {
      return this.rooms.get(this.playerToRoom.get(playerId));
    }

    // Check if there's a waiting player
    if (this.waitingPlayers.length > 0) {
      const waitingPlayer = this.waitingPlayers.shift();
      
      // Create a new room with both players
      const room = this.createRoom();
      
      // Assign colors randomly
      const colors = Math.random() < 0.5 ? ['white', 'black'] : ['black', 'white'];
      
      room.players.push(
        { id: waitingPlayer.id, name: waitingPlayer.name, color: colors[0] },
        { id: playerId, name: playerName, color: colors[1] }
      );

      // Map players to room
      this.playerToRoom.set(waitingPlayer.id, room.id);
      this.playerToRoom.set(playerId, room.id);

      return room;
    } else {
      // Add player to waiting list
      this.waitingPlayers.push({ id: playerId, name: playerName });
      
      // Create a room for the waiting player
      const room = this.createRoom();
      room.players.push({ id: playerId, name: playerName, color: 'white' });
      this.playerToRoom.set(playerId, room.id);
      
      return room;
    }
  }

  createRoom() {
    const roomId = uuidv4();
    const room = {
      id: roomId,
      players: [],
      moves: [],
      status: 'waiting',
      createdAt: Date.now(),
    };
    this.rooms.set(roomId, room);
    return room;
  }

  getRoom(roomId) {
    return this.rooms.get(roomId);
  }

  getPlayerRoom(playerId) {
    return this.playerToRoom.get(playerId);
  }

  recordMove(roomId, move) {
    const room = this.rooms.get(roomId);
    if (room) {
      room.moves.push({
        ...move,
        timestamp: Date.now(),
      });
    }
  }

  removePlayer(playerId) {
    const roomId = this.playerToRoom.get(playerId);
    
    // Remove from waiting list
    this.waitingPlayers = this.waitingPlayers.filter(p => p.id !== playerId);
    
    // Remove from room
    if (roomId) {
      const room = this.rooms.get(roomId);
      if (room) {
        room.players = room.players.filter(p => p.id !== playerId);
        
        // If room is empty, delete it
        if (room.players.length === 0) {
          this.rooms.delete(roomId);
        }
      }
      this.playerToRoom.delete(playerId);
    }
  }

  endGame(roomId) {
    const room = this.rooms.get(roomId);
    if (room) {
      room.status = 'ended';
      room.players.forEach(player => {
        this.playerToRoom.delete(player.id);
      });
      this.rooms.delete(roomId);
    }
  }

  getRoomCount() {
    return this.rooms.size;
  }

  getWaitingCount() {
    return this.waitingPlayers.length;
  }
}

module.exports = GameManager;
