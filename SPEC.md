# Project Spec: ThreeMinutes (Ephemeral 3-Minute 1v1 Chat)

## 1. Visual Design System (Crisp Paper & Mint Tactile UI)
- **Background:** `#F4F6F8` (cool off-white / light slate paper)
- **Surface / Stranger Bubble:** `#FFFFFF` with `2px solid #18181B` border and hard shadow `2px 2px 0px #18181B`
- **User Bubble:** `#D1FAE5` (soft mint green) with `2px solid #18181B` border and `2px 2px 0px #18181B` shadow
- **Primary Accent / Action Banner:** `#3B82F6` (vibrant cobalt blue with `#FFFFFF` text) OR `#A7F3D0` (bright mint with `#18181B` text) + `2px solid #18181B` border
- **System Pills:** Centered rounded pills (`#E2E8F0` fill, `1px solid #CBD5E1`) for status updates ("Connected. Say hi.", "Timer extended +1:00", "The stranger left.")
- **Typography:** Clean geometric sans-serif (`Plus Jakarta Sans` or `Inter`), crisp dark ink `#18181B`, readable message text (`15px`). Flat surfaces, crisp borders, zero gradients, zero glassmorphism.

## 2. Core User Flow & Components
1. **Landing View (`/`):**
   - Centered custom speech-bubble SVG icon in mint & cobalt with thick `#18181B` outline.
   - Headline: "Talk for three minutes."
   - Subtext: "One tap to match with a random stranger. Shared icebreaker prompt, 3-minute clock, no sign-up."
   - Primary CTA button: `Start Chatting` (bright mint `#6EE7B7` or cobalt `#3B82F6` fill, `2px solid #18181B` border, `3px 3px 0px #18181B` hard drop shadow).
   - Live counter pill underneath: `● 142 people chatting right now`.
2. **Chat View (`/chat`):**
   - **Top Bar:** App title on left, live ticking countdown pill (`03:00`, turns amber `#FBBF24` under `00:30` and coral `#F87171` under `00:10`) in center, `Next` button on right.
   - **Pinned Icebreaker Card (Sticky below header):**
     - White card (`2px solid #18181B`, hard shadow) with a small `ICEBREAKER` badge and the current prompt (e.g., *"What's a hill you're willing to die on?"*).
     - Small `Shuffle` button on the card: clicking sends a shuffle request; if both users click within the round, swaps to a new prompt and drops a system pill.
   - **Message Feed:**
     - System pills at top (`Connected. Say hi.`, timestamp).
     - Left-aligned white bubbles (stranger), right-aligned soft mint bubbles (user), typing indicator pill (`Stranger is typing...`).
   - **Extend Banner (Appears when `remaining <= 45s`):**
    - High-contrast banner above input: `"Running out of time — keep talking?"` with `+1 Min` button.
    - States: Default (`+1 Min`) → Waiting (`Waiting for stranger...`) → Partner requested (`Stranger wants +1m — Accept!`) → Extended (adds 60s, resets banner).
   - **Disconnect / Time-Up Banner:**
     - Bold banner above input: `"Time's up."` or `"The stranger left."` on left + white bordered `Find someone new` button on right; disables text input.
   - **Bottom Input Bar:**
     - Rounded white input box (`Say something...`) + bold `Send` button.

## 3. Backend WebSocket Protocol (`ws`)
- **Client → Server:** `join_queue`, `send_message { text }`, `typing { isTyping }`, `vote_shuffle`, `vote_extend`, `leave_room`
- **Server → Client:** `queued`, `matched { roomId, expiresAt, prompt }`, `message { text, timestamp }`, `partner_typing { isTyping }`, `prompt_updated { prompt }`, `extend_requested`, `extended { newExpiresAt }`, `partner_left`, `room_expired`
- **Guardrails:** Rate-limit messages (max 5/sec), strip HTML/XSS, max 500 chars per message, no DB persistence.