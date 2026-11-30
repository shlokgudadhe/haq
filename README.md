# हक़ · Haq

A voice helper for rural women with limited reading and writing. She tells Haq
about her life in Hindi, English or Hinglish; Haq asks up to four short
questions, then **says out loud** which government schemes she may be eligible
for, which papers to carry and where to go.

**Why not just myScheme?** Haq is a voice interface to official scheme data, for
women who cannot use text forms.

> Demo prototype. The five schemes in `public/data/schemes.json` are **demo data**:
> simplified rules and amounts that have not been verified.

## Quick start (best results)

1. Copy `.env.example` to `.env`.
2. Add two free keys (no card needed):
   - `GROQ_API_KEY` from https://console.groq.com/keys (listening)
   - `GEMINI_API_KEY` from https://aistudio.google.com/apikey (understanding, wording, paper reading)
3. Run:

```
docker compose up --build
```

4. Open http://localhost:3000 in Chrome and tap the microphone.

**Without any keys or `.env` file it still starts and works**, using the
fallbacks below. The first build downloads about 1 GB (voices and a local
speech model) and takes a few minutes.

| Part | Main (with free keys) | Fallback (no keys) |
|---|---|---|
| Listening | Groq Whisper large-v3-turbo | local Whisper, then the browser's speech recognition |
| Understanding her story | Gemini, then Groq | dialect keyword rules |
| Spoken wording | Gemini, then Groq (matched scheme data only) | template sentences |
| Haq's voice | Piper voices on the server (Hindi, English) | the device's own voice |
| Read a paper | Gemini vision, then Groq vision | Tesseract text recognition |

Eligibility, the ₹ total and the fee warning are always plain code, never AI.
The small grey word after "what Haq heard" shows which listening engine was
used (Groq / local / browser).

## Other ways to open it

- **On this computer:** open http://localhost:3000.
- **On a phone on the same Wi-Fi:** put the computer's IP in `.env` as
  `HAQ_SITES=localhost, 192.168.x.x`, run `docker compose --profile phone up`,
  and open `https://192.168.x.x`. Tap "Advanced" → "Proceed" on the certificate
  warning (phones only allow the microphone on https pages).
- **Anywhere, and to install it as an app:** `docker compose --profile tunnel up`,
  then find the `https://….trycloudflare.com` link with
  `docker compose logs tunnel`. Anyone with the link can use it while it runs.
  On that link Chrome offers "Add to home screen"; the installed app keeps the
  scheme data, saved results, checklists and every voice clip it has played,
  so they work without internet.

The phone needs nothing installed: Haq's voice comes from the server.

The prototype is a mobile web app. A phone number to call and WhatsApp voice
notes (from the Round 1 idea) are planned future channels.

Licences: the Hindi voice (priyamvada) is for non-commercial use only, which
fits a competition demo; a real product needs another voice.

## Run without Docker (development)

```
npm run dev
```

Without the speech service this uses the browser's own speech recognition and
voice, which only works in Chrome and only if the device has a Hindi voice.

## Deploy (Vercel free plan)

1. Push this folder to a GitHub repository.
2. In Vercel, import the repository. No framework and no build step are needed.
3. Add `GROQ_API_KEY` and `GEMINI_API_KEY` under Environment Variables, then deploy.

## Scheme data pipeline

`pipeline/` reads the official pages, extracts rules with an LLM, validates them
and opens a **pull request** with the differences. Nothing is published until a
person merges it.

- Add the `GROQ_API_KEY` / `GEMINI_API_KEY` repository secrets.
- Allow Actions to create pull requests (Settings → Actions → General).
- Run "Update scheme data" from the Actions tab, or wait for Monday.
- If a page will not load automatically, save its text and run
  `npm run pipeline -- --file widow_pension=page.txt`.

**Not yet done:** the pipeline has not been run against real pages. The addresses
in `pipeline/sources.json` are unverified, the girl child scholarship has no
source yet, and the myScheme terms of use still need to be read before turning
on automatic fetching.

## How it works

```
Phone browser                                   app container            speech container
  Haq's voice ◀──────────────── wav ─────────  /api/speak       ◀──── Piper
  mic + noise suppression ───── audio ───────▶  /api/transcribe  ────▶ Whisper (or Groq)
  camera ────────────────────── photo ───────▶  /api/read-document ──▶ Tesseract (or Gemini)
  conversation state machine ── words ───────▶  /api/extract        facts only
  eligibility + ₹ total (plain code, schemes.json)
  her own questions, odd answers ────────────▶  /api/converse       answers from scheme data
  results ───────────────────── matched ids ─▶  /api/respond        wording only
  checklist, PDF, offline cache
```

She can ask her own question at any point ("BPL kya hota hai?", "gas ke liye
kaagaz?", "kitna milega?"). Haq answers from the scheme data, then goes back to
its own question. If she interrupts, Haq finishes what it was saying afterwards.
Common questions work without keys; with a key, the AI handles anything else.
The language button decides the reply language.

Safety rules built into the code:

- The LLM never decides eligibility. Matching is `public/js/matching.js`.
- LLM wording is rejected if it contains a number not in the scheme data or
  promises a benefit; a template sentence is used instead.
- The money total and the "don't pay a middleman" line are written by code.
- "No fee" is said only when the data says the fee is 0.
- One-time benefits are never counted as "per year", and only one of two
  pensions is added to the total.
- Audio and photos are not stored. Her details stay in the browser and can be
  deleted from the home screen.

## Demo script

1. **Try an example** plays a whole conversation, with no microphone needed.
2. Live: tap once and say *"Mera husband pichhle saal guzar gaya, do betiyan
   hain, ek chhathi class mein hai."*
3. Show the ₹ amount, the three schemes, the spoken fee warning, and the
   checklist with picture and speaker buttons. Download the PDF.
4. **Have a paper read**: photograph a printed letter (needs a key).
5. Play background noise and watch the level meter and warning (needs the Groq
   key; the meter is not shown with browser speech recognition).

Judges may ask about phone calls and WhatsApp (named in the Round 1 idea): this
prototype is a mobile web app, and those channels are future work.

## Tests

```
npm test
```

No network or keys needed.
