const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { RoomManager, CATEGORIES, SUBCATEGORIES, ALTERNATE_SUBCATEGORIES, DIFFICULTIES } = require('./game');
const log = require('./logger');

const app = express();
const server = createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const manager = new RoomManager(io);

// Clean up empty rooms every minute
setInterval(() => manager.cleanup(), 60_000);

io.on('connection', (socket) => {
  log.info('Socket connected', { socketId: socket.id });

  socket.on('get-rooms', () => {
    log.debug('get-rooms', { socketId: socket.id });
    socket.emit('room-list', manager.list());
  });

  socket.on('get-constants', () => {
    log.debug('get-constants', { socketId: socket.id });
    socket.emit('constants', {
      categories: CATEGORIES,
      subcategories: SUBCATEGORIES,
      alternateSubcategories: ALTERNATE_SUBCATEGORIES,
      difficulties: DIFFICULTIES,
    });
  });

  socket.on('join-room', ({ roomName, username }) => {
    if (!roomName || !username) {
      log.warn('join-room rejected — missing fields', { socketId: socket.id });
      return socket.emit('error', { message: 'Room name and username are required.' });
    }
    roomName = roomName.trim().substring(0, 50);
    username = username.trim().substring(0, 30);

    // Leave previous room
    if (socket.currentRoom) {
      const prev = socket.currentRoom;
      log.info('Player switching rooms', { socketId: socket.id, from: prev.name, to: roomName });
      const empty = prev.removePlayer(socket.id);
      socket.leave(prev.name);
      if (empty) {
        log.info('Room destroyed (empty after switch)', { room: prev.name });
        prev.destroy();
        manager.rooms.delete(prev.name);
      }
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
    log.info('Player joined room', { socketId: socket.id, room: roomName, username, playerCount: room.players.size });
  });

  socket.on('leave-room', () => {
    if (!socket.currentRoom) return;
    const room = socket.currentRoom;
    log.info('Player left room', { socketId: socket.id, room: room.name });
    const empty = room.removePlayer(socket.id);
    socket.leave(room.name);
    if (empty) {
      log.info('Room destroyed (empty after leave)', { room: room.name });
      room.destroy();
      manager.rooms.delete(room.name);
    }
    socket.currentRoom = null;
    socket.emit('left-room');
  });

  // Game events – delegate to the player's current room
  socket.on('buzz',        ()  => {
    log.debug('buzz', { socketId: socket.id, room: socket.currentRoom?.name });
    socket.currentRoom?.handleBuzz(socket.id);
  });
  socket.on('answer',      (a) => {
    log.debug('answer submitted', { socketId: socket.id, room: socket.currentRoom?.name, answer: a });
    socket.currentRoom?.handleAnswer(socket.id, a);
  });
  socket.on('live-answer', (t) => socket.currentRoom?.handleLiveAnswer(socket.id, t));
  socket.on('next',        ()  => {
    log.debug('next', { socketId: socket.id, room: socket.currentRoom?.name });
    socket.currentRoom?.handleNext();
  });
  socket.on('chat',        (m) => socket.currentRoom?.handleChat(socket.id, m));
  socket.on('settings',    (s) => {
    log.debug('settings update received', { socketId: socket.id, room: socket.currentRoom?.name, type: s?._type });
    socket.currentRoom?.handleSettings(socket.id, s);
  });
  socket.on('clear-stats', ()  => {
    log.info('clear-stats', { socketId: socket.id, room: socket.currentRoom?.name });
    socket.currentRoom?.handleClearStats();
  });

  socket.on('disconnect', (reason) => {
    log.info('Socket disconnected', { socketId: socket.id, reason });
    manager.handleDisconnect(socket);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  log.info(`QuizBowl Live server started`, { port: PORT, env: process.env.NODE_ENV || 'development', logLevel: process.env.LOG_LEVEL || 'default' });
  console.log(`QuizBowl Live  →  http://localhost:${PORT}`);
});
