"use client";

import { ArrowUp, LoaderCircle, Shuffle, SkipForward } from "lucide-react";
import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";

type Phase = "connecting" | "queued" | "matched" | "partner-left" | "expired";
type Message = {
  id: number;
  kind: "system" | "stranger" | "you";
  text: string;
  timestamp?: string;
};
type ServerEvent =
  | { type: "queued" }
  | { type: "matched"; roomId: string; expiresAt: number; prompt: string }
  | { type: "message"; text: string; timestamp: string }
  | { type: "partner_typing"; isTyping: boolean }
  | { type: "prompt_updated"; prompt: string }
  | { type: "extend_requested" }
  | { type: "extended"; newExpiresAt: number }
  | { type: "partner_left" }
  | { type: "room_expired" };

const initialPrompt = "What's a hill you're willing to die on?";

function formatClock(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainder = (seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function currentTime() {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date());
}

function readableTime(timestamp: string) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export default function ChatPage() {
  const socketRef = useRef<WebSocket | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const messageIdRef = useRef(0);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingActiveRef = useRef(false);
  const [phase, setPhase] = useState<Phase>("connecting");
  const [prompt, setPrompt] = useState(initialPrompt);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(180);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [shuffleWaiting, setShuffleWaiting] = useState(false);
  const [extendWaiting, setExtendWaiting] = useState(false);
  const [extendOffer, setExtendOffer] = useState(false);

  function addSystemMessage(text: string) {
    messageIdRef.current += 1;
    setMessages((items) => [
      ...items,
      { id: messageIdRef.current, kind: "system", text, timestamp: currentTime() },
    ]);
  }

  function sendEvent(event: Record<string, unknown>) {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(event));
    }
  }

  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
    socketRef.current = socket;
    let disposed = false;

    socket.addEventListener("open", () => {
      if (disposed) {
        socket.close();
        return;
      }
      setPhase("queued");
      sendEvent({ type: "join_queue" });
    });

    socket.addEventListener("message", (event: MessageEvent<string>) => {
      let data: ServerEvent;
      try {
        data = JSON.parse(event.data) as ServerEvent;
      } catch {
        return;
      }

      switch (data.type) {
        case "queued":
          setPhase("queued");
          break;
        case "matched":
          setPhase("matched");
          setPrompt(data.prompt);
          setExpiresAt(data.expiresAt);
          setRemaining(Math.max(0, Math.ceil((data.expiresAt - Date.now()) / 1000)));
          addSystemMessage("Connected. Say hi.");
          break;
        case "message":
          messageIdRef.current += 1;
          setMessages((items) => [
            ...items,
            {
              id: messageIdRef.current,
              kind: "stranger",
              text: data.text,
              timestamp: data.timestamp,
            },
          ]);
          break;
        case "partner_typing":
          setPartnerTyping(data.isTyping);
          break;
        case "prompt_updated":
          setPrompt(data.prompt);
          setShuffleWaiting(false);
          addSystemMessage("You both picked a new prompt.");
          break;
        case "extend_requested":
          setExtendOffer(true);
          break;
        case "extended":
          setExpiresAt(data.newExpiresAt);
          setRemaining(Math.max(0, Math.ceil((data.newExpiresAt - Date.now()) / 1000)));
          setExtendWaiting(false);
          setExtendOffer(false);
          addSystemMessage("Timer extended +1:00");
          break;
        case "partner_left":
          setPhase("partner-left");
          setPartnerTyping(false);
          addSystemMessage("The stranger left.");
          break;
        case "room_expired":
          setPhase("expired");
          setPartnerTyping(false);
          addSystemMessage("Time's up.");
          break;
      }
    });

    socket.addEventListener("close", () => {
      if (socketRef.current === socket) {
        setPhase((current) =>
          current === "partner-left" || current === "expired" ? current : "connecting",
        );
      }
    });

    return () => {
      disposed = true;
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "leave_room" }));
        socket.close();
      }
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!expiresAt || phase !== "matched") return;
    const updateRemaining = () => {
      setRemaining(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 250);
    return () => window.clearInterval(timer);
  }, [expiresAt, phase]);

  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, partnerTyping]);

  function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || phase !== "matched" || remaining <= 0) return;
    sendEvent({ type: "send_message", text });
    messageIdRef.current += 1;
    setMessages((items) => [
      ...items,
      { id: messageIdRef.current, kind: "you", text, timestamp: currentTime() },
    ]);
    setDraft("");
    if (typingActiveRef.current) {
      sendEvent({ type: "typing", isTyping: false });
      typingActiveRef.current = false;
    }
  }

  function handleDraftChange(value: string) {
    setDraft(value.slice(0, 500));
    if (!typingActiveRef.current && phase === "matched") {
      sendEvent({ type: "typing", isTyping: true });
      typingActiveRef.current = true;
    }
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      if (typingActiveRef.current) {
        sendEvent({ type: "typing", isTyping: false });
        typingActiveRef.current = false;
      }
    }, 750);
  }

  function findNextPerson() {
    if (phase === "matched") sendEvent({ type: "leave_room" });
    setPhase("queued");
    setPrompt(initialPrompt);
    setMessages([]);
    setExpiresAt(null);
    setRemaining(180);
    setPartnerTyping(false);
    setShuffleWaiting(false);
    setExtendWaiting(false);
    setExtendOffer(false);
    sendEvent({ type: "join_queue" });
  }

  const timerState = remaining <= 10 ? "urgent" : remaining <= 30 ? "warning" : "";
  const canChat = phase === "matched" && remaining > 0;

  return (
    <main className="chat-page">
      <header className="chat-topbar">
        <Link aria-label="ThreeMinutes home" className="wordmark" href="/">
          <span className="wordmark-mark">3</span>
          <span>THREE MINUTES</span>
        </Link>
        <div
          aria-label={`Time remaining ${formatClock(remaining)}`}
          className={`timer-pill ${timerState}`}
        >
          <span className="timer-indicator" />
          {formatClock(remaining)}
        </div>
        <button className="next-button" onClick={findNextPerson} type="button">
          <SkipForward aria-hidden="true" size={16} />
          Next
        </button>
      </header>

      <section aria-label="Conversation" className="chat-shell">
        <div className="icebreaker-card">
          <div className="icebreaker-copy">
            <span className="icebreaker-label">ICEBREAKER</span>
            <p>{prompt}</p>
          </div>
          <button
            aria-label="Vote to shuffle the icebreaker"
            className="shuffle-button"
            disabled={!canChat || shuffleWaiting}
            onClick={() => {
              sendEvent({ type: "vote_shuffle" });
              setShuffleWaiting(true);
            }}
            title="Shuffle prompt together"
            type="button"
          >
            <Shuffle aria-hidden="true" size={16} />
            <span>{shuffleWaiting ? "Waiting" : "Shuffle"}</span>
          </button>
        </div>

        <div aria-live="polite" className="chat-feed" ref={feedRef}>
          {phase === "connecting" && (
            <div className="queue-state">
              <LoaderCircle aria-hidden="true" className="spin" size={19} />
              <span>Connecting to the conversation...</span>
            </div>
          )}
          {phase === "queued" && (
            <div className="queue-state">
              <LoaderCircle aria-hidden="true" className="spin" size={19} />
              <span>Looking for someone to talk to...</span>
            </div>
          )}
          {messages.map((message) =>
            message.kind === "system" ? (
              <div className="system-message" key={message.id}>
                <span>{message.text}</span>
                {message.timestamp && <time>{message.timestamp}</time>}
              </div>
            ) : (
              <div className={`message-row ${message.kind}`} key={message.id}>
                <div className="message-bubble">
                  <p>{message.text}</p>
                  {message.timestamp && <time>{readableTime(message.timestamp)}</time>}
                </div>
              </div>
            ),
          )}
          {partnerTyping && canChat && (
            <div className="typing-indicator">Stranger is typing...</div>
          )}
        </div>

        {canChat && remaining <= 45 && (
          <div className="extend-banner" role="status">
            <div>
              <strong>Running out of time</strong>
              <span>Keep talking?</span>
            </div>
            {extendOffer ? (
              <button
                className="extend-button accept"
                onClick={() => {
                  sendEvent({ type: "vote_extend" });
                  setExtendWaiting(true);
                  setExtendOffer(false);
                }}
                type="button"
              >
                Stranger wants +1m — Accept!
              </button>
            ) : (
              <button
                className="extend-button"
                disabled={extendWaiting}
                onClick={() => {
                  sendEvent({ type: "vote_extend" });
                  setExtendWaiting(true);
                }}
                type="button"
              >
                {extendWaiting ? "Waiting for stranger..." : "+1 Min"}
              </button>
            )}
          </div>
        )}

        {(phase === "partner-left" || phase === "expired" || remaining <= 0) && (
          <div className="ended-banner" role="status">
            <strong>{phase === "partner-left" ? "The stranger left." : "Time's up."}</strong>
            <button onClick={findNextPerson} type="button">
              Find someone new <SkipForward aria-hidden="true" size={15} />
            </button>
          </div>
        )}

        <form className="composer" onSubmit={handleSend}>
          <label className="sr-only" htmlFor="message-input">
            Your message
          </label>
          <input
            autoComplete="off"
            disabled={!canChat}
            id="message-input"
            maxLength={500}
            onChange={(event) => handleDraftChange(event.target.value)}
            placeholder="Say something..."
            value={draft}
          />
          <button disabled={!canChat || !draft.trim()} type="submit">
            Send <ArrowUp aria-hidden="true" size={16} />
          </button>
        </form>
      </section>
      <footer className="chat-footer">
        <span>Be kind. Keep it human.</span>
        <span>{draft.length}/500</span>
      </footer>
    </main>
  );
}