import Link from "next/link";
import LiveCount from "./live-count";

export default function Home() {
  return (
    <main className="landing-page">
      <header className="landing-header">
        <Link aria-label="ThreeMinutes home" className="wordmark" href="/">
          <span className="wordmark-mark">3</span>
          <span>THREE MINUTES</span>
        </Link>
        <span className="header-note">A little conversation goes a long way.</span>
      </header>

      <section aria-labelledby="landing-title" className="landing-hero">
        <div aria-hidden="true" className="speech-art">
          <svg fill="none" viewBox="0 0 124 108">
            <path
              d="M20 13h63c10 0 18 8 18 18v27c0 10-8 18-18 18H48L28 93V76c-8-3-13-10-13-18V31c0-10 5-18 5-18Z"
              fill="#3B82F6"
              stroke="#18181B"
              strokeLinejoin="round"
              strokeWidth="4"
            />
            <path
              d="M39 31h63c10 0 18 8 18 18v27c0 10-8 18-18 18H67L47 106V94c-8-3-13-10-13-18V49c0-10 5-18 5-18Z"
              fill="#6EE7B7"
              stroke="#18181B"
              strokeLinejoin="round"
              strokeWidth="4"
            />
            <circle cx="58" cy="63" r="3.5" fill="#18181B" />
            <circle cx="73" cy="63" r="3.5" fill="#18181B" />
            <circle cx="88" cy="63" r="3.5" fill="#18181B" />
          </svg>
        </div>

        <p className="eyebrow"><span /> A stranger, a prompt, three minutes</p>
        <h1 id="landing-title">Talk for three minutes.</h1>
        <p className="landing-description">
          One tap to meet someone new. A shared icebreaker, a little time, and
          no sign-up.
        </p>
        <Link className="start-button" href="/chat">
          Start chatting <span aria-hidden="true">↗</span>
        </Link>
        <LiveCount />
      </section>

      <footer className="landing-footer">
        <span>01 — Say hello</span>
        <span>02 — Find a thread</span>
        <span>03 — See where it goes</span>
      </footer>
    </main>
  );
}
