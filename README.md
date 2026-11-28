# Verity Room Notes

Verity Room Notes is a browser dashboard for live fact-checking with ElevenLabs. Checks arrive at the top of the feed with a speaker, verdict, explanation, and source links. While you read an earlier card, the feed preserves your position and **New checks** jumps back to the latest card.

Open the [live dashboard](https://verity.pokegodalden66.chatgpt.site/) and select **Watch demo** for a short walkthrough.

## Run locally

Use Node.js 24 and npm. From this folder, run the following commands and open the local URL Vite prints.

```sh
npm ci
npm run dev
```

Dismiss the Welcome Guide, select **Turn on mic**, allow microphone access, and wait for **Mic on**. After the greeting, say “The capital city of France is Paris.” Wait for the fact-check card, then select **Turn off mic**.

Room audio goes to ElevenLabs for live fact-checking. Audio saving is off for new sessions, and new transcripts are scheduled for deletion with zero-day retention.

**Turn off mic** can also cancel an in-progress connection. If the connection drops, the feed stays visible until a new session connects. A check without a usable source link is shown as **Unverified**.

Open **Show evidence** on a check to read retrieved excerpts. During a live session, **Recheck** sends the selected claim to Verity for a fresh search and adds the result to the same card. Sample cards show curated evidence and work with the mic off.

Live evidence requires the ElevenLabs search tool to bind its result list, query, and request ID to `evidence_results`, `evidence_claim`, and `evidence_receipt` on `push_fact_check`. The client opens a recheck through the active conversation and matches the returned `recheck_id` to the request. Older tool configurations show their source links and an excerpt fallback. Rechecks display **Searching sources…** immediately; passive voice searches also show it when the ElevenLabs agent subscribes to `agent_tool_request`.

## Build

```sh
npm run build
npm run preview
```

The build writes the site to `dist/`. The microphone works on localhost or an HTTPS origin. This prototype uses the configured Verity agent ID and its current unauthenticated browser connection.
