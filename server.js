const { randomBytes } = require('node:crypto');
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

const sessions = new Map();
const constants = {
  categories: CATEGORIES, subcategories: SUBCATEGORIES,
  alternateSubcategories: ALTERNATE_SUBCATEGORIES, difficulties: DIFFICULTIES,
};

function expire(session) {
  const { token, room, id } = session;
  if (!sessions.delete(token)) return;
  clearTimeout(session.expiry);
  session.socket?.leave(room.channel);
  if (room.removePlayer(id)) {
    room.destroy();
    manager.rooms.delete(room.name);
  }
}

function registerSocket(socket) {
  let current;
  socket.on('get-rooms', () => socket.emit('room-list', manager.list()));
  socket.on('get-constants', () => socket.emit('constants', constants));

  socket.on('join-room', (data = {}) => {
    if (current || typeof data?.roomName !== 'string' || typeof data.username !== 'string') return;
    const name = data.roomName.trim().slice(0, 50);
    const username = data.username.trim().slice(0, 30);
    if (!name || !username) return;
    const room = manager.getOrCreate(name);
    const token = randomBytes(32).toString('hex');
    current = { token, room, id: socket.id, socket };
    sessions.set(token, current);
    socket.emit('constants', constants);
    socket.emit('session', token);
    room.addPlayer(socket, username);
  });

  socket.on('resume-room', token => {
    if (current) return;
    const session = sessions.get(token);
    if (!session) return socket.emit('session-expired');
    // A refresh can establish its new transport before the old one closes.
    const previous = session.socket;
    current = session;
    current.socket = socket;
    clearTimeout(current.expiry);
    previous?.emit('session-replaced');
    previous?.disconnect(true);
    const player = current.room.players.get(current.id);
    player.socket = socket;
    socket.join(current.room.channel);
    socket.emit('constants', constants);
    current.room.sync(player);
    current.room._emitScores();
  });

  socket.on('leave-room', () => {
    if (current) expire(current);
    current = null;
    socket.emit('left-room');
  });
  socket.on('buzz', () => current?.room.handleBuzz(current.id));
  socket.on('answer', value => current?.room.handleAnswer(current.id, value));
  socket.on('live-answer', value => {
    if (typeof value === 'string') current?.room.handleLiveAnswer(current.id, value);
  });
  socket.on('next', () => current?.room.handleNext());
  socket.on('settings', value => current?.room.handleSettings(current.id, value));
  socket.on('allow-repeats', kind => current?.room.allowRepeats(kind));
  socket.on('clear-stats', () => current?.room.handleClearStats());
  socket.on('disconnect', () => {
    if (!current || current.socket !== socket) return;
    const session = current;
    session.socket = null;
    session.room.players.get(session.id).socket = null;
    session.room._emitScores();
    session.expiry = setTimeout(() => {
      if (!session.socket) expire(session);
    }, 5 * 60 * 1000);
  });
}

if (require.main === module) {
  io.on('connection', registerSocket);
  const port = process.env.PORT || 3000;
  server.listen(port, () => {
    log.info('QuizBowl Live server started', { port, env: process.env.NODE_ENV || 'development' });
    console.log('QuizBowl Live  →  http://localhost:' + port);
  });
}

module.exports = { registerSocket };
