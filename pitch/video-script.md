# Haq demo video script (about 2 min 45 s; the limit is 3 minutes)

## Set up (5 minutes)

1. Docker Desktop running; Haq open at http://localhost:3000 in Chrome. Press **Ctrl+Shift+R** once.
2. Home screen → "आवाज़ सहेजी नहीं जाती" → **मेरी जानकारी मिटाएँ** (starts clean). Select **हिंदी**.
3. Press **F11** (full screen). The app sits in a phone-shaped frame. Zoom Chrome to 110% if it looks small.
4. Open `pitch/sample-notice.png` on your phone or print it (you pick the file in the demo).
5. Record: **Win+G** → Capture. Turn the **mic on** (Win+Alt+M). Start/stop with **Win+Alt+R**.
6. Wear earphones if you can. Speak after the **beep**, close to the mic, in a quiet room.
7. Do one full practice run before recording.

## The app has changed: read this first

It is now one chat screen. Tap the **big orange mic** in the middle to start (or tap a suggestion). Use the **camera** at the left of the text box for papers; the photo goes into the same conversation. **✎** (top right) starts a new conversation and **☰** (top left) shows earlier ones. The paper list appears as a picture card that Haq reads aloud. In the table below, where it says "scheme picture" or "home", use the **कागज़ सुनिए** button on a scheme card and the **camera** button instead.

## The recording

| Time | Do and show | You say (to the viewer = V, to Haq = H) |
|---|---|---|
| 0:00 | Home screen, do not touch yet | **V:** "Millions of rural women miss money the government owes them, because forms assume they can read, and middlemen charge for free paperwork. This is Haq. She only has to talk." |
| 0:15 | Tap the big mic. Let the whole greeting play. | (silent) |
| 0:25 | After the beep | **H:** "Mera husband pichhle saal guzar gaye. Meri do betiyan hain, ek chhathi class mein padhti hai." |
| 0:38 | "मुझे दुख है" and the age question. Point at the small grey **Groq** word. | **H:** "Bayalees." then **"Haan."** |
| 0:52 | Ration card question: ask your own question instead | **H:** "BPL kya hota hai?" (Haq explains, asks again) → **"Haan, ration card hai."** |
| 1:05 | Next questions | **H:** BPL: **"Haan."** Pregnant: **"Nahi."** |
| 1:12 | Summary is read back: correct it | **H:** "Nahi, meri umar 45 hai." → then **"Haan, sahi hai."** |
| 1:25 | ₹ result, demo label, fee warning. Let it speak. | **V (after the fee warning):** "The money and the eligibility come from plain code, not from the AI." |
| 1:40 | While Haq describes the widow pension, tap the **mic** | **H:** "Gas wale ke baare mein batao." |
| 1:50 | Haq stays on gas (its picture is highlighted) | **H:** "Isme paise lagte hain kya?" → **"Kaagaz bataiye."** (let 2 or 3 papers play) |
| 2:05 | Press **रोकिए** (Pause), wait a second, press **चालू करें** | **V:** "She can pause any time, and change the subject. Haq follows her, then comes back." |
| 2:12 | When Haq asks for more, say | **H:** "Aage." (Haq returns to the pension) |
| 2:18 | Tap **कागज़ और जगह** by tapping a scheme picture → checklist; tap one speaker; tap **PDF** | **V:** "Every paper has a picture and a voice, and there is a sheet for the office." |
| 2:30 | Home → **कागज़ पढ़वाइए** → Take a photo → choose `sample-notice.png` | (let Haq read amount and last date) |
| 2:42 | Stay on the result | **V:** "It runs with one command, docker compose up. Today it is a mobile web app with demo scheme data; phone calls and WhatsApp are next. Haq: your right, in your own voice." |

## If something goes wrong

- **Haq mishears:** say it again, shorter. Or press **लिखिए** and type; then carry on.
- **Haq is talking too long:** tap the mic and ask the next thing.
- **Live voice keeps failing:** go home and press **एक उदाहरण देखिए**; it plays a full conversation by itself. Narrate over it.
- **Do not** claim the amounts are real, claim it works on phone calls or WhatsApp, or show `.env` or your API keys.

## What you have for submission

| Needed | Status |
|---|---|
| Public GitHub repo that starts with `docker compose up`, no keys | https://github.com/shlokgudadhe/haq |
| YouTube demo, 3 minutes or less | **Record it with this script**, upload as Unlisted |
| Pitch deck PDF | `pitch/Haq-pitch-deck.pdf` |
| Live link (optional, bonus) | Not done; not required |
