import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import next from "next";
import { WebSocket, WebSocketServer } from "ws";

const port = Number(process.env.PORT ?? 3000);
const hostname = "0.0.0.0";
const dev = process.env.NODE_ENV !== "production";
const extensionDurationMs = 60_000;
const clients = new WeakMap();
const queuedClients = [];
const rooms = new Map();
const prompts = [
  "What's a hill you're willing to die on?",
  "What's a tiny thing that makes your day better?",
  "What fictional place would you visit for a weekend?",
  "What food deserves more appreciation?",
  "What's something you changed your mind about?",
  "What song do you never skip?",
  "What's a skill you wish you could learn overnight?",
];

function send(socket, event) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(event));
  }
}

function removeFromQueue(socket) {
  const state = clients.get(socket);
  if (!state?.queued) return;
  state.queued = false;
  const index = queuedClients.indexOf(socket);
  if (index !== -1) queuedClients.splice(index, 1);
}

function leaveRoom(socket, notifyPartner = true) {
  const state = clients.get(socket);
  const room = state?.roomId ? rooms.get(state.roomId) : undefined;
  if (!state || !room) return;

  clearTimeout(room.expiryTimer);
  rooms.delete(room.id);
  for (const participant of room.participants) {
    const participantState = clients.get(participant);
    if (participantState) participantState.roomId = undefined;
    if (participant !== socket && notifyPartner) {
      send(participant, { type: "partner_left" });
    }
  }
}

function expireRoom(room) {
  if (rooms.get(room.id) !== room) return;
  rooms.delete(room.id);
  for (const participant of room.participants) {
    const state = clients.get(participant);
    if (state) state.roomId = undefined;
    send(participant, { type: "room_expired" });
  }
}

function pickPrompt(previous) {
  const choices = prompts.filter((prompt) => prompt !== previous);
  return choices[Math.floor(Math.random() * choices.length)];
}

function matchClients(first, second) {
  const firstState = clients.get(first);
  const secondState = clients.get(second);
  if (!firstState || !secondState) return;

  removeFromQueue(first);
  removeFromQueue(second);
  const room = {
    id: randomUUID(),
    participants: [first, second],
    prompt: pickPrompt(),
    expiresAt: Date.now() + 180_000,
    expiryTimer: undefined,
    shuffleVotes: new Set(),
    extendVotes: new Set(),
  };
  room.expiryTimer = setTimeout(() => expireRoom(room), 180_000);
  rooms.set(room.id, room);
  firstState.roomId = room.id;
  secondState.roomId = room.id;

  for (const participant of room.participants) {
    send(participant, {
      type: "matched",
      roomId: room.id,
      expiresAt: room.expiresAt,
      prompt: room.prompt,
    });
  }
}

function joinQueue(socket) {
  const state = clients.get(socket);
  if (!state || state.roomId || state.queued) return;

  while (queuedClients.length > 0) {
    const partner = queuedClients.shift();
    const partnerState = clients.get(partner);
    if (
      partner !== socket &&
      partnerState?.queued &&
      partner.readyState === WebSocket.OPEN
    ) {
      partnerState.queued = false;
      matchClients(partner, socket);
      return;
    }
  }

  state.queued = true;
  queuedClients.push(socket);
  send(socket, { type: "queued" });
}

function sanitizeMessage(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, 500);
}

function handleMessage(socket, rawMessage) {
  const state = clients.get(socket);
  if (!state) return;

  let event;
  try {
    event = JSON.parse(rawMessage.toString());
  } catch {
    return;
  }
  if (!event || typeof event.type !== "string") return;

  if (event.type === "join_queue") {
    joinQueue(socket);
    return;
  }

  if (event.type === "leave_room") {
    removeFromQueue(socket);
    leaveRoom(socket);
    return;
  }

  const room = state.roomId ? rooms.get(state.roomId) : undefined;
  const partner = room?.participants.find((participant) => participant !== socket);
  if (!room || !partner) return;

  if (event.type === "send_message") {
    const now = Date.now();
    state.messageTimes = state.messageTimes.filter((time) => now - time < 1000);
    if (state.messageTimes.length >= 5) return;
    state.messageTimes.push(now);
    const text = sanitizeMessage(event.text);
    if (text) {
      send(partner, {
        type: "message",
        text,
        timestamp: new Date().toISOString(),
      });
    }
    return;
  }

  if (event.type === "typing") {
    send(partner, { type: "partner_typing", isTyping: Boolean(event.isTyping) });
    return;
  }

  if (event.type === "vote_shuffle") {
    room.shuffleVotes.add(socket);
    if (room.shuffleVotes.size === room.participants.length) {
      room.prompt = pickPrompt(room.prompt);
      room.shuffleVotes.clear();
      for (const participant of room.participants) {
        send(participant, { type: "prompt_updated", prompt: room.prompt });
      }
    }
    return;
  }

  if (event.type === "vote_extend") {
    if (room.expiresAt - Date.now() > 45_000) return;
    room.extendVotes.add(socket);
    if (room.extendVotes.size === room.participants.length) {
      room.expiresAt += extensionDurationMs;
      clearTimeout(room.expiryTimer);
      room.expiryTimer = setTimeout(() => expireRoom(room), room.expiresAt - Date.now());
      room.extendVotes.clear();
      for (const participant of room.participants) {
        send(participant, { type: "extended", newExpiresAt: room.expiresAt });
      }
    } else {
      send(partner, { type: "extend_requested" });
    }
  }
}

const httpServer = createServer((request, response) => {
  const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
  if (pathname === "/api/stats") {
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ chatting: rooms.size * 2 }));
    return;
  }
  nextHandler(request, response);
});

let nextHandler = () => {};
const app = next({ dev, port, httpServer });
nextHandler = app.getRequestHandler();
const webSocketServer = new WebSocketServer({ noServer: true, maxPayload: 4096 });

httpServer.on("upgrade", (request, socket, head) => {
  const host = request.headers.host || "localhost";
  const pathname = new URL(request.url ?? "/", `http://${host}`).pathname;
  if (pathname !== "/ws") return;

  const origin = request.headers.origin;
  if (origin && request.headers.host) {
    let sameOrigin = false;
    try {
      sameOrigin = new URL(origin).host === request.headers.host;
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }
  }

  webSocketServer.handleUpgrade(request, socket, head, (webSocket) => {
    webSocketServer.emit("connection", webSocket, request);
  });
});

webSocketServer.on("connection", (socket) => {
  clients.set(socket, { queued: false, messageTimes: [] });
  socket.on("message", (message) => handleMessage(socket, message));
  socket.on("close", () => {
    removeFromQueue(socket);
    leaveRoom(socket);
  });
  socket.on("error", () => {
    removeFromQueue(socket);
    leaveRoom(socket);
  });
});

await app.prepare();
httpServer.listen(port, () => {
  console.log(`ThreeMinutes listening on port ${port} (dual-stack)`);
});