const test = require('node:test');
const assert = require('node:assert/strict');
const { registerSocket } = require('./server');

function client(id) {
  const handlers = {};
  const events = {};
  const socket = {
    id,
    join() {},
    leave() {},
    on(event, handler) { handlers[event] = handler; },
    emit(event, data) { events[event] = data ?? true; },
    disconnect() { handlers.disconnect(); },
  };
  registerSocket(socket);
  return { handlers, events, socket };
}

test('resume preserves identity, uses a private token and explicit leave invalidates it', () => {
  const original = client('one');
  original.handlers['join-room']({ roomName: 'test', username: 'player' });
  const { session } = original.events;
  assert.ok(session);
  assert.equal(JSON.stringify(original.events['room-state']).includes(session), false);
  original.socket.disconnect();
  const replacement = client('two');
  replacement.handlers['resume-room'](session);
  const state = replacement.events['room-state'];
  assert.equal(state.playerId, 'one');
  assert.equal(state.players.length, 1);
  assert.equal(state.players[0].away, false);
  replacement.handlers['leave-room']();
  const other = client('three');
  other.handlers['resume-room'](session);
  assert.ok(other.events['session-expired']);
});

test('five-minute disconnect expiry revokes the session', t => {
  const player = client('expired');
  player.handlers['join-room']({ roomName: 'timeout', username: 'away' });
  let expire;
  t.mock.method(global, 'setTimeout', (callback, ms) => {
    assert.equal(ms, 300000);
    expire = callback;
  });
  player.socket.disconnect();
  expire();
  const returning = client('late');
  returning.handlers['resume-room'](player.events.session);
  assert.ok(returning.events['session-expired']);
});

test('refresh before disconnect replaces only the old transport', () => {
  const old = client('old');
  old.handlers['join-room']({ roomName: 'refresh', username: 'player' });
  const active = client('new');
  active.handlers['resume-room'](old.events.session);
  assert.ok(old.events['session-replaced']);
  assert.equal(active.events['room-state'].players.length, 1);
  active.handlers['leave-room']();
});
