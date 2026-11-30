"""Rewrite symbols and abbreviations so the voice says them the way a person would."""

import re

MAX_CHARS = 600

_ABBREVIATIONS = {
    "hi": {"BPL": "बी पी एल", "OTP": "ओ टी पी", "PIN": "पिन", "PDF": "पी डी एफ़", "CSC": "सी एस सी"},
    "en": {"BPL": "B P L", "OTP": "O T P", "PDF": "P D F", "CSC": "C S C"},
}
_RUPEE = {"hi": "रुपये", "en": "rupees"}
# Emoji, warning signs, tick boxes and markdown marks have no spoken form.
_SILENT = re.compile("[☀-➿\U0001f000-\U0001faff*_#☐⚠“”\"]")


def spoken(text: str, lang: str) -> str:
    lang = "en" if lang == "en" else "hi"
    out = _SILENT.sub(" ", str(text)[:MAX_CHARS])
    out = re.sub(r"(?<=\d),(?=\d)", "", out)  # 9,000 -> 9000
    out = re.sub(r"₹\s*(\d+)", lambda m: f"{m.group(1)} {_RUPEE[lang]}", out)
    out = out.replace("₹", f" {_RUPEE[lang]} ")
    for short, said in _ABBREVIATIONS[lang].items():
        out = re.sub(rf"(?<![A-Za-z]){short}(?![A-Za-z])", said, out)
    return re.sub(r"\s+", " ", out).strip()
