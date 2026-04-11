const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { RoomManager, CATEGORIES, SUBCATEGORIES, ALTERNATE_SUBCATEGORIES, DIFFICULTIES } = require('./game');

const app = express();
const server = createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const manager = new RoomManager(io);

// Clean up empty rooms every minute
setInterval(() => manager.cleanup(), 60_000);

io.on('connection', (socket) => {
  console.log(`+ ${socket.id}`);

  socket.on('get-rooms', () => socket.emit('room-list', manager.list()));

  socket.on('get-constants', () => {
    socket.emit('constants', {
      categories: CATEGORIES,
      subcategories: SUBCATEGORIES,
      alternateSubcategories: ALTERNATE_SUBCATEGORIES,
      difficulties: DIFFICULTIES,
    });
  });

  socket.on('join-room', ({ roomName, username }) => {
    if (!roomName || !username) {
      return socket.emit('error', { message: 'Room name and username are required.' });
    }
    roomName = roomName.trim().substring(0, 50);
    username = username.trim().substring(0, 30);

    // Leave previous room
    if (socket.currentRoom) {
      const prev = socket.currentRoom;
      const empty = prev.removePlayer(socket.id);
      socket.leave(prev.name);
      if (empty) { prev.destroy(); manager.rooms.delete(prev.name); }
    }

    // Emit constants on the same socket RIGHT BEFORE room-state (from addPlayer).
    // Both travel on the same TCP connection, so arrival order is guaranteed.
    // This eliminates the race where room-state arrived before the async
    // get-constants response, leaving categories/difficulties empty.
    socket.emit('constants', {
      categories: CATEGORIES,
      subcategories: SUBCATEGORIES,
      alternateSubcategories: ALTERNATE_SUBCATEGORIES,
      difficulties: DIFFICULTIES,
    });

    const room = manager.getOrCreate(roomName);
    room.addPlayer(socket, username);
    socket.currentRoom = room;
  });

  socket.on('leave-room', () => {
    if (!socket.currentRoom) return;
    const room = socket.currentRoom;
    const empty = room.removePlayer(socket.id);
    socket.leave(room.name);
    if (empty) { room.destroy(); manager.rooms.delete(room.name); }
    socket.currentRoom = null;
    socket.emit('left-room');
  });

  // Game events – delegate to the player's current room
  socket.on('buzz',         ()  => socket.currentRoom?.handleBuzz(socket.id));
  socket.on('answer',       (a) => socket.currentRoom?.handleAnswer(socket.id, a));
  socket.on('live-answer',  (t) => socket.currentRoom?.handleLiveAnswer(socket.id, t));
  socket.on('next',         ()  => socket.currentRoom?.handleNext());
  socket.on('chat',         (m) => socket.currentRoom?.handleChat(socket.id, m));
  socket.on('settings',     (s) => socket.currentRoom?.handleSettings(socket.id, s));
  socket.on('clear-stats',  ()  => socket.currentRoom?.handleClearStats());

  socket.on('disconnect', () => {
    console.log(`- ${socket.id}`);
    manager.handleDisconnect(socket);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`QuizBowl Live  →  http://localhost:${PORT}`));
