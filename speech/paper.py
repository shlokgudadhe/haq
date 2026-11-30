"""Read a photographed paper without any AI service: printed-text recognition
(Tesseract, Hindi + English), then simple rules to find dates, amounts and
warning signs. Less clever than an AI explanation, but it needs no account."""

import re
import subprocess

DATE = re.compile(
    r"\b(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}"
    r"|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{2,4})\b",
    re.IGNORECASE,
)
AMOUNT = re.compile(r"(?:₹|rs\.?|inr|रु\.?|रुपये)\s*([\d,]+(?:\.\d{1,2})?)", re.IGNORECASE)
AADHAAR = re.compile(r"(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)")
SCAM = re.compile(r"\b(otp|pin|cvv|lottery|prize|इनाम|लॉटरी|ओटीपी)\b", re.IGNORECASE)
DEADLINE_WORDS = re.compile(r"(last date|due date|before|अंतिम तिथि|आखिरी तारीख|तक)", re.IGNORECASE)


def recognize(image: bytes) -> str:
    result = subprocess.run(
        ["tesseract", "stdin", "stdout", "-l", "hin+eng", "--psm", "3"],
        input=image, capture_output=True, timeout=60, check=True,
    )
    text = result.stdout.decode("utf-8", "ignore")
    return AADHAAR.sub("XXXX XXXX XXXX", text)


def _lines(text: str) -> list[str]:
    # Keep lines that look like words, not specks of noise.
    return [l.strip() for l in text.splitlines() if len(re.findall(r"[\wऀ-ॿ]", l)) >= 4]


def explain(text: str) -> dict:
    lines = _lines(text)
    words = sum(len(l.split()) for l in lines)
    if words < 6:
        return {"readable": False}

    dates = DATE.findall(text)
    amounts = [a.rstrip(".,") for a in AMOUNT.findall(text)]
    deadline = None
    for line in lines:
        found = DATE.search(line)
        if found and DEADLINE_WORDS.search(line):
            deadline = found.group(1)
            break
    deadline = deadline or (dates[-1] if dates else None)
    amount = f"₹{amounts[0]}" if amounts else None
    title = lines[0][:80]
    # The first lines usually say what the paper is about; read only those.
    opening = " ".join(lines[:3])[:300]

    hi = [f"इस कागज़ के ऊपर लिखा है: {opening}।"]
    en = [f"The top of this paper says: {opening}."]
    if deadline:
        hi.append(f"इसमें एक तारीख़ है: {deadline}।")
        en.append(f"It has a date: {deadline}.")
    if amount:
        hi.append(f"इसमें रकम लिखी है: {amount}।")
        en.append(f"It mentions an amount: {amount}.")
    hi.append("मैं इसका पूरा मतलब नहीं समझा सकती।")
    en.append("I cannot explain its full meaning.")
    return {
        "readable": True,
        "doc_type": title,
        "summary_spoken_hi": " ".join(hi),
        "action_needed": "",
        "deadline": deadline,
        "amount": amount,
        "scam_warning": bool(SCAM.search(text)),
        "display_en": " ".join(en),
        "source": "ocr",
    }
