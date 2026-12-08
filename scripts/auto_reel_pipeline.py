#!/usr/bin/env python3
"""
Full Auto-Analyze & Style Edit Pipeline for LLBS Cuts.
Uses the user's Whisper environment, indic-viral-hooks lexicon/archetypes,
Reel Editor templates (Ref 3, Ref 4, Ref 5, Ref 11, Dual Banner), B-roll library,
fonts, and BGM assets to analyze a raw video and render a complete stylized reel.
"""

import argparse
import json
import math
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

os.environ.setdefault("OMP_NUM_THREADS", "2")
os.environ.setdefault("MKL_NUM_THREADS", "2")


TRIGGER_KEYWORDS = {
    # English & Tanglish viral triggers
    "why", "never", "secret", "truth", "mistake", "stop", "don't", "cant", "can't",
    "always", "life", "love", "relationship", "career", "money", "business", "company",
    "founder", "startup", "job", "success", "failure", "fear", "trust", "respect",
    "dream", "pain", "ego", "lesson", "question", "problem", "profit", "zero",
    "crore", "lakh", "first", "only", "real", "actually", "literally", "bro",
    # Tamil / Tanglish colloquial emotional triggers
    "amma", "wife", "husband", "kadhal", "anbu", "thappu", "bayam", "kaasu",
    "vaazhkai", "nambikkai", "vetri", "kashtam", "unga", "epdi", "yen", "enna",
}

# Never pull clips from the user's own other raw/movie projects or unrelated leftover reels
EXCLUDED_BROLL_NAMES = {
    "broll_opening_hook.mp4",
    "broll_drama_hook.mp4",
    "broll_real_life.mp4",
    "broll_boredom.mp4",
    "broll_conflict.mp4",
    "ai_broll_japan.mp4",
    "ai_broll_tank.mp4",
    "yt_shark.mp4",
}

BROLL_KEYWORD_MAP: List[Tuple[List[str], List[str]]] = [
    (["family", "wife", "husband", "children", "child", "kid", "kids", "home", "house", "mother", "mom", "parent", "marriage", "married", "happy", "manaivi", "kuzhandhai", "kuzhandhaigal", "kudumbam", "amma", "veedu", "veetukku", "veetla", "குடும்பம்", "மனைவி", "கணவன்", "குழந்தை", "குழந்தைகள்", "அம்மா", "வீடு", "வீட்டுக்கு"],
     ["mixkit_family_1.mp4", "mixkit_family_2.mp4", "mixkit_couple_1.mp4", "mixkit_love_1.mp4"]),
    (["love", "romantic", "couple", "relationship", "partner", "date", "dating", "girlfriend", "boyfriend", "kiss", "hug", "care", "loving", "kadhal", "anbu", "anbaana", "azhagaana", "காதல்", "அன்பு", "அழகான", "அன்பான"],
     ["mixkit_couple_1.mp4", "mixkit_couple_2.mp4", "mixkit_love_1.mp4", "mixkit_love_2.mp4"]),
    (["toxic", "anger", "angry", "fight", "argue", "arguing", "hate", "mad", "conflict", "drama", "negative", "jealous", "jealousy", "envy", "hurt", "poramai", "sandai", "kobam", "kedukka", "பொறாமை", "சண்டை", "கோபம்", "கெடுக்க"],
     ["mixkit_anger_1.mp4", "mixkit_anger_2.mp4", "mixkit_stress_1.mp4", "mixkit_stress_2.mp4"]),
    (["friend", "friends", "chill", "hangout", "buddy", "jolly", "nanban", "nanbargal", "நண்பன்", "நண்பர்கள்", "நண்பர்களை"],
     ["mixkit_friends_1.mp4", "mixkit_friends_2.mp4", "mixkit_handshake_1.mp4"]),
    (["business", "company", "startup", "founder", "investor", "entrepreneur", "venture", "brand", "client", "profit", "market", "growth", "grow", "growing", "pitch", "thozhil", "viyabaram", "தொழில்", "வியாபாரம்"],
     ["mixkit_business_1.mp4", "mixkit_business_2.mp4", "mixkit_entrepreneur_1.mp4", "mixkit_entrepreneur_2.mp4", "mixkit_office_1.mp4", "yt_success.mp4"]),
    (["money", "rupee", "lakh", "crore", "salary", "rich", "wealth", "finance", "income", "invest", "cash", "revenue", "panam", "kaasu", "sambalam", "பணம்", "காசு", "சம்பளம்"],
     ["mixkit_money_1.mp4", "mixkit_money_2.mp4", "mixkit_business_2.mp4", "yt_success.mp4"]),
    (["job", "career", "interview", "offer", "office", "contract", "work", "working", "worker", "boss", "employee", "hire", "basement", "experience", "busy", "daily", "velai", "பணி", "வேலை", "ஆபீஸ்"],
     ["mixkit_office_1.mp4", "mixkit_office_2.mp4", "mixkit_laptop_1.mp4", "mixkit_handshake_1.mp4"]),
    (["team", "teamwork", "meeting", "cofounder", "discussion", "deal", "handshake", "agree", "ஒப்பந்தம்", "குழு"],
     ["mixkit_teamwork_1.mp4", "mixkit_teamwork_2.mp4", "mixkit_meeting_1.mp4", "mixkit_meeting_2.mp4", "mixkit_handshake_1.mp4", "mixkit_handshake_2.mp4"]),
    (["laptop", "code", "coding", "software", "developer", "ai", "tech", "computer", "programming", "build", "create", "product", "app"],
     ["mixkit_laptop_1.mp4", "mixkit_laptop_2.mp4", "mixkit_coding_1.mp4", "mixkit_coding_2.mp4"]),
    (["phone", "text", "chat", "message", "instagram", "reel", "social", "media", "scroll", "online", "influencer", "viral", "content", "போன்", "மெசேஜ்", "ஆன்லைன்"],
     ["mixkit_smartphone_1.mp4", "mixkit_smartphone_2.mp4"]),
    (["student", "students", "college", "school", "degree", "exam", "book", "read", "study", "learn", "education", "write", "notes", "படிப்பு", "புத்தகம்", "கல்லூரி"],
     ["mixkit_study_1.mp4", "mixkit_study_2.mp4", "mixkit_writing_1.mp4", "mixkit_writing_2.mp4", "mixkit_audience_1.mp4"]),
    (["think", "thinking", "thought", "confused", "confusion", "mind", "mindset", "decision", "purpose", "direction", "motive", "idea", "focus", "clarity", "yosi", "yosichu", "manasu", "வாழ்க்கை", "யோசி", "யோசனை", "மனசு", "கேள்வி"],
     ["mixkit_thinking_1.mp4", "mixkit_focus_1.mp4", "mixkit_thinking_2.mp4", "mixkit_writing_1.mp4"]),
    (["presentation", "speech", "speaker", "seminar", "lecture", "class", "teach", "stage", "explain", "basic", "question", "audience", "crowd", "பேச", "கேள்வி", "விளக்க"],
     ["mixkit_presentation_1.mp4", "mixkit_audience_1.mp4", "mixkit_presentation_2.mp4", "mixkit_audience_2.mp4"]),
    (["goal", "target", "aim", "ikigai", "ambition", "vision", "reach", "destination", "achieve", "future", "லட்சியம்", "குறிக்கோள்"],
     ["mixkit_goal_1.mp4", "mixkit_goal_2.mp4", "mixkit_success_1.mp4", "mixkit_focus_2.mp4"]),
    (["stress", "anxious", "anxiety", "tension", "overthink", "pressure", "burnout", "fear", "struggle", "fail", "failure", "problem", "dummy", "kashtam", "bayam", "டென்ஷன்", "ஸ்ட்ரெஸ்", "பயம்", "கஷ்டம்"],
     ["yt_stress.mp4", "mixkit_stress_1.mp4", "mixkit_stress_2.mp4", "mixkit_anger_2.mp4"]),
    (["success", "win", "winner", "dream", "champion", "top", "celebrate", "super", "vetri", "வெற்றி"],
     ["yt_success.mp4", "mixkit_success_1.mp4", "mixkit_success_2.mp4", "mixkit_entrepreneur_2.mp4"]),
    (["city", "urban", "building", "skyline", "travel", "road", "car", "drive", "driving", "cab", "taxi", "auto", "ride", "route", "location", "journey", "பயணம்", "வழி", "போகணும்", "டிரைவ்", "லொகேஷன்"],
     ["mixkit_driving_1.mp4", "mixkit_road_1.mp4", "mixkit_driving_2.mp4", "mixkit_road_2.mp4", "mixkit_city_1.mp4"]),
    (["time", "clock", "year", "weeks", "late", "delay", "age", "routine", "நேரம்", "காலம்"],
     ["mixkit_clock_1.mp4", "mixkit_clock_2.mp4", "mixkit_sunset_1.mp4"]),
    (["coffee", "tea", "drink", "morning", "காபி"],
     ["mixkit_coffee_1.mp4", "mixkit_coffee_2.mp4"]),
    (["weight", "gym", "workout", "fitness", "exercise", "health", "body", "muscle", "fit", "diet", "sleep", "rest", "night", "தூக்கம்"],
     ["mixkit_fitness_1.mp4", "mixkit_fitness_2.mp4", "mixkit_sleep_1.mp4", "mixkit_sleep_2.mp4"]),
]

_TAMIL_VOWELS = {
    "\u0B85": "a", "\u0B86": "aa", "\u0B87": "i", "\u0B88": "ee", "\u0B89": "u", "\u0B8A": "oo",
    "\u0B8E": "e", "\u0B8F": "e", "\u0B90": "ai", "\u0B92": "o", "\u0B93": "o", "\u0B94": "au",
    "\u0B83": "h",
}
_TAMIL_CONSONANTS = {
    "\u0B95": "k", "\u0B99": "ng", "\u0B9A": "ch", "\u0B9C": "j", "\u0B9E": "nj",
    "\u0B9F": "t", "\u0BA3": "n", "\u0BA4": "th", "\u0BA8": "n", "\u0BA9": "n",
    "\u0BAA": "p", "\u0BAE": "m", "\u0BAF": "y", "\u0BB0": "r", "\u0BB1": "r",
    "\u0BB2": "l", "\u0BB3": "l", "\u0BB4": "zh", "\u0BB5": "v",
    "\u0BB6": "sh", "\u0BB7": "sh", "\u0BB8": "s", "\u0BB9": "h",
}
_TAMIL_VOWEL_SIGNS = {
    "\u0BBE": "aa", "\u0BBF": "i", "\u0BC0": "ee", "\u0BC1": "u", "\u0BC2": "oo",
    "\u0BC6": "e", "\u0BC7": "e", "\u0BC8": "ai", "\u0BCA": "o", "\u0BCB": "o", "\u0BCC": "au",
}
_TAMIL_PULLI = "\u0BCD"


_TAMIL_LOANWORD_MAP = {
    "டாக்ஸிக்": "toxic", "தாக்சிக்": "toxic", "டாக்சிக்": "toxic", "டாக்ஸிங்": "toxic", "தாக்சிப்": "toxic", "டன்சிக்": "toxic", "தான்சீட்": "toxic",
    "பிஸினஸ்": "business", "பிசினஸ்": "business", "பிச்ஸின்": "business",
    "ஹேப்பியான": "happy-aana", "ஹாப்பியான": "happy-aana", "ஹேப்பி": "happy", "ஹாப்பி": "happy",
    "குரோவ்": "grow", "குரோ": "grow", "க்ரோ": "grow",
    "ஆக்சுவலா": "actually", "அக்சுவலா": "actually", "ஆக்சுவலி": "actually",
    "ரியல்": "real", "ரிர்": "real",
    "பர்பஸ்": "purpose", "பரப்பஸ்": "purpose",
    "டெய்லி": "daily", "டேலி": "daily",
    "பிஸியாக": "busy-aaga", "பிஸியா": "busy-aa", "பிஸி": "busy",
    "வொர்க்": "work", "ஒர்க்": "work",
    "ஃப்ரெண்ட்": "friend", "ஃபிரெண்ட்": "friend", "பிரெண்ட்": "friend", "ஃபிரணட்": "friend", "பிரண்டு": "friend", "பிரண்ட்": "friend",
    "ஜாலியா": "jolly-aa", "ஜாலி": "jolly",
    "டம்மியா": "dummy-aa", "டம்மி": "dummy", "தம்மியா": "dummy", "தம்மையா": "dummy",
    "ட்ரை": "try", "டிரை": "try",
    "ஓகே": "okay",
    "பீப்பிள்": "people", "பீப்புள்": "people", "பீப்பில்": "people",
    "பர்சன்": "person",
    "ஆபீஸ்": "office",
    "மணி": "money",
    "ஃபேமிலி": "family",
    "லைஃப்": "life",
    "கரியர்": "career",
    "ஸ்ட்ரெஸ்": "stress",
    "டென்ஷன்": "tension",
    "கியூஆர்": "QR", "க்யூஆர்": "QR", "ஆர்": "R", "கியூ": "Q",
    "ஃபோன்": "phone", "போன்": "phone",
    "நம்பர்": "number", "அக்கவுண்ட்": "account",
    "பேன்": "ban", "சஸ்பெண்ட்": "suspend", "ஈஸியா": "easy-aa",
    "டீம்": "team", "ரிசர்ச்": "research", "நெக்ஸ்ட்": "next", "டைம்": "time",
    "ப்ளூடிக்": "blue-tick", "பவுண்டேஷன்": "foundation", "ஃபவுண்டேஷன்": "foundation",
    "ஐடியா": "idea", "ஐடியாவே": "idea-vae", "ஐடியாஸ்": "ideas",
    "டிரைனிங்": "training", "ட்ரைனிங்": "training",
    "கம்பெனி": "company", "கம்பனி": "company",
    "லட்சம்": "lakh", "லாக்": "lakh", "லாக்ஸ்": "lakhs", "டேஸ்": "days",
    "சார்": "sir", "ஜாப்": "job", "ஸ்டார்ட்": "start",
    "கொஸ்டின்": "question", "கோஸ்டின்": "question", "லொகேஷன்": "location",
    "பேசிக்": "basic", "சூப்பர்": "super", "ரீச்": "reach",
    "டிரைவ்": "drive", "டிரைவர்": "driver", "டிவோர்ஸ்": "divorce", "வீடியோ": "video",
    "ஸ்டூடண்ட்": "student", "டீச்சர்": "teacher", "மார்க்கெட்": "market", "மார்க்கெட்டிங்": "marketing",
    "ஃபோக்கஸ்": "focus", "கோல்": "goal", "டார்கெட்": "target",
    "ஸ்கோப்": "scope", "கரெக்டா": "correct-aa", "கரெக்ட்": "correct",
    "சாலரி": "salary", "சேலரி": "salary", "பிராப்ளம்": "problem", "ப்ராப்ளம்": "problem",
    "சொல்யூஷன்": "solution", "ரெடி": "ready", "ஸ்கில்": "skill", "ஸ்கில்ஸ்": "skills",
    "நாலெட்ஜ்": "knowledge", "மைண்ட்": "mind", "டவுட்": "doubt", "பாயிண்ட்": "point",
    "பிளான்": "plan", "ப்ளான்": "plan", "கன்டன்ட்": "content", "ரீல்": "reel", "ரீல்ஸ்": "reels",
    "ஃபால்லோ": "follow", "ஷேர்": "share", "லைக்": "like", "சேவ்": "save", "கமெண்ட்": "comment",
    "ரிசல்ட்": "result", "லெவல்": "level", "பாஸ்": "boss", "சேலஞ்ச்": "challenge",
    "ஆப்பர்சூனிட்டி": "opportunity", "பிராக்டிஸ்": "practice", "மெண்டர்": "mentor",
    "டெக்னாலஜி": "technology", "சாப்ட்வேர்": "software", "புராஜெக்ட்": "project",
    "சேல்ஸ்": "sales", "கிளையண்ட்": "client", "பட்ஜெட்": "budget", "புரோகிராம்": "program",
    "பிளேஸ்மென்ட்": "placement", "பிலேஸ்மென்ட்": "placement", "பைல்ஸ்மென்ட்": "placement",
    "டெபினிஷன்": "definition", "பெட்ரோல்": "petrol", "சார்ஜ்": "charge",
    "புக்": "book", "பேட்டரி": "battery", "பர்பஸ்": "purpose", "மார்னிங்": "morning",
    "ஸ்லீப்": "sleep", "ஹேஸ்": "has",
    "கார்ப்பரேட்": "corporate", "காலேஸ்": "college", "டிரஸ்": "dress", "கோட்": "code",
    "ஸ்டாப்": "staff", "வீக்லி": "weekly", "கல்ச்சர்": "culture", "ஷார்ட்ஸ்": "shorts",
    "பேண்ட்": "pant", "வேஸ்ட்": "vest", "லுங்கி": "lungi", "டவுசர்": "trouser", "ட்ரெய்னர்": "trainer",
    "ட்ரெயினர்": "trainer", "ட்ரெய்னிங்": "training", "ஃப்ரீயா": "freeyaa", "ஃப்ரீ": "free",
    "ப்ரீயா": "freeyaa", "ப்ரீ": "free", "கரெக்ட்தான்": "correct-dhaan", "ஆபீஸ்ல": "office-la",
    "காலேஜில்": "college-yil", "யூஸ்லெஸ்": "useless", "எக்ஸிக்யூட்": "execute",
    "எக்ஸிக்யூஷன்": "execution", "ஜெனரேட்": "generate", "லீட்": "lead", "எஸ்டேட்": "estate",
    "சப்போஸ்": "suppose", "நார்மல்": "normal", "நார்மலா": "normal-aa",
    "என்விரான்மென்ட்": "environment", "ஸ்டூடண்ட்ஸ்": "students", "கான்செப்ட்": "concept",
    "சக்சஸ்": "success", "ஃபெயில்": "fail", "ப்ராஃபிட்": "profit", "இன்வெஸ்ட்": "invest",
    "ஹேவ்": "have", "வித்": "with", "சோ": "so", "நோ": "no", "ஐ": "I",
    "பட்": "but", "காச்சு": "kaasu",
    "எங்க": "enga", "எங்கு": "enga", "எங்குப்": "enga", "போகணும்": "pogunum",
    "அவனுக்கு": "avanukku", "இப்போ": "ippo", "அப்போ": "appo", "என்ன": "enna",
    "இல்லனா": "illana", "இல்லைன்னா": "illana", "இல்லை": "illa",
    "பண்றதுக்கு": "panradhukku", "பண்றதுல": "panradhula", "பண்ற": "panra",
    "பண்ணுங்க": "pannunga", "பண்ணவே": "pannavae", "உண்மை": "unmai", "வாழ்க்கை": "vaazhkai",
    "வாழ்க்கையில்": "vaazhkaiyil", "பிரயோஜனமும்": "prayojanamum",
    "காலேஜ்": "college", "காலேஜ்ல": "college-la", "கல்லூரி": "college",
    "கொடுத்து": "koduthu", "கொடுக்கும்": "kodukkum", "கொடுத்த": "kodutha",
    "மாதிரி": "maadhiri", "கேள்வியே": "kelviye", "கேள்வி": "kelvi", "பதில்": "badhil",
    "யோசிச்சு": "yosichu", "யோசித்து": "yosichu", "யோசிப்": "yosichu",
    "முடிச்சுட்டு": "mudichittu", "கிளம்புங்க": "kilambunga", "போறீங்க": "poreenga",
    "போற": "pora", "போறது": "poradhu", "போக": "poga", "போட்டால்": "pottaal", "போட்டா": "pottaa",
    "போன": "pona", "ஓடு": "odu", "ஓடும்": "odum", "போதும்": "podhum",
    "எங்கப்பா": "engappaa", "அவன்": "avan", "தானே": "dhaane", "என்ற": "endra", "என்னன்ற": "ennandra",
    "கேப்பாரு": "keppaaru", "கேட்பாரு": "keppaaru", "கேட்கல": "kekkala", "ஓடல": "odala",
    "பாருங்கள்": "paarunga", "பாருங்க": "paarunga", "நன்றாக": "nalla", "நல்லா": "nalla",
    "இந்த": "indha", "அந்த": "andha", "போது": "podhu", "எல்லாம்": "ellaam",
    "இருக்கு": "irukku", "இருந்துச்சு": "irundhuchu", "இருந்தா": "irundhaa",
    "வந்தா": "vandhaa", "போனால்": "ponaal", "சரி": "sari", "நான்": "naan",
    "முத்திரை": "muththirai", "நமக்கு": "namakku", "பிடிக்காத": "pidikkaadha", "மக்கள்": "makkal",
}

_TAMIL_TOPIC_BRIDGE = (
    ("அம்மா", "mother mom family"),
    ("மனைவி", "wife"),
    ("வைஃப்", "wife"),
    ("கணவன்", "husband"),
    ("குழந்தை", "children family"),
    ("காதல்", "love relationship"),
    ("பிரேக்அப்", "breakup relationship"),
    ("பொறாமை", "jealousy toxic"),
    ("கெடுக்க", "hurt toxic"),
    ("டாக்ஸிக்", "toxic people"),
    ("கேஸ்லைட்", "gaslight toxic"),
    ("ஏமாற்ற", "cheat trap trust"),
    ("தப்பு", "mistake wrong"),
    ("பயம்", "fear risk"),
    ("நம்பிக்கை", "trust"),
    ("நிம்மதி", "peace stress"),
    ("சந்தோஷ", "happy peace"),
    ("ஸ்ட்ரெஸ்", "stress"),
    ("நண்ப", "friend"),
    ("பிரண்ட", "friend"),
    ("ஃப்ரெண்ட", "friend"),
    ("ஃபிரெண்ட", "friend"),
    ("பிசினஸ்", "business"),
    ("பிஸினஸ்", "business"),
    ("கம்பெனி", "company business"),
    ("கம்பனி", "company business"),
    ("டிரைனிங்", "training company work"),
    ("ட்ரைனிங்", "training company work"),
    ("ஐடியா", "idea startup"),
    ("ஒர்க்", "work"),
    ("வேலை", "work job"),
    ("ஜாப்", "job career"),
    ("சம்பள", "salary job money"),
    ("அனுபவ", "experience career"),
    ("கெரியர்", "career"),
    ("வீட்டு", "family home"),
    ("வீடு", "family home"),
    ("ரூம்", "room home"),
    ("வாழ்க்கை", "life purpose"),
    ("வயசு", "age youth life"),
    ("யோசி", "think"),
    ("மனுஷ", "human people"),
    ("கோப", "anger"),
    ("சண்டை", "fight conflict"),
    ("பணம்", "money"),
    ("காசு", "money"),
    ("லட்ச", "lakh money success"),
    ("கடன", "debt money loss"),
    ("நஷ்ட", "loss business fail"),
    ("லாப", "profit money business"),
    ("உண்மை", "truth secret real"),
    ("காரண", "why reason"),
    ("அக்கவுண்ட்", "phone smartphone online"),
    ("ஃபோன்", "phone smartphone"),
    ("போன்", "phone smartphone"),
    ("வாட்ச்", "watch"),
    ("ஷோரூம்", "watch"),
    ("டீம்", "teamwork meeting"),
    ("ரிசர்ச்", "study thinking"),
    ("வெற்றி", "success"),
    ("டிரைவ்", "drive car road"),
    ("போக", "road destination goal"),
    ("ரீச்", "goal reach target"),
    ("கொஸ்டின்", "presentation speech question"),
    ("பேசிக்", "presentation focus"),
    ("லொகேஷன்", "location road driving"),
    ("ஸ்டூடண்ட்", "student audience"),
)


def _tanglish_and_topics(text: str) -> str:
    base = tamil_to_tanglish(text)
    extra = [en_tag for (ta_root, en_tag) in _TAMIL_TOPIC_BRIDGE if ta_root in text]
    if extra:
        return f"{base} {' '.join(dict.fromkeys(extra))}".strip()
    return base


def tamil_to_tanglish(text: str) -> str:
    """Converts Tamil script (and Tamil-spelled English loanwords) into clean spoken Tanglish."""
    if not re.search(r"[\u0B80-\u0BFF]", text):
        return text
    t_strip = text.strip()
    if t_strip in _TAMIL_LOANWORD_MAP:
        return _TAMIL_LOANWORD_MAP[t_strip]
    for ta_w, en_w in sorted(_TAMIL_LOANWORD_MAP.items(), key=lambda kv: -len(kv[0])):
        if ta_w in t_strip:
            t_strip = t_strip.replace(ta_w, en_w)
    if not re.search(r"[\u0B80-\u0BFF]", t_strip):
        return t_strip
    text = t_strip
    # Handle Aytham + ப (ஃப = English 'f') cleanly before per-char transliteration (e.g. ஃப்ரீ -> free, never hpr)
    text = text.replace("\u0B83\u0BAA", "f")
    out: List[str] = []
    n = len(text)
    i = 0
    while i < n:
        ch = text[i]
        if ch in _TAMIL_VOWELS:
            out.append(_TAMIL_VOWELS[ch])
            i += 1
        elif ch in _TAMIL_CONSONANTS:
            base = _TAMIL_CONSONANTS[ch]
            nxt = text[i + 1] if i + 1 < n else ""
            prev_ch = text[i - 1] if i > 0 else ""
            prev2_ch = text[i - 2] if i > 1 else ""
            at_word_start = (i == 0 or not ("\u0B80" <= prev_ch <= "\u0BFF"))
            if at_word_start:
                if ch == "\u0B9A":
                    base = "s"
                elif ch == "\u0B9E":
                    base = "ny"
            elif prev2_ch == "\u0B99" and prev_ch == _TAMIL_PULLI and ch == "\u0B95":
                # Keep nasal + velar cluster "ங்க" natural ("enga" instead of "engka")
                base = "g"
            elif prev_ch != _TAMIL_PULLI and nxt != _TAMIL_PULLI:
                if ch == "\u0B95":
                    base = "g"
                elif ch == "\u0B9F":
                    base = "d"
                elif ch == "\u0BA4":
                    base = "dh"
                elif ch == "\u0BAA":
                    base = "b"
            if nxt == _TAMIL_PULLI:
                out.append(base)
                i += 2
            elif nxt in _TAMIL_VOWEL_SIGNS:
                out.append(base + _TAMIL_VOWEL_SIGNS[nxt])
                i += 2
            else:
                out.append(base + "a")
                i += 1
        elif ch in _TAMIL_VOWEL_SIGNS or ch == _TAMIL_PULLI:
            i += 1
        else:
            out.append(ch)
            i += 1
    res_t = "".join(out)
    res_t = re.sub(r"ngk([aeiou])", r"ng\1", res_t)
    res_t = re.sub(r"ngg([aeiou])", r"ng\1", res_t)
    res_t = re.sub(r"nth([aeiou])", r"ndh\1", res_t)
    res_t = res_t.replace("chch", "ch").replace("thth", "th").replace("njch", "nj")
    res_t = re.sub(r"o{2,}", "oo", res_t)
    res_t = re.sub(r"a{3,}", "aa", res_t)
    res_t = re.sub(r"\b([bcdfghjklmnpqrstvwxyz])\1+", r"\1", res_t)
    res_t = re.sub(r"\b(?:p[ai]l[ae]s[ae]?m[ae]nt|pilaisment|pilesment)\b", "placement", res_t, flags=re.IGNORECASE)
    return res_t


def fetch_outside_broll_for_topic(topic: str, dest_dir: Path, max_clips: int = 2) -> List[Path]:
    """Downloads clean external stock MP4 clips from Mixkit into dest_dir when needed."""
    import urllib.request

    slug = re.sub(r"[^a-z0-9]+", "", topic.lower())
    if len(slug) < 3:
        return []
    dest_dir.mkdir(parents=True, exist_ok=True)
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
    saved: List[Path] = []
    try:
        url = f"https://mixkit.co/free-stock-video/{slug}/"
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=5) as resp:
            html = resp.read().decode("utf-8", errors="ignore")
        matches = re.findall(r"https://assets\.mixkit\.co/videos/[^\"]+?\.mp4", html)
        by_id: Dict[str, List[str]] = {}
        for m in matches:
            id_m = re.search(r"/videos/(\d+)/", m)
            vid = id_m.group(1) if id_m else m
            by_id.setdefault(vid, []).append(m)
        for _vid, urls in by_id.items():
            if len(saved) >= max_clips:
                break
            pref = sorted(
                urls,
                key=lambda u: (
                    0 if ("-1080" in u or "-720" in u or "-large" in u) else (1 if "-medium" in u else (3 if ("preview" in u or "-360" in u) else 2)),
                    len(u),
                ),
            )
            for vurl in pref:
                if "-original" in vurl:
                    continue
                idx = len(list(dest_dir.glob(f"mixkit_{slug}_*.mp4"))) + 1
                dst = dest_dir / f"mixkit_{slug}_{idx}.mp4"
                try:
                    req_v = urllib.request.Request(vurl, headers=headers)
                    with urllib.request.urlopen(req_v, timeout=8) as rvid:
                        clen = int(rvid.headers.get("Content-Length", "0") or "0")
                        if clen > 20_000_000:
                            continue
                        data = rvid.read()
                    if 50_000 < len(data) <= 20_000_000:
                        dst.write_bytes(data)
                        saved.append(dst)
                        break
                except sr.RequestError:
                    consec_net_failures += 1
                    break
                except Exception:
                    continue
            if consec_net_failures >= 2:
                break
    except Exception:
        pass
    return saved


def load_indic_hook_engine(reel_dir: Path) -> Any:
    try:
        if str(reel_dir) not in sys.path:
            sys.path.insert(0, str(reel_dir))
        from indic_viral_hook_analyzer import IndicViralHookEngine  # type: ignore

        return IndicViralHookEngine()
    except Exception:
        return None


def resolve_lut_path(skills_dir: Optional[Path], lut_id: str, vendor_dir: Optional[Path] = None) -> Optional[Path]:
    if not lut_id or lut_id == "none":
        return None
    direct = Path(lut_id)
    if direct.exists() and direct.is_file():
        return direct
    slug = lut_id.strip().lower().replace(" ", "-")
    vdir = vendor_dir
    if vdir is None:
        env_v = os.environ.get("LLBS_VENDOR_REPOS_DIR", "").strip()
        if env_v:
            vdir = Path(env_v)
    candidates: List[Path] = []
    if skills_dir:
        candidates.extend([
            skills_dir / "color-correct" / "luts" / "subtle" / f"{slug}.cube",
            skills_dir / "color-correct" / "luts" / "full" / f"{slug}.cube",
            skills_dir / "video-kit" / "assets" / "luts" / f"{slug}.cube",
        ])
    if vdir and vdir.exists():
        candidates.extend([
            vdir / "color-correct" / "luts" / "subtle" / f"{slug}.cube",
            vdir / "color-correct" / "luts" / "full" / f"{slug}.cube",
            vdir / "video-Kit" / "assets" / "luts" / f"{slug}.cube",
        ])
    for cand in candidates:
        if cand.exists():
            return cand
    return None


def clean_audio_with_demucs(win_wav: Path, tmp_dir: Path, ffmpeg_bin: str) -> Optional[Path]:
    try:
        demucs_out = tmp_dir / "demucs_out"
        demucs_out.mkdir(parents=True, exist_ok=True)
        res = subprocess.run(
            [sys.executable, "-m", "demucs", "--two-stems=vocals", "-o", str(demucs_out), str(win_wav)],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=180,
        )
        if res.returncode != 0:
            return None
        vocals_candidates = list(demucs_out.rglob("vocals.wav"))
        if vocals_candidates and vocals_candidates[0].exists():
            fixed = tmp_dir / f"vocals_48k_{win_wav.stem}.wav"
            run_cmd([ffmpeg_bin, "-y", "-i", str(vocals_candidates[0]), "-ac", "2", "-ar", "48000", str(fixed)])
            return fixed
    except Exception:
        return None
    return None


def _word_boundary_match(text_lower: str, kw: str) -> bool:
    if any("\u0900" <= ch <= "\u0DFF" for ch in kw):
        return kw in text_lower
    if " " in kw:
        return kw in text_lower
    return bool(re.search(rf"\b{re.escape(kw)}\b", text_lower))


class PersonTracker:
    """Finds active speaker / person face centers using OpenCV Haar/Profile + motion (Windows/Linux/macOS), Vision (macOS), or full-frame NumPy skin/motion fallback."""

    def __init__(self, video_path: Path, width: int, height: int, tmp_dir: Path, ffmpeg_bin: Optional[str] = None):
        self.video_path = Path(video_path)
        self.width = max(1, int(width))
        self.height = max(1, int(height))
        self.tmp_dir = tmp_dir
        self.ffmpeg_bin = ffmpeg_bin or shutil.which("ffmpeg")
        self.cap = None
        self.available = False
        self.use_cv2 = False
        self.use_vision = False
        self.use_ffmpeg_motion = False
        self.last_cx: float = self.width / 2.0
        self.last_cy: float = self.height / 2.0
        self.last_side: str = "center"
        self.reel_speaker_mode: str = "auto"  # "locked_primary" | "dialogue" | "auto"
        self.primary_anchor: Optional[Tuple[float, float]] = None
        self.primary_face_h: float = 0.0
        self.speaker_anchors: List[Tuple[float, float]] = []
        self.cache: Dict[Tuple[Any, ...], List[Tuple[float, float, float, float, float]]] = {}
        self.two_speakers: List[Tuple[float, float]] = []
        self._cv2 = None
        self._NSURL = None
        self._yunet = None
        self._cascades: List[Tuple[Any, bool, bool]] = []
        self._upperbody_clf = None

        try:
            import cv2  # type: ignore

            self._cv2 = cv2
            cap = cv2.VideoCapture(str(video_path))
            if cap and cap.isOpened():
                self.cap = cap
                self.available = True
                self.use_cv2 = True
                if hasattr(cv2, "FaceDetectorYN"):
                    for yunet_cand in (
                        Path(__file__).resolve().parent.parent / "reel-engine" / "assets" / "models" / "face_detection_yunet_2023mar.onnx",
                        Path(r"D:\hf-cache\face_detection_yunet_2023mar.onnx"),
                    ):
                        if yunet_cand.exists():
                            try:
                                ydet = cv2.FaceDetectorYN.create(str(yunet_cand), "", (640, 360), 0.35, 0.30, 20)
                                if ydet is not None:
                                    self._yunet = ydet
                                    break
                            except Exception:
                                pass
                data_dir = Path(getattr(cv2.data, "haarcascades", ""))
                for fname, flipped in (
                    ("haarcascade_frontalface_alt2.xml", False),
                    ("haarcascade_frontalface_default.xml", False),
                    ("haarcascade_profileface.xml", False),
                    ("haarcascade_profileface.xml", True),
                ):
                    cpath = data_dir / fname
                    if cpath.exists():
                        clf = cv2.CascadeClassifier(str(cpath))
                        if not clf.empty():
                            self._cascades.append((clf, "profile" in fname, flipped))
                ub_path = data_dir / "haarcascade_upperbody.xml"
                if ub_path.exists():
                    ub_clf = cv2.CascadeClassifier(str(ub_path))
                    if not ub_clf.empty():
                        self._upperbody_clf = ub_clf
        except Exception:
            pass

        if sys.platform == "darwin" and self.cap is not None:
            try:
                import objc  # type: ignore
                from Foundation import NSURL  # type: ignore

                objc.loadBundle("Vision", globals(), bundle_path="/System/Library/Frameworks/Vision.framework")
                self._NSURL = NSURL
                self.use_vision = True
            except Exception:
                self.use_vision = False

        if not self.available and self.ffmpeg_bin and self.video_path.exists():
            self.use_ffmpeg_motion = True
            self.available = True

    def close(self) -> None:
        if self.cap is not None:
            try:
                self.cap.release()
            except Exception:
                pass
            self.cap = None

    def _detect_fullframe_numpy(
        self, frames_rgb: "Any", probe_w: int, probe_h: int
    ) -> List[Tuple[float, float, float, float, float]]:
        """Full-frame active speaker / person detector across [0..W] without podcast-only left/right blind spots."""
        import numpy as np  # type: ignore

        arr = frames_rgb.astype(np.float32)
        n_frames = arr.shape[0]
        if n_frames < 1:
            return []

        y0 = int(probe_h * 0.06)
        y1 = int(probe_h * 0.72)
        band = arr[:, y0:y1, :, :]
        R, G, B = band[..., 0], band[..., 1], band[..., 2]
        Cb = 128.0 - 0.168736 * R - 0.331264 * G + 0.5 * B
        Cr = 128.0 + 0.5 * R - 0.418688 * G - 0.081312 * B
        cmax = np.maximum(np.maximum(R, G), B)
        cmin = np.minimum(np.minimum(R, G), B)
        skin_mask = (
            (R > 58.0) & (G > 30.0) & (B > 16.0)
            & ((R - G) > 6.0) & ((cmax - cmin) > 9.0)
            & (Cb >= 72.0) & (Cb <= 132.0) & (Cr >= 130.0) & (Cr <= 178.0)
        ).astype(np.float32)

        gray = (0.299 * R + 0.587 * G + 0.114 * B)
        gx = np.abs(np.diff(gray, axis=2, prepend=gray[:, :, :1]))
        gy = np.abs(np.diff(gray, axis=1, prepend=gray[:, :1, :]))
        detail = np.minimum(1.0, (gx + gy) / 42.0)
        # Weight skin by facial/eye/edge detail so smooth wooden walls score near zero
        face_cue = (skin_mask * (0.28 + 1.35 * detail)).mean(axis=0)

        if n_frames >= 2:
            raw_diff = np.abs(band[1:] - band[:-1]).mean(axis=(0, 3))
            bg_med = float(np.median(raw_diff))
            motion_cue = np.maximum(0.0, raw_diff - bg_med * 1.15)
        else:
            motion_cue = np.zeros_like(face_cue)

        # Emphasize active talking/gesturing upper-body subjects while heavily suppressing static wood walls/desks
        bh = max(1, y1 - y0)
        row_w = np.linspace(1.25, 0.70, bh, dtype=np.float32)[:, None]
        active_skin = np.minimum(motion_cue * 0.45, 3.5) * (0.35 + face_cue)
        energy = (motion_cue * 1.45 + active_skin * 0.85 + face_cue * 0.22 + detail.mean(axis=0) * 0.10) * row_w

        # Sliding spatial box (~14% width x ~26% height) to locate genuine person blobs anywhere horizontally
        win_x = max(5, int(round(probe_w * 0.14)) | 1)
        win_y = max(5, int(round(bh * 0.34)) | 1)
        kx = np.ones(win_x, dtype=np.float32) / float(win_x)
        ky = np.ones(win_y, dtype=np.float32) / float(win_y)
        sm_x = np.apply_along_axis(lambda r: np.convolve(r, kx, mode="same"), 1, energy)
        sm_xy = np.apply_along_axis(lambda c: np.convolve(c, ky, mode="same"), 0, sm_x)

        # Pick top global peak, plus optional secondary peak separated horizontally (>= 28% width)
        margin_x = max(2, int(probe_w * 0.05))
        sub = sm_xy[:, margin_x : max(margin_x + 1, probe_w - margin_x)]
        if sub.size == 0:
            return []
        py1, px1_rel = np.unravel_index(int(np.argmax(sub)), sub.shape)
        px1 = px1_rel + margin_x
        s1 = float(sm_xy[py1, px1])
        faces: List[Tuple[float, float, float, float, float]] = []

        def _to_full(px: int, py: int, sc: float) -> Tuple[float, float, float, float, float]:
            cx = max(self.width * 0.05, min(self.width * 0.95, (px / float(probe_w)) * self.width))
            cy = max(self.height * 0.16, min(self.height * 0.64, ((y0 + py) / float(probe_h)) * self.height))
            return (cx, cy, self.width * 0.16, self.height * 0.28, sc)

        faces.append(_to_full(int(px1), int(py1), s1))

        # Suppress around peak1 to see if a second distinct speaker sits elsewhere (e.g. left/right podcast)
        suppress_r = max(4, int(probe_w * 0.24))
        sm_masked = sm_xy.copy()
        x_lo = max(0, int(px1) - suppress_r)
        x_hi = min(probe_w, int(px1) + suppress_r)
        sm_masked[:, x_lo:x_hi] = 0.0
        sub2 = sm_masked[:, margin_x : max(margin_x + 1, probe_w - margin_x)]
        if sub2.size > 0:
            py2, px2_rel = np.unravel_index(int(np.argmax(sub2)), sub2.shape)
            px2 = px2_rel + margin_x
            s2 = float(sm_masked[py2, px2])
            if s2 >= max(0.08, s1 * 0.55):
                faces.append(_to_full(int(px2), int(py2), s2))

        return faces

    def _detect_speaker_ffmpeg(self, t1: float, t2: Optional[float]) -> List[Tuple[float, float, float, float, float]]:
        end_t = t2 if (t2 is not None and t2 > t1 + 0.1) else (t1 + 0.45)
        bucket = ("ff", int(round(t1 * 4.0)), int(round(end_t * 4.0)))
        if bucket in self.cache:
            return self.cache[bucket]
        if not self.ffmpeg_bin:
            return []
        try:
            import numpy as np  # type: ignore

            probe_w = 224
            probe_h = max(2, int(round(self.height * (probe_w / float(self.width)))) & ~1)
            dur = max(0.35, min(4.5, end_t - t1))
            cmd = [
                self.ffmpeg_bin, "-v", "error",
                "-ss", f"{max(0.0, t1):.3f}", "-t", f"{dur:.3f}",
                "-i", str(self.video_path),
                "-vf", f"fps=5,scale={probe_w}:{probe_h}",
                "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
            ]
            res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=10)
            frame_bytes = probe_w * probe_h * 3
            n_frames = len(res.stdout) // frame_bytes if frame_bytes > 0 else 0
            if n_frames < 1:
                return []
            arr = np.frombuffer(res.stdout[: n_frames * frame_bytes], dtype=np.uint8).reshape((n_frames, probe_h, probe_w, 3))
            faces = self._detect_fullframe_numpy(arr, probe_w, probe_h)
            self.cache[bucket] = faces
            return faces
        except Exception:
            return []

    def _detect_faces_cv2_at(self, t1: float, t2: Optional[float]) -> List[Tuple[float, float, float, float, float]]:
        bucket = ("cv", int(round(t1 * 4.0)), int(round((t2 or t1) * 4.0)))
        if bucket in self.cache:
            return self.cache[bucket]
        if not self.available or self.cap is None or self._cv2 is None:
            return []

        import numpy as np  # type: ignore

        cv2 = self._cv2
        self.cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, t1 * 1000.0))
        ok1, f1 = self.cap.read()
        if not ok1 or f1 is None:
            return []

        f2 = None
        if t2 is not None and t2 > t1 + 0.05:
            self.cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, t2 * 1000.0))
            ok2, frame2 = self.cap.read()
            if ok2 and frame2 is not None and frame2.shape == f1.shape:
                f2 = frame2

        # Run detection up to 1024px width (balances distant stage-speaker detection with fast inference)
        scale_w = 1024.0
        scale = min(1.0, scale_w / float(f1.shape[1]))
        small1 = cv2.resize(f1, (int(f1.shape[1] * scale), int(f1.shape[0] * scale))) if scale < 1.0 else f1
        sh, sw = small1.shape[:2]
        gray1_raw = cv2.cvtColor(small1, cv2.COLOR_BGR2GRAY)
        gray1 = cv2.equalizeHist(gray1_raw)

        motion_map = None
        gray2_raw = None
        bg_med = 0.0
        if f2 is not None:
            small2 = cv2.resize(f2, (sw, sh)) if scale < 1.0 else f2
            gray2_raw = cv2.cvtColor(small2, cv2.COLOR_BGR2GRAY)
            motion_map = np.abs(small2.astype(np.float32) - small1.astype(np.float32)).mean(axis=2)
            bg_med = float(np.median(motion_map))

        faces: List[Tuple[float, float, float, float, float]] = []

        # Primary AI Detector: YuNet CNN (5 facial landmarks) + head-translation-compensated lip motion
        if self._yunet is not None:
            try:
                self._yunet.setInputSize((sw, sh))
                _, yn_rows = self._yunet.detect(small1)
                if yn_rows is not None and len(yn_rows) > 0:
                    for row in yn_rows:
                        fx, fy, fw_px, fh_px = float(row[0]), float(row[1]), float(row[2]), float(row[3])
                        rx, ry, lx, ly = float(row[4]), float(row[5]), float(row[6]), float(row[7])
                        mrx, mry, mlx, mly = float(row[10]), float(row[11]), float(row[12]), float(row[13])
                        conf = float(row[14])
                        if conf < 0.45 or fw_px < 12 or fh_px < 12:
                            continue
                        eye_mid_y = (ry + ly) * 0.5
                        mouth_mid_y = (mry + mly) * 0.5
                        if eye_mid_y >= mouth_mid_y - 2.0 or max(fx, fy) < -10:
                            continue
                        cx = ((fx + fw_px * 0.5) / float(sw)) * self.width
                        cy = ((fy + fh_px * 0.5) / float(sh)) * self.height
                        if cy > self.height * 0.72:
                            continue
                        fw = (fw_px / float(sw)) * self.width
                        fh = (fh_px / float(sh)) * self.height

                        speech_mot = 0.0
                        if gray2_raw is not None:
                            dx_h, dy_h = 0, 0
                            match_ok = False
                            tx0 = max(0, int(fx + fw_px * 0.12))
                            tx1 = min(sw, int(fx + fw_px * 0.88))
                            ty0 = max(0, int(fy + fh_px * 0.08))
                            ty1 = min(sh, int(fy + fh_px * 0.56))
                            if tx1 - tx0 >= 8 and ty1 - ty0 >= 8:
                                tmpl = gray1_raw[ty0:ty1, tx0:tx1]
                                pad_x = max(14, int(fw_px * 0.95))
                                pad_y = max(10, int(fh_px * 0.55))
                                sx_a = max(0, tx0 - pad_x)
                                sy_a = max(0, ty0 - pad_y)
                                sx_b = min(sw, tx1 + pad_x)
                                sy_b = min(sh, ty1 + pad_y)
                                if sx_b - sx_a > (tx1 - tx0) + 2 and sy_b - sy_a > (ty1 - ty0) + 2:
                                    res_mt = cv2.matchTemplate(gray2_raw[sy_a:sy_b, sx_a:sx_b], tmpl, cv2.TM_CCOEFF_NORMED)
                                    _, max_c, _, max_loc = cv2.minMaxLoc(res_mt)
                                    if max_c >= 0.66:
                                        match_ok = True
                                        dx_h = (sx_a + int(max_loc[0])) - tx0
                                        dy_h = (sy_a + int(max_loc[1])) - ty0

                            mx_c = (mrx + mlx) * 0.5
                            my_c = (mry + mly) * 0.5
                            m_half_w = max(5, int(max(math.hypot(mlx - mrx, mly - mry), fw_px * 0.34) * 0.72))
                            m_half_h = max(4, int(fh_px * 0.16))
                            mx0 = max(0, min(sw - 2, int(mx_c - m_half_w)))
                            mx1 = min(sw, max(mx0 + 2, int(mx_c + m_half_w)))
                            my0 = max(0, min(sh - 2, int(my_c - m_half_h)))
                            my1 = min(sh, max(my0 + 2, int(my_c + m_half_h)))

                            mx0_2 = max(0, min(sw - (mx1 - mx0), mx0 + dx_h))
                            my0_2 = max(0, min(sh - (my1 - my0), my0 + dy_h))
                            m_diff = 0.0
                            if mx1 > mx0 and my1 > my0:
                                p1 = gray1_raw[my0:my1, mx0:mx1].astype(np.float32)
                                p2 = gray2_raw[my0_2:my0_2 + (my1 - my0), mx0_2:mx0_2 + (mx1 - mx0)].astype(np.float32)
                                p1_z = p1 - float(p1.mean())
                                p2_z = p2 - float(p2.mean())
                                m_diff = float(np.abs(p2_z - p1_z).mean())

                            # Compare aligned mouth oscillation against stabilized forehead baseline
                            fx_a = max(0, int(fx + fw_px * 0.22))
                            fx_b = min(sw, max(fx_a + 4, int(fx + fw_px * 0.78)))
                            fy_a = max(0, int(fy + fh_px * 0.10))
                            fy_b = min(sh, max(fy_a + 4, int(fy + fh_px * 0.34)))
                            fx_a2 = max(0, min(sw - (fx_b - fx_a), fx_a + dx_h))
                            fy_a2 = max(0, min(sh - (fy_b - fy_a), fy_a + dy_h))
                            f_diff = 0.0
                            if fx_b > fx_a and fy_b > fy_a:
                                fp1 = gray1_raw[fy_a:fy_b, fx_a:fx_b].astype(np.float32)
                                fp2 = gray2_raw[fy_a2:fy_a2 + (fy_b - fy_a), fx_a2:fx_a2 + (fx_b - fx_a)].astype(np.float32)
                                f_diff = float(np.abs((fp2 - float(fp2.mean())) - (fp1 - float(fp1.mean()))).mean())

                            # Only award strong lip-speech boost when head tracking is stable (head turns/hair blur capped)
                            if match_ok and f_diff <= 4.5:
                                lip_speak = min(5.0, max(0.0, m_diff - max(1.8, f_diff * 0.90)))
                            else:
                                lip_speak = 0.25 if m_diff > 2.2 else 0.0
                            bx_t0 = max(0, int(fx - fw_px * 0.6))
                            bx_t1 = min(sw, int(fx + fw_px * 1.6))
                            by_t0 = max(0, int(fy + fh_px * 1.0))
                            by_t1 = min(sh, int(fy + fh_px * 2.4))
                            torso_m = (
                                max(0.0, float(motion_map[by_t0:by_t1, bx_t0:bx_t1].mean()) - max(bg_med * 1.15, f_diff * 0.65))
                                if (motion_map is not None and bx_t1 > bx_t0 and by_t1 > by_t0)
                                else 0.0
                            )
                            speech_mot = lip_speak * 2.8 + min(1.8, torso_m * 0.6)

                        size_bonus = min(0.45, (fh / max(1.0, self.height)) * 1.8)
                        score = speech_mot + conf * 1.6 + size_bonus
                        faces.append((cx, cy, fw, fh, score))
            except Exception:
                faces = []

        if not faces:
            # Fallback to Haar/Profile cascades only if YuNet missed (e.g. partial back/extreme profile)
            b_ch = small1[..., 0].astype(np.float32)
            g_ch = small1[..., 1].astype(np.float32)
            r_ch = small1[..., 2].astype(np.float32)
            cb_m = 128.0 - 0.168736 * r_ch - 0.331264 * g_ch + 0.5 * b_ch
            cr_m = 128.0 + 0.5 * r_ch - 0.418688 * g_ch - 0.081312 * b_ch
            skin_bin = (
                (r_ch > 48.0) & (g_ch > 24.0) & (b_ch > 12.0)
                & ((r_ch - g_ch) > 4.0)
                & (cb_m >= 70.0) & (cb_m <= 136.0) & (cr_m >= 129.0) & (cr_m <= 180.0)
            ).astype(np.float32)

            raw_boxes: List[Tuple[int, int, int, int, float]] = []
            min_face = max(15, int(round(sh * 0.024)))
            anchor_x_small = (self.primary_anchor[0] / float(self.width)) * sw if self.primary_anchor is not None else None
            for idx_c, (clf, is_prof, flipped) in enumerate(self._cascades):
                img_in = cv2.flip(gray1, 1) if flipped else gray1
                try:
                    dets = clf.detectMultiScale(
                        img_in,
                        scaleFactor=1.12,
                        minNeighbors=5 if not is_prof else 4,
                        minSize=(min_face, min_face),
                    )
                except Exception:
                    dets = ()
                if dets is not None and len(dets) > 0:
                    for (bx, by, bw, bh) in dets:
                        rx = (sw - (int(bx) + int(bw))) if flipped else int(bx)
                        sx0 = max(0, rx + int(bw * 0.15))
                        sx1 = min(sw, rx + int(bw * 0.85))
                        sy0 = max(0, int(by) + int(bh * 0.15))
                        sy1 = min(sh, int(by) + int(bh * 0.88))
                        if sx1 > sx0 and sy1 > sy0:
                            skin_frac = float(skin_bin[sy0:sy1, sx0:sx1].mean())
                            if skin_frac < 0.14:
                                continue
                        qual_val = (0.95 if idx_c == 0 else 0.78) if not is_prof else 0.42
                        raw_boxes.append((rx, int(by), int(bw), int(bh), qual_val))
                if raw_boxes and not is_prof:
                    if anchor_x_small is None or any(abs((rx + bw * 0.5) - anchor_x_small) <= sw * 0.25 for rx, _, bw, _, _ in raw_boxes):
                        if len(raw_boxes) >= 2 or anchor_x_small is not None:
                            break

            merged_boxes: List[Tuple[int, int, int, int, float]] = []
            for bx, by, bw, bh, qual in sorted(raw_boxes, key=lambda b: -(b[4] * 100.0 + b[2] * b[3])):
                bcx, bcy = bx + bw * 0.5, by + bh * 0.5
                if any(abs(bcx - (mx + mw * 0.5)) < max(bw, mw) * 0.65 and abs(bcy - (my + mh * 0.5)) < max(bh, mh) * 0.65 for mx, my, mw, mh, _ in merged_boxes):
                    continue
                merged_boxes.append((bx, by, bw, bh, qual))

            for bx, by, bw, bh, qual in merged_boxes:
                cx = ((bx + bw * 0.5) / float(sw)) * self.width
                cy = ((by + bh * 0.5) / float(sh)) * self.height
                fw = (bw / float(sw)) * self.width
                fh = (bh / float(sh)) * self.height
                speech_mot = 0.0
                if motion_map is not None:
                    fx0, fx1 = max(0, int(bx + bw * 0.15)), min(sw, int(bx + bw * 0.85))
                    hy0, hy1 = max(0, int(by)), min(sh, int(by + bh * 0.36))
                    jy0, jy1 = max(0, int(by + bh * 0.48)), min(sh, int(by + bh * 1.05))
                    head_m = float(motion_map[hy0:hy1, fx0:fx1].mean()) if (fx1 > fx0 and hy1 > hy0) else bg_med
                    jaw_m = float(motion_map[jy0:jy1, fx0:fx1].mean()) if (fx1 > fx0 and jy1 > jy0) else bg_med
                    jaw_ratio = jaw_m / max(1.2, head_m)
                    raw_jaw_diff = max(0.0, jaw_m - max(bg_med * 1.08, head_m * 0.88))
                    walk_penalty = max(0.0, head_m - max(6.5, bg_med * 2.8)) * 0.14
                    jaw_speak = min(4.5, raw_jaw_diff * (1.25 if jaw_ratio >= 1.12 else 0.55))
                    tx0, tx1 = max(0, int(bx - bw * 0.65)), min(sw, int(bx + bw * 1.65))
                    ty0, ty1 = max(0, int(by + bh * 1.0)), min(sh, int(by + bh * 2.5))
                    torso_m = max(0.0, float(motion_map[ty0:ty1, tx0:tx1].mean()) - max(bg_med * 1.15, head_m * 0.65)) if (tx1 > tx0 and ty1 > ty0) else 0.0
                    speech_mot = max(0.0, jaw_speak * 2.0 + min(3.2, torso_m * 0.9) - walk_penalty)

                size_bonus = min(0.45, (fh / max(1.0, self.height)) * 2.2)
                score = speech_mot + qual * 1.65 + size_bonus
                faces.append((cx, cy, fw, fh, score))

        if not faces and self._upperbody_clf is not None:
            try:
                ub_dets = self._upperbody_clf.detectMultiScale(
                    gray1,
                    scaleFactor=1.12,
                    minNeighbors=4,
                    minSize=(max(48, int(sh * 0.10)), max(48, int(sh * 0.10))),
                )
            except Exception:
                ub_dets = ()
            if ub_dets is not None and len(ub_dets) > 0:
                for (ux, uy, uw, uh) in ub_dets:
                    cx = ((ux + uw * 0.5) / float(sw)) * self.width
                    cy = ((uy + uh * 0.28) / float(sh)) * self.height
                    fw = (uw * 0.35 / float(sw)) * self.width
                    fh = (uh * 0.30 / float(sh)) * self.height
                    if cy > self.height * 0.46 and (uh / float(sh)) > 0.26:
                        continue
                    ub_mot = 0.0
                    if motion_map is not None:
                        ub_mot = min(2.5, max(0.0, float(motion_map[max(0, uy):min(sh, uy + uh), max(0, ux):min(sw, ux + uw)].mean()) - bg_med * 1.1))
                    if ub_mot > 0.25 or len(ub_dets) == 1:
                        faces.append((cx, cy, fw, fh, 0.75 + ub_mot))

        # Full-frame skin+motion fallback ONLY if no locked presenter elevation OR restricted to presenter band
        if not faces:
            pw_fb = min(224, sw)
            ph_fb = max(2, int(round(sh * (pw_fb / float(max(1, sw))))) & ~1)
            fb1 = cv2.resize(small1, (pw_fb, ph_fb)) if pw_fb != sw else small1
            rgb1 = cv2.cvtColor(fb1, cv2.COLOR_BGR2RGB)
            if f2 is not None:
                fb2 = cv2.resize(f2, (pw_fb, ph_fb))
                rgb2 = cv2.cvtColor(fb2, cv2.COLOR_BGR2RGB)
                stack = np.stack([rgb1, rgb2], axis=0)
            else:
                stack = rgb1[None, ...]
            cand_fb = self._detect_fullframe_numpy(stack, pw_fb, ph_fb)
            if self.primary_anchor is not None:
                cand_fb = [f for f in cand_fb if abs(f[1] - self.primary_anchor[1]) <= self.height * 0.16]
            faces = [(f[0], f[1], f[2], f[3], min(0.85, max(0.10, f[4] * 0.12))) for f in cand_fb]

        self.cache[bucket] = faces
        return faces

    def _detect_faces_at_with_motion(self, t1: float, t2: Optional[float]) -> List[Tuple[float, float, float, float, float]]:
        if self.use_ffmpeg_motion:
            return self._detect_speaker_ffmpeg(t1, t2)
        if self.use_cv2 and not self.use_vision:
            return self._detect_faces_cv2_at(t1, t2)
        bucket = ("vis", int(round(t1 * 2.0)))
        if bucket in self.cache:
            return self.cache[bucket]
        if not self.available or self.cap is None:
            return []

        import numpy as np  # type: ignore

        self.cap.set(self._cv2.CAP_PROP_POS_MSEC, max(0.0, t1 * 1000.0))
        ok1, f1 = self.cap.read()
        if not ok1 or f1 is None:
            return []

        f2 = None
        if t2 is not None and t2 > t1:
            self.cap.set(self._cv2.CAP_PROP_POS_MSEC, max(0.0, t2 * 1000.0))
            ok2, frame2 = self.cap.read()
            if ok2 and frame2 is not None and frame2.shape == f1.shape:
                f2 = frame2

        scale_w = 960.0
        scale = min(1.0, scale_w / float(f1.shape[1]))
        small1 = self._cv2.resize(f1, (int(f1.shape[1] * scale), int(f1.shape[0] * scale))) if scale < 1.0 else f1
        tmp_jpg = self.tmp_dir / f"face_probe_{bucket[1]}.jpg"
        self._cv2.imwrite(str(tmp_jpg), small1)

        try:
            handler = VNImageRequestHandler.alloc().initWithURL_options_(  # type: ignore[name-defined]
                self._NSURL.fileURLWithPath_(str(tmp_jpg)), None
            )
            req = VNDetectFaceRectanglesRequest.alloc().init()  # type: ignore[name-defined]
            handler.performRequests_error_([req], None)
            results = req.results() or []
        except Exception:
            results = []
        finally:
            try:
                tmp_jpg.unlink(missing_ok=True)
            except Exception:
                pass

        motion_map = None
        if f2 is not None:
            small2 = self._cv2.resize(f2, (small1.shape[1], small1.shape[0])) if scale < 1.0 else f2
            motion_map = np.abs(small2.astype(np.float32) - small1.astype(np.float32)).mean(axis=2)

        faces: List[Tuple[float, float, float, float, float]] = []
        sh, sw = small1.shape[:2]
        for obs in results:
            bb = obs.boundingBox()
            cx = (float(bb.origin.x) + float(bb.size.width) / 2.0) * self.width
            cy = (1.0 - (float(bb.origin.y) + float(bb.size.height) / 2.0)) * self.height
            fw = float(bb.size.width) * self.width
            fh = float(bb.size.height) * self.height
            motion_score = fw * fh * 0.0001
            if motion_map is not None:
                x_a = max(0, int((float(bb.origin.x) - 0.04) * sw))
                x_b = min(sw, int((float(bb.origin.x) + float(bb.size.width) + 0.04) * sw))
                y_top = 1.0 - (float(bb.origin.y) + float(bb.size.height))
                y_bot = 1.0 - max(0.0, float(bb.origin.y) - 0.12)
                y_a = max(0, int(y_top * sh))
                y_b = min(sh, int(y_bot * sh))
                if x_b > x_a and y_b > y_a:
                    motion_score = float(motion_map[y_a:y_b, x_a:x_b].mean()) + (fw / self.width) * 1.5
            faces.append((cx, cy, fw, fh, motion_score))

        if not faces:
            rgb1 = self._cv2.cvtColor(small1, self._cv2.COLOR_BGR2RGB)
            stack = rgb1[None, ...]
            faces = self._detect_fullframe_numpy(stack, sw, sh)

        self.cache[bucket] = faces
        return faces

    def pick_subject_center(
        self, abs_start: float, abs_end: float, focus_mode: str = "auto"
    ) -> Optional[Tuple[float, float]]:
        if focus_mode == "center":
            return (self.width / 2.0, self.height / 2.0)

        if self.use_ffmpeg_motion:
            faces = self._detect_faces_at_with_motion(abs_start, abs_end)
        else:
            mid = (abs_start + abs_end) / 2.0
            t1 = max(abs_start, mid - 0.16)
            t2 = min(abs_end, mid + 0.16)
            faces = self._detect_faces_at_with_motion(t1, t2 if t2 - t1 >= 0.08 else None)
            if not faces:
                faces = self._detect_faces_at_with_motion(abs_start + min(0.5, (abs_end - abs_start) * 0.25), None)
        if not faces:
            return (self.last_cx, self.last_cy) if self.last_cx != self.width / 2.0 else None

        if focus_mode == "left":
            chosen = min(faces, key=lambda f: f[0])
        elif focus_mode == "right":
            chosen = max(faces, key=lambda f: f[0])
        else:
            # Prefer active moving/speaking face when multiple faces are present
            chosen = max(faces, key=lambda f: (f[4], f[2] * f[3]))

        self.last_cx, self.last_cy = chosen[0], chosen[1]
        return (chosen[0], chosen[1])

    def prepare_reel_anchor(
        self, win_start: float, win_end: float, focus_mode: str = "auto"
    ) -> None:
        """
        Probes across the reel window to establish the reel's primary speaking person cluster
        (or genuine dual-speaker clusters for conversations) so transient classroom walk-bys or
        silent seated audience faces never hijack framing away from the person speaking.
        """
        self.reel_speaker_mode = "auto"
        self.primary_anchor = None
        self.primary_face_h = 0.0
        self.speaker_anchors = []
        self.last_cx = self.width / 2.0
        self.last_cy = self.height * 0.38
        if focus_mode != "auto" or not self.available:
            return

        span = max(0.5, win_end - win_start)
        n_samples = max(6, min(16, int(round(span / 2.2))))
        clusters: List[Dict[str, Any]] = []
        # Wide horizontal tolerance at matching speaker vertical elevation so walking presenters stay unified in 1 cluster
        x_tol = self.width * 0.26
        y_tol = self.height * 0.12

        for i in range(n_samples):
            t_p = win_start + (span * (i + 0.35)) / float(n_samples + 0.2)
            t_p = min(max(win_start, t_p), max(win_start, win_end - 0.3))
            faces = self._detect_faces_at_with_motion(t_p, min(win_end, t_p + 0.24))
            seen_clusters_this_t: set = set()
            for cx, cy, fw, fh, sc in sorted(faces, key=lambda f: -f[4]):
                best_ci: Optional[int] = None
                best_dist = 1e9
                for ci, cl in enumerate(clusters):
                    if ci in seen_clusters_this_t:
                        continue
                    dx = abs(cx - cl["cx"])
                    dy = abs(cy - cl["cy"])
                    if dx <= x_tol and dy <= y_tol and dx + dy * 1.4 < best_dist:
                        best_ci = ci
                        best_dist = dx + dy * 1.4
                if best_ci is not None:
                    cl = clusters[best_ci]
                    cl["hits"] += 1
                    cl["score_sum"] += sc
                    cl["xs"].append(cx)
                    cl["ys"].append(cy)
                    cl["fhs"].append(fh)
                    cl["cx"] = sorted(cl["xs"])[len(cl["xs"]) // 2]
                    cl["cy"] = sorted(cl["ys"])[len(cl["ys"]) // 2]
                    seen_clusters_this_t.add(best_ci)
                else:
                    clusters.append({
                        "cx": cx,
                        "cy": cy,
                        "hits": 1,
                        "score_sum": sc,
                        "xs": [cx],
                        "ys": [cy],
                        "fhs": [fh],
                    })
                    seen_clusters_this_t.add(len(clusters) - 1)

        if not clusters:
            return

        real_face_clusters = [
            cl for cl in clusters
            if (sorted(cl.get("fhs") or [0.0])[len(cl.get("fhs") or [0.0]) // 2] / float(max(1, self.height))) < 0.24
            and cl["cy"] <= self.height * 0.68
        ]
        standing_cands = [cl["cy"] for cl in real_face_clusters if cl["hits"] >= 2 and cl["cy"] <= self.height * 0.42]
        upright_min_cy = min(standing_cands) if standing_cands else None
        for cl in clusters:
            med_fh_n = sorted(cl.get("fhs") or [0.0])[len(cl.get("fhs") or [0.0]) // 2] / float(max(1, self.height))
            base_sc = cl["hits"] * 2.4 + cl["score_sum"] * 1.15
            # Real CNN face clusters cleanly outrank coarse full-frame dress/motion blobs
            if real_face_clusters and (med_fh_n >= 0.24 or cl["cy"] > self.height * 0.68):
                base_sc *= 0.15
            # Standing presenter holds higher head band; lower seated students & foreground walkers get suppressed cleanly
            if upright_min_cy is not None and cl["cy"] >= upright_min_cy + self.height * 0.12:
                base_sc *= 0.25
            cl["total_score"] = base_sc
        clusters.sort(key=lambda c: -c["total_score"])

        c0 = clusters[0]
        self.primary_anchor = (float(c0["cx"]), float(c0["cy"]))
        fhs_sorted = sorted(c0.get("fhs") or [0.0])
        self.primary_face_h = float(fhs_sorted[len(fhs_sorted) // 2]) / float(max(1, self.height))
        self.last_cx, self.last_cy = self.primary_anchor

        # Check whether a genuine second distinct speaker at comparable horizon regularly holds the floor (podcast/interview)
        second_speaker: Optional[Dict[str, Any]] = None
        for cl in clusters[1:]:
            if (
                abs(cl["cx"] - c0["cx"]) >= self.width * 0.22
                and abs(cl["cy"] - c0["cy"]) <= self.height * 0.12
                and cl["hits"] >= max(4, int(round(c0["hits"] * 0.60)))
                and cl["total_score"] >= c0["total_score"] * 0.65
            ):
                second_speaker = cl
                break

        if second_speaker is not None:
            self.reel_speaker_mode = "dialogue"
            self.speaker_anchors = [
                (float(c0["cx"]), float(c0["cy"])),
                (float(second_speaker["cx"]), float(second_speaker["cy"])),
            ]
        elif c0["hits"] >= 2:
            self.reel_speaker_mode = "locked_primary"
            self.speaker_anchors = [self.primary_anchor]

    def track_segment_trajectory(
        self, abs_start: float, abs_end: float, focus_mode: str = "auto"
    ) -> List[Tuple[float, float, float]]:
        """
        Tracks ONLY the active speaking person across [abs_start .. abs_end], anchoring tightly
        onto the reel's speaker elevation/cluster so walk-by passersby and seated listeners never hijack framing.
        """
        seg_dur = max(0.2, abs_end - abs_start)
        if focus_mode == "center" or not self.available:
            return [(0.0, self.width / 2.0, self.height * 0.40)]

        step_s = 0.55 if self.reel_speaker_mode == "locked_primary" else 0.55
        n_pts = max(2, min(18, int(round(seg_dur / step_s)) + 1))
        anchor_cx, anchor_cy = self.primary_anchor if self.primary_anchor else (self.last_cx, self.last_cy)
        run_cx, run_cy = (
            self.last_cx if self.last_cx != self.width / 2.0 else anchor_cx,
            self.last_cy if self.last_cy != self.height / 2.0 else anchor_cy,
        )

        raw_pts: List[Tuple[float, float, float]] = []
        pending_switch_anchor: Optional[int] = None
        pending_switch_count = 0

        for i in range(n_pts):
            rel_t = (seg_dur * i) / float(max(1, n_pts - 1))
            t_probe = min(abs_end - 0.05, abs_start + rel_t)
            t_next = min(abs_end, t_probe + 0.24)
            faces = self._detect_faces_at_with_motion(
                t_probe, t_next if (t_next > t_probe + 0.08) else None
            )
            chosen: Optional[Tuple[float, float, float, float, float]] = None
            if faces:
                if focus_mode == "left":
                    chosen = min(faces, key=lambda f: f[0])
                elif focus_mode == "right":
                    chosen = max(faces, key=lambda f: f[0])
                elif self.reel_speaker_mode == "locked_primary" and self.primary_anchor is not None:
                    # Strictly track detections in the speaking presenter's vertical elevation band while following horizontal walking smoothly
                    in_speaker_corridor = [
                        f for f in faces
                        if abs(f[1] - anchor_cy) <= self.height * 0.16
                        and abs(f[0] - run_cx) <= self.width * 0.42
                    ]
                    if in_speaker_corridor:
                        chosen = max(
                            in_speaker_corridor,
                            key=lambda f: f[4] - (abs(f[0] - run_cx) / max(1.0, self.width)) * 2.0,
                        )
                    else:
                        # Camera switched to a questioner/different angle where anchor isn't visible — track the clearest visible speaker
                        chosen = max(faces, key=lambda f: f[4])
                elif self.reel_speaker_mode == "dialogue" and len(self.speaker_anchors) >= 2:
                    # Hysteresis across 2 speakers: require 2 consecutive probes (~1.1s) decisively beating current speaker
                    cur_matches = [f for f in faces if abs(f[0] - run_cx) <= self.width * 0.18 and abs(f[1] - run_cy) <= self.height * 0.14]
                    cur_best = max(cur_matches, key=lambda f: f[4]) if cur_matches else None
                    other_best = max(
                        faces,
                        key=lambda f: f[4] if any(abs(f[0] - ax) <= self.width * 0.18 and abs(f[1] - ay) <= self.height * 0.14 for ax, ay in self.speaker_anchors) else f[4] - 3.5,
                    )
                    if cur_best is None or (abs(other_best[0] - run_cx) > self.width * 0.20 and other_best[4] >= cur_best[4] * 1.32):
                        target_idx = min(
                            range(len(self.speaker_anchors)),
                            key=lambda ai: abs(self.speaker_anchors[ai][0] - other_best[0]),
                        )
                        if pending_switch_anchor == target_idx:
                            pending_switch_count += 1
                        else:
                            pending_switch_anchor = target_idx
                            pending_switch_count = 1
                        if pending_switch_count >= 2 or cur_best is None:
                            chosen = other_best
                            pending_switch_count = 0
                        else:
                            chosen = cur_best
                    else:
                        pending_switch_anchor = None
                        pending_switch_count = 0
                        chosen = cur_best if cur_best is not None else other_best
                else:
                    def _rank(f: Tuple[float, float, float, float, float]) -> float:
                        dist_norm = abs(f[0] - run_cx) / max(1.0, self.width)
                        cont_bonus = max(0.0, 0.30 - dist_norm) * 1.4
                        return f[4] + cont_bonus
                    chosen = max(faces, key=_rank)

            if chosen is not None:
                run_cx, run_cy = chosen[0], chosen[1]
                self.last_cx, self.last_cy = run_cx, run_cy
                raw_pts.append((rel_t, run_cx, run_cy))
            elif raw_pts:
                raw_pts.append((rel_t, raw_pts[-1][1], raw_pts[-1][2]))
            else:
                raw_pts.append((rel_t, run_cx, run_cy))

        if not raw_pts:
            return [(0.0, self.width / 2.0, self.height * 0.38)]
        if len(raw_pts) == 1:
            return raw_pts

        # 3-tap median + damped smoothing — steady tracking through walking & brief head-turns
        med_pts: List[Tuple[float, float, float]] = []
        for i in range(len(raw_pts)):
            lo = max(0, i - 1)
            hi = min(len(raw_pts), i + 2)
            xs = sorted(p[1] for p in raw_pts[lo:hi])
            ys = sorted(p[2] for p in raw_pts[lo:hi])
            med_pts.append((raw_pts[i][0], xs[len(xs) // 2], ys[len(ys) // 2]))

        sm_pts: List[Tuple[float, float, float]] = [med_pts[0]]
        for i in range(1, len(med_pts)):
            rt, mx, my = med_pts[i]
            _, px, py = sm_pts[-1]
            dx = mx - px
            if self.reel_speaker_mode == "dialogue" and abs(dx) > self.width * 0.35:
                nx, ny = mx, my
            else:
                # Track steady walking pace cleanly without snap jumps
                max_step_x = self.width * 0.20 * max(0.3, rt - sm_pts[-1][0])
                clamped_dx = max(-max_step_x, min(max_step_x, dx))
                nx = px + clamped_dx * 0.68
                ny = py + (my - py) * 0.38
            sm_pts.append((rt, nx, ny))
        return sm_pts

    def detect_two_speakers(self, abs_start: float, abs_end: float) -> Optional[Tuple[Tuple[float, float], Tuple[float, float]]]:
        for t in (abs_start + (abs_end - abs_start) * 0.2, (abs_start + abs_end) * 0.5, abs_start + (abs_end - abs_start) * 0.8):
            faces = self._detect_faces_at_with_motion(t, None)
            if len(faces) >= 2:
                by_x = sorted(faces, key=lambda f: f[0])
                left_f, right_f = by_x[0], by_x[-1]
                if abs(right_f[0] - left_f[0]) > self.width * 0.2:
                    return ((left_f[0], left_f[1]), (right_f[0], right_f[1]))
        return None


def emit_progress(percent: int, stage: str) -> None:
    print(f"PROGRESS {max(0, min(100, int(percent)))} {stage}", flush=True)


def run_cmd(cmd: List[str], check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=check)


def probe_media(ffmpeg_bin: str, video_path: str) -> Dict[str, Any]:
    res = subprocess.run(
        [ffmpeg_bin, "-hide_banner", "-i", video_path],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    stderr = res.stderr
    dur_m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", stderr)
    duration = 0.0
    if dur_m:
        duration = int(dur_m.group(1)) * 3600 + int(dur_m.group(2)) * 60 + float(dur_m.group(3))

    vid_m = re.search(r"Stream\s+#\d+:\d+[^\n]*Video:\s*([^\n]+)", stderr)
    width, height, fps = 1920, 1080, 30.0
    if vid_m:
        vline = vid_m.group(1)
        dim_m = re.search(r"\b(\d{2,5})x(\d{2,5})\b", vline)
        if dim_m:
            width, height = int(dim_m.group(1)), int(dim_m.group(2))
        fps_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:fps|tbr)\b", vline)
        if fps_m:
            fps = float(fps_m.group(1))

    rot_m = re.search(r"rotation of\s+(-?\d+(?:\.\d+)?)\s+degrees", stderr, re.IGNORECASE)
    if rot_m and abs(round(float(rot_m.group(1)))) % 360 in (90, 270):
        width, height = height, width

    has_audio = bool(re.search(r"Stream\s+#\d+:\d+[^\n]*Audio:", stderr))
    return {
        "duration": max(0.1, duration),
        "width": width,
        "height": height,
        "fps": fps,
        "has_audio": has_audio,
    }


def detect_silences(ffmpeg_bin: str, video_path: str, duration: float) -> List[Tuple[float, float]]:
    res = subprocess.run(
        [
            ffmpeg_bin, "-hide_banner", "-i", video_path,
            "-af", "silencedetect=noise=-32dB:d=0.45",
            "-f", "null", "-",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    silences: List[Tuple[float, float]] = []
    cur_start: Optional[float] = None
    for line in res.stderr.splitlines():
        sm = re.search(r"silence_start:\s*([0-9.]+)", line)
        if sm:
            cur_start = float(sm.group(1))
        em = re.search(r"silence_end:\s*([0-9.]+)", line)
        if em and cur_start is not None:
            silences.append((cur_start, float(em.group(1))))
            cur_start = None
    if cur_start is not None:
        silences.append((cur_start, duration))
    return silences


_SPELL_TOOLS_CACHE: Optional[Tuple[Any, Any]] = None


def _ensure_pylibs_path() -> Optional[Path]:
    """Adds available local Python AI library directory (.venv / pylibs / D:\\llbs-pylibs) to sys.path."""
    app_root = Path(__file__).resolve().parent.parent
    cands = [
        app_root / ".venv" / "Lib" / "site-packages",
        *sorted((app_root / ".venv" / "lib").glob("python*/site-packages")),
        app_root / "pylibs",
        Path(r"D:\llbs-pylibs"),
    ]
    found = None
    for c in cands:
        if c.exists():
            if str(c) not in sys.path:
                sys.path.insert(0, str(c))
            if found is None:
                found = c
    return found


def _resolve_hf_cache_dir() -> Path:
    """Returns cross-platform writable cache directory for Whisper/YuNet models."""
    env_hf = os.environ.get("HF_HOME", "").strip()
    if env_hf:
        p = Path(env_hf)
        if p.exists() or p.parent.exists():
            return p
    d_cache = Path(r"D:\hf-cache")
    if d_cache.exists() or Path("D:\\").exists():
        d_cache.mkdir(parents=True, exist_ok=True)
        return d_cache
    home_cache = Path.home() / ".llbs-cuts" / "hf-cache"
    home_cache.mkdir(parents=True, exist_ok=True)
    return home_cache


def _resolve_reference_video(style_id: str, reel_dir: Path, overrides: Dict[str, Any]) -> Optional[Path]:
    """Locates the style's reference MP4 video cleanly from overrides, bundled reel-engine/references, or D:\\LLBS\\referance."""
    ov_ref = str(overrides.get("referenceVideoPath", "") or "").strip()
    if ov_ref and Path(ov_ref).exists():
        return Path(ov_ref)
    ref_dirs = [
        reel_dir / "references",
        Path(__file__).resolve().parent.parent / "reel-engine" / "references",
        Path(r"D:\LLBS\referance"),
    ]
    keyword_map = {
        "ref-backseat-qa": ("backseat",),
        "ref-cardone-glow": ("real asset", "cardone"),
        "ref-white-banner-2027": ("2027", "entrepreneur-creator"),
        "ref-3-kinetic": ("reference_3",),
        "ref-5-viral": ("ref5",),
    }
    hints = keyword_map.get(style_id, ())
    for rd in ref_dirs:
        if not rd.exists():
            continue
        mp4s = sorted(rd.glob("*.mp4"))
        if hints:
            for m in mp4s:
                low = m.name.lower()
                if any(h in low for h in hints):
                    return m
    return None


def _get_spell_tools() -> Tuple[Any, Any]:
    """Lazily loads SymSpell + PySpellChecker English dictionaries."""
    global _SPELL_TOOLS_CACHE
    if _SPELL_TOOLS_CACHE is not None:
        return _SPELL_TOOLS_CACHE
    sp_obj, sym_obj = None, None
    try:
        _ensure_pylibs_path()
        from spellchecker import SpellChecker  # type: ignore
        sp_obj = SpellChecker()
        try:
            import symspellpy  # type: ignore
            from symspellpy import SymSpell  # type: ignore
            sym = SymSpell(max_dictionary_edit_distance=2, prefix_length=7)
            dict_p = Path(symspellpy.__file__).resolve().parent / "frequency_dictionary_en_82_765.txt"
            if dict_p.exists():
                sym.load_dictionary(str(dict_p), term_index=0, count_index=1)
                sym_obj = sym
        except Exception:
            sym_obj = None
    except Exception:
        sp_obj, sym_obj = None, None
    _SPELL_TOOLS_CACHE = (sp_obj, sym_obj)
    return _SPELL_TOOLS_CACHE


_TANGLISH_PROTECT_SUFFIX_RE = re.compile(r"(?:aa|aana|la|oda|kku|dhukku|nu|dhaan|illa|irukku|panna|panni|pannu|panra|poraan|poren|poreenga|ponga|vaanga|vandhu|solla|kekkura|mudiyadhu|maadhiri|annaikku|mudich|kelvi|unmai|enna|appo|ippo|vae|ve|ppaa|paa|nga|um|ttum|dhu|thu|chu|vaan|irukken|irundha|pochu)$")


def _detect_lang_subprocess(wav_path: str, hf_cache: Path) -> Tuple[str, float]:
    """Probes dominant spoken language via faster-whisper tiny.detect_language in ~2s inside an isolated process."""
    tiny_local = (hf_cache / "models--Systran--faster-whisper-tiny").exists()
    py_lib = _ensure_pylibs_path()
    py_lib_str = str(py_lib) if py_lib else ""
    code = (
        "import json, sys\n"
        "from pathlib import Path\n"
        "pl = sys.argv[3]\n"
        "if pl and pl not in sys.path: sys.path.insert(0, pl)\n"
        "from faster_whisper import WhisperModel, decode_audio\n"
        "hf = Path(sys.argv[4])\n"
        "m = WhisperModel('tiny', device='cpu', compute_type='int8', cpu_threads=4, "
        "download_root=str(hf) if hf.exists() else None, local_files_only=bool(sys.argv[2] == '1'))\n"
        "aud = decode_audio(sys.argv[1], sampling_rate=16000)\n"
        "lang, prob, _ = m.detect_language(aud)\n"
        "print(json.dumps({'language': str(lang or 'en'), 'probability': float(prob or 0.0)}))\n"
    )
    try:
        proc = subprocess.run(
            [sys.executable, "-c", code, wav_path, "1" if tiny_local else "0", py_lib_str, str(hf_cache)],
            capture_output=True,
            text=True,
            timeout=25,
            check=False,
        )
        for line in reversed((proc.stdout or "").splitlines()):
            line = line.strip()
            if line.startswith("{") and line.endswith("}"):
                data = json.loads(line)
                return str(data.get("language", "en")), float(data.get("probability", 0.0) or 0.0)
    except Exception:
        pass
    return "en", 0.0


def _ct2_batch_subprocess(ct2_snap: str, chunk_paths: List[str]) -> List[str]:
    """Runs offline ukta-app/whisper-tamil-ct2 over chunk wav files inside one isolated subprocess (no CTranslate2 lock)."""
    if not chunk_paths:
        return []
    py_lib = _ensure_pylibs_path()
    py_lib_str = str(py_lib) if py_lib else ""
    code = (
        "import json, sys\n"
        "pl = sys.argv[3]\n"
        "if pl and pl not in sys.path: sys.path.insert(0, pl)\n"
        "from faster_whisper import WhisperModel\n"
        "snap = sys.argv[1]\n"
        "paths = json.loads(sys.argv[2])\n"
        "m = WhisperModel(snap, device='cpu', compute_type='int8', cpu_threads=4)\n"
        "out = []\n"
        "for p in paths:\n"
        "    try:\n"
        "        segs, _ = m.transcribe(p, task='transcribe', language='ta', word_timestamps=False, "
        "beam_size=1, vad_filter=False, condition_on_previous_text=False, no_repeat_ngram_size=3)\n"
        "        out.append(' '.join(str(getattr(cs, 'text', '') or '').strip() for cs in segs).strip())\n"
        "    except Exception:\n"
        "        out.append('')\n"
        "print(json.dumps(out, ensure_ascii=False))\n"
    )
    try:
        proc = subprocess.run(
            [sys.executable, "-c", code, ct2_snap, json.dumps(chunk_paths), py_lib_str],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=90,
            check=False,
        )
        for line in reversed((proc.stdout or "").splitlines()):
            line = line.strip()
            if line.startswith("[") and line.endswith("]"):
                res = json.loads(line)
                if isinstance(res, list):
                    return [str(x or "") for x in res]
    except Exception:
        pass
    return [""] * len(chunk_paths)


def _autocorrect_english_token(tok: str, strict_english: bool = False) -> str:
    """Auto-corrects misspelled English words via SymSpell / PySpellChecker while protecting Tanglish & acronyms."""
    raw = str(tok or "").strip()
    if not raw or re.search(r"[\u0B80-\u0BFF0-9$@%]", raw):
        return raw
    m = re.match(r"^([^A-Za-z]*)([A-Za-z]+)([^A-Za-z]*)$", raw)
    if not m:
        return raw
    pre, core, post = m.groups()
    if len(core) < 4 or core.isupper():
        return raw
    low = core.lower()
    if not strict_english and _TANGLISH_PROTECT_SUFFIX_RE.search(low):
        return raw
    sp_obj, sym_obj = _get_spell_tools()
    if sp_obj is None and sym_obj is None:
        return raw
    if sp_obj is not None and low in sp_obj:
        return raw
    # Never alter known Tanglish roots unless SymSpell has high-confidence edit-1 correction on English speech
    max_dist = 2 if strict_english else 1
    fixed = None
    if sym_obj is not None:
        try:
            from symspellpy import Verbosity  # type: ignore
            cands = sym_obj.lookup(low, Verbosity.TOP, max_edit_distance=max_dist)
            if cands and cands[0].term and cands[0].distance <= max_dist and cands[0].count >= (2000 if strict_english else 80000):
                fixed = str(cands[0].term)
        except Exception:
            fixed = None
    if not fixed and strict_english and sp_obj is not None:
        cand = sp_obj.correction(low)
        if cand and cand != low and cand in sp_obj:
            fixed = str(cand)
    if not fixed or fixed == low:
        return raw
    if core.istitle():
        fixed = fixed.capitalize()
    elif core.isupper():
        fixed = fixed.upper()
    return f"{pre}{fixed}{post}"


_COMMON_SPOKEN_ENGLISH_LOANWORDS = (
    "corporate", "college", "training", "trainer", "client", "office", "culture",
    "staff", "weekly", "dress", "code", "shorts", "pant", "vest", "free", "useless",
    "execute", "execution", "generate", "lead", "estate", "real", "basic", "idea",
    "business", "market", "program", "student", "students", "concept", "success",
    "profit", "budget", "project", "system", "online", "support", "control",
    "normal", "special", "company", "founder", "startup", "worker", "manager",
    "partner", "salary", "placement", "problem", "solution", "focus", "target",
    "skills", "network", "marketing", "friend", "friends", "happy", "daily",
    "video", "videos", "photo", "shorts", "reels", "phone", "laptop", "question",
)


def _phonetic_skel(s: str) -> str:
    low = re.sub(r"[^a-z]", "", s.lower())
    low = low.replace("hp", "f").replace("ph", "f")
    low = re.sub(r"([a-z])\1+", r"\1", low)
    low = low.replace("c", "k").replace("q", "k").replace("w", "v").replace("z", "s")
    low = re.sub(r"[aeiouyh]", "", low).replace("t", "d").replace("p", "b")
    return low


def _recover_tamil_loanword_with_en(tok: str, en_ref_words: List[str]) -> str:
    """Recovers phonetic Tamil-transliterated English words (e.g. 'kaarpparet' -> 'corporate') cleanly."""
    if not tok:
        return tok
    low = re.sub(r"[^a-z]", "", tok.lower())
    if len(low) < 4 or _TANGLISH_PROTECT_SUFFIX_RE.search(low):
        return tok
    sp_obj, _ = _get_spell_tools()
    if sp_obj is not None and low in sp_obj:
        return tok
    try:
        from rapidfuzz import fuzz  # type: ignore
        norm_tok = low.replace("hp", "f").replace("ph", "f").replace("k", "c")
        skel_ta = _phonetic_skel(low)
        cands: List[str] = list(en_ref_words or [])
        cands.extend(_COMMON_SPOKEN_ENGLISH_LOANWORDS)
        best_word = ""
        best_score = 0.0
        for ew in cands:
            elow = re.sub(r"[^a-z]", "", ew.lower())
            if len(elow) < 4:
                continue
            if ew in (en_ref_words or ()) and sp_obj is not None and elow not in sp_obj:
                continue
            skel_en = _phonetic_skel(elow)
            if len(skel_en) < 3:
                continue
            sc_sk = fuzz.ratio(skel_ta, skel_en)
            sc_ch = max(fuzz.ratio(low, elow), fuzz.ratio(norm_tok, elow))
            comb = sc_sk * 0.58 + sc_ch * 0.42
            if sc_sk >= 76 and sc_ch >= 54 and comb > best_score:
                best_score = comb
                best_word = ew
        if best_word:
            return best_word
    except Exception:
        pass
    return tok


def _clean_whisper_token(tok: str) -> str:
    # Remove stray non-ASCII/non-Tamil Whisper hallucinations (e.g. CJK/Hebrew chars from code-switched audio)
    cleaned = re.sub(r"[^\x20-\x7E\u0B80-\u0BFF]+", "", tok)
    # Collapse Whisper repetition loops like HAPEHAPEHAPE -> HAPE
    cleaned = re.sub(r"([A-Za-z\u0B80-\u0BFF]{3,}?)\1{2,}", r"\1", cleaned)
    # Strip invalid leading Tamil combining vowel signs / pulli
    cleaned = re.sub(r"^[\u0BBE-\u0BCD]+", "", cleaned)
    # Drop glued digit/Latin noise attached inside a Tamil word (e.g. "3ால்", "கFANCIER")
    if re.search(r"[\u0B80-\u0BFF]", cleaned) and re.search(r"[A-Za-z0-9`]", cleaned):
        cleaned = re.sub(r"[A-Za-z0-9`]+", "", cleaned)
        cleaned = re.sub(r"^[\u0BBE-\u0BCD]+", "", cleaned)
    return cleaned.strip()


def _refine_words_with_wav_rms(wav_path: str, segs: List[Dict[str, Any]]) -> None:
    """Clamps zero-length and overly stretched Whisper word timestamps to actual vocal RMS energy in wav_path."""
    try:
        import wave
        import numpy as np  # type: ignore

        with wave.open(wav_path, "rb") as wf:
            sr = wf.getframerate() or 16000
            n_ch = wf.getnchannels() or 1
            raw = wf.readframes(wf.getnframes())
        pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32)
        if n_ch > 1:
            pcm = pcm.reshape(-1, n_ch).mean(axis=1)
        hop = max(1, int(sr * 0.02))  # 20ms frames
        n_bins = len(pcm) // hop
        if n_bins <= 0:
            return
        rms = np.sqrt(np.mean(pcm[: n_bins * hop].reshape(n_bins, hop) ** 2, axis=1) + 1e-6)
        med = float(np.percentile(rms, 25))
        thresh = max(med * 2.2, float(np.percentile(rms, 60)) * 0.26, 180.0)
        total_audio_dur = (n_bins * hop) / float(sr)

        for s in segs:
            words = s.get("words") or []
            if not words:
                continue
            s_st = max(0.0, float(s.get("start", 0.0)))
            s_en = min(total_audio_dur, max(s_st + 0.15, float(s.get("end", s_st + 0.5))))
            b0 = max(0, int(s_st / 0.02))
            b1 = min(n_bins - 1, int(s_en / 0.02))
            active_bins = [bi for bi in range(b0, b1 + 1) if rms[bi] >= thresh]
            if active_bins:
                act_s = max(s_st, active_bins[0] * 0.02 - 0.03)
                act_e = min(s_en, (active_bins[-1] + 1) * 0.02 + 0.05)
                if act_e - act_s >= 0.15:
                    s["start"], s["end"] = round(act_s, 3), round(act_e, 3)

            # Resolve only zero-width tokens (< 0.04s) strictly inside remaining gap without pulling previous words early
            i = 0
            while i < len(words):
                ws = float(words[i].get("start", s["start"]))
                we = float(words[i].get("end", ws))
                if we - ws < 0.04:
                    j = i
                    while j + 1 < len(words) and float(words[j + 1].get("end", 0)) - float(words[j + 1].get("start", 0)) < 0.04:
                        j += 1
                    prev_end = float(words[i - 1]["end"]) if i > 0 else float(s["start"])
                    run_start = max(ws, prev_end)
                    nxt_bound = float(words[j + 1].get("start", s["end"])) if j + 1 < len(words) else float(s["end"])
                    run_end = max(run_start + 0.08 * (j - i + 1), min(float(s["end"]), nxt_bound))
                    weights = [max(2, len(re.sub(r"[^A-Za-z0-9\u0B80-\u0BFF]", "", str(words[k].get("word", ""))))) for k in range(i, j + 1)]
                    tot_w = max(1, sum(weights))
                    cur = run_start
                    for k_idx, k in enumerate(range(i, j + 1)):
                        wdur = (run_end - run_start) * (weights[k_idx] / float(tot_w))
                        words[k]["start"] = round(cur, 3)
                        words[k]["end"] = round(cur + wdur, 3)
                        cur += wdur
                    i = j + 1
                    continue
                if we - ws > 0.85:
                    wb0 = max(0, int(ws / 0.02))
                    wb1 = min(n_bins - 1, int(we / 0.02))
                    w_act = [bi for bi in range(wb0, wb1 + 1) if rms[bi] >= thresh]
                    if w_act:
                        words[i]["start"] = round(max(ws, w_act[0] * 0.02 - 0.02), 3)
                        words[i]["end"] = round(min(we, (w_act[-1] + 1) * 0.02 + 0.05, float(words[i]["start"]) + 0.85), 3)
                    else:
                        words[i]["end"] = round(ws + 0.55, 3)
                i += 1
    except Exception:
        pass


def _split_long_segment_sentences(seg: Dict[str, Any]) -> List[Dict[str, Any]]:
    words = seg.get("words") or []
    if len(words) < 6 or (float(seg.get("end", 0)) - float(seg.get("start", 0))) < 4.2:
        return [seg]
    out: List[Dict[str, Any]] = []
    cur_words: List[Dict[str, Any]] = []
    for idx, w in enumerate(words):
        cur_words.append(w)
        wt = str(w.get("word", "")).strip()
        gap_next = (float(words[idx + 1]["start"]) - float(w["end"])) if idx + 1 < len(words) else 0.0
        end_punct = wt.endswith((".", "?", "!"))
        if (end_punct and len(cur_words) >= 2) or (gap_next >= 0.45 and len(cur_words) >= 2):
            seg_txt = " ".join(str(x["word"]).strip() for x in cur_words)
            out.append({
                "start": float(cur_words[0]["start"]),
                "end": float(cur_words[-1]["end"]),
                "text": seg_txt,
                "en_text": _tanglish_and_topics(seg_txt),
                "words": list(cur_words),
            })
            cur_words = []
    if cur_words:
        seg_txt = " ".join(str(x["word"]).strip() for x in cur_words)
        out.append({
            "start": float(cur_words[0]["start"]),
            "end": float(cur_words[-1]["end"]),
            "text": seg_txt,
            "en_text": _tanglish_and_topics(seg_txt),
            "words": list(cur_words),
        })
    return out or [seg]


def _upgrade_tamil_segments_with_sr(wav_path: str, segs: List[Dict[str, Any]]) -> None:
    """Rebuilds non-English / Tamil-English segments strictly along real acoustic speech islands
    using Google ta-IN/en-IN SR (or cached fine-tuned ukta-app/whisper-tamil-ct2 offline fallback)
    and aligns word timestamps to active vocal RMS bursts & syllable valleys."""
    try:
        import glob
        import wave
        import numpy as np  # type: ignore
        import speech_recognition as sr  # type: ignore

        with wave.open(wav_path, "rb") as wf:
            sr_hz = wf.getframerate() or 16000
            n_ch = wf.getnchannels() or 1
            raw = wf.readframes(wf.getnframes())
        pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32)
        if n_ch > 1:
            pcm = pcm.reshape(-1, n_ch).mean(axis=1)
        if len(pcm) < sr_hz * 0.4:
            return
        pad = np.zeros(int(sr_hz * 0.28), dtype=np.int16)
        total_dur = len(pcm) / float(sr_hz)

        # Build 20ms vocal RMS envelope to detect real acoustic breath utterances (never cut mid-word)
        bin_samp = max(1, int(sr_hz * 0.02))
        n_bins = len(pcm) // bin_samp
        if n_bins < 15:
            return
        all_rms = np.sqrt(np.mean(pcm[: n_bins * bin_samp].reshape(n_bins, bin_samp) ** 2, axis=1) + 1e-6)
        bg_med = float(np.percentile(all_rms, 18))
        act_p65 = float(np.percentile(all_rms, 65))
        speech_thr = max(bg_med * 2.15, act_p65 * 0.25, 165.0)
        is_sp = all_rms >= speech_thr

        # Close natural inter-word breath dips < 0.44s (22 bins) so SR retains full sentence context
        min_gap_bins = 22
        closed = is_sp.copy()
        gi = 0
        while gi < n_bins:
            if not closed[gi]:
                gj = gi
                while gj < n_bins and not closed[gj]:
                    gj += 1
                if gi > 0 and gj < n_bins and (gj - gi) <= min_gap_bins:
                    closed[gi:gj] = True
                gi = gj
            else:
                gi += 1

        utterances: List[Tuple[float, float]] = []
        ui = 0
        while ui < n_bins:
            if closed[ui]:
                uj = ui
                while uj < n_bins and closed[uj]:
                    uj += 1
                t0_u = max(0.0, ui * 0.02 - 0.04)
                t1_u = min(total_dur, uj * 0.02 + 0.05)
                if t1_u - t0_u >= 0.42:
                    # Split overly long >6.4s monologue islands strictly at deepest acoustic energy dip
                    cur_a = t0_u
                    while t1_u - cur_a > 6.4:
                        lo_b = int((cur_a + 2.6) / 0.02)
                        hi_b = min(n_bins - 1, int((cur_a + 6.0) / 0.02))
                        if hi_b > lo_b:
                            best_b = lo_b + int(np.argmin(all_rms[lo_b:hi_b + 1]))
                            cut_t = round(best_b * 0.02, 3)
                            if cut_t - cur_a >= 1.5:
                                utterances.append((round(cur_a, 3), cut_t))
                                cur_a = cut_t
                                continue
                        break
                    if t1_u - cur_a >= 0.42:
                        utterances.append((round(cur_a, 3), round(t1_u, 3)))
                ui = uj
            else:
                ui += 1

        if not utterances:
            return

        def _syllable_weight(tok: str) -> float:
            clean_en = re.sub(r"[^a-z]", "", tok.lower())
            if clean_en:
                syl = len(re.findall(r"[aeiouy]+", clean_en))
                return float(max(1.4, min(6.0, syl * 1.35 + len(clean_en) * 0.22)))
            clean_ta = re.sub(r"[^\u0B80-\u0BFF]", "", tok)
            if clean_ta:
                vowels = sum(1 for c in clean_ta if ("\u0B85" <= c <= "\u0B94") or ("\u0B95" <= c <= "\u0BB9"))
                pullis = clean_ta.count("\u0BCD")
                syl = max(1, vowels - pullis)
                return float(max(1.5, min(6.5, syl * 1.35)))
            return 2.0

        def _align_tokens_to_envelope(tokens: List[str], u0: float, u1: float) -> Tuple[float, float, List[Dict[str, Any]]]:
            b0 = max(0, int(u0 / 0.02))
            b1 = min(n_bins, max(b0 + 2, int(np.ceil(u1 / 0.02))))
            sub_rms = all_rms[b0:b1]
            u_thr = max(float(np.percentile(sub_rms, 15)) * 2.0, float(np.percentile(sub_rms, 65)) * 0.26, 150.0)
            act = np.where(sub_rms >= u_thr * 0.72)[0]
            i0 = max(0, int(act[0]) - 1) if len(act) else 0
            i1 = min(len(sub_rms), int(act[-1]) + 2) if len(act) else len(sub_rms)
            if i1 <= i0:
                i0, i1 = 0, len(sub_rms)
            eff_rms = sub_rms[i0:i1]
            # Emphasize active vocal speech strictly over pauses so subtitle timestamps lock <=50ms
            bin_w = np.where(eff_rms >= u_thr * 0.72, 1.0 + np.minimum(1.8, eff_rms / max(1.0, u_thr * 1.9)), 0.002)
            cum_w = np.concatenate([[0.0], np.cumsum(bin_w)])
            cum_w /= max(1e-6, float(cum_w[-1]))
            bin_times = np.linspace(u0 + i0 * 0.02, min(u1, u0 + i1 * 0.02), len(eff_rms) + 1)

            weights = [_syllable_weight(t) for t in tokens]
            tot_w = max(1e-6, sum(weights))
            fracs = [0.0]
            acc_w = 0.0
            for wt in weights:
                acc_w += wt
                fracs.append(acc_w / tot_w)
            raw_bounds = np.interp(fracs, cum_w, bin_times)

            # Snap interior word cuts toward nearest vocal RMS valley within +-90ms for syllable precision
            snapped = [float(raw_bounds[0])]
            for bi_idx in range(1, len(raw_bounds) - 1):
                bt = float(raw_bounds[bi_idx])
                k_mid = max(0, min(n_bins - 1, int(round(bt / 0.02))))
                k_lo = max(b0 + i0 + 1, k_mid - 4)
                k_hi = min(b0 + i1 - 1, k_mid + 4)
                if k_hi > k_lo:
                    k_min = k_lo + int(np.argmin(all_rms[k_lo:k_hi + 1]))
                    cand_t = k_min * 0.02
                    if cand_t > snapped[-1] + 0.06 and cand_t < float(raw_bounds[-1]) - 0.06 * (len(raw_bounds) - 1 - bi_idx):
                        bt = cand_t
                snapped.append(bt)
            snapped.append(float(raw_bounds[-1]))

            out_w: List[Dict[str, Any]] = []
            for wi, tok in enumerate(tokens):
                ws = float(snapped[wi])
                we = max(ws + 0.08, float(snapped[wi + 1]))
                out_w.append({"word": tok, "start": round(ws, 3), "end": round(we, 3)})
            return round(float(out_w[0]["start"]), 3), round(float(out_w[-1]["end"]), 3), out_w

        # Map existing fluent Whisper English segments if present inside an utterance
        rec = sr.Recognizer()
        rec.operation_timeout = 6.0
        consec_net_failures = 0
        sp_obj, _ = _get_spell_tools()
        tamil_ct2_snaps = glob.glob(
            str(_resolve_hf_cache_dir() / "models--ukta-app--whisper-tamil-ct2" / "snapshots" / "*")
        )

        utt_results: List[Dict[str, Any]] = []
        for u0, u1 in utterances:
            wh_words_in_u = [
                w for s in segs for w in (s.get("words") or [])
                if (float(w.get("start", 0)) + float(w.get("end", 0))) * 0.5 >= u0 - 0.05
                and (float(w.get("start", 0)) + float(w.get("end", 0))) * 0.5 <= u1 + 0.05
            ]
            ascii_words = [
                w for w in wh_words_in_u
                if re.fullmatch(r"[A-Za-z0-9'\-.,?!]+", str(w.get("word", "")).strip())
            ]
            en_wh_clean = [re.sub(r"[^a-z']", "", str(w.get("word", "")).lower()) for w in ascii_words]
            en_wh_dict = (
                sum(1 for ew in en_wh_clean if sp_obj is None or ew in sp_obj) / float(len(en_wh_clean))
                if en_wh_clean else 0.0
            )
            is_fluent_en = (
                len(wh_words_in_u) >= 3
                and len(ascii_words) / float(len(wh_words_in_u)) >= 0.90
                and en_wh_dict >= 0.85
                and not any(re.search(r"[\u0B80-\u0BFF]", str(w.get("word", ""))) for w in wh_words_in_u)
            )
            if is_fluent_en:
                corr_words = []
                for w in wh_words_in_u:
                    nw = dict(w)
                    nw["word"] = _autocorrect_english_token(str(w.get("word", "")), strict_english=True)
                    corr_words.append(nw)
                utt_results.append({"u0": u0, "u1": u1, "direct_words": corr_words, "wh_words_in_u": wh_words_in_u})
                continue

            seg_arr = pcm[int(u0 * sr_hz):int(u1 * sr_hz)]
            peak = max(1.0, float(np.max(np.abs(seg_arr))))
            if peak < 18000.0:
                seg_arr = seg_arr * min(4.0, 22000.0 / peak)
            aud_bytes = np.concatenate([pad, np.clip(seg_arr, -32767, 32767).astype(np.int16), pad]).tobytes()
            aud = sr.AudioData(aud_bytes, sr_hz, 2)

            best_cand_txt = ""
            picked_is_en = False
            en_hint_words: List[str] = []
            if consec_net_failures < 2:
                en_cand, en_conf = "", 0.0
                ta_cand, ta_conf = "", 0.0
                for lang in ("en-IN", "ta-IN"):
                    try:
                        r = rec.recognize_google(aud, language=lang, show_all=True)
                        consec_net_failures = 0
                        if isinstance(r, dict) and r.get("alternative"):
                            alt = r["alternative"][0]
                            c_txt = str(alt.get("transcript", "")).strip()
                            c_conf = float(alt.get("confidence", 0.0) or 0.0)
                            if lang == "en-IN":
                                en_cand, en_conf = c_txt, c_conf
                            else:
                                ta_cand, ta_conf = c_txt, c_conf
                    except sr.RequestError:
                        consec_net_failures += 1
                        break
                    except Exception:
                        continue

                en_toks = [w for w in (_clean_whisper_token(t) for t in en_cand.split()) if w]
                ta_toks = [w for w in (_clean_whisper_token(t) for t in ta_cand.split()) if w]
                en_alpha = [re.sub(r"[^a-z']", "", w.lower()) for w in en_toks if re.search(r"[a-zA-Z]", w)]
                en_known_ratio = (
                    sum(1 for w in en_alpha if sp_obj is None or len(w) <= 2 or w in sp_obj) / float(len(en_alpha))
                    if en_alpha else 0.0
                )
                en_hint_words = [w for w in en_toks if sp_obj is None or re.sub(r"[^a-z]", "", w.lower()) in sp_obj]

                # Choose en-IN when speaker genuinely speaks English (high EN dictionary ratio & >=80% of TA token count)
                if (
                    en_toks
                    and en_known_ratio >= 0.80
                    and (
                        not ta_toks
                        or (len(en_toks) >= max(2, int(len(ta_toks) * 0.80)) and (en_conf >= 0.65 or en_conf == 0.0))
                        or (len(en_toks) == 1 and len(ta_toks) == 1 and en_conf >= 0.82 and ta_conf < 0.72)
                    )
                ):
                    best_cand_txt = en_cand
                    picked_is_en = True
                elif ta_toks and (ta_conf >= 0.35 or ta_conf == 0.0):
                    best_cand_txt = ta_cand
                elif en_toks and (en_conf >= 0.50 or en_conf == 0.0):
                    best_cand_txt = en_cand
                    picked_is_en = True

            utt_results.append({
                "u0": u0,
                "u1": u1,
                "best_cand_txt": best_cand_txt,
                "picked_is_en": picked_is_en,
                "en_hint_words": en_hint_words,
                "aud_bytes": aud_bytes,
                "wh_words_in_u": wh_words_in_u,
            })

        # Offline Tamil CTranslate2 model fallback ONLY when SR was offline or missed most utterances
        sr_hits = sum(1 for item in utt_results if item.get("direct_words") or item.get("best_cand_txt"))
        need_offline_ct2 = bool(
            tamil_ct2_snaps
            and (consec_net_failures >= 2 or sr_hits < max(1, int(len(utt_results) * 0.45)))
        )
        if need_offline_ct2:
            miss_items = [
                (idx, item) for idx, item in enumerate(utt_results)
                if not item.get("direct_words") and not item.get("best_cand_txt") and (item["u1"] - item["u0"]) >= 0.55
            ]
            chunk_paths: List[str] = []
            try:
                for idx, item in miss_items:
                    u_wav = Path(tempfile.gettempdir()) / f"_ta_utt_{os.getpid()}_{idx}.wav"
                    with wave.open(str(u_wav), "wb") as uwf:
                        uwf.setnchannels(1)
                        uwf.setsampwidth(2)
                        uwf.setframerate(sr_hz)
                        uwf.writeframes(item["aud_bytes"])
                    chunk_paths.append(str(u_wav))
                ct2_texts = _ct2_batch_subprocess(tamil_ct2_snaps[0], chunk_paths)
                for (_, item), c_txt in zip(miss_items, ct2_texts):
                    if c_txt.strip():
                        item["best_cand_txt"] = c_txt.strip()
            finally:
                for cp in chunk_paths:
                    try:
                        Path(cp).unlink(missing_ok=True)
                    except Exception:
                        pass

        upgraded_segs: List[Dict[str, Any]] = []
        for item in utt_results:
            u0, u1 = float(item["u0"]), float(item["u1"])
            wh_words_in_u = item.get("wh_words_in_u") or []
            if item.get("direct_words"):
                corr_words = item["direct_words"]
                tx_en = " ".join(str(w.get("word", "")).strip() for w in corr_words)
                upgraded_segs.append({
                    "start": round(float(corr_words[0]["start"]), 3),
                    "end": round(float(corr_words[-1]["end"]), 3),
                    "text": tx_en,
                    "en_text": tx_en,
                    "words": corr_words,
                })
                continue

            best_cand_txt = str(item.get("best_cand_txt", "") or "")
            picked_is_en = bool(item.get("picked_is_en", False))
            en_hint_words = item.get("en_hint_words") or []
            toks = [t for t in (_clean_whisper_token(w) for w in best_cand_txt.split()) if t]
            if toks:
                if picked_is_en:
                    toks = [_autocorrect_english_token(t, strict_english=True) for t in toks]
                else:
                    fixed_mixed: List[str] = []
                    for t in toks:
                        if re.search(r"[\u0B80-\u0BFF]", t):
                            t_tl = tamil_to_tanglish(t)
                            t_rec = _recover_tamil_loanword_with_en(t_tl, en_hint_words)
                            fixed_mixed.append(
                                _autocorrect_english_token(t_rec, strict_english=True)
                                if (t_rec != t_tl and re.fullmatch(r"[A-Za-z0-9'\-.,?!]+", t_rec))
                                else t_tl
                            )
                        else:
                            fixed_mixed.append(_autocorrect_english_token(t, strict_english=False))
                    toks = fixed_mixed
                s0_w, s1_w, w_objs = _align_tokens_to_envelope(toks, u0, u1)
                tx_s = " ".join(x["word"] for x in w_objs)
                upgraded_segs.append({
                    "start": s0_w,
                    "end": s1_w,
                    "text": tx_s,
                    "en_text": tx_s if picked_is_en else _tanglish_and_topics(tx_s),
                    "words": w_objs,
                })
            elif wh_words_in_u:
                tx_fb = " ".join(str(w.get("word", "")).strip() for w in wh_words_in_u)
                upgraded_segs.append({
                    "start": round(float(wh_words_in_u[0]["start"]), 3),
                    "end": round(float(wh_words_in_u[-1]["end"]), 3),
                    "text": tx_fb,
                    "en_text": _tanglish_and_topics(tx_fb),
                    "words": list(wh_words_in_u),
                })

        if upgraded_segs:
            segs[:] = upgraded_segs
    except Exception:
        pass


def transcribe_with_whisper(wav_path: str, model_name: str = "base") -> Dict[str, Any]:
    # Fast language probe (~2s subprocess) -> English runs stable-ts + faster-whisper small + SymSpell/PySpellChecker autocorrect;
    # Tamil / code-switched audio routes straight to acoustic RMS segmentation + EN/TA SR arbitration + offline tamil-ct2 + rapidfuzz.
    import gc

    _ensure_pylibs_path()
    hf_cache = _resolve_hf_cache_dir()

    try:
        from faster_whisper import WhisperModel  # type: ignore

        lang_code, lang_prob = _detect_lang_subprocess(wav_path, hf_cache)

        # Pure English speech -> stable-ts + faster-whisper small INT8 (first & only CTranslate2 engine in this process)
        if lang_code == "en" and lang_prob >= 0.72 and (hf_cache / "models--Systran--faster-whisper-small").exists():
            try:
                import stable_whisper  # type: ignore

                st_model = stable_whisper.load_faster_whisper(
                    "small",
                    device="cpu",
                    compute_type="int8",
                    cpu_threads=4,
                    download_root=str(hf_cache) if hf_cache.exists() else None,
                    local_files_only=True,
                )
                st_res = st_model.transcribe(
                    wav_path,
                    language="en",
                    vad=True,
                    beam_size=1,
                    regroup=False,
                    condition_on_previous_text=False,
                    no_repeat_ngram_size=3,
                )
                en_segs: List[Dict[str, Any]] = []
                for rs in getattr(st_res, "segments", []) or []:
                    w_objs = []
                    for rw in getattr(rs, "words", None) or []:
                        cw = _clean_whisper_token(str(getattr(rw, "word", "")))
                        if cw:
                            w_objs.append({
                                "word": _autocorrect_english_token(cw, strict_english=True),
                                "start": float(getattr(rw, "start", rs.start)),
                                "end": float(getattr(rw, "end", rs.end)),
                            })
                    txt_clean = " ".join(w["word"] for w in w_objs) or _clean_whisper_token(str(getattr(rs, "text", "")))
                    if not txt_clean:
                        continue
                    en_segs.append({
                        "start": float(rs.start),
                        "end": float(rs.end),
                        "text": txt_clean,
                        "en_text": txt_clean,
                        "words": w_objs,
                    })
                try:
                    del st_model
                    gc.collect()
                except Exception:
                    pass
                if en_segs:
                    final_en: List[Dict[str, Any]] = []
                    for seg_obj in en_segs:
                        _refine_words_with_wav_rms(wav_path, [seg_obj])
                        final_en.extend(_split_long_segment_sentences(seg_obj))
                    return {"language": "en", "segments": final_en}
            except Exception as st_exc:
                print(f"stable-ts fast fallback notice: {st_exc}", file=sys.stderr)

        segs: List[Dict[str, Any]] = []
        if lang_code != "en":
            _upgrade_tamil_segments_with_sr(wav_path, segs)

        if not segs:
            use_small = (lang_code == "en" and (hf_cache / "models--Systran--faster-whisper-small").exists())
            fw_model_name = "small" if use_small else "tiny"
            fw_local = (hf_cache / f"models--Systran--faster-whisper-{fw_model_name}").exists()
            fw = WhisperModel(
                fw_model_name,
                device="cpu",
                compute_type="int8",
                cpu_threads=4,
                download_root=str(hf_cache) if hf_cache.exists() else None,
                local_files_only=fw_local,
            )
            fw_segs, info = fw.transcribe(
                wav_path,
                task="transcribe",
                word_timestamps=True,
                beam_size=1,
                chunk_length=25,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 220},
                condition_on_previous_text=False,
                no_repeat_ngram_size=3,
                repetition_penalty=1.15,
            )
            lang_code = getattr(info, "language", lang_code)
            for rs in fw_segs:
                words_list = []
                for rw in getattr(rs, "words", None) or []:
                    cw = _clean_whisper_token(str(getattr(rw, "word", "")))
                    if cw:
                        words_list.append({
                            "word": _autocorrect_english_token(cw, strict_english=(lang_code == "en")),
                            "start": float(getattr(rw, "start", rs.start)),
                            "end": float(getattr(rw, "end", rs.end)),
                        })
                txt_clean = " ".join(w["word"] for w in words_list) or _clean_whisper_token(str(getattr(rs, "text", "")))
                if not txt_clean:
                    continue
                segs.append({
                    "start": float(rs.start),
                    "end": float(rs.end),
                    "text": txt_clean,
                    "en_text": txt_clean if lang_code == "en" else _tanglish_and_topics(txt_clean),
                    "words": words_list,
                })
            try:
                del fw
                gc.collect()
            except Exception:
                pass
            if lang_code != "en":
                _upgrade_tamil_segments_with_sr(wav_path, segs)

        final_segs: List[Dict[str, Any]] = []
        for seg_obj in segs:
            _refine_words_with_wav_rms(wav_path, [seg_obj])
            final_segs.extend(_split_long_segment_sentences(seg_obj))
        return {"language": lang_code, "segments": final_segs}
    except Exception as fw_exc:
        print(f"faster-whisper fallback notice: {fw_exc}", file=sys.stderr)

    import whisper  # type: ignore

    gc.collect()
    try:
        model = whisper.load_model("tiny")
    except Exception as pt_exc:
        if "memory" in str(pt_exc).lower() or isinstance(pt_exc, MemoryError):
            print(f"PyTorch whisper OOM fallback notice: {pt_exc}", file=sys.stderr)
            return {"language": "en", "segments": []}
        model = whisper.load_model(model_name)
    result = model.transcribe(
        wav_path,
        task="transcribe",
        word_timestamps=True,
        fp16=False,
        condition_on_previous_text=False,
        no_speech_threshold=0.92,
        logprob_threshold=-1.8,
        compression_ratio_threshold=2.4,
    )
    segs = result.get("segments") or []
    expanded: List[Dict[str, Any]] = []
    for s in segs:
        s["text"] = " ".join(filter(None, (_clean_whisper_token(t) for t in str(s.get("text", "")).split())))
        s["en_text"] = s["text"]
        cleaned_words = []
        for w in s.get("words") or []:
            cw = _clean_whisper_token(str(w.get("word", "")))
            if cw:
                w["word"] = cw
                cleaned_words.append(w)
        s["words"] = cleaned_words
        _refine_words_with_wav_rms(wav_path, [s])
        expanded.extend(_split_long_segment_sentences(s))
    result["segments"] = expanded
    if str(result.get("language", "en")) != "en":
        _upgrade_tamil_segments_with_sr(wav_path, result["segments"])

    try:
        del model
        gc.collect()
    except Exception:
        pass
    return result


def score_segment(seg: Dict[str, Any]) -> float:
    text = (seg.get("text") or "").strip()
    dur = max(0.2, float(seg.get("end", 0)) - float(seg.get("start", 0)))
    if not text:
        return 0.0
    words = re.findall(r"[A-Za-z0-9'\u0B80-\u0BFF]+", text.lower())
    score = 0.0
    if "?" in text:
        score += 12.0
    if "!" in text:
        score += 6.0
    # Ideal hook length 2.5s - 7.5s
    if 2.2 <= dur <= 7.5:
        score += 10.0
    elif dur < 1.2:
        score -= 4.0
    # Trigger keyword matches
    for w in words:
        if w in TRIGGER_KEYWORDS:
            score += 7.0
    # Speech rate bonus
    wps = len(words) / dur
    score += min(8.0, wps * 2.0)
    return score


def pick_editorial_plan(
    segments: List[Dict[str, Any]],
    silences: List[Tuple[float, float]],
    duration: float,
    style_id: str,
    user_clips: Optional[List[Dict[str, float]]] = None,
    used_titles: Optional[set] = None,
) -> Tuple[List[Dict[str, Any]], str]:
    """
    Chooses hook clip (placed first if video > 14s) + main non-silent speech segments,
    capped to the style target window (60s or 90s).
    Returns (ordered_segments, auto_hook_title).
    """
    max_dur = 58.0 if style_id in ("ref-header-banner", "ref-11-banner", "ref-rounded-career", "ref-4-split", "ref-kinetic-script", "ref-backseat-qa") else 82.0

    # If user already manually trimmed/split multiple clips, respect their clip boundaries
    if user_clips and (
        len(user_clips) > 1
        or (len(user_clips) == 1 and (user_clips[0]["start"] > 0.25 or user_clips[0]["end"] < duration - 0.5))
    ):
        chosen = []
        for idx, uc in enumerate(user_clips):
            chosen.append({
                "role": "hook" if idx == 0 else "main",
                "start": float(uc["start"]),
                "end": float(uc["end"]),
                "words": [],
                "text": "",
            })
        # Attach Whisper words falling into these windows
        for seg in segments:
            s_t = float(seg.get("start", 0))
            e_t = float(seg.get("end", 0))
            for ch in chosen:
                if e_t > ch["start"] and s_t < ch["end"]:
                    ch["text"] = (ch["text"] + " " + seg.get("text", "")).strip()
                    for w in seg.get("words") or []:
                        ws, we = float(w.get("start", 0)), float(w.get("end", 0))
                        if ws >= ch["start"] - 0.05 and we <= ch["end"] + 0.05:
                            ch["words"].append({
                                "word": str(w.get("word", "")).strip(),
                                "start": max(ch["start"], ws),
                                "end": min(ch["end"], we),
                            })
        uc_full = " ".join(
            str(s.get("en_text") or s.get("text") or "").strip()
            for s in segments
            if any(float(s.get("end", 0)) > ch["start"] and float(s.get("start", 0)) < ch["end"] for ch in chosen)
        ).strip()
        hook_title = derive_hook_title(
            chosen[0]["text"] if chosen else "",
            "The Truth Nobody Talks About",
            full_transcript=uc_full,
            used_titles=used_titles,
        )
        return chosen, hook_title

    valid_segs = [s for s in segments if float(s.get("end", 0)) - float(s.get("start", 0)) >= 0.4]

    # Short video <= 14s or no Whisper speech: split into clean speech/non-silent chunks
    if not valid_segs:
        # Build non-silent spans from silencedetect
        spans: List[Tuple[float, float]] = []
        cursor = 0.0
        for s_start, s_end in sorted(silences):
            if s_start - cursor >= 0.5:
                spans.append((cursor, s_start))
            cursor = max(cursor, s_end)
        if duration - cursor >= 0.5:
            spans.append((cursor, duration))
        if not spans:
            spans = [(0.0, min(duration, max_dur))]

        chosen = []
        acc = 0.0
        for idx, (a, b) in enumerate(spans):
            if acc >= max_dur:
                break
            b_clamped = min(b, a + (max_dur - acc))
            if b_clamped - a < 0.4:
                continue
            chosen.append({"role": "hook" if idx == 0 else "main", "start": round(a, 3), "end": round(b_clamped, 3), "words": [], "text": ""})
            acc += b_clamped - a
        return chosen, derive_hook_title("", "Real Talk Insight", used_titles=used_titles)

    # Choose the strongest sentence-start hook anchor that leaves a complete main story after it
    # and NEVER splices earlier setup after the hook or starts mid-word.
    hook_idx = 0
    if duration > 18.0 and len(valid_segs) > 1:
        min_tail = min(28.0, duration * 0.52)
        best_sc = -1e9
        for i, s in enumerate(valid_segs):
            if float(s["start"]) > max(2.0, duration - min_tail):
                continue
            sc = score_segment(s)
            low_seg = f"{s.get('text', '')} {s.get('en_text', '')}".lower()
            s_len = float(s.get("end", 0)) - float(s.get("start", 0))
            if i == 0:
                if s_len <= 2.3 and any(m in low_seg for m in ("video", "welcome", "start", "hello", "okay", "pogalam")) and "?" not in low_seg:
                    sc -= 8.0
                else:
                    sc += 6.0
            else:
                gap_prev = float(s["start"]) - float(valid_segs[i - 1]["end"])
                prev_txt = str(valid_segs[i - 1].get("text", "")).strip()
                if gap_prev >= 0.25:
                    sc += 9.0
                elif prev_txt.endswith((".", "?", "!")):
                    sc += 6.0
                else:
                    # Avoid starting mid-sentence / mid-word
                    sc -= 14.0
            if sc > best_sc:
                best_sc = sc
                hook_idx = i

        # Walk back to clean sentence/silence boundary if chosen segment began mid-breath
        while hook_idx > 0:
            gap_prev = float(valid_segs[hook_idx]["start"]) - float(valid_segs[hook_idx - 1]["end"])
            prev_txt = str(valid_segs[hook_idx - 1].get("text", "")).strip()
            if gap_prev >= 0.22 or prev_txt.endswith((".", "?", "!")):
                break
            hook_idx -= 1

    hook_seg = valid_segs[hook_idx]
    hook_start = 0.0 if (hook_idx == 0 and float(hook_seg["start"]) < 3.5) else max(0.0, float(hook_seg["start"]) - 0.12)
    hook_end = min(duration, float(hook_seg["end"]) + 0.08)

    # Extend short hook to at least 2.5s if adjacent speech exists
    if hook_end - hook_start < 2.5 and hook_idx + 1 < len(valid_segs):
        nxt = valid_segs[hook_idx + 1]
        if float(nxt["start"]) - hook_end < 1.0:
            hook_end = min(duration, float(nxt["end"]) + 0.08)

    def collect_words(t0: float, t1: float) -> Tuple[List[Dict[str, Any]], str]:
        words_out: List[Dict[str, Any]] = []
        txt_parts: List[str] = []
        for s in valid_segs:
            if float(s["end"]) <= t0 or float(s["start"]) >= t1:
                continue
            txt_parts.append(str(s.get("text", "")).strip())
            for w in s.get("words") or []:
                ws, we = float(w.get("start", 0)), float(w.get("end", 0))
                w_mid = (ws + we) * 0.5
                if t0 - 0.02 <= w_mid <= t1 + 0.02 and we > t0 and ws < t1:
                    words_out.append({
                        "word": str(w.get("word", "")).strip(),
                        "start": max(t0, ws),
                        "end": min(t1, we),
                    })
        return words_out, " ".join(txt_parts).strip()

    hook_words, hook_text = collect_words(hook_start, hook_end)
    ordered: List[Dict[str, Any]] = [{
        "role": "hook",
        "start": round(hook_start, 3),
        "end": round(hook_end, 3),
        "words": hook_words,
        "text": hook_text,
    }]

    total_acc = hook_end - hook_start
    # Flow strictly forward in chronological order from hook_end so main content stays intact and never repeats/chops
    raw_spans: List[Tuple[float, float]] = []
    for i, s in enumerate(valid_segs):
        if float(s["end"]) <= hook_end + 0.05:
            continue
        raw_spans.append((max(hook_end, float(s["start"]) - 0.06), min(duration, float(s["end"]) + 0.08)))

    cur_ns = hook_end
    for s_st, s_en in sorted(silences):
        if s_en <= hook_end:
            continue
        sp_a = max(hook_end, cur_ns)
        if s_st - sp_a >= 1.2:
            raw_spans.append((sp_a, s_st))
        cur_ns = max(cur_ns, s_en)
    if duration - max(hook_end, cur_ns) >= 1.2:
        raw_spans.append((max(hook_end, cur_ns), duration))

    merged_spans: List[Tuple[float, float]] = []
    for ss, ee in sorted(raw_spans):
        ss = max(hook_end, ss)
        if ee - ss < 0.45:
            continue
        if merged_spans and ss - merged_spans[-1][1] <= 0.48:
            merged_spans[-1] = (merged_spans[-1][0], max(merged_spans[-1][1], ee))
        else:
            merged_spans.append((ss, ee))

    for a, b in merged_spans:
        if total_acc >= max_dur - 1.0:
            break
        # End cleanly on a complete spoken segment rather than truncating mid-word
        rem_budget = max_dur - total_acc
        b_clamped = min(b, a + rem_budget)
        if b - a > rem_budget:
            ending_cands = [
                float(s["end"]) + 0.06 for s in valid_segs
                if a + 1.2 <= float(s["end"]) <= a + rem_budget
            ]
            if ending_cands:
                b_clamped = min(b, max(ending_cands))
        if b_clamped - a < 0.45:
            continue
        w_list, txt = collect_words(a, b_clamped)
        ordered.append({
            "role": "main",
            "start": round(a, 3),
            "end": round(b_clamped, 3),
            "words": w_list,
            "text": txt,
            "en_text": " ".join(
                str(s.get("en_text", "")).strip()
                for s in valid_segs
                if float(s.get("end", 0)) > a and float(s.get("start", 0)) < b_clamped and s.get("en_text")
            ).strip(),
        })
        total_acc += b_clamped - a

    # Also attach en_text to hook segment and detect spoken language (English vs Tamil/Tanglish) for Rule 1B.3
    hook_en = " ".join(
        str(s.get("en_text", "")).strip()
        for s in valid_segs
        if float(s.get("end", 0)) > hook_start and float(s.get("start", 0)) < hook_end and s.get("en_text")
    ).strip()
    if ordered and hook_en:
        ordered[0]["en_text"] = hook_en

    raw_hook_speech = " ".join(
        str(s.get("text") or "").strip()
        for s in valid_segs
        if float(s.get("end", 0)) > hook_start and float(s.get("start", 0)) < hook_end
    ).strip() or hook_text
    raw_full_speech = " ".join(
        str(s.get("text") or "").strip() for s in valid_segs
    ).strip()
    ta_chars = len(re.findall(r"[\u0B80-\u0BFF]", raw_full_speech))
    tanglish_cues = len(re.findall(r"\b(?:indha|andha|podhu|irukku|irundhuchu|yosichu|paarunga|unmai|theriyuma|panna|panra|sollu|enna|epdi|yen|thappu|panam|kaasu|velai|vaazhkai|irukken|irukka|koduthu|kodukkum)\b", (hook_en + " " + raw_full_speech).lower()))
    is_tamil_video = (ta_chars >= 6) or (tanglish_cues >= 2)

    title_source = hook_en if (hook_en and len(hook_en.split()) >= 3) else raw_hook_speech
    full_en = " ".join(
        str(s.get("en_text") or s.get("text") or "").strip()
        for s in valid_segs
    ).strip()
    hook_title = derive_hook_title(
        title_source,
        "Indha Unmai Yosichu Paarunga!" if is_tamil_video else "The Real Reason Behind This",
        full_transcript=full_en,
        used_titles=used_titles,
        prefer_tanglish=is_tamil_video,
        raw_tanglish_hook=tamil_to_tanglish(raw_hook_speech),
    )
    return ordered, hook_title


def derive_hook_title(
    hook_text: str,
    fallback: str,
    full_transcript: str = "",
    used_titles: Optional[set] = None,
    prefer_tanglish: Optional[bool] = None,
    raw_tanglish_hook: str = "",
) -> str:
    """
    Synthesizes a punchy 2-8 word hook title grounded strictly in spoken transcript topics/numbers,
    matching subtitle language rules (English -> English, Tamil -> Tanglish).
    """
    used_low = {str(u).strip().lower() for u in (used_titles or set()) if str(u).strip()}
    raw_hook = re.sub(r"\s+", " ", f"{hook_text} {_tanglish_and_topics(hook_text)}").strip()
    raw_full = re.sub(r"\s+", " ", f"{full_transcript} {_tanglish_and_topics(full_transcript)}").strip()
    corpus = f"{raw_hook} {raw_full}".strip()
    clean_corpus = re.sub(r"\s+", " ", corpus).strip()
    if prefer_tanglish is None:
        ta_cnt = len(re.findall(r"[\u0B80-\u0BFF]", f"{hook_text} {full_transcript}"))
        tg_cnt = len(re.findall(r"\b(?:indha|andha|podhu|irukku|yosichu|paarunga|unmai|theriyuma|panna|enna|epdi|yen|thappu|vaazhkai|koduthu)\b", corpus.lower()))
        prefer_tanglish = (ta_cnt >= 4) or (tg_cnt >= 2)

    if not clean_corpus:
        cand_fb = tamil_to_tanglish(fallback.strip()) or ("Indha Unmai Theriyuma?" if prefer_tanglish else "The Truth Behind This")
        if used_low and cand_fb.lower() in used_low:
            cand_fb = "Nalla Yosichu Paarunga!" if prefer_tanglish else "Why Most People Miss This"
        if used_titles is not None:
            used_titles.add(cand_fb)
        return cand_fb

    low_hook = raw_hook.lower()
    low_full = clean_corpus.lower()

    filler_starts = (
        "actually ", "basically ", "you know ", "i think ", "i am just ",
        "okay ", "no ", "so ", "and ", "first ", "well ", "see ", "now ",
        "uh ", "um ", "ah ",
    )
    banned_slop = (
        "delve", "landscape", "leverage", "utilize", "elevate", "foster", "empower",
        "game-changer", "game changing", "cornerstone", "pivotal", "paramount",
        "featured reel", "real talk highlights", "viral reel", "unlock your",
    )
    stop_w = {
        "the", "a", "an", "is", "are", "was", "were", "to", "of", "in", "on", "for", "and", "or",
        "it", "this", "that", "you", "your", "i", "we", "they", "not", "do", "does", "did", "can",
        "will", "have", "has", "be", "with", "like", "just", "very", "here", "there", "if", "when",
        "say", "saying", "get", "go", "come", "make", "feel", "want", "try", "know", "thing",
        "people", "person", "something", "anything", "nothing", "everything", "much", "more",
    }

    # 1. Extract concrete numeric stakes from transcript (srt-title-generator + Viral Result Hook)
    num_match = re.search(
        r"\b(\d+(?:,\d+)*)\s*(lakh|lakhs|crore|crores|k|days?|years?|months?|hours?|mins?|minutes?|%|percent)\b",
        low_full,
    )
    num_tag = ""
    if num_match:
        n_val = num_match.group(1)
        u_raw = num_match.group(2).rstrip("s") if num_match.group(2) not in ("days", "years", "months", "hours") else num_match.group(2)
        u_fmt = "%" if u_raw in ("%", "percent") else u_raw.capitalize()
        num_tag = f"{n_val}{u_fmt}" if u_fmt == "%" else f"{n_val} {u_fmt}"

    # 2. Compound spoken entity phrases
    compound_entities = [
        (("toxic", "gaslight"), "Toxic People"),
        (("online", "business"), "Online Business"),
        (("small", "business"), "Small Business"),
        (("startup", "idea"), "Startup Ideas"),
        (("easy", "job"), "Safe Jobs"),
        (("safe", "job"), "Safe Jobs"),
        (("casio", "watch"), "Casio Watch"),
        (("public", "affection"), "Public PDA"),
        (("mental", "peace"), "Mental Peace"),
        (("work", "stress"), "Work Stress"),
        (("daily", "stress"), "Daily Stress"),
        (("college", "training"), "College Training"),
    ]
    topic_weights: Dict[str, float] = {}
    for req_words, label in compound_entities:
        if all(_word_boundary_match(low_full, rw) for rw in req_words):
            bonus = 18.0 if any(_word_boundary_match(low_hook, rw) for rw in req_words) else 11.0
            topic_weights[label] = topic_weights.get(label, 0.0) + bonus

    single_entities = {
        "toxic": "Toxic People",
        "gaslight": "Toxic Minds",
        "jealousy": "Jealous People",
        "stress": "Stress",
        "anger": "Anger",
        "fear": "Fear",
        "mistake": "Mistakes",
        "failure": "Failure",
        "startup": "Startups",
        "business": "Business",
        "career": "Your Career",
        "job": "Safe Jobs",
        "salary": "Salary",
        "money": "Money",
        "profit": "Profit",
        "loss": "Losses",
        "debt": "Debt",
        "investment": "Investing",
        "friend": "Fake Friends",
        "friends": "Friends",
        "family": "Family",
        "wife": "Marriage",
        "husband": "Marriage",
        "mother": "Mother's Love",
        "mom": "Mother's Love",
        "love": "Real Love",
        "relationship": "Relationships",
        "attention": "Attention",
        "priority": "Priority",
        "effort": "Real Effort",
        "care": "Real Care",
        "partner": "Your Partner",
        "heart": "Your Heart",
        "stubborn": "Stubborn Heart",
        "manifest": "Manifest",
        "breakup": "Breakups",
        "trust": "Trust",
        "respect": "Respect",
        "purpose": "Your Purpose",
        "peace": "Inner Peace",
        "happy": "Happiness",
        "life": "Real Life",
        "work": "Hard Work",
        "success": "Success",
        "dream": "Big Dreams",
        "goal": "Goals",
        "mindset": "Mindset",
        "growth": "Growth",
        "company": "Companies",
        "habit": "Habits",
        "training": "Training",
        "college": "College",
        "idea": "Ideas",
        "team": "Teamwork",
        "phone": "One Phone",
        "smartphone": "Your Phone",
        "online": "Online Income",
        "experience": "Experience",
        "skill": "Real Skills",
        "skills": "Real Skills",
        "watch": "Loyalty",
        "home": "Real Home",
        "youth": "Youth",
        "age": "Age",
        "pda": "Public PDA",
        "ego": "Ego",
    }

    tok_counts: Dict[str, int] = {}
    for w in re.findall(r"[a-z]{2,}", low_full):
        if w in single_entities:
            tok_counts[w] = tok_counts.get(w, 0) + 1
    for w, cnt in tok_counts.items():
        lbl = single_entities[w]
        in_hook = 1.6 if _word_boundary_match(low_hook, w) else 1.0
        pos = low_full.find(w)
        early_bonus = 2.0 if 0 <= pos <= 140 else 0.0
        sc = (cnt * 4.5 + early_bonus) * in_hook
        if lbl in topic_weights:
            topic_weights[lbl] += cnt * 2.0
        else:
            topic_weights[lbl] = sc

    ranked_topics = [
        lbl for lbl, _sc in sorted(topic_weights.items(), key=lambda kv: (-kv[1], kv[0]))
    ]
    t1 = ranked_topics[0] if ranked_topics else ""
    t2 = next((lbl for lbl in ranked_topics[1:] if lbl != t1 and lbl.split()[-1] != t1.split()[-1]), "")

    has_question = "?" in hook_text or any(
        _word_boundary_match(low_full, qw) for qw in ("why", "how", "should", "can", "yen", "epdi", "enna", "theriyuma")
    )
    has_warning = any(
        _word_boundary_match(low_full, ww)
        for ww in ("toxic", "gaslight", "trap", "stop", "never", "mistake", "wrong", "fail", "failure", "loss", "hurt", "stress", "fear", "debt", "ruin", "thappu", "bayam", "pidikkaadha")
    )
    has_truth = any(
        _word_boundary_match(low_full, tw)
        for tw in ("truth", "secret", "real", "actually", "nobody", "reason", "lesson", "learn", "experience", "unmai", "yosichu")
    )

    candidates: List[Tuple[float, str]] = []

    def _add_cand(title_raw: str, base_score: float) -> None:
        t_conv = tamil_to_tanglish(str(title_raw))
        t_clean = re.sub(r"[^\x20-\x7E]+", "", re.sub(r"\s+", " ", t_conv)).strip(" .,;:-")
        if not t_clean:
            return
        t_low = t_clean.lower()
        if any(slop in t_low for slop in banned_slop):
            return
        words = t_clean.split()
        # Rule 1B.3: Maximum 6-8 words, punchy hook fit
        if len(words) < 2 or len(words) > 8 or len(t_clean) > 48:
            return
        sc = base_score
        if 16 <= len(t_clean) <= 40:
            sc += 12.0
        elif len(t_clean) <= 46:
            sc += 6.0
        if 3 <= len(words) <= 7:
            sc += 8.0
        if any(p in t_clean for p in ("?", "!", "vs", ":")):
            sc += 5.0
        if t_low in used_low:
            sc -= 120.0
        candidates.append((sc, t_clean))

    # Pool A: Direct spoken punchline / question in transcript (English or conversational Tanglish)
    if prefer_tanglish:
        tg_src = tamil_to_tanglish(raw_tanglish_hook or full_transcript or hook_text)
        tg_clauses = [
            re.sub(r"\s+", " ", s).strip()
            for s in re.split(r"[.?!]+", tg_src)
            if 3 <= len(s.split()) <= 7
        ]
        for s in tg_clauses[:4]:
            cand = s
            for fs in filler_starts:
                if cand.lower().startswith(fs):
                    cand = cand[len(fs):].strip()
            if 3 <= len(cand.split()) <= 7 and len(cand) <= 42 and any(k in cand.lower() for k in (*single_entities.keys(), "unmai", "thappu", "yosichu", "paarunga", "theriyuma", "irukku", "college", "training")):
                _add_cand(cand.title(), 29.0 + (8.0 if "?" in tg_src else 0.0))
    else:
        sentences = [
            re.sub(r"\s+", " ", s).strip()
            for s in re.split(r"(?<=[.?!])\s+", re.sub(r"\s+", " ", full_transcript or hook_text).strip())
            if len(s.split()) >= 3
        ]
        for s in sentences:
            cand = s
            for fs in filler_starts:
                if cand.lower().startswith(fs):
                    cand = cand[len(fs):].strip()
            toks = re.findall(r"[a-z]{2,}", cand.lower())
            if not toks or any(re.search(r"-(la|na|da|pa|ku|ah|nga|nu|thaan)\b", cand.lower()) for _ in [0]):
                continue
            kw_hits = sum(1 for tok in toks if tok in TRIGGER_KEYWORDS or tok in single_entities)
            en_ratio = sum(1 for tok in toks if tok in stop_w or tok in TRIGGER_KEYWORDS or tok in single_entities) / float(len(toks))
            if en_ratio >= 0.78 and kw_hits >= 1 and 3 <= len(cand.split()) <= 7 and len(cand) <= 44:
                q_bonus = 14.0 if ("?" in cand or "!" in cand) else 6.0
                _add_cand(cand.title() if not cand.isupper() else cand, 24.0 + kw_hits * 5.0 + q_bonus)

    # Pool B: Content-grounded Hook Templates strictly in matching language (English vs Tanglish)
    if t1:
        t1_clean = t1.replace("Your ", "")
        if prefer_tanglish:
            if has_warning:
                _add_cand(f"{t1_clean}: Indha Thappu Pannaadhinga!", 37.0)
                _add_cand(f"Yen {t1_clean} Romba Dangerous?", 35.0)
                _add_cand(f"{t1_clean} Trap-la Maattaadhinga!", 34.0)
            if num_tag and len(t1.split()) <= 3:
                _add_cand(f"{num_tag} {t1_clean} Unmai Theriyuma?", 38.0)
                _add_cand(f"{num_tag} {t1_clean} Secret Idhu Dhaan!", 36.0)
            if t2:
                t2_clean = t2.replace("Your ", "")
                _add_cand(f"{t1_clean} vs {t2_clean}: Unmai Enna?", 37.0)
                _add_cand(f"{t1_clean}-ah {t2_clean}-ah? Yosichu Paaru", 35.0)
            if has_question:
                _add_cand(f"{t1_clean} Pathi Unmai Theriyuma?", 36.0)
            _add_cand(f"{t1_clean}: Yaarum Sollaadha Unmai!", 35.0)
            _add_cand(f"{t1_clean} Nalla Yosichu Paarunga!", 33.0)
        else:
            t1_plural = t1.endswith("s") or t1 in ("Toxic People", "Jealous People", "Fake Friends")
            trap_v = "Trap" if t1_plural else "Traps"
            drain_v = "Drain" if t1_plural else "Drains"
            hurt_v = "Hurt" if t1_plural else "Hurts"
            if has_warning:
                _add_cand(f"Why {t1} {trap_v} You", 36.0 if t1_plural else 32.0)
                _add_cand(f"How {t1} {drain_v} You", 35.0 if t1 in ("Toxic People", "Toxic Minds", "Fake Friends", "Stress", "Debt", "Anger") else 28.0)
                _add_cand(f"Stop Trusting {t1}!", 34.0 if t1 in ("Toxic People", "Toxic Minds", "Fake Friends", "Safe Jobs") else 26.0)
                _add_cand(f"Avoid This {t1} Trap!", 32.0 if not t1.startswith("Your ") else 24.0)
                _add_cand(f"Why {t1} {hurt_v} Growth", 32.0)
                _add_cand(f"Hidden Cost Of {t1}", 31.0 if not t1.startswith("Your ") else 24.0)
            if num_tag and len(t1.split()) <= 2:
                _add_cand(f"{num_tag} {t1_clean} Secret!", 36.0)
                _add_cand(f"How {num_tag} Changes {t1_clean}", 34.0)
                _add_cand(f"{num_tag} Mistake In {t1_clean}?", 33.0)
            if t2:
                t2_clean = t2.replace("Your ", "")
                if any(k in (t1.lower(), t2.lower()) for k in ("mother's love", "marriage", "safe jobs", "startups", "business", "inner peace")):
                    _add_cand(f"{t1_clean} vs {t2_clean}?", 37.0)
                    _add_cand(f"{t1_clean} vs {t2_clean}: Real Truth", 36.0)
                _add_cand(f"Stop Choosing {t1_clean} Over {t2_clean}", 34.0)
                _add_cand(f"{t1_clean} Or {t2_clean}? Hard Truth", 35.0)
            if has_truth or not has_warning:
                _add_cand(f"What Nobody Tells About {t1_clean}", 33.0)
                _add_cand(f"The Truth About {t1_clean}", 34.0)
                _add_cand(f"Hidden Truth Of {t1_clean}", 32.0)
            if has_question:
                _add_cand(f"Is {t1_clean} Worth The Risk?", 32.0 if t1_clean in ("Business", "Startups", "Safe Jobs", "Online Income") else 26.0)
                _add_cand(f"Why Your {t1_clean} Feels Stuck", 31.0 if t1_clean in ("Career", "Business", "Growth", "Life", "Work") else 25.0)

    if candidates:
        candidates.sort(key=lambda kv: (-kv[0], len(kv[1]), kv[1]))
        winner = candidates[0][1]
        if used_titles is not None:
            used_titles.add(winner)
        return winner

    # Pool C: Topic-derived keyword summary fallback before generic templates (max 6-8 words)
    kw_tokens = [
        tok for tok in re.findall(r"[A-Za-z]+", tamil_to_tanglish(hook_text or full_transcript))
        if len(tok) >= 4 and tok.lower() not in stop_w
    ]
    if kw_tokens:
        core = " ".join(dict.fromkeys(w.title() for w in kw_tokens[:4]))
        fb_kw = f"{core}: Unmai Theriyuma?" if prefer_tanglish else f"The Truth About {core}"
        if len(fb_kw.split()) <= 8 and fb_kw.lower() not in used_low:
            if used_titles is not None:
                used_titles.add(fb_kw)
            return fb_kw

    safe_fallbacks = (
        [fallback.strip() or "Indha Unmai Yosichu Paarunga!", "Idhu Dhaan Real Reason!", "Yaarum Sollaadha Unmai Idhu"]
        if prefer_tanglish
        else [fallback.strip() or "What Nobody Tells You", "The Real Reason Behind This", "Why Most People Miss This"]
    )
    for fb in safe_fallbacks:
        if not any(b in fb.lower() for b in banned_slop) and fb.lower() not in used_low:
            if used_titles is not None:
                used_titles.add(fb)
            return fb
    return safe_fallbacks[0]


def pick_brolls_for_timeline(
    broll_dirs: List[Path],
    ordered_segs: List[Dict[str, Any]],
    pause_after_idx: int,
    text_blob: str,
    style_id: str,
    total_duration: float,
    ffmpeg_bin: str,
    global_used_brolls: Optional[set] = None,
    explicit_enable_broll: Optional[bool] = None,
    bgm_beats: Optional[List[float]] = None,
    out_unmatched_emphasis: Optional[List[float]] = None,
) -> List[Dict[str, Any]]:
    # Global Rule 3.1: Every video seeks topic-matched B-roll (a style/reference can NEVER turn off B-roll).
    # Global Rule 3.2 & 3.6: Never insert unrelated filler; uncovered topic moments get zoom/punch-in emphasis.
    if not broll_dirs or total_duration < 4.0:
        return []

    outside_dir = next((d for d in broll_dirs if "llbs-brolls" in str(d).lower()), broll_dirs[0])
    history_file = outside_dir / ".used_brolls.json" if "llbs-brolls" in str(outside_dir).lower() else Path(tempfile.gettempdir()) / ".llbs_used_brolls.json"
    history_list: List[str] = []
    try:
        if history_file.exists():
            loaded_h = json.loads(history_file.read_text(encoding="utf-8"))
            if isinstance(loaded_h, list):
                history_list = [str(x) for x in loaded_h]
    except Exception:
        history_list = []
    # Persistent recents so consecutive exports/videos pick genuinely fresh unseen clips
    recent_history_set: set = set(history_list[-70:])
    session_used: set = set(global_used_brolls) if global_used_brolls is not None else set()

    # Auto-fetch external stock clips from Mixkit if any dominant topic has < 3 unused clips left
    combined_topics_blob = (
        f"{text_blob} " + " ".join(s.get("en_text", "") for s in ordered_segs)
    ).lower()
    topic_probes = [
        ("business", ("business", "company", "startup", "entrepreneur", "venture", "brand", "training")),
        ("office", ("office", "work", "job", "career", "basement")),
        ("money", ("money", "profit", "salary", "rich", "wealth", "finance", "invest", "lakh")),
        ("laptop", ("laptop", "software", "tech", "code", "build", "product")),
        ("teamwork", ("team", "teamwork", "meeting", "partner", "discussion")),
        ("thinking", ("think", "mindset", "idea", "decision", "purpose", "research")),
        ("success", ("success", "win", "dream", "growth")),
        ("stress", ("stress", "fear", "fail", "struggle", "pressure", "problem")),
        ("smartphone", ("phone", "online", "account", "social", "app", "digital")),
        ("friends", ("friend", "friends", "jolly", "buddy")),
        ("driving", ("drive", "driving", "car", "auto", "cab", "ride", "route", "location")),
        ("road", ("road", "path", "journey", "destination", "reach", "pogunum")),
        ("goal", ("goal", "target", "aim", "ikigai", "ambition", "vision")),
        ("presentation", ("presentation", "speech", "speaker", "seminar", "lecture", "explain", "question")),
        ("audience", ("audience", "student", "students", "class", "crowd")),
        ("focus", ("focus", "clarity", "basic", "mind")),
    ]
    if "llbs-brolls" in str(outside_dir).lower():
        fetched_budget = 0
        for topic_slug, kws in topic_probes:
            if fetched_budget >= 3:
                break
            if any(_word_boundary_match(combined_topics_blob, kw) for kw in kws):
                existing = list(outside_dir.glob(f"mixkit_{topic_slug}_*.mp4"))
                unused_existing = [p for p in existing if p.name not in session_used and p.name not in recent_history_set]
                if len(unused_existing) < 2 and len(existing) < 8:
                    got = fetch_outside_broll_for_topic(topic_slug, outside_dir, max_clips=3)
                    if got:
                        fetched_budget += 1

    available: List[Path] = []
    seen_fn: set = set()
    seen_hashes: set = set()
    import hashlib
    for d in broll_dirs:
        if not d.exists():
            continue
        # Never scan the user's REEL EDITOR/brolls directory containing clips from other raw podcast/movie files
        if d.name.lower() == "brolls" and d.parent.name.lower() == "reel editor":
            continue
        for p in sorted(d.iterdir(), key=lambda x: x.name):
            if (
                p.suffix.lower() in (".mp4", ".mov")
                and p.is_file()
                and p.name not in seen_fn
                and p.name not in EXCLUDED_BROLL_NAMES
            ):
                try:
                    with p.open("rb") as fh:
                        h = (p.stat().st_size, hashlib.md5(fh.read(65536)).hexdigest())
                    if h in seen_hashes:
                        continue
                    seen_hashes.add(h)
                except Exception:
                    pass
                seen_fn.add(p.name)
                available.append(p)
    if not available:
        return []
    by_name = {p.name: p for p in available}

    # Global Rule 3.5: Cache & enforce HD B-roll resolution preference (>=720p beats 360p previews)
    res_cache_path = outside_dir / ".broll_res_cache.json" if "llbs-brolls" in str(outside_dir).lower() else Path(tempfile.gettempdir()) / ".llbs_broll_res_cache.json"
    res_cache: Dict[str, Tuple[int, int]] = {}
    try:
        if res_cache_path.exists():
            raw_rc = json.loads(res_cache_path.read_text(encoding="utf-8"))
            if isinstance(raw_rc, dict):
                res_cache = {str(k): (int(v[0]), int(v[1])) for k, v in raw_rc.items() if isinstance(v, (list, tuple)) and len(v) >= 2}
    except Exception:
        res_cache = {}
    res_cache_dirty = False
    for p in available:
        if p.name not in res_cache:
            try:
                pm_b = probe_media(ffmpeg_bin, str(p))
                res_cache[p.name] = (int(pm_b.get("width", 0)), int(pm_b.get("height", 0)))
                res_cache_dirty = True
            except Exception:
                res_cache[p.name] = (0, 0)
    if res_cache_dirty:
        try:
            res_cache_path.write_text(json.dumps({k: [v[0], v[1]] for k, v in res_cache.items()}), encoding="utf-8")
        except Exception:
            pass

    def _quality_bonus(fn: str) -> float:
        bw, bh = res_cache.get(fn, (0, 0))
        if bw <= 0 or bh <= 0:
            return 0.0
        min_dim = min(bw, bh)
        bonus = 9.0 if min_dim >= 720 else (-1.2 if min_dim < 540 else 0.0)
        if bh > bw and min_dim >= 720:
            bonus += 2.0
        return bonus

    # Pre-build token index from outside stock filenames (mixkit_business_1.mp4, etc.)
    stop_tokens = {"broll", "mixkit", "and", "the", "for", "with", "his", "her", "from", "over", "into", "seen", "close", "up", "mp4"}
    file_tokens: Dict[str, List[str]] = {}
    for p in available:
        toks = [t for t in re.split(r"[_\-.]+", p.stem.lower()) if len(t) >= 3 and not t.isdigit() and t not in stop_tokens]
        file_tokens[p.name] = toks

    seg_timeline: List[Tuple[float, float, str]] = []
    cur_t = 0.0
    for idx, seg in enumerate(ordered_segs):
        s_st = float(seg["start"])
        dur = max(0.1, float(seg["end"]) - s_st)
        words_s = seg.get("words") or []
        if words_s:
            for w in words_s:
                wt_str = str(w.get("word", "")).strip()
                if not wt_str:
                    continue
                rel_s = max(0.0, float(w.get("start", s_st)) - s_st)
                rel_e = min(dur, max(rel_s + 0.08, float(w.get("end", s_st)) - s_st))
                seg_timeline.append((cur_t + rel_s, cur_t + rel_e, f"{wt_str} {_tanglish_and_topics(wt_str)}"))
        else:
            combined = f"{seg.get('text', '')} {seg.get('en_text', '')}".strip()
            seg_timeline.append((cur_t, cur_t + dur, combined))
        cur_t += dur
        if idx == pause_after_idx:
            cur_t += 1.0

    slug_counts_in_reel: Dict[str, int] = {}

    def _broll_slug(fn: str) -> str:
        parts = fn.split("_")
        return parts[1] if fn.startswith("mixkit_") and len(parts) >= 3 else Path(fn).stem

    def rank_files_for_text(query_text: str, exclude_names: set) -> List[Tuple[float, Path]]:
        low = query_text.lower()
        scores: Dict[str, float] = {}
        # 1. Explicit multilingual keyword rules across ALL mixkit_<topic>_1..N variants
        for kws, filenames in BROLL_KEYWORD_MAP:
            hits = sum(1 for kw in kws if _word_boundary_match(low, kw))
            if hits > 0:
                slugs = {
                    fn.split("_")[1]
                    for fn in filenames
                    if fn.startswith("mixkit_") and len(fn.split("_")) >= 3
                }
                expanded_fns: List[str] = list(filenames)
                for fn in by_name:
                    if fn not in expanded_fns and any(fn.startswith(f"mixkit_{sl}_") for sl in slugs):
                        expanded_fns.append(fn)
                for rank_idx, fn in enumerate(expanded_fns):
                    if fn in by_name and fn not in exclude_names:
                        # Prefer fresh never-seen HD clips cleanly over recently used or low-res previews
                        hist_penalty = 50.0 if fn in recent_history_set else 0.0
                        same_slug_penalty = slug_counts_in_reel.get(_broll_slug(fn), 0) * 14.0
                        scores[fn] = scores.get(fn, 0.0) + hits * 12.0 + _quality_bonus(fn) - rank_idx * 0.15 - hist_penalty - same_slug_penalty
        # 2. Direct semantic filename token matches
        q_words = set(re.findall(r"[a-z]{3,}", low))
        for fn, toks in file_tokens.items():
            if fn in exclude_names:
                continue
            ov = sum(1 for t in toks if t in q_words)
            if ov > 0:
                hist_penalty = 50.0 if fn in recent_history_set else 0.0
                same_slug_penalty = slug_counts_in_reel.get(_broll_slug(fn), 0) * 14.0
                scores[fn] = scores.get(fn, 0.0) + ov * 9.0 + _quality_bonus(fn) - hist_penalty - same_slug_penalty
        ranked = sorted(((sc, by_name[fn]) for fn, sc in scores.items()), key=lambda x: (-x[0], x[1].name))
        return ranked

    global_text = f"{text_blob} " + " ".join(s.get("en_text", "") for s in ordered_segs)
    global_ranked = rank_files_for_text(global_text, session_used)
    global_fallback_pool = [p for sc, p in global_ranked if sc >= 11.0]

    # Global Rule 3.4: 1.5-4.0s B-roll clips with clean returns to speaker between every clip
    if style_id == "ref-kinetic-script":
        broll_dur = 2.1
        min_speaker_gap = 2.6
        t = 2.8
    else:
        broll_dur = 2.5 if style_id == "ref-5-viral" else 2.4
        min_speaker_gap = 2.8 if style_id == "ref-5-viral" else 3.2
        t = 3.0
    slots: List[Dict[str, Any]] = []
    used_names: set = set(session_used)
    unmatched_emphasis: List[float] = []

    def _snap_to_beat(raw_t: float) -> float:
        if not bgm_beats:
            return raw_t
        nearest = min(bgm_beats, key=lambda b: abs(b - raw_t))
        if abs(nearest - raw_t) <= 0.34 and 0.6 <= nearest <= max(0.8, total_duration - 2.0):
            return round(nearest, 3)
        return raw_t

    pause_window: Optional[Tuple[float, float]] = None
    if pause_after_idx >= 0 and pause_after_idx < len(seg_timeline):
        p_st = seg_timeline[pause_after_idx][1]
        pause_window = (p_st - 0.15, p_st + 1.15)

    meta_cache: Dict[str, float] = {}
    while t + 1.6 < total_duration - 0.8 and len(slots) < 6:
        ts_cand = _snap_to_beat(t)
        if pause_window and not (ts_cand + broll_dur <= pause_window[0] or ts_cand >= pause_window[1]):
            t = pause_window[1] + 0.4
            continue

        local_text = " ".join(
            txt for (s0, s1, txt) in seg_timeline
            if s1 >= ts_cand - 0.9 and s0 <= ts_cand + broll_dur + 0.9
        )
        # Global Rule 3.2 & 3.3: Match B-roll directly to what is being said RIGHT AT ts_cand
        fresh_ranked = [
            (sc, p) for (sc, p) in rank_files_for_text(local_text, used_names | recent_history_set)
            if sc >= 10.5
        ]
        if not fresh_ranked:
            fresh_ranked = [
                (sc, p) for (sc, p) in rank_files_for_text(local_text, used_names)
                if sc >= 11.5
            ]
        chosen_path: Optional[Path] = fresh_ranked[0][1] if fresh_ranked else None

        # Only if zero direct local keywords hit yet we haven't placed ANY B-roll on a short clip, allow strongest theme match
        if chosen_path is None and len(slots) == 0 and ts_cand >= total_duration * 0.45:
            theme_cands = [
                c for c in global_fallback_pool
                if c.name not in used_names and (
                    c.name.startswith(("mixkit_presentation_", "mixkit_goal_", "mixkit_focus_", "mixkit_thinking_", "mixkit_business_", "mixkit_success_", "mixkit_audience_"))
                    or any(tok in local_text.lower() for tok in file_tokens.get(c.name, []))
                )
            ]
            if theme_cands:
                chosen_path = theme_cands[0]

        if chosen_path is None:
            # Rule 3.6: Record spoken trigger/emphasis moment for punch-in zoom instead of random B-roll
            local_toks = set(re.findall(r"[a-z]+", local_text.lower()))
            if local_toks & TRIGGER_KEYWORDS or any(ch.isdigit() for ch in local_text):
                if all(abs(ts_cand - prev_e) >= 3.2 for prev_e in unmatched_emphasis):
                    unmatched_emphasis.append(round(ts_cand, 3))
            t += 2.0
            continue

        key = str(chosen_path)
        if key not in meta_cache:
            meta_cache[key] = probe_media(ffmpeg_bin, key)["duration"]
        cdur = meta_cache[key]
        used_names.add(chosen_path.name)
        chosen_slug = _broll_slug(chosen_path.name)
        slug_counts_in_reel[chosen_slug] = slug_counts_in_reel.get(chosen_slug, 0) + 1
        if global_used_brolls is not None:
            global_used_brolls.add(chosen_path.name)
        if cdur >= 1.5:
            # Clamp strictly inside [1.5 .. 3.8]s per Rule 3.4 and before clip ends
            actual_dur = max(1.5, min(broll_dur, 3.8, cdur - 0.3, total_duration - ts_cand - 0.5))
            if actual_dur < 1.5:
                t += 1.5
                continue
            seek_ss = 0.6 if cdur > actual_dur + 1.0 else 0.0
            slots.append({
                "path": key,
                "name": chosen_path.name,
                "broll_ss": round(seek_ss, 2),
                "broll_dur": round(cdur, 3),
                "timeline_start": round(ts_cand, 3),
                "timeline_end": round(ts_cand + actual_dur, 3),
                "dur": round(actual_dur, 3),
                "score": round(float(fresh_ranked[0][0]) if fresh_ranked else 11.0, 2),
            })
            t = ts_cand + actual_dur + min_speaker_gap
        else:
            t += 1.6
            continue

    if out_unmatched_emphasis is not None:
        out_unmatched_emphasis.extend(unmatched_emphasis[:5])

    if slots:
        try:
            new_hist = history_list + [s["name"] for s in slots if s.get("name")]
            history_file.write_text(json.dumps(new_hist[-80:]), encoding="utf-8")
        except Exception:
            pass
    return slots


def ass_time(sec: float) -> str:
    sec = max(0.0, sec)
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = int(sec % 60)
    cs = int(round((sec - int(sec)) * 100)) % 100
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def ass_time_cs(cs_total: int) -> str:
    cs_total = max(0, int(cs_total))
    h = cs_total // 360000
    m = (cs_total % 360000) // 6000
    s = (cs_total % 6000) // 100
    cs = cs_total % 100
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _detect_rendered_face_bounds(
    ffmpeg_bin: str,
    video_path: Path,
    total_dur: float,
) -> Tuple[int, int]:
    """
    Backwards-compatible wrapper returning primary face vertical bounds (face_top_px, face_bottom_px).
    """
    hook_y, _ = _find_safe_text_zones(ffmpeg_bin, video_path, total_dur)
    return (240, max(760, hook_y - 75))


def _find_safe_text_zones(
    ffmpeg_bin: str,
    video_path: Path,
    total_dur: float,
) -> Tuple[int, int]:
    """
    Samples frames across the cropped 1080x1920 base video and maps skin-chroma + facial-detail
    density across all rows [0..1920] so hook cards & captions avoid BOTH upper and lower speaker faces.
    Returns (safe_hook_top_y, safe_sub_y).
    """
    default_zones = (1090, 1510)
    try:
        import numpy as np  # type: ignore

        pw, ph = 108, 192
        sample_times = [
            round(min(max(0.25, total_dur * frac), max(0.3, total_dur - 0.2)), 2)
            for frac in (0.04, 0.14, 0.28, 0.48, 0.72)
        ]
        frames_rgb = []
        for st in sample_times:
            res = subprocess.run(
                [
                    ffmpeg_bin, "-v", "error", "-ss", f"{st:.3f}",
                    "-i", str(video_path), "-frames:v", "1",
                    "-vf", f"scale={pw}:{ph}", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
                ],
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=8,
            )
            need = pw * ph * 3
            if len(res.stdout) >= need:
                frames_rgb.append(np.frombuffer(res.stdout[:need], dtype=np.uint8).reshape((ph, pw, 3)).astype(np.float32))
        if not frames_rgb:
            return default_zones

        stack = np.stack(frames_rgb, axis=0)  # (N, 192, 108, 3)
        R, G, B = stack[..., 0], stack[..., 1], stack[..., 2]
        Cb = 128.0 - 0.168736 * R - 0.331264 * G + 0.5 * B
        Cr = 128.0 + 0.5 * R - 0.418688 * G - 0.081312 * B
        cmax = np.maximum(np.maximum(R, G), B)
        cmin = np.minimum(np.minimum(R, G), B)
        skin = (
            (R > 68.0) & (G > 36.0) & (B > 18.0)
            & ((R - G) > 8.0) & ((cmax - cmin) > 10.0)
            & (Cb >= 75.0) & (Cb <= 130.0) & (Cr >= 132.0) & (Cr <= 176.0)
        ).astype(np.float32)

        gray = (0.299 * R + 0.587 * G + 0.114 * B)
        gx = np.abs(np.diff(gray, axis=2, prepend=gray[:, :, :1]))
        gy = np.abs(np.diff(gray, axis=1, prepend=gray[:, :1, :]))
        detail = np.minimum(1.0, (gx + gy) / 48.0)
        motion = (
            np.minimum(1.0, np.abs(stack[1:] - stack[:-1]).mean(axis=(0, 3)) / 18.0)
            if len(frames_rgb) >= 2
            else np.zeros((ph, pw), dtype=np.float32)
        )

        x0, x1 = int(pw * 0.14), int(pw * 0.86)
        skin_per_frame = skin[:, :, x0:x1].mean(axis=2)  # (N, 192)
        det_per_frame = detail[:, :, x0:x1].mean(axis=2)
        mot_row = motion[:, x0:x1].mean(axis=1)

        # Hook occupancy uses opening frames (indices 0,1); subtitle occupancy uses all sampled frames
        hook_occ = (skin_per_frame[: min(2, len(frames_rgb))].mean(axis=0) * 0.72 + det_per_frame[: min(2, len(frames_rgb))].mean(axis=0) * 0.28)
        all_occ = (skin_per_frame.mean(axis=0) * 0.65 + det_per_frame.mean(axis=0) * 0.20 + mot_row * 0.15)

        kernel = np.array([0.15, 0.2, 0.3, 0.2, 0.15], dtype=np.float32)
        hook_sm = np.convolve(hook_occ, kernel, mode="same")
        all_sm = np.convolve(all_occ, kernel, mode="same")

        # Global Rule 1B.6: Prefer clean upper headroom (195..340) or upper chest (>=760), NEVER eyes/nose (390..720)
        hook_cands = [
            (195, 0.00), (240, 0.01), (775, 0.03), (855, 0.04),
        ]
        best_hook_y = 200
        best_hook_cost = 999.0
        for cy_px, pref_pen in hook_cands:
            r0 = max(19, int((cy_px - 8) / 10.0))
            box_span = 140 if cy_px <= 260 else 185
            r1 = min(ph - 30, int((cy_px + box_span) / 10.0))
            occ_val = float(hook_sm[r0:r1].mean()) + float(hook_sm[r0:r1].max()) * 0.35 + pref_pen
            if cy_px <= 250 and float(hook_sm[r0:r1].mean()) < 0.22 and float(hook_sm[r0:r1].max()) < 0.42:
                best_hook_y = cy_px
                break
            if occ_val < best_hook_cost:
                best_hook_cost = occ_val
                best_hook_y = cy_px

        # Keep subtitles safely inside Instagram 9:16 UI safe zone [1220..1520] (above bottom caption/audio bar)
        sub_cands = [
            (1465, 0.00), (1415, 0.01), (1510, 0.02), (1350, 0.03),
        ]
        best_sub_y = 1465
        best_sub_cost = 999.0
        for sy_px, pref_pen in sub_cands:
            r0 = max(118, int((sy_px - 75) / 10.0))
            r1 = min(162, int((sy_px + 75) / 10.0))
            occ_val = float(all_sm[r0:r1].mean()) + float(all_sm[r0:r1].max()) * 0.35 + pref_pen
            if occ_val < best_sub_cost:
                best_sub_cost = occ_val
                best_sub_y = sy_px

        return (best_hook_y, best_sub_y)
    except Exception:
        return default_zones


def _pick_emoji_path(emojis_dir: Path, title_text: str, extra_text: str = "") -> Optional[Path]:
    """Selects a crisp downloaded 64x64 Apple glossy emoji PNG matching Unicode emojis or meaning."""
    combined = f"{title_text} {extra_text}".strip()
    unicode_map = [
        ("💔", "broken_heart.png"),
        ("❤️", "red_heart.png"),
        ("♥", "red_heart.png"),
        ("❤", "red_heart.png"),
        ("💖", "sparkling_heart.png"),
        ("💕", "two_hearts.png"),
        ("😍", "heart_eyes.png"),
        ("🔥", "fire.png"),
        ("✨", "sparkles.png"),
        ("💯", "hundred.png"),
        ("🎯", "target.png"),
        ("🤯", "mind_blown.png"),
        ("😭", "sob.png"),
        ("🥺", "pleading.png"),
        ("🙏", "prayer.png"),
        ("👀", "eyes.png"),
        ("💡", "bulb.png"),
        ("💎", "gem.png"),
        ("🏠", "house.png"),
        ("💰", "money_bag.png"),
        ("🚀", "rocket.png"),
        ("⚡", "lightning.png"),
        ("🏆", "trophy.png"),
        ("👑", "crown.png"),
        ("🎉", "party.png"),
        ("👏", "clap.png"),
        ("⭐", "star.png"),
        ("👍", "thumbs_up.png"),
        ("🤔", "thinking.png"),
        ("😂", "laugh.png"),
        ("💀", "skull.png"),
        ("⚠", "warning.png"),
    ]
    for ch, fn in unicode_map:
        if ch in combined and (emojis_dir / fn).exists():
            return emojis_dir / fn

    low = combined.lower()
    kw_map = [
        (("breakup", "pain", "toxic", "betray", "hurt"), "broken_heart.png"),
        (("love", "heart", "stubborn", "soul", "couple", "wife", "relationship", "attraction", "crush", "kaadhal"), "red_heart.png"),
        (("universe", "manifest", "dream", "destiny", "magic", "shine", "angel"), "sparkles.png"),
        (("mind", "shock", "crazy", "secret", "truth", "insane"), "mind_blown.png"),
        (("think", "why", "question", "confused", "how", "wonder"), "thinking.png"),
        (("business", "startup", "company", "build", "grow", "scale"), "rocket.png"),
        (("money", "rich", "profit", "salary", "wealth", "lakh", "crore", "income"), "money_bag.png"),
        (("goal", "career", "success", "focus", "win", "achieve"), "target.png"),
        (("watch", "time", "casio"), "watch.png"),
        (("mother", "home", "family", "house", "parents"), "house.png"),
        (("idea", "learn", "lesson", "smart", "tips"), "bulb.png"),
        (("strong", "power", "hustle", "hard", "discipline", "consistency"), "muscle.png"),
        (("pray", "blessing", "faith", "god", "grace"), "prayer.png"),
    ]
    for kws, fn in kw_map:
        if any(k in low for k in kws) and (emojis_dir / fn).exists():
            return emojis_dir / fn

    for fallback_fn in ("fire.png", "sparkles.png", "red_heart.png"):
        if (emojis_dir / fallback_fn).exists():
            return emojis_dir / fallback_fn
    return None


def _load_pil_font(font_path: Path, size: int, weight: Optional[int] = None) -> Any:
    from PIL import ImageFont  # type: ignore

    try:
        font = ImageFont.truetype(str(font_path), size)
        if weight is not None:
            try:
                font.set_variation_by_axes([weight])
            except Exception:
                pass
        return font
    except Exception:
        return ImageFont.load_default()


def _parse_hex_rgb(hex_str: str, fallback: Tuple[int, int, int] = (255, 242, 0)) -> Tuple[int, int, int]:
    cleaned = str(hex_str or "").strip().lstrip("#")
    if len(cleaned) == 6:
        try:
            return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16))
        except Exception:
            pass
    return fallback


def _hex_to_ass_bgr(hex_str: str, fallback: str = "&H0000F2FF&") -> str:
    cleaned = str(hex_str or "").strip().lstrip("#")
    if len(cleaned) == 6:
        try:
            r, g, b = int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16)
            return f"&H00{b:02X}{g:02X}{r:02X}&"
        except Exception:
            pass
    return fallback


def build_ass_subtitles(
    timeline_words: List[Dict[str, Any]],
    style_id: str,
    ass_path: Path,
    safe_sub_y: Optional[int] = None,
    sub_scale: float = 1.0,
    accent_hex: str = "",
    allow_tamil_script: bool = False,
    subtitle_font_override: str = "",
    avoid_title_window: Optional[Tuple[float, float, int, int]] = None,
) -> bool:
    if not timeline_words:
        return False

    # Global Rule 1: Maximum 2 lines and 3-5 words per caption, natural phrase breaks, <=100ms drift,
    # bold high-contrast readability inside 9:16 Instagram safe zone (not bottom chrome or right action edge),
    # active word highlighted in accent color, reference caption font or app default Poppins Bold.
    ref_font_map = {
        "ref-3-kinetic": "Poppins",
        "ref-11-banner": "Poppins",
        "ref-header-banner": "Poppins",
        "ref-rounded-career": "Poppins",
        "ref-4-split": "Poppins",
        "ref-5-viral": "Poppins",
        "ref-kinetic-script": "Poppins",
        "ref-backseat-qa": "Montserrat Black",
        "ref-white-banner-2027": "Poppins",
        "ref-cardone-glow": "Montserrat Black",
    }
    fonts_dir_check = ass_path.parent.parent / "assets" / "fonts"
    f_name = subtitle_font_override.strip() or ref_font_map.get(style_id, "Poppins")
    is_cardone = style_id == "ref-cardone-glow"
    is_backseat = style_id == "ref-backseat-qa"
    s_sc = max(0.65, min(1.5, float(sub_scale or 1.0)))
    default_acc = "&H0014FF39&" if is_cardone else ("&H000084FF&" if style_id in ("ref-11-banner", "ref-header-banner", "ref-rounded-career") else "&H0000F2FF&")
    accent_ass = _hex_to_ass_bgr(accent_hex, default_acc)

    # Horizontal safe zone: pos(495, fixed_y) + MarginL=60, MarginR=185 -> keeps text cleanly left of right-edge Reels UI (x <= 895)
    safe_x = 505 if (is_cardone or is_backseat) else 495
    margin_l, margin_r = 60, (170 if (is_cardone or is_backseat) else 185)
    glow_style_line = ""
    if style_id == "ref-3-kinetic":
        font_sz = int(round(62 * s_sc))
        style_line = f"Style: Main,{f_name},{font_sz},&H00FFFFFF,{accent_ass},&H00000000,&HAA000000,1,0,0,0,100,100,1.2,0,1,5.5,2.5,5,{margin_l},{margin_r},0,1"
        fixed_y = max(1220, min(1510, int(safe_sub_y))) if safe_sub_y else 1360
    elif style_id in ("ref-11-banner", "ref-header-banner"):
        font_sz = int(round(66 * s_sc))
        style_line = f"Style: Main,{f_name},{font_sz},&H00FFFFFF,{accent_ass},&H00000000,&HAA000000,1,0,0,0,100,100,1.2,0,1,5.5,2.5,5,{margin_l},{margin_r},0,1"
        fixed_y = max(1280, min(1520, int(safe_sub_y))) if safe_sub_y else 1420
    elif style_id == "ref-rounded-career":
        font_sz = int(round(62 * s_sc))
        style_line = f"Style: Main,{f_name},{font_sz},&H00FFFFFF,{accent_ass},&H00000000,&HAA000000,1,0,0,0,100,100,1.2,0,1,5.5,2.5,5,{margin_l},{margin_r},0,1"
        fixed_y = max(1360, min(1520, int(safe_sub_y))) if safe_sub_y else 1495
    elif style_id == "ref-4-split":
        font_sz = int(round(60 * s_sc))
        style_line = f"Style: Main,{f_name},{font_sz},&H00FFFFFF,{accent_ass},&H00000000,&HCC000000,1,0,0,0,100,100,1.2,0,1,6,3,5,{margin_l},{margin_r},0,1"
        fixed_y = 960
    elif is_backseat:
        # Backseat Q&A reference: oversized crisp pure #FFFFFF Montserrat Black at chest level (true ~80-145px cap height)
        font_sz = int(round(114 * s_sc))
        bs_bold = 0 if f_name.lower() == "montserrat black" else 1
        style_line = f"Style: Main,{f_name},{font_sz},&H00FFFFFF,&H00FFFFFF,&H00000000,&H78000000,{bs_bold},0,0,0,100,100,-1.5,0,1,1.0,4.0,5,{margin_l},{margin_r},0,1"
        fixed_y = max(1250, min(1420, int(safe_sub_y))) if safe_sub_y else 1320
    elif is_cardone:
        # Cardone reference: huge wide Montserrat Black ALL-CAPS (~92pt ASS) at chest height with soft white/neon outer bloom glow
        font_sz = int(round(92 * s_sc))
        cardone_bold = 0 if f_name.lower() == "montserrat black" else 1
        glow_style_line = f"Style: Glow,{f_name},{font_sz},&H00FFFFFF,{accent_ass},&H00FFFFFF,&H00000000,{cardone_bold},0,0,0,100,100,1.2,0,1,7.5,0,5,{margin_l},{margin_r},0,1"
        style_line = f"Style: Main,{f_name},{font_sz},&H00FFFFFF,{accent_ass},&H24000000,&H00000000,{cardone_bold},0,0,0,100,100,1.2,0,1,1.2,0,5,{margin_l},{margin_r},0,1"
        fixed_y = max(1080, min(1240, int(safe_sub_y))) if safe_sub_y else 1140
    else:
        font_sz = int(round(64 * s_sc))
        style_line = f"Style: Main,{f_name},{font_sz},&H00FFFFFF,{accent_ass},&H00000000,&HB8000000,1,0,0,0,100,100,0.8,0,1,4.5,3.5,5,{margin_l},{margin_r},0,1"
        fixed_y = max(1220, min(1520, int(safe_sub_y))) if safe_sub_y else 1465

    header = "\n".join(filter(None, [
        "[Script Info]",
        "ScriptType: v4.00+",
        "PlayResX: 1080",
        "PlayResY: 1920",
        "WrapStyle: 2",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        glow_style_line,
        style_line,
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]))

    FILLER_NOISE_WORDS = {"uh", "um", "umm", "uhh", "er", "erm", "hm", "hmm", "aah", "ahh", "ah", "aahp"}
    canon_tanglish_cache: Dict[str, str] = {}
    raw_cleaned: List[Tuple[float, float, str, bool]] = []
    for w in timeline_words:
        raw_w = str(w.get("word", "")).strip()
        end_punct = bool(re.search(r"[.?!,]+$", raw_w))
        has_tamil = bool(re.search(r"[\u0B80-\u0BFF]", raw_w))
        if has_tamil and not allow_tamil_script:
            disp_w = tamil_to_tanglish(raw_w)
            disp_w = re.sub(r"[^\x20-\x7E]+", "", disp_w).strip().strip(".,;:")
            # Keep same exact spoken word spelling consistent across whole video (never merge distinct k/h stems)
            stem_k = re.sub(r"[^a-z]", "", disp_w.lower())
            if stem_k:
                stem_norm = stem_k
                if stem_norm in canon_tanglish_cache:
                    disp_w = canon_tanglish_cache[stem_norm]
                else:
                    canon_tanglish_cache[stem_norm] = disp_w
        else:
            disp_w = raw_w if allow_tamil_script else re.sub(r"[^\x20-\x7E]+", "", raw_w)
            disp_w = disp_w.strip().strip(".,;:")

        if not disp_w or not re.search(r"[A-Za-z0-9\u0B80-\u0BFF]", disp_w):
            continue
        low_k = re.sub(r"[^a-z\u0B80-\u0BFF']", "", disp_w.lower())
        if low_k in FILLER_NOISE_WORDS:
            continue
        ws_f, we_f = float(w["t_start"]), float(w["t_end"])
        # Collapse accidental immediate repeated stutter word
        if raw_cleaned and re.sub(r"[^a-z0-9]", "", raw_cleaned[-1][2].lower()) == re.sub(r"[^a-z0-9]", "", disp_w.lower()):
            p_st, _p_et, p_tx, _p_ep = raw_cleaned[-1]
            raw_cleaned[-1] = (p_st, max(_p_et, we_f), p_tx, end_punct or _p_ep)
            continue
        if style_id in ("ref-11-banner", "ref-header-banner", "ref-cardone-glow", "ref-5-viral", "ref-3-kinetic", "ref-4-split"):
            disp_w = disp_w.upper()
        raw_cleaned.append((ws_f, we_f, disp_w, end_punct))

    if not raw_cleaned:
        return False

    CLAUSE_BREAK_STARTERS = {
        "and", "but", "so", "if", "when", "where", "who", "what", "which", "that", "because",
        "aana", "illana", "appo", "ippo", "endru", "yenna",
    }
    NON_BREAKING_TRAILING = {
        "a", "an", "the", "to", "of", "in", "on", "at", "by", "for", "with", "from",
        "my", "your", "our", "their", "his", "her", "oru", "indha", "andha", "is", "are", "was",
    }

    # Pack into natural reel phrases: punchy 1-3 words for Cardone/Backseat, 3-5 words for standard styles
    max_words_chunk = 3 if (is_cardone or is_backseat) else 5
    max_chars_soft = 14 if is_backseat else (19 if is_cardone else 32)
    chunks: List[List[Tuple[float, float, str, bool]]] = []
    cur: List[Tuple[float, float, str, bool]] = []
    for idx_w, item in enumerate(raw_cleaned):
        if cur:
            gap_from_prev = item[0] - cur[-1][1]
            low_tok = re.sub(r"[^a-z']", "", item[2].lower())
            prev_end_p = cur[-1][3]
            tot_chars = sum(len(x[2]) for x in cur) + len(cur) + len(item[2])
            should_cut = (
                gap_from_prev >= 0.24
                or prev_end_p
                or len(cur) >= max_words_chunk
                or (len(cur) >= (2 if (is_cardone or is_backseat) else 3) and (tot_chars > max_chars_soft or low_tok in CLAUSE_BREAK_STARTERS))
            )
            # Avoid leaving a trailing preposition/article as last word when 1 more word fits
            if should_cut and gap_from_prev < 0.24 and not prev_end_p and len(cur) < max_words_chunk:
                last_low = re.sub(r"[^a-z']", "", cur[-1][2].lower())
                if last_low in NON_BREAKING_TRAILING and tot_chars <= (18 if is_backseat else (24 if is_cardone else 36)):
                    should_cut = False
            if should_cut:
                chunks.append(cur)
                cur = []
        cur.append(item)
    if cur:
        chunks.append(cur)

    # Merge stray tiny trailing 1-word chunk onto previous chunk if within budget and continuous speech
    merged_chunks: List[List[Tuple[float, float, str, bool]]] = []
    for ch in chunks:
        if merged_chunks and len(ch) == 1 and len(merged_chunks[-1]) < max_words_chunk and (ch[0][0] - merged_chunks[-1][-1][1]) < 0.20:
            merged_chunks[-1].extend(ch)
        else:
            merged_chunks.append(ch)

    def _format_two_lines(words_txt: List[str], active_idx: int, glow_pass: bool = False) -> str:
        if is_backseat:
            # Backseat Q&A: stacked small italic setup over huge bold focal hero when 2-word punch pair, else crisp pure #FFFFFF
            if len(words_txt) == 2:
                w0, w1 = words_txt[0], words_txt[1]
                k1 = re.sub(r"[^a-z]", "", w1.lower())
                is_hero_pair = len(w0) <= 7 and (any(c.isdigit() for c in w1) or w1.endswith(("?", "!")) or k1 in TRIGGER_KEYWORDS)
                if is_hero_pair:
                    sm_sz = int(round(92 * s_sc))
                    lg_sz = int(round(192 * s_sc))
                    return rf"{{\c&H00FFFFFF&\fs{sm_sz}\i1\fsp-0.5}}{w0}{{\r}}\N{{\c&H00FFFFFF&\fs{lg_sz}\i0\fsp-2.5}}{w1}{{\r}}"
            bs_sz = int(round((152 if len(words_txt) == 1 else (122 if len(words_txt) == 2 else 102)) * s_sc))
            styled_bs = []
            for wi, wtxt in enumerate(words_txt):
                if wi == active_idx and accent_hex:
                    styled_bs.append(rf"{{\c{accent_ass}\fs{bs_sz}\bord1.2}}{wtxt}{{\r}}")
                elif wi == active_idx:
                    styled_bs.append(rf"{{\c&H00FFFFFF&\fs{bs_sz}\bord1.2}}{wtxt}{{\r}}")
                else:
                    styled_bs.append(rf"{{\c&H00FFFFFF&\fs{bs_sz}\bord0.8}}{wtxt}{{\r}}")
            if len(styled_bs) <= 1 or sum(len(w) for w in words_txt) + len(words_txt) <= 12:
                return " ".join(styled_bs)
            best_sp = max(1, len(styled_bs) // 2)
            return " ".join(styled_bs[:best_sp]) + r"\N" + " ".join(styled_bs[best_sp:])

        styled_words: List[str] = []
        for wi, wtxt in enumerate(words_txt):
            clean_k = re.sub(r"[^a-z]", "", wtxt.lower())
            is_active = (wi == active_idx)
            is_kw = (clean_k in TRIGGER_KEYWORDS or any(c.isdigit() for c in wtxt))
            if is_cardone:
                use_neon = is_active and (is_kw or len(words_txt) >= 2)
                if glow_pass:
                    if use_neon:
                        styled_words.append(rf"{{\c{accent_ass}\3c{accent_ass}\3a&H60&\bord8\blur12}}{wtxt}{{\r}}")
                    else:
                        styled_words.append(rf"{{\c&H00FFFFFF&\3c&H00FFFFFF&\3a&H6C&\bord6.5\blur10}}{wtxt}{{\r}}")
                else:
                    if use_neon:
                        styled_words.append(rf"{{\c{accent_ass}\3c&H20000000&\bord1.2}}{wtxt}{{\r}}")
                    else:
                        styled_words.append(rf"{{\c&H00FFFFFF&\3c&H24000000&\bord1.0}}{wtxt}{{\r}}")
            elif is_active:
                styled_words.append(rf"{{\c{accent_ass}\bord5.2}}{wtxt}{{\r}}")
            elif is_kw:
                styled_words.append(rf"{{\c&H00E8F8FF&\bord4.5}}{wtxt}{{\r}}")
            else:
                styled_words.append(rf"{{\c&H00FFFFFF&\bord4.5}}{wtxt}")

        if len(styled_words) <= 1 or (len(styled_words) <= 2 and sum(len(w) for w in words_txt) + len(words_txt) <= (12 if is_cardone else 19)) or sum(len(w) for w in words_txt) + len(words_txt) <= (12 if is_cardone else 19):
            return " ".join(styled_words)

        # Find natural split point near middle into max 2 lines without stranding prepositions/articles on Line 1
        best_split = (len(styled_words) + 1) // 2
        best_pen = 999
        for sp in range(1, len(styled_words)):
            l1_chars = sum(len(w) for w in words_txt[:sp]) + max(0, sp - 1)
            l2_chars = sum(len(w) for w in words_txt[sp:]) + max(0, len(words_txt) - sp - 1)
            end1_low = re.sub(r"[^a-z']", "", words_txt[sp - 1].lower())
            pen = abs(l1_chars - l2_chars) + (18 if end1_low in NON_BREAKING_TRAILING else 0)
            if pen < best_pen:
                best_pen = pen
                best_split = sp
        return " ".join(styled_words[:best_split]) + r"\N" + " ".join(styled_words[best_split:])

    # Per-word active highlight events strictly locked to acoustic onset/offset (max drift <= 100ms, never lingers after speech)
    word_events_raw: List[Tuple[int, int, List[str], int, float]] = []
    for ch in merged_chunks:
        w_texts = [x[2] for x in ch]
        for wi, (ws_f, we_f, _tx, _ep) in enumerate(ch):
            nxt_gap = (ch[wi + 1][0] - we_f) if wi + 1 < len(ch) else 9.0
            word_events_raw.append((
                max(0, int(round(ws_f * 100))),
                max(int(round(ws_f * 100)) + 8, int(round(we_f * 100))),
                w_texts,
                wi,
                nxt_gap,
            ))

    timed_rows: List[Tuple[int, int, str, str]] = []
    n_tot = len(word_events_raw)
    for ti, (st_cs, raw_et_cs, w_texts, active_idx, _gap_in_ch) in enumerate(word_events_raw):
        if timed_rows:
            p_st, p_et, p_txt, p_glow = timed_rows[-1]
            if st_cs < p_et:
                if st_cs >= p_st + 3:
                    timed_rows[-1] = (p_st, st_cs, p_txt, p_glow)
                else:
                    st_cs = p_st + 3
                    raw_et_cs = max(st_cs + 6, raw_et_cs)
                    timed_rows[-1] = (p_st, st_cs, p_txt, p_glow)
        if ti + 1 < n_tot:
            nxt_st_cs = word_events_raw[ti + 1][0]
            gap_cs = nxt_st_cs - raw_et_cs
            # Tight hold: <= 40ms into brief pause so caption NEVER stays up after voice stops (max drift <= 50ms)
            hold_end = raw_et_cs + min(4, max(0, gap_cs - 1))
            if nxt_st_cs > st_cs + 3:
                et_cs = min(nxt_st_cs, max(st_cs + 6, hold_end))
            else:
                et_cs = max(st_cs + 6, raw_et_cs)
        else:
            et_cs = max(st_cs + 8, raw_et_cs + 3)

        body = _format_two_lines(w_texts, active_idx, glow_pass=False)
        glow_body = _format_two_lines(w_texts, active_idx, glow_pass=True) if is_cardone else ""
        timed_rows.append((st_cs, et_cs, body, glow_body))

    events: List[str] = []
    for st_cs, et_cs, body, glow_body in timed_rows:
        use_y = fixed_y
        if avoid_title_window is not None:
            t0_w, t1_w, ty0, ty1 = avoid_title_window
            ev_s = st_cs / 100.0
            ev_e = et_cs / 100.0
            if ev_s < t1_w and ev_e > t0_w:
                # Prevent any vertical overlap between 0:00-0:03 hook title and subtitles
                sub_top = use_y - 85
                sub_bot = use_y + 85
                if not (sub_bot < ty0 - 18 or sub_top > ty1 + 18):
                    shifted_y = max(use_y, min(1545, ty1 + 100))
                    if shifted_y - 85 > ty1 + 10:
                        use_y = shifted_y
                    elif ev_e > t1_w + 0.10:
                        st_cs = max(st_cs, int(round(t1_w * 100)) + 2)
                    else:
                        use_y = min(1555, max(use_y, ty1 + 95))
        if is_cardone and glow_body:
            events.append(
                f"Dialogue: 0,{ass_time_cs(st_cs)},{ass_time_cs(et_cs)},Glow,,0,0,0,,{{\\an5\\pos({safe_x},{use_y})\\fad(12,12)}}{glow_body}"
            )
            events.append(
                f"Dialogue: 1,{ass_time_cs(st_cs)},{ass_time_cs(et_cs)},Main,,0,0,0,,{{\\an5\\pos({safe_x},{use_y})\\fad(12,12)}}{body}"
            )
        else:
            events.append(
                f"Dialogue: 0,{ass_time_cs(st_cs)},{ass_time_cs(et_cs)},Main,,0,0,0,,{{\\an5\\pos({safe_x},{use_y})\\fad(15,15)}}{body}"
            )
    if not events:
        return False
    ass_path.write_text(header + "\n" + "\n".join(events) + "\n", encoding="utf-8")
    return True


def esc_ffmpeg(path_or_text: str) -> str:
    return (
        path_or_text.replace("\\", "\\\\")
        .replace(":", "\\:")
        .replace("'", "\\'")
        .replace("%", "\\%")
    )


def _compute_subject_crop(
    src_w: int,
    src_h: int,
    target_w: int,
    target_h: int,
    cx: Optional[float],
    cy: Optional[float],
    zoom: float = 1.0,
) -> Tuple[int, int, int, int]:
    sw = max(2, src_w & ~1)
    sh = max(2, src_h & ~1)
    t_aspect = target_w / float(target_h)
    s_aspect = sw / float(sh)
    z = max(1.0, min(1.5, float(zoom)))

    if s_aspect > t_aspect + 0.02:
        ch = max(240, int(round(sh / z)) & ~1)
        cw = min(sw, max(320, int(round(ch * t_aspect)) & ~1))
        center_x = sw / 2.0 if cx is None else cx
        center_y = sh * 0.36 if cy is None else cy
        x0 = max(0, min(sw - cw, int(round(center_x - cw / 2.0)) & ~1))
        y0 = max(0, min(sh - ch, int(round(center_y - ch * 0.29)) & ~1))
    elif s_aspect < t_aspect - 0.02:
        cw = max(240, int(round(sw / z)) & ~1)
        ch = min(sh, max(240, int(round(cw / t_aspect)) & ~1))
        center_x = sw / 2.0 if cx is None else cx
        center_y = sh * 0.42 if cy is None else cy
        x0 = max(0, min(sw - cw, int(round(center_x - cw / 2.0)) & ~1))
        y0 = max(0, min(sh - ch, int(round(center_y - ch * 0.34)) & ~1))
    else:
        cw = max(240, int(round(sw / z)) & ~1)
        ch = max(240, int(round(sh / z)) & ~1)
        center_x = sw / 2.0 if cx is None else cx
        center_y = sh / 2.0 if cy is None else cy
        x0 = max(0, min(sw - cw, int(round(center_x - cw / 2.0)) & ~1))
        y0 = max(0, min(sh - ch, int(round(center_y - ch * 0.33)) & ~1))
    return cw, ch, x0, y0


def build_style_overlay_pngs(
    *,
    style_id: str,
    banner_title: str,
    total_timeline_dur: float,
    hook_end_t: float,
    reel_dir: Path,
    tmp_dir: Path,
    reel_index: int,
    safe_text_top_y: Optional[int] = None,
    full_text: str = "",
    title_scale: float = 1.0,
    title_y_offset: int = 0,
    accent_hex: str = "",
    title_text_hex: str = "",
    title_bg_hex: str = "",
    allow_tamil_script: bool = False,
) -> Tuple[List[Tuple[Path, float, float, bool]], Optional[float], Dict[str, Any]]:
    """
    Creates RGBA PNG overlays including the mandatory 0:00-0:03 Hook Title (Rule 1B) in upper-middle
    safe zone without covering faces or subtitles, plus reference structural mattes/vignettes.
    Returns ([(png_path, t_start, t_end, is_hook_title), ...], optional_sticker_pop_time, hook_meta).
    """
    overlays: List[Tuple[Path, float, float, bool]] = []
    sticker_pop_t: Optional[float] = None
    hook_t1 = round(min(max(0.5, total_timeline_dur), 3.000), 3)
    anim_d = round(min(0.25, hook_t1 * 0.2), 3)

    clean_inp_title = re.sub(r"\s+", " ", banner_title or "").strip()
    if not allow_tamil_script and re.search(r"[\u0B80-\u0BFF]", clean_inp_title):
        clean_inp_title = tamil_to_tanglish(clean_inp_title)
        clean_inp_title = re.sub(r"[^\x20-\x7E]+", "", clean_inp_title).strip()
    if not clean_inp_title:
        clean_inp_title = "The Real Reason Behind This"
    # Keep default auto-generated titles within 8 words; wrap multi-line cleanly inside safe box
    t_words = clean_inp_title.split()
    if len(t_words) > 8:
        clean_inp_title = " ".join(t_words[:8])

    default_hook_meta: Dict[str, Any] = {
        "text": clean_inp_title,
        "t0": 0.0,
        "t1": hook_t1,
        "x0": 60,
        "y0": 240,
        "x1": 900,
        "y1": 420,
        "animIn": anim_d,
        "animOut": anim_d,
        "styleId": style_id,
    }
    try:
        from PIL import Image, ImageDraw, ImageFont  # type: ignore
    except Exception:
        return overlays, None, default_hook_meta

    fonts_dir = reel_dir / "assets" / "fonts"
    emojis_dir = reel_dir / "assets" / "emojis"
    has_indic = bool(re.search(r"[\u0900-\u0DFF]", clean_inp_title))

    poppins_bold = fonts_dir / "Poppins-Bold.ttf"
    font_sans_path = fonts_dir / ("NotoSansTamil-Bold.ttf" if has_indic else "Anton-Regular.ttf")
    if not font_sans_path.exists():
        font_sans_path = fonts_dir / "Anton-Regular.ttf"
    font_serif_it_path = fonts_dir / "PlayfairDisplay-Italic.ttf"
    if has_indic or not font_serif_it_path.exists():
        font_serif_it_path = font_sans_path
    bold_candidates = [
        poppins_bold,
        Path(r"C:\Windows\Fonts\arialbd.ttf"),
        Path(r"C:\Windows\Fonts\impact.ttf"),
        Path("/System/Library/Fonts/Supplemental/Arial Bold.ttf"),
        fonts_dir / "Anton-Regular.ttf",
    ]
    font_bold_path = font_sans_path if has_indic else next((p for p in bold_candidates if p.exists()), font_sans_path)

    accent_rgb = _parse_hex_rgb(accent_hex, (255, 242, 0))
    txt_rgb = _parse_hex_rgb(title_text_hex, (255, 255, 255))
    bg_rgb = _parse_hex_rgb(title_bg_hex, (10, 10, 10))
    t_sc = max(0.65, min(1.5, float(title_scale or 1.0)))

    def load_font(p: Path, sz: int) -> Any:
        try:
            return ImageFont.truetype(str(p), sz)
        except Exception:
            return ImageFont.load_default()

    emoji_file = _pick_emoji_path(emojis_dir, clean_inp_title, full_text) or (emojis_dir / "fire.png")
    safe_top_base = max(230, min(880, int(safe_text_top_y))) if safe_text_top_y else 250
    safe_top_base = max(220, min(920, safe_top_base + int(title_y_offset or 0)))

    def _split_clean_two_lines(text_s: str, max_line_w: int, draw: Any, font_p: Path, hi_sz: int, lo_sz: int) -> Tuple[Any, List[str], int]:
        words_l = text_s.split()
        best_font = load_font(font_p, lo_sz)
        best_lines = [text_s]
        for sz in range(hi_sz, lo_sz - 1, -2):
            f_try = load_font(font_p, sz)
            bb1 = draw.textbbox((0, 0), text_s, font=f_try)
            if (bb1[2] - bb1[0]) <= max_line_w:
                return f_try, [text_s], sz
            if len(words_l) >= 3:
                mid = (len(words_l) + 1) // 2
                l1, l2 = " ".join(words_l[:mid]), " ".join(words_l[mid:])
                w1 = draw.textbbox((0, 0), l1, font=f_try)[2] - draw.textbbox((0, 0), l1, font=f_try)[0]
                w2 = draw.textbbox((0, 0), l2, font=f_try)[2] - draw.textbbox((0, 0), l2, font=f_try)[0]
                if max(w1, w2) <= max_line_w:
                    return f_try, [l1, l2], sz
        if len(words_l) >= 3:
            mid = (len(words_l) + 1) // 2
            best_lines = [" ".join(words_l[:mid]), " ".join(words_l[mid:])]
        return best_font, best_lines, lo_sz

    def _build_pill_hook_card(
        out_name: str,
        box_fill: Tuple[int, int, int, int],
        primary_col: Tuple[int, int, int, int],
        hi_col: Tuple[int, int, int, int],
        border_col: Optional[Tuple[int, int, int, int]],
        anchor_y: int,
        font_p: Path,
        uppercase: bool = False,
        corner_radius: int = 20,
        max_hi_sz: int = 56,
        stroke_w: int = 2,
    ) -> Dict[str, Any]:
        t_png = tmp_dir / out_name
        im = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
        draw = ImageDraw.Draw(im)
        disp = clean_inp_title.upper() if uppercase else clean_inp_title
        f_obj, lines_c, _ = _split_clean_two_lines(
            disp, 800, draw, font_p, int(round(max_hi_sz * t_sc)), int(round(32 * t_sc))
        )
        # Pick highlight word per line (longest trigger/non-trivial token)
        line_metrics = []
        max_lw = 0
        tot_lh = 0
        for ln in lines_c:
            bb = draw.textbbox((0, 0), ln, font=f_obj)
            lw = bb[2] - bb[0]
            lh = max(34, bb[3] - bb[1])
            line_metrics.append((ln, lw, lh, bb[1]))
            max_lw = max(max_lw, lw)
            tot_lh += lh
        line_gap = 12 if len(lines_c) > 1 else 0
        box_w = min(870, max(360, max_lw + 68))
        box_h = tot_lh + line_gap * max(0, len(lines_c) - 1) + 42
        # Keep strictly inside horizontal 9:16 safe zone (x <= 910 avoids Reels right-edge icons)
        bx0 = max(55, min(910 - box_w, (980 - box_w) // 2))
        bx1 = bx0 + box_w
        by0 = max(210, min(960, anchor_y))
        by1 = by0 + box_h
        draw.rounded_rectangle([(bx0, by0), (bx1, by1)], radius=corner_radius, fill=box_fill, outline=border_col, width=3 if border_col else 0)

        cy = by0 + 20
        box_lum = 0.299 * box_fill[0] + 0.587 * box_fill[1] + 0.114 * box_fill[2]
        outline_col = (255, 255, 255, 220) if box_lum > 180 else (0, 0, 0, 240)
        for li, (ln, lw, lh, top_b) in enumerate(line_metrics):
            toks = ln.split()
            hi_wi = max(range(len(toks)), key=lambda i: (3 if re.sub(r"[^a-z]", "", toks[i].lower()) in TRIGGER_KEYWORDS else 0) + len(toks[i])) if toks else 0
            x_cur = bx0 + (box_w - lw) // 2
            y_draw = cy - top_b
            for wi, tk in enumerate(toks):
                piece = tk + (" " if wi < len(toks) - 1 else "")
                fill_c = hi_col if (len(lines_c) == 1 and wi == hi_wi) or (len(lines_c) > 1 and li == len(lines_c) - 1) else primary_col
                if stroke_w > 0:
                    draw.text((x_cur + 2, y_draw + 3), piece, font=f_obj, fill=outline_col)
                    draw.text((x_cur, y_draw), piece, font=f_obj, fill=fill_c, stroke_width=stroke_w, stroke_fill=outline_col)
                else:
                    draw.text((x_cur, y_draw), piece, font=f_obj, fill=fill_c)
                pbb = draw.textbbox((0, 0), piece, font=f_obj)
                x_cur += (pbb[2] - pbb[0])
            cy += lh + line_gap

        im.save(t_png)
        overlays.append((t_png, 0.0, hook_t1, True))
        return {
            "text": clean_inp_title,
            "t0": 0.0,
            "t1": hook_t1,
            "x0": bx0,
            "y0": by0,
            "x1": bx1,
            "y1": by1,
            "animIn": anim_d,
            "animOut": anim_d,
            "styleId": style_id,
        }

    if style_id == "ref-3-kinetic":
        grad_p = tmp_dir / f"ov_ref3_grad_{reel_index}.png"
        gim = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
        gdraw = ImageDraw.Draw(gim)
        for y in range(1174, 1265):
            alpha = int(255 * ((y - 1174) / 90.0))
            gdraw.line([(0, y), (1080, y)], fill=(0, 0, 0, alpha))
        gim.save(grad_p)
        overlays.append((grad_p, 0.0, total_timeline_dur, False))
        # Upper black letterbox bar hook title (0:00-0:03 only)
        h_meta = _build_pill_hook_card(
            f"ov_ref3_hook_{reel_index}.png",
            box_fill=(12, 12, 12, 235),
            primary_col=(255, 255, 255, 255),
            hi_col=(*accent_rgb, 255),
            border_col=(*accent_rgb, 185),
            anchor_y=360,
            font_p=font_bold_path,
            uppercase=False,
        )
        return overlays, None, h_meta

    if style_id in ("ref-11-banner", "ref-header-banner"):
        bg_rgba = (*bg_rgb, 250) if (title_bg_hex and title_bg_hex.upper() != "#0A0A0A") else ((255, 132, 0, 252) if style_id == "ref-11-banner" else (234, 130, 7, 252))
        ban_p = tmp_dir / f"ov_banner_{reel_index}.png"
        bim = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
        bdraw = ImageDraw.Draw(bim)
        by0, by1 = 385, 535
        bdraw.rectangle([(40, by0), (960, by1)], fill=bg_rgba, outline=(0, 0, 0, 255), width=3)

        emoji_img = None
        if emoji_file.exists():
            try:
                emoji_img = Image.open(emoji_file).convert("RGBA").resize((52, 52), Image.Resampling.LANCZOS)
            except Exception:
                emoji_img = None

        f_obj, lines_b, _ = _split_clean_two_lines(clean_inp_title, 780, bdraw, font_bold_path, 62, 34)
        line_hs = [max(36, bdraw.textbbox((0, 0), ln, font=f_obj)[3] - bdraw.textbbox((0, 0), ln, font=f_obj)[1]) for ln in lines_b]
        tot_h = sum(line_hs) + max(0, len(lines_b) - 1) * 8
        cy = by0 + (by1 - by0 - tot_h) // 2
        b_lum = 0.299 * bg_rgba[0] + 0.587 * bg_rgba[1] + 0.114 * bg_rgba[2]
        t_fill = (10, 10, 10, 255) if b_lum > 110 else (*txt_rgb, 255)
        max_w_b = 0
        for ln, lh in zip(lines_b, line_hs):
            bb = bdraw.textbbox((0, 0), ln, font=f_obj)
            tw = bb[2] - bb[0]
            max_w_b = max(max_w_b, tw)
            sx = 40 + (920 - tw) // 2
            bdraw.text((sx, cy - bb[1]), ln, font=f_obj, fill=t_fill)
            cy += lh + 8
        if emoji_img is not None:
            bim.alpha_composite(emoji_img, (min(895, 40 + (920 + max_w_b) // 2 + 12), by0 + (by1 - by0 - 52) // 2))
        bim.save(ban_p)
        overlays.append((ban_p, 0.0, hook_t1, True))
        return overlays, None, {
            "text": clean_inp_title, "t0": 0.0, "t1": hook_t1,
            "x0": 40, "y0": by0, "x1": 960, "y1": by1,
            "animIn": anim_d, "animOut": anim_d, "styleId": style_id,
        }

    if style_id == "ref-rounded-career":
        # Static black cutout mask stays for the reel; hook title appears 0:00-0:03 only
        rc_p = tmp_dir / f"ov_rounded_{reel_index}.png"
        rim = Image.new("RGBA", (1080, 1920), (0, 0, 0, 255))
        mask = Image.new("L", (1080, 1920), 255)
        mdraw = ImageDraw.Draw(mask)
        mdraw.rounded_rectangle([(45, 520), (1035, 1480)], radius=90, fill=0)
        rim.putalpha(mask)
        rim.save(rc_p)
        overlays.append((rc_p, 0.0, total_timeline_dur, False))

        rc_title_p = tmp_dir / f"ov_rounded_title_{reel_index}.png"
        tim = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
        rdraw = ImageDraw.Draw(tim)
        anton_p = fonts_dir / "Anton-Regular.ttf"
        hdr_font_p = anton_p if anton_p.exists() else font_bold_path
        f_hdr, lines_r, _ = _split_clean_two_lines(clean_inp_title.upper(), 820, rdraw, hdr_font_p, 74, 40)
        acc_c = (*accent_rgb, 255) if accent_hex else (234, 130, 7, 255)
        if len(lines_r) == 1:
            rdraw.text((500, 395), lines_r[0], font=f_hdr, fill=acc_c, stroke_width=6, stroke_fill=(0, 0, 0, 255), anchor="mm")
        else:
            rdraw.text((500, 345), lines_r[0], font=f_hdr, fill=(255, 255, 255, 255), stroke_width=6, stroke_fill=(0, 0, 0, 255), anchor="mm")
            rdraw.text((500, 430), lines_r[1], font=f_hdr, fill=acc_c, stroke_width=6, stroke_fill=(0, 0, 0, 255), anchor="mm")
        tim.save(rc_title_p)
        overlays.append((rc_title_p, 0.0, hook_t1, True))
        return overlays, None, {
            "text": clean_inp_title, "t0": 0.0, "t1": hook_t1,
            "x0": 60, "y0": 290, "x1": 940, "y1": 480,
            "animIn": anim_d, "animOut": anim_d, "styleId": style_id,
        }

    if style_id == "ref-4-split":
        h_meta = _build_pill_hook_card(
            f"ov_split_{reel_index}.png",
            box_fill=(10, 10, 10, 232),
            primary_col=(255, 255, 255, 255),
            hi_col=(255, 215, 0, 255) if not accent_hex else (*accent_rgb, 255),
            border_col=(255, 255, 255, 255),
            anchor_y=860,
            font_p=font_bold_path,
            uppercase=False,
        )
        return overlays, None, h_meta

    if style_id == "ref-kinetic-script":
        vig_png = tmp_dir / f"ov_kinetic_vig_{reel_index}.png"
        vim = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
        vdraw = ImageDraw.Draw(vim)
        for y in range(0, 220):
            alpha = int(95 * ((220 - y) / 220.0) ** 1.4)
            vdraw.line([(0, y), (1080, y)], fill=(0, 0, 0, alpha))
        for y in range(1100, 1920):
            alpha = int(150 * ((y - 1100) / 820.0) ** 1.15)
            vdraw.line([(0, y), (1080, y)], fill=(0, 0, 0, alpha))
        vim.save(vig_png)
        overlays.append((vig_png, 0.0, total_timeline_dur, False))

        clean_title = re.sub(r"[\U00010000-\U0010ffff\u2600-\u27BF]+", "", clean_inp_title).strip()
        raw_words = [w for w in clean_title.split() if w]
        if raw_words:
            script_font_p = (
                fonts_dir / "DancingScript-Bold.ttf"
                if (fonts_dir / "DancingScript-Bold.ttf").exists()
                else (fonts_dir / "Satisfy-Regular.ttf" if (fonts_dir / "Satisfy-Regular.ttf").exists() else font_bold_path)
            )
            sans_font_p = (
                fonts_dir / "Poppins-Regular.ttf"
                if (fonts_dir / "Poppins-Regular.ttf").exists()
                else (fonts_dir / "Montserrat-Regular.ttf" if (fonts_dir / "Montserrat-Regular.ttf").exists() else font_bold_path)
            )
            serif_font_p = (
                fonts_dir / "PlayfairDisplay-Bold.ttf"
                if (fonts_dir / "PlayfairDisplay-Bold.ttf").exists()
                else (fonts_dir / "DMSerifDisplay-Regular.ttf" if (fonts_dir / "DMSerifDisplay-Regular.ttf").exists() else font_serif_it_path)
            )
            if has_indic:
                script_font_p = font_sans_path
                sans_font_p = font_sans_path
                serif_font_p = font_sans_path

            hero_idx = 0
            best_score = -1.0
            for wi, wtok in enumerate(raw_words):
                wk = re.sub(r"[^a-zA-Z]", "", wtok).lower()
                pos_bonus = 1.5 if 0 < wi <= max(1, len(raw_words) - 1) else 0.0
                trig_bonus = 8.0 if wk in TRIGGER_KEYWORDS else 0.0
                sc = trig_bonus + len(wk) * 0.6 + pos_bonus
                if len(raw_words) > 1 and wi == 0 and len(wk) <= 3:
                    sc -= 4.0
                if sc > best_score:
                    best_score = sc
                    hero_idx = wi

            lines_spec: List[Tuple[str, str]] = []
            before_words = raw_words[:hero_idx]
            hero_word = raw_words[hero_idx]
            after_words = raw_words[hero_idx + 1 :]
            if before_words:
                if len(before_words) == 1:
                    first_tok = before_words[0]
                    role0 = "sans" if len(first_tok) <= 3 else "script"
                    lines_spec.append((first_tok.title() if role0 == "script" else first_tok, role0))
                else:
                    if len(before_words[0]) >= 4:
                        lines_spec.append((before_words[0].title(), "script"))
                        lines_spec.append((" ".join(before_words[1:]), "sans"))
                    else:
                        lines_spec.append((" ".join(before_words), "sans"))
            lines_spec.append((hero_word.title() if not has_indic else hero_word, "serif_yellow"))
            if after_words:
                if len(after_words) >= 3:
                    lines_spec.append((" ".join(after_words[:-1]), "sans"))
                    lines_spec.append((after_words[-1].lower() if not has_indic else after_words[-1], "script_end"))
                else:
                    end_s = " ".join(after_words)
                    lines_spec.append((end_s.lower() if len(after_words) == 1 and not has_indic else end_s, "script_end"))

            hook_png = tmp_dir / f"ov_kinetic_hook_{reel_index}.png"
            him = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
            shad_layer = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
            fg_layer = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
            hdraw = ImageDraw.Draw(fg_layer)
            sdraw = ImageDraw.Draw(shad_layer)

            emoji_px = max(52, min(110, int(round(82 * t_sc))))
            emoji_im = None
            if emoji_file.exists():
                try:
                    emoji_im = Image.open(emoji_file).convert("RGBA").resize((emoji_px, emoji_px), Image.Resampling.LANCZOS)
                except Exception:
                    emoji_im = None

            def _fit_role_font(text_s: str, role: str, max_w: int) -> Tuple[Any, int, int]:
                if role in ("script", "script_end"):
                    hi, lo = max(62, int(round(112 * t_sc))), max(44, int(round(68 * t_sc)))
                    p, w_ax, sz_rng = script_font_p, 700, range(hi, lo - 1, -6)
                elif role == "serif_yellow":
                    hi, lo = max(68, int(round(124 * t_sc))), max(48, int(round(74 * t_sc)))
                    p, w_ax, sz_rng = serif_font_p, 700, range(hi, lo - 1, -6)
                else:
                    hi, lo = max(36, int(round(64 * t_sc))), max(28, int(round(40 * t_sc)))
                    p, w_ax, sz_rng = sans_font_p, None, range(hi, lo - 1, -2)
                chosen = _load_pil_font(p, list(sz_rng)[-1], w_ax)
                tw_r, th_r = 0, 52
                for sz in sz_rng:
                    cand = _load_pil_font(p, sz, w_ax)
                    bb = hdraw.textbbox((0, 0), text_s, font=cand)
                    cw_b = bb[2] - bb[0]
                    ch_b = bb[3] - bb[1]
                    chosen, tw_r, th_r = cand, cw_b, ch_b
                    if cw_b <= max_w:
                        break
                return chosen, tw_r, th_r

            rendered_lines: List[Tuple[str, str, Any, int, int, int, int]] = []
            has_after_line = any(r == "script_end" for _, r in lines_spec)
            for ltext, lrole in lines_spec:
                attach_emoji = (emoji_im is not None) and (
                    lrole == "script_end" or (lrole == "serif_yellow" and not has_after_line)
                )
                max_avail_w = (820 - emoji_px - 20) if attach_emoji else 820
                f_obj, tw_l, th_l = _fit_role_font(ltext, lrole, max_avail_w)
                bb0 = hdraw.textbbox((0, 0), ltext, font=f_obj)
                rendered_lines.append((ltext, lrole, f_obj, tw_l, th_l, bb0[0], bb0[1]))

            line_gap = 14
            total_block_h = sum(r[4] + line_gap for r in rendered_lines)
            top_anchor = max(220, min(920, safe_top_base))
            if top_anchor + total_block_h > 1060 and safe_top_base > 400:
                top_anchor = max(720, 1060 - total_block_h)

            max_line_w = max([r[3] for r in rendered_lines] or [320])
            pill_w = min(870, max_line_w + 90)
            pill_x0 = max(55, (980 - pill_w) // 2)
            sdraw.rounded_rectangle(
                [(pill_x0, top_anchor - 18), (pill_x0 + pill_w, top_anchor + total_block_h + 10)],
                radius=22,
                fill=(*bg_rgb, 155),
            )

            cur_y = top_anchor
            for ltext, lrole, f_obj, tw_l, th_l, bx0, by0 in rendered_lines:
                attach_emoji = (emoji_im is not None) and (
                    lrole == "script_end" or (lrole == "serif_yellow" and not has_after_line)
                )
                em_w = (emoji_px + 14) if attach_emoji else 0
                lx = max(65, (980 - (tw_l + em_w)) // 2) - bx0
                ly = cur_y - by0
                fill_col = (*accent_rgb, 255) if lrole == "serif_yellow" else (*txt_rgb, 255)
                sdraw.text((lx + 3, ly + 5), ltext, font=f_obj, fill=(0, 0, 0, 245), stroke_width=5, stroke_fill=(0, 0, 0, 245))
                hdraw.text(
                    (lx, ly), ltext, font=f_obj, fill=fill_col,
                    stroke_width=2, stroke_fill=(10, 10, 10, 230),
                )
                if attach_emoji and emoji_im is not None:
                    ex = min(900 - emoji_px, lx + bx0 + tw_l + 14)
                    ey = cur_y + max(0, (th_l - emoji_px) // 2)
                    fg_layer.alpha_composite(emoji_im, (ex, ey))
                cur_y += th_l + line_gap

            try:
                from PIL import ImageFilter  # type: ignore

                shad_layer = shad_layer.filter(ImageFilter.GaussianBlur(radius=6))
            except Exception:
                pass
            him = Image.alpha_composite(him, shad_layer)
            him = Image.alpha_composite(him, fg_layer)
            him.save(hook_png)
            overlays.append((hook_png, 0.0, hook_t1, True))
            return overlays, None, {
                "text": clean_inp_title, "t0": 0.0, "t1": hook_t1,
                "x0": pill_x0, "y0": top_anchor - 18,
                "x1": pill_x0 + pill_w, "y1": top_anchor + total_block_h + 10,
                "animIn": anim_d, "animOut": anim_d, "styleId": style_id,
            }

        return overlays, None, default_hook_meta

    if style_id == "ref-backseat-qa":
        bs_font_p = (
            fonts_dir / "Montserrat-Black.ttf"
            if (fonts_dir / "Montserrat-Black.ttf").exists() and not has_indic
            else font_bold_path
        )
        bs_txt = (*_parse_hex_rgb(title_text_hex, (255, 255, 255)), 255) if title_text_hex else (255, 255, 255, 255)
        bs_bg = (*_parse_hex_rgb(title_bg_hex, (12, 12, 12)), 165) if (title_bg_hex and title_bg_hex.upper() != "#0A0A0A") else (12, 12, 12, 165)
        bs_anchor_y = max(195, safe_top_base - 40) if safe_top_base <= 310 else min(860, max(730, safe_top_base))
        h_meta = _build_pill_hook_card(
            f"ov_backseat_{reel_index}.png",
            box_fill=bs_bg,
            primary_col=bs_txt,
            hi_col=(*accent_rgb, 255) if accent_hex else (255, 255, 255, 255),
            border_col=None,
            anchor_y=bs_anchor_y,
            font_p=bs_font_p,
            uppercase=False,
            corner_radius=14,
            max_hi_sz=58,
            stroke_w=2,
        )
        return overlays, None, h_meta

    if style_id == "ref-cardone-glow":
        cardone_font_p = (
            fonts_dir / "Montserrat-Black.ttf"
            if (fonts_dir / "Montserrat-Black.ttf").exists() and not has_indic
            else font_bold_path
        )
        cardone_yellow = _parse_hex_rgb(title_text_hex, (255, 242, 0)) if title_text_hex else (255, 242, 0)
        cardone_bg = (*_parse_hex_rgb(title_bg_hex, (6, 6, 6)), 250) if (title_bg_hex and title_bg_hex.upper() != "#0A0A0A") else (6, 6, 6, 250)
        cardone_anchor_y = max(195, safe_top_base - 40) if safe_top_base <= 310 else min(860, max(730, safe_top_base))
        h_meta = _build_pill_hook_card(
            f"ov_cardone_{reel_index}.png",
            box_fill=cardone_bg,
            primary_col=(*cardone_yellow, 255),
            hi_col=(*cardone_yellow, 255),
            border_col=None,
            anchor_y=cardone_anchor_y,
            font_p=cardone_font_p,
            uppercase=True,
            corner_radius=6,
            max_hi_sz=54,
            stroke_w=0,
        )
        return overlays, None, h_meta

    if style_id == "ref-white-banner-2027":
        h_meta = _build_pill_hook_card(
            f"ov_whitebox_{reel_index}.png",
            box_fill=(255, 255, 255, 250),
            primary_col=(10, 10, 10, 255),
            hi_col=(234, 88, 12, 255) if not accent_hex else (max(0, min(200, accent_rgb[0] - 20)), max(0, min(140, accent_rgb[1] - 40)), 0, 255),
            border_col=(15, 15, 15, 220),
            anchor_y=max(220, min(460, safe_top_base)),
            font_p=font_bold_path,
            uppercase=False,
        )
        return overlays, None, h_meta

    # Ref 5 & Default: Kinetic white setup + bold yellow serif hero in upper-middle safe zone (0:00-0:03 only)
    words = [w for w in clean_inp_title.split() if w]
    hook_meta_out = dict(default_hook_meta)
    if words:
        split_idx = max(1, len(words) // 2) if len(words) >= 3 else 0
        setup_str = " ".join(words[:split_idx]).upper() if split_idx > 0 else "REAL TRUTH"
        hero_str = " ".join(words[split_idx:]) if split_idx > 0 else " ".join(words)

        hook_png = tmp_dir / f"ov_ref5_hook_{reel_index}.png"
        him = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
        hdraw = ImageDraw.Draw(him)

        f_setup, setup_lines, _ = _split_clean_two_lines(
            setup_str, 800, hdraw, font_bold_path, int(round(50 * t_sc)), int(round(32 * t_sc))
        )
        serif_pref = (
            fonts_dir / "PlayfairDisplay-Bold.ttf"
            if (fonts_dir / "PlayfairDisplay-Bold.ttf").exists()
            else font_serif_it_path
        )
        f_hero, hero_lines, _ = _split_clean_two_lines(
            hero_str, 760, hdraw, serif_pref, int(round(92 * t_sc)), int(round(46 * t_sc))
        )

        # Compute compact upper-middle backing pill so white/yellow title pops cleanly over any frame
        setup_hs = [max(32, hdraw.textbbox((0, 0), ln, font=f_setup)[3] - hdraw.textbbox((0, 0), ln, font=f_setup)[1]) for ln in setup_lines]
        hero_hs = [max(44, hdraw.textbbox((0, 0), ln, font=f_hero)[3] - hdraw.textbbox((0, 0), ln, font=f_hero)[1]) for ln in hero_lines]
        all_ws = [hdraw.textbbox((0, 0), ln, font=f_setup)[2] - hdraw.textbbox((0, 0), ln, font=f_setup)[0] for ln in setup_lines] + [
            hdraw.textbbox((0, 0), ln, font=f_hero)[2] - hdraw.textbbox((0, 0), ln, font=f_hero)[0] for ln in hero_lines
        ]
        max_tw = max(all_ws or [360])
        block_h = sum(setup_hs) + sum(hero_hs) + len(setup_hs) * 10 + len(hero_hs) * 10 + 18
        top_y = max(215, min(920, safe_top_base))
        box_w = min(870, max(380, max_tw + 96))
        bx0 = max(55, (980 - box_w) // 2)
        bx1 = bx0 + box_w
        by0 = top_y - 14
        by1 = top_y + block_h + 6
        hdraw.rounded_rectangle([(bx0, by0), (bx1, by1)], radius=22, fill=(*bg_rgb, 175))

        cy = top_y
        for ln, lh in zip(setup_lines, setup_hs):
            bb_s = hdraw.textbbox((0, 0), ln, font=f_setup)
            sw_t = bb_s[2] - bb_s[0]
            sx_s = bx0 + (box_w - sw_t) // 2
            hdraw.text((sx_s + 2, cy - bb_s[1] + 4), ln, font=f_setup, fill=(10, 10, 10, 235))
            hdraw.text(
                (sx_s, cy - bb_s[1]), ln, font=f_setup,
                fill=(*txt_rgb, 255), stroke_width=3, stroke_fill=(10, 10, 10, 245),
            )
            cy += lh + 10

        hero_col = (*accent_rgb, 255)
        for li, (ln, lh) in enumerate(zip(hero_lines, hero_hs)):
            bb_h = hdraw.textbbox((0, 0), ln, font=f_hero)
            hw_t = bb_h[2] - bb_h[0]
            em_pad = 64 if (li == len(hero_lines) - 1 and emoji_file.exists()) else 0
            sx_h = bx0 + max(16, (box_w - (hw_t + em_pad)) // 2)
            hdraw.text((sx_h + 3, cy - bb_h[1] + 5), ln, font=f_hero, fill=(10, 10, 10, 240))
            hdraw.text(
                (sx_h, cy - bb_h[1]), ln, font=f_hero,
                fill=hero_col, stroke_width=3, stroke_fill=(10, 10, 10, 245),
            )
            if li == len(hero_lines) - 1 and emoji_file.exists():
                try:
                    em = Image.open(emoji_file).convert("RGBA").resize((58, 58), Image.Resampling.LANCZOS)
                    him.alpha_composite(em, (min(bx1 - 66, sx_h + hw_t + 10), cy + max(0, (lh - 58) // 2)))
                except Exception:
                    pass
            cy += lh + 10

        him.save(hook_png)
        overlays.append((hook_png, 0.0, hook_t1, True))
        hook_meta_out = {
            "text": clean_inp_title, "t0": 0.0, "t1": hook_t1,
            "x0": bx0, "y0": by0, "x1": bx1, "y1": by1,
            "animIn": anim_d, "animOut": anim_d, "styleId": style_id,
        }

    # Floating PNG badge/emoji pop after hook finishes (>= 5.0s, never repeats title text)
    if total_timeline_dur >= 14.0 and emoji_file.exists():
        try:
            st_im = Image.open(emoji_file).convert("RGBA").resize((120, 120), Image.Resampling.LANCZOS)
            st_png = tmp_dir / f"ov_ref5_sticker_{reel_index}.png"
            canvas = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
            canvas.alpha_composite(st_im, (810, 240))
            canvas.save(st_png)
            st_t0 = round(min(total_timeline_dur - 3.0, max(5.2, total_timeline_dur * 0.55)), 3)
            st_t1 = round(min(total_timeline_dur - 0.8, st_t0 + 2.2), 3)
            if st_t1 - st_t0 >= 1.2:
                overlays.append((st_png, st_t0, st_t1, False))
                sticker_pop_t = st_t0
        except Exception:
            pass

    return overlays, sticker_pop_t, hook_meta_out


def _classify_video_mood_and_pace(
    topic_text: str,
    style_id: str,
    segs: Optional[List[Dict[str, Any]]] = None,
    clip_start: float = 0.0,
    clip_end: float = 0.0,
) -> Tuple[str, str]:
    """Classifies reel mood (energetic/motivational/comedy/emotional/romantic) & speaking pace using word boundaries."""
    low = (topic_text or "").lower()

    def _kw_hits(words: Tuple[str, ...]) -> int:
        return sum(1 for k in words if re.search(rf"(?<![a-z0-9]){re.escape(k)}(?![a-z0-9])", low))

    comedy_kw = (
        "funny", "joke", "laugh", "haha", "comedy", "meme", "roast", "prank",
        "sarcasm", "sirippu", "kalaai", "mokkai",
    )
    romantic_kw = (
        "romantic", "kadhal", "crush", "couple", "girlfriend", "boyfriend",
        "lover", "valentine", "marriage", "wedding", "kiss", "heartbeat",
    )
    emotional_kw = (
        "mother", "father", "amma", "appa", "parents", "sacrifice", "cry",
        "tears", "childhood", "miss you", "sad", "painful",
    )
    energetic_kw = (
        "fast", "viral", "shocking", "secret", "hack", "action", "energy",
        "fire", "mass", "semma", "ultimate", "challenge", "speed", "boost",
        "power", "hype", "sports", "win", "crush", "truth", "bold", "speech",
        "stage", "loud", "dominant",
    )
    motivational_kw = (
        "goal", "dream", "focus", "success", "business", "company", "startup",
        "career", "work", "job", "future", "mindset", "learn", "education",
        "student", "college", "growth", "interview", "presentation", "road",
        "drive", "driver", "skill", "money", "discipline", "leader", "confidence",
        "purpose", "definition", "location", "question", "basic", "reach",
        "unmai", "vaazhkai", "vetri", "mudiyum", "uyaram", "jayikka", "life",
    )

    scores = {
        "comedy": _kw_hits(comedy_kw),
        "romantic": _kw_hits(romantic_kw),
        "emotional": _kw_hits(emotional_kw),
        "energetic": _kw_hits(energetic_kw),
        "motivational": _kw_hits(motivational_kw),
    }
    if style_id in ("ref-5-viral", "ref-8-fast-viral", "ref-7-clean-hook", "ref-cardone-glow", "ref-kinetic-script"):
        scores["energetic"] += 2
    elif style_id in ("ref-backseat-qa", "ref-white-banner-2027", "ref-header-banner", "ref-11-banner", "ref-rounded-career"):
        scores["motivational"] += 2
    elif style_id == "ref-3-cinematic-story":
        scores["emotional"] += 1

    # Never put a romantic/sad/love song on a video unless romantic/emotional cues cleanly dominate over mass/motivational cues
    power_score = scores["energetic"] + scores["motivational"]
    if scores["romantic"] < 2 or scores["romantic"] <= power_score:
        scores["romantic"] = 0
    if scores["emotional"] < 2 or scores["emotional"] <= power_score:
        scores["emotional"] = 0

    mood = "motivational"
    best_mood = max(scores.items(), key=lambda kv: kv[1])
    if best_mood[1] > 0:
        mood = best_mood[0]
    elif style_id in ("ref-5-viral", "ref-8-fast-viral", "ref-cardone-glow"):
        mood = "energetic"

    wps = 2.6
    if segs and clip_end > clip_start + 0.5:
        total_words = 0
        for s in segs:
            txt = str(s.get("text") or "").strip()
            if not txt:
                continue
            st = float(s.get("start", 0.0))
            en = float(s.get("end", 0.0))
            if en > clip_start and st < clip_end:
                total_words += len(txt.split())
        wps = total_words / max(1.0, clip_end - clip_start)

    if wps >= 3.0 or style_id in ("ref-5-viral", "ref-8-fast-viral", "ref-cardone-glow"):
        pace = "fast"
    elif wps <= 2.15 or mood in ("emotional", "romantic"):
        pace = "calm"
    else:
        pace = "medium"
    return mood, pace


def _load_trending_music_manifest(audio_dir: Path) -> List[Dict[str, Any]]:
    """Loads licensed/Instagram-safe trending music catalog (trending_music/manifest.json)."""
    tracks: List[Dict[str, Any]] = []
    seen_files: set = set()
    candidates = [
        audio_dir / "trending_music" / "manifest.json",
        Path(r"D:\llbs-trending-music\manifest.json"),
    ]
    for mf in candidates:
        if not mf.exists():
            continue
        try:
            data = json.loads(mf.read_text(encoding="utf-8"))
            for item in data.get("tracks") or []:
                rel_file = str(item.get("file") or "").strip()
                if not rel_file:
                    continue
                p = Path(rel_file)
                if not p.is_absolute():
                    p = (mf.parent.parent / rel_file) if (mf.parent.parent / rel_file).exists() else (audio_dir / rel_file)
                if not p.exists():
                    continue
                key = str(p.resolve()).lower()
                if key in seen_files:
                    continue
                seen_files.add(key)
                meta = dict(item)
                meta["_abs_path"] = p
                tracks.append(meta)
        except Exception:
            continue
    return tracks


def ensure_tamil_music_ready(audio_dir: Path, min_tracks: int = 4) -> None:
    """Downloads curated trending Tamil Instagram BGM instrumentals automatically if local library is incomplete."""
    tm_dir = audio_dir / "trending_music"
    existing_tamil = list(tm_dir.glob("tamil-*.mp3")) if tm_dir.exists() else []
    if len(existing_tamil) >= min_tracks:
        return
    updater = Path(__file__).resolve().parent / "update_tamil_trending_music.py"
    if updater.exists():
        try:
            subprocess.run([sys.executable, str(updater)], capture_output=True, text=True, timeout=180, check=False)
        except Exception:
            pass


def sync_trending_music_library(audio_dir: Path, force: bool = False) -> Path:
    """Refreshes manifest index with curated Tamil trending tracks and any local additions."""
    ensure_tamil_music_ready(audio_dir)
    tm_dir = audio_dir / "trending_music"
    mf_path = tm_dir / "manifest.json"
    if not mf_path.exists():
        return mf_path
    try:
        data = json.loads(mf_path.read_text(encoding="utf-8"))
        tracks = list(data.get("tracks") or [])
        known_names = {Path(str(t.get("file") or "")).name.lower() for t in tracks}
        added = False
        for mp3 in sorted(tm_dir.glob("*.mp3")):
            if mp3.name.lower() in known_names:
                continue
            is_ta = mp3.stem.lower().startswith("tamil")
            tracks.append({
                "id": mp3.stem,
                "title": mp3.stem.replace("-", " ").replace("_", " ").title(),
                "file": f"trending_music/{mp3.name}",
                "mood": "motivational",
                "bpm": 110.0,
                "beat_offset_s": 0.15,
                "tamil_vibe": is_ta,
                "tags": ["tamil", "instagram", "trending"] if is_ta else ["instagram", "bgm"],
                "license": "Local Trending Library (Licensed / Instagram-safe)",
            })
            added = True
        if added or force:
            data["tracks"] = tracks
            data["updated_at"] = time.strftime("%Y-%m-%d")
            mf_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    except Exception:
        pass
    return mf_path


def _analyze_bgm_and_beats(
    audio_path: Path,
    duration: float,
    known_bpm: float = 0.0,
    beat_offset_s: float = 0.0,
    ffmpeg_bin: Optional[str] = None,
) -> Tuple[List[float], float, float]:
    """
    Analyzes actual PCM energy of BGM track to skip dead/soft silent intros (`trim_start`),
    align loop end (`loop_end`) to an exact integer bar boundary, and emit downbeat timestamps.
    """
    if duration <= 0.5 or not audio_path.exists():
        return [], 0.0, 0.0
    bpm = float(known_bpm or 0.0)
    offset = max(0.0, float(beat_offset_s or 0.0))
    ff_exe = ffmpeg_bin or shutil.which("ffmpeg") or "ffmpeg"

    trim_start = 0.0
    track_dur = 0.0
    try:
        import numpy as np  # type: ignore

        cmd = [
            ff_exe, "-v", "error", "-t", "90", "-i", str(audio_path),
            "-ac", "1", "-ar", "100", "-f", "s16le", "pipe:1",
        ]
        raw = subprocess.check_output(cmd, timeout=15)
        samp = np.abs(np.frombuffer(raw, dtype=np.int16).astype(np.float32))
        n_samp = len(samp)
        if n_samp > 200:
            track_dur = n_samp / 100.0
            p80 = float(np.percentile(samp, 80))
            drop_thr = max(240.0, p80 * 0.56)
            drop_hits = np.where(samp >= drop_thr)[0]
            first_drop = float(drop_hits[0]) / 100.0 if len(drop_hits) else 0.0
            # Skip slow/quiet ambient intros if a clear energetic drop arrives while >=12s of track remain
            if first_drop >= 0.45 and (track_dur - first_drop) >= 12.0:
                trim_start = max(0.0, round(first_drop - 0.03, 3))
            else:
                act_thr = max(120.0, p80 * 0.25)
                act_hits = np.where(samp >= act_thr)[0]
                first_act = float(act_hits[0]) / 100.0 if len(act_hits) else 0.0
                if 0.08 <= first_act < max(0.0, track_dur - 12.0):
                    trim_start = max(0.0, round(first_act - 0.02, 3))

            if bpm <= 40.0:
                start_i = max(10, int(trim_start * 100))
                end_i = min(n_samp - 10, start_i + 2400)
                peaks: List[float] = []
                for idx in range(start_i, end_i):
                    avg = float(samp[idx - 10:idx + 11].mean())
                    if samp[idx] > avg * 1.42 and samp[idx] == float(samp[idx - 8:idx + 9].max()):
                        tp = (idx / 100.0) - trim_start
                        if not peaks or tp - peaks[-1] >= 0.35:
                            peaks.append(tp)
                if len(peaks) >= 4:
                    diffs = [peaks[i + 1] - peaks[i] for i in range(len(peaks) - 1) if 0.35 <= (peaks[i + 1] - peaks[i]) <= 1.25]
                    if diffs:
                        diffs.sort()
                        med_dt = diffs[len(diffs) // 2]
                        bpm = 60.0 / max(0.35, med_dt)
                        offset = peaks[0] % med_dt
    except Exception:
        if bpm <= 40.0:
            bpm = 110.0

    if bpm <= 40.0 or bpm > 210.0:
        bpm = 110.0
    beat_dt = 60.0 / bpm
    while beat_dt < 0.45:
        beat_dt *= 2.0
    while beat_dt > 1.15:
        beat_dt *= 0.5

    # Compute exact beat-locked loop window end so looping never stumbles off-beat
    loop_end = 0.0
    if track_dur > trim_start + 4.5:
        avail = max(4.0, track_dur - trim_start - 0.12)
        n_bars_beats = max(4, int(avail // (beat_dt * 2.0)) * 2)
        cand_end = round(trim_start + n_bars_beats * beat_dt, 3)
        if cand_end <= track_dur - 0.04 and (cand_end - trim_start) >= 4.0:
            loop_end = cand_end

    # When trimmed right onto the beat drop (>0.08s skipped), beats lock straight from 0.03s post-trim!
    phase = 0.03 if trim_start >= 0.08 else (offset % beat_dt)
    beats: List[float] = []
    t = phase
    if t < 0.05:
        t += beat_dt
    while t < duration - 0.15:
        beats.append(round(t, 3))
        t += beat_dt
    return beats, trim_start, loop_end


def _detect_music_beats(
    audio_path: Path,
    duration: float,
    known_bpm: float = 0.0,
    beat_offset_s: float = 0.0,
    ffmpeg_bin: Optional[str] = None,
) -> List[float]:
    """Returns beat timestamps aligned to the selected BGM track across the clip duration."""
    beats, _, _ = _analyze_bgm_and_beats(audio_path, duration, known_bpm, beat_offset_s, ffmpeg_bin=ffmpeg_bin)
    return beats


def _resolve_bgm_with_beats(
    audio_dir: Path,
    style_id: str,
    music_mode: str,
    topic_text: str,
    reel_index: int,
    session_used_bgms: Optional[set] = None,
    segs: Optional[List[Dict[str, Any]]] = None,
    clip_start: float = 0.0,
    clip_end: float = 0.0,
    duration: float = 30.0,
    ffmpeg_bin: Optional[str] = None,
) -> Tuple[Path, Dict[str, Any], List[float]]:
    """Selects mood/pace-matched Tamil/Instagram trending licensed BGM (never love songs for speeches) and builds synced downbeats."""
    sync_trending_music_library(audio_dir)
    catalog = _load_trending_music_manifest(audio_dir)

    explicit_bgm_map = {
        "flute": "ramayan_flute_bgm.mp3",
        "epic": "ramayan_epic_bgm.mp3",
    }
    if music_mode in explicit_bgm_map:
        cand = audio_dir / explicit_bgm_map[music_mode]
        if cand.exists():
            meta = dict(next((t for t in catalog if Path(t["_abs_path"]).name == cand.name), {"id": cand.stem, "mood": "motivational", "bpm": 100.0, "beat_offset_s": 0.15, "tamil_vibe": True, "license": "Bundled Licensed Track"}))
            meta.pop("_abs_path", None)
            beats, trim_s, loop_e = _analyze_bgm_and_beats(cand, duration, float(meta.get("bpm", 100.0)), float(meta.get("beat_offset_s", 0.15)), ffmpeg_bin=ffmpeg_bin)
            meta["bgm_trim_start"] = trim_s
            meta["bgm_loop_end"] = loop_e
            return cand, meta, beats

    entries: List[Dict[str, Any]] = list(catalog)
    seen_names = {Path(e["_abs_path"]).name.lower() for e in entries}
    for name in ("ramayan_flute_bgm.mp3", "ramayan_epic_bgm.mp3", "podcast_ambient_bgm.mp3", "ref5_bgm.mp3"):
        p = audio_dir / name
        if p.exists() and p.name.lower() not in seen_names:
            seen_names.add(p.name.lower())
            entries.append({"_abs_path": p, "id": p.stem, "title": p.stem, "mood": "emotional" if "flute" in name else "motivational", "bpm": 100.0, "beat_offset_s": 0.15, "tamil_vibe": "flute" in name or "epic" in name, "tags": [], "license": "Bundled Licensed Track"})

    tamil_only = [e for e in entries if bool(e.get("tamil_vibe"))]
    if tamil_only:
        entries = tamil_only
    else:
        pool_dir = audio_dir / "bgm_pool"
        if pool_dir.exists():
            for p in sorted(pool_dir.glob("*.mp3")):
                if p.is_file() and p.name.lower() not in seen_names:
                    seen_names.add(p.name.lower())
                    entries.append({"_abs_path": p, "id": p.stem, "title": p.stem, "mood": "motivational", "bpm": 105.0, "beat_offset_s": 0.15, "tamil_vibe": False, "tags": [], "license": "Local Royalty-Free"})

    if not entries:
        return audio_dir / "__disabled__", {}, []

    bgm_hist_path = Path(tempfile.gettempdir()) / ".llbs_used_bgm.json"
    recent_bgms: List[str] = []
    try:
        if bgm_hist_path.exists():
            loaded = json.loads(bgm_hist_path.read_text(encoding="utf-8"))
            if isinstance(loaded, list):
                recent_bgms = [str(x) for x in loaded]
    except Exception:
        recent_bgms = []

    sess_set = session_used_bgms if session_used_bgms is not None else set()
    recent_set = set(recent_bgms[-2:])
    mood, pace = _classify_video_mood_and_pace(topic_text, style_id, segs, clip_start, clip_end)
    low_topic = (topic_text or "").lower()

    def _is_romantic_or_soft(e: Dict[str, Any]) -> bool:
        em = str(e.get("mood") or "").lower()
        tgs = {str(x).lower() for x in (e.get("tags") or [])}
        eid = str(e.get("id") or "").lower()
        if bool(e.get("romantic")) or em in ("romantic", "emotional"):
            return True
        if any(k in eid for k in ("dheema", "aasa-kooda", "katchi-sera", "radhimaa", "amma", "flute", "meditation", "piano")):
            return True
        return bool({"love", "romantic", "couple", "sad"} & tgs)

    if mood in ("energetic", "motivational", "comedy"):
        non_love = [e for e in entries if not _is_romantic_or_soft(e)]
        if non_love:
            entries = non_love
    if mood in ("energetic", "motivational"):
        power_only = [e for e in entries if str(e.get("mood") or "").lower() in ("energetic", "motivational")]
        if power_only:
            entries = power_only

    def _entry_score(e: Dict[str, Any]) -> Tuple[int, int, int, int, int, str]:
        p: Path = e["_abs_path"]
        in_sess = 1 if p.name in sess_set else 0
        in_recent = 1 if p.name in recent_set else 0
        e_mood = str(e.get("mood") or "motivational").lower()
        mood_pen = 0 if e_mood == mood else (1 if {e_mood, mood} <= {"energetic", "motivational"} or {e_mood, mood} <= {"emotional", "romantic"} else 2)
        curated_pen = 0 if p.name.startswith("tamil-") else 1
        tamil_pen = 0 if bool(e.get("tamil_vibe")) else 1
        bpm = float(e.get("bpm") or 105.0)
        if pace == "fast":
            bpm_pen = 0 if bpm >= 110 else 1
        elif pace == "calm":
            bpm_pen = 0 if bpm <= 110 else 1
        else:
            bpm_pen = 0 if 90 <= bpm <= 130 else 1
        tag_hits = sum(1 for tg in (e.get("tags") or []) if str(tg).lower() in low_topic)
        # Prioritize authentic curated Tamil song/BGM tracks + strict mood match + mildness under speech
        return (mood_pen, curated_pen, in_sess, in_recent, tamil_pen + bpm_pen - min(1, tag_hits), p.name)

    ranked = sorted(entries, key=_entry_score)
    chosen_entry = ranked[(reel_index - 1) % max(1, min(3, len(ranked)))] if Path(ranked[0]["_abs_path"]).name in sess_set else ranked[0]
    chosen_path = Path(chosen_entry["_abs_path"])
    if session_used_bgms is not None:
        session_used_bgms.add(chosen_path.name)
    try:
        bgm_hist_path.write_text(json.dumps((recent_bgms + [chosen_path.name])[-25:]), encoding="utf-8")
    except Exception:
        pass

    beats, trim_s, loop_e = _analyze_bgm_and_beats(
        chosen_path,
        duration,
        float(chosen_entry.get("bpm") or 108.0),
        float(chosen_entry.get("beat_offset_s") or 0.15),
        ffmpeg_bin=ffmpeg_bin,
    )
    meta_out = {k: v for k, v in chosen_entry.items() if k != "_abs_path"}
    meta_out["detected_mood"] = mood
    meta_out["detected_pace"] = pace
    meta_out["file_name"] = chosen_path.name
    meta_out["bgm_trim_start"] = trim_s
    meta_out["bgm_loop_end"] = loop_e
    return chosen_path, meta_out, beats


def _pick_bgm_track(
    audio_dir: Path,
    style_id: str,
    music_mode: str,
    topic_text: str,
    reel_index: int,
    session_used_bgms: Optional[set] = None,
) -> Path:
    path, _, _ = _resolve_bgm_with_beats(
        audio_dir=audio_dir,
        style_id=style_id,
        music_mode=music_mode,
        topic_text=topic_text,
        reel_index=reel_index,
        session_used_bgms=session_used_bgms,
    )
    return path


def _resolve_sfx_kit_catalog(audio_dir: Path) -> Tuple[Optional[Path], List[Dict[str, Any]]]:
    """Loads Wyzowl CC0 SFX Kit catalog (320 WAVs + sync-point metadata) if present."""
    for cand in (
        audio_dir / "sfx_kit",
        Path(r"D:\llbs-sfx-kit"),
        Path.home() / "llbs-sfx-kit",
    ):
        manifest = cand / "sounds.json"
        if manifest.exists() and (cand / "sounds").exists():
            try:
                data = json.loads(manifest.read_text(encoding="utf-8"))
                sounds = data.get("sounds") or []
                if isinstance(sounds, list) and sounds:
                    return cand, sounds
            except Exception:
                pass
    return None, []


def _pick_sync_sfx(
    kit_root: Optional[Path],
    catalog: List[Dict[str, Any]],
    categories: Tuple[str, ...],
    preferred_tiers: Tuple[str, ...],
    session_used: Optional[set],
    recent_hist: set,
    fallback_path: Path,
    base_vol_db: float,
    target_t: float,
    ease_lead_s: float = 0.055,
    kind: str = "whoosh",
) -> Optional[Dict[str, Any]]:
    """Selects a non-repeating CC0 SFX aligned by its sync point (`sync.at`) onto target_t + ease_lead_s."""
    sess = session_used if session_used is not None else set()
    chosen_entry: Optional[Dict[str, Any]] = None

    if kit_root is not None and catalog:
        cands = [s for s in catalog if s.get("category") in categories and (kit_root / str(s.get("file", ""))).exists()]
        # Never repeat same sound inside batch/reel; strongly avoid recent cross-export history
        def _sfx_rank(s: Dict[str, Any]) -> Tuple[int, int, int, str]:
            sid = str(s.get("id", ""))
            tier = str((s.get("level") or {}).get("tier") or (s.get("variant") or {}).get("intensity") or "")
            in_sess = 1 if sid in sess else 0
            in_hist = 1 if sid in recent_hist else 0
            tier_rank = preferred_tiers.index(tier) if tier in preferred_tiers else len(preferred_tiers)
            return (in_sess, in_hist, tier_rank, sid)

        if cands:
            cands.sort(key=_sfx_rank)
            chosen_entry = cands[0]

    if chosen_entry is not None:
        sid = str(chosen_entry["id"])
        sess.add(sid)
        wav_path = kit_root / str(chosen_entry["file"])
        sync_at = float((chosen_entry.get("sync") or {}).get("at", 0.0) or 0.0)
        under_vo = float(chosen_entry.get("under_voiceover_db", 0.0) or 0.0)
        vol_db = max(-22.0, min(-10.0, base_vol_db + under_vo * 0.45))
        peak_t = max(0.0, target_t + ease_lead_s)
        raw_start = peak_t - sync_at
        trim_ss = max(0.0, -raw_start)
        delay_ms = max(0, int(round(max(0.0, raw_start) * 1000)))
        return {
            "id": sid,
            "kind": kind,
            "path": wav_path,
            "delay_ms": delay_ms,
            "trim_ss": round(trim_ss, 3),
            "vol_db": round(vol_db, 2),
        }

    if fallback_path.exists():
        fid = fallback_path.stem
        return {
            "id": fid,
            "kind": kind,
            "path": fallback_path,
            "delay_ms": max(0, int(round(target_t * 1000))),
            "trim_ss": 0.0,
            "vol_db": round(base_vol_db, 2),
        }
    return None


def render_single_reel(
    *,
    input_path: Path,
    style_id: str,
    output_path: Path,
    ffmpeg_bin: str,
    reel_dir: Path,
    skills_dir: Optional[Path],
    broll_dirs: List[Path],
    custom_title: str,
    user_crop: Optional[Dict[str, Any]],
    user_clips: Optional[List[Dict[str, float]]],
    has_audio: bool,
    meta: Dict[str, Any],
    win_start: float,
    win_end: float,
    segments: List[Dict[str, Any]],
    silences: List[Tuple[float, float]],
    used_whisper: bool,
    reel_index: int,
    reel_total: int,
    prog_start: int,
    prog_span: int,
    tmp_dir: Path,
    music_mode: str = "auto",
    transitions_on: bool = True,
    person_focus: str = "auto",
    person_tracker: Optional[PersonTracker] = None,
    lut_id: str = "none",
    dialog_wav_override: Optional[Path] = None,
    source_win_start: Optional[float] = None,
    session_used_brolls: Optional[set] = None,
    session_used_bgms: Optional[set] = None,
    session_used_titles: Optional[set] = None,
    session_used_sfx: Optional[set] = None,
    overrides: Optional[Dict[str, Any]] = None,
) -> Tuple[int, Dict[str, Any]]:
    ov = overrides or {}
    win_dur = max(0.5, win_end - win_start)
    ordered_segs, auto_title = pick_editorial_plan(
        segments, silences, win_dur, style_id, user_clips, used_titles=session_used_titles
    )
    # Only split long monologues when fast pacing/kinetic cuts are intentionally enabled;
    # keep continuous speaker shots intact to prevent artificial mid-sentence angle jumps
    ov_pacing = str(ov.get("cutPacing", "")).lower()
    if ov_pacing == "fast":
        split_long_thresh, split_step = 3.4, 2.8
    elif ov_pacing == "slow":
        split_long_thresh, split_step = 7.5, 6.2
    else:
        split_long_thresh = 3.2 if style_id == "ref-kinetic-script" else 5.5
        split_step = 2.6 if style_id == "ref-kinetic-script" else 4.5
    should_split_long = (
        ov_pacing in ("fast", "slow") or style_id in ("ref-kinetic-script", "ref-5-viral")
    ) and style_id != "ref-4-split"
    if should_split_long:
        split_segs: List[Dict[str, Any]] = []
        for s in ordered_segs:
            s0, s1 = float(s["start"]), float(s["end"])
            if s1 - s0 > split_long_thresh:
                cur_s = s0
                while cur_s + split_step < s1 - 1.2:
                    cut_pt = cur_s + split_step
                    words_in_seg = s.get("words") or []
                    best_gap_t = None
                    best_gap_score = 999.0
                    for wi in range(len(words_in_seg) - 1):
                        w_end = float(words_in_seg[wi]["end"])
                        nxt_st = float(words_in_seg[wi + 1]["start"])
                        if cur_s + 1.6 <= w_end <= s1 - 1.0:
                            gap = nxt_st - w_end
                            dist = abs(w_end - cut_pt) - (1.8 if gap >= 0.18 else 0.0)
                            if dist < best_gap_score:
                                best_gap_score = dist
                                best_gap_t = (w_end + nxt_st) * 0.5 if gap >= 0.08 else w_end
                    raw_cut = best_gap_t if best_gap_t is not None else cut_pt
                    best_w = max(cur_s + 1.4, min(s1 - 0.8, raw_cut))
                    split_segs.append({
                        **s,
                        "start": round(cur_s, 3),
                        "end": round(best_w, 3),
                        "words": [
                            w for w in words_in_seg
                            if cur_s <= (float(w["start"]) + float(w["end"])) * 0.5 < best_w
                        ],
                    })
                    cur_s = best_w
                split_segs.append({
                    **s,
                    "start": round(cur_s, 3),
                    "end": round(s1, 3),
                    "words": [
                        w for w in (s.get("words") or [])
                        if (float(w["start"]) + float(w["end"])) * 0.5 >= cur_s
                    ],
                })
            else:
                split_segs.append(s)
        ordered_segs = split_segs

    # Frame-quantize every segment onto an exact 30fps grid and clamp inside source EOF so every segment encodes cleanly
    max_src_f = max(15, int((min(win_dur, meta["duration"] - win_start) - 0.08) * 30.0))
    quantized_segs: List[Dict[str, Any]] = []
    for s in ordered_segs:
        f0 = max(0, int(round(float(s["start"]) * 30.0)))
        f1 = min(max_src_f, int(round(float(s["end"]) * 30.0)))
        if f1 - f0 < 12:
            continue
        s["start"] = round(f0 / 30.0, 6)
        s["end"] = round(f1 / 30.0, 6)
        s["n_frames"] = f1 - f0
        quantized_segs.append(s)
    if not quantized_segs and ordered_segs:
        s0 = dict(ordered_segs[0])
        f1 = min(max_src_f, max(12, int(round(float(s0["end"]) * 30.0))))
        s0["start"], s0["end"], s0["n_frames"] = 0.0, round(f1 / 30.0, 6), f1
        quantized_segs.append(s0)
    ordered_segs = quantized_segs

    banner_title = custom_title.strip() or auto_title
    if reel_total > 1 and custom_title.strip():
        banner_title = f"{custom_title.strip()} #{reel_index}"

    timeline_words: List[Dict[str, Any]] = []
    cut_times: List[float] = []
    cur_t = 0.0
    insert_reset_pause = (
        style_id == "ref-5-viral"
        and len(ordered_segs) >= 2
        and sum(s["end"] - s["start"] for s in ordered_segs) > 12.0
    )
    pause_after_idx = 0 if insert_reset_pause else -1

    for idx, seg in enumerate(ordered_segs):
        if idx > 0:
            cut_times.append(round(cur_t, 3))
        seg_dur = seg["n_frames"] / 30.0
        for w in seg["words"]:
            w_st = float(w["start"])
            w_en = float(w["end"])
            w_mid = (w_st + w_en) * 0.5
            if w_mid < seg["start"] - 0.02 or w_mid > seg["end"] + 0.02:
                continue
            rel_s = max(0.0, w_st - seg["start"])
            rel_e = min(seg_dur, max(rel_s + 0.08, w_en - seg["start"]))
            if rel_s < seg_dur - 0.02:
                timeline_words.append({
                    "word": w["word"],
                    "t_start": round(cur_t + rel_s, 3),
                    "t_end": round(cur_t + rel_e, 3),
                })
        cur_t += seg_dur
        if idx == pause_after_idx:
            cur_t += 1.0

    total_timeline_dur = max(0.5, round(cur_t, 6))
    full_text = f"{banner_title} " + " ".join(
        f"{s.get('text', '')} {s.get('en_text', '')}".strip() for s in ordered_segs
    )
    hook_end_t = round((ordered_segs[0]["n_frames"] / 30.0), 3) if ordered_segs else 3.0

    audio_dir = reel_dir / "assets" / "audio"
    # Global Rule 2: Resolve Tamil/Instagram-trending licensed music by mood/pace & generate beat grid first
    bgm_path, bgm_meta, bgm_beats = _resolve_bgm_with_beats(
        audio_dir=audio_dir,
        style_id=style_id,
        music_mode=music_mode,
        topic_text=full_text,
        reel_index=reel_index,
        session_used_bgms=session_used_bgms,
        segs=ordered_segs,
        clip_start=0.0,
        clip_end=total_timeline_dur,
        duration=total_timeline_dur,
        ffmpeg_bin=ffmpeg_bin,
    )
    bgm_name = bgm_path.name if bgm_path.exists() else ""
    use_bgm = bool(bgm_name) and bgm_path.exists()

    # Global Rule 3: Mandatory topic-matched B-roll (1.5-4s) + unmatched speaker punch-in emphasis list
    punch_emphasis_times: List[float] = []
    broll_slots = pick_brolls_for_timeline(
        broll_dirs,
        ordered_segs,
        pause_after_idx,
        full_text,
        style_id,
        total_timeline_dur,
        ffmpeg_bin,
        global_used_brolls=session_used_brolls,
        explicit_enable_broll=True,
        bgm_beats=bgm_beats,
        out_unmatched_emphasis=punch_emphasis_times,
    )

    # Guarantee at least 1 subtle punch-in emphasis on longer clips if B-roll slots are sparse
    if not punch_emphasis_times and len(broll_slots) < 2 and total_timeline_dur >= 8.0:
        for cand_em in (round(total_timeline_dur * 0.35, 2), round(total_timeline_dur * 0.72, 2)):
            if all(not (float(s["timeline_start"]) - 0.8 <= cand_em <= float(s["timeline_end"]) + 0.8) for s in broll_slots):
                punch_emphasis_times.append(cand_em)
                break

    # Overlays & ASS subtitles are built right after Pass A base_video so face bounds are measured on actual 1080x1920 pixels
    overlay_pngs: List[Tuple[Path, float, float, bool]] = []
    sticker_pop_t: Optional[float] = None
    hook_title_meta: Dict[str, Any] = {}
    ass_path = tmp_dir / f"subtitles_{reel_index}.ass"
    has_ass = False

    whoosh_path = audio_dir / "whoosh.mp3"
    hit_path = audio_dir / "hit.wav"
    pop_path = audio_dir / "pop.wav"
    sfx_kit_root, sfx_catalog = _resolve_sfx_kit_catalog(audio_dir)
    sfx_hist_file = (sfx_kit_root / ".used_sfx.json") if sfx_kit_root is not None else (audio_dir / ".used_sfx.json")
    try:
        sfx_hist_list = json.loads(sfx_hist_file.read_text(encoding="utf-8")) if sfx_hist_file.exists() else []
        sfx_hist_set = set(sfx_hist_list[-48:])
    except Exception:
        sfx_hist_list, sfx_hist_set = [], set()

    # Respect Backseat Q&A straight-cut aesthetic (no jarring visual blur/zoom/dip transitions when disabled)
    effective_transitions_on = bool(transitions_on) and style_id != "ref-backseat-qa"
    use_sfx = bool(has_audio or use_bgm)
    sfx_used_times: List[float] = []
    sfx_events: List[Dict[str, Any]] = []
    if session_used_sfx is None:
        session_used_sfx = set()

    def _reserve_sfx(t: float, min_gap: float = 0.85) -> bool:
        if any(abs(t - prev) < min_gap for prev in sfx_used_times):
            return False
        sfx_used_times.append(t)
        return True

    transition_seq: List[Tuple[float, str, float]] = []
    if effective_transitions_on:
        raw_transition_points: List[Tuple[float, str]] = []
        for ct in cut_times:
            if 0.30 <= ct <= total_timeline_dur - 0.30:
                raw_transition_points.append((round(ct, 3), "cut"))
        for slot in broll_slots:
            ts_b = round(float(slot["timeline_start"]), 3)
            te_b = round(float(slot["timeline_end"]), 3)
            if 0.25 <= ts_b <= total_timeline_dur - 0.30:
                raw_transition_points.append((ts_b, "broll_in"))
            if 0.35 <= te_b <= total_timeline_dur - 0.25:
                raw_transition_points.append((te_b, "broll_out"))
        for p_em in punch_emphasis_times:
            snapped_em = min(bgm_beats, key=lambda b: abs(b - p_em)) if bgm_beats else p_em
            if bgm_beats and abs(snapped_em - p_em) <= 0.40:
                p_em = snapped_em
            if 3.2 <= p_em <= total_timeline_dur - 0.5:
                if all(abs(p_em - rt) >= 3.2 for rt, _ in raw_transition_points):
                    raw_transition_points.append((round(p_em, 3), "punch_in"))
        raw_transition_points.sort(key=lambda x: x[0])

        trans_palette = ("cross_dissolve", "soft_fade")
        trans_dur_map = {
            "cross_dissolve": 0.16,
            "soft_fade": 0.14,
        }
        for pt_idx, (pt_t, pt_src) in enumerate(raw_transition_points):
            if transition_seq and abs(pt_t - transition_seq[-1][0]) < 0.45:
                continue
            if pt_src in ("broll_in", "broll_out"):
                t_kind = "cross_dissolve"
            else:
                t_kind = trans_palette[pt_idx % len(trans_palette)]
            if len(transition_seq) >= 2 and transition_seq[-1][1] == t_kind and transition_seq[-2][1] == t_kind:
                t_kind = trans_palette[(trans_palette.index(t_kind) + 1) % len(trans_palette)]
            transition_seq.append((pt_t, t_kind, trans_dur_map[t_kind]))

    if use_sfx:
        # Rule 1B.5: Subtle pop/whoosh SFX synced when 0:00-0:03 Hook Title appears
        if _reserve_sfx(0.05, 0.7):
            ev_title_pop = _pick_sync_sfx(
                sfx_kit_root, sfx_catalog,
                ("pops", "whooshes"), ("soft",),
                session_used_sfx, sfx_hist_set, pop_path,
                base_vol_db=-21.5, target_t=0.05, ease_lead_s=0.0, kind="title_pop",
            )
            if ev_title_pop:
                ev_title_pop["vol_db"] = min(-19.5, max(-23.5, float(ev_title_pop.get("vol_db", -21.5))))
                sfx_events.append(ev_title_pop)

        sfx_cat_for_trans = {
            "cross_dissolve": ("whooshes", "swishes-and-zips"),
            "soft_fade": ("swishes-and-zips", "whooshes"),
        }
        # Matching soft SFX on transition/cut/B-roll change, frame-synced and mild under speech volume
        for t_ev, t_kind, _t_d in transition_seq:
            if _reserve_sfx(t_ev, 0.85):
                ev_t = _pick_sync_sfx(
                    sfx_kit_root,
                    sfx_catalog,
                    sfx_cat_for_trans.get(t_kind, ("whooshes", "swishes-and-zips")),
                    ("soft",),
                    session_used_sfx,
                    sfx_hist_set,
                    whoosh_path,
                    base_vol_db=-21.5,
                    target_t=t_ev,
                    ease_lead_s=0.0,
                    kind="whoosh",
                )
                if ev_t:
                    ev_t["vol_db"] = min(-19.5, max(-23.5, float(ev_t.get("vol_db", -21.5))))
                    sfx_events.append(ev_t)

        # Rule 4.3: Emphasis SFX for numbers/price reveals, key trigger words, and reactions/punch-ins
        em_sfx_added = 0
        for tw in timeline_words:
            if em_sfx_added >= 4:
                break
            w_raw = str(tw.get("word") or "").strip()
            w_clean = re.sub(r"[^a-z0-9%]", "", w_raw.lower())
            t_w = round(float(tw.get("t_start", 0.0)), 3)
            if t_w < 0.2 or t_w > total_timeline_dur - 0.5:
                continue
            is_num = bool(re.search(r"(\d+|%|lakh|crore|thousand|million|rupee|dollar|percent)", w_clean))
            is_key = w_clean in ("secret", "mistake", "never", "important", "truth", "warning", "stop", "success", "goal", "focus", "money", "career", "laugh", "haha")
            if (is_num or is_key) and _reserve_sfx(t_w, 2.0):
                cats = ("money", "notifications", "pops") if is_num else ("tones", "celebration", "pops")
                ev_em = _pick_sync_sfx(
                    sfx_kit_root, sfx_catalog,
                    cats, ("soft", "medium"),
                    session_used_sfx, sfx_hist_set, pop_path,
                    base_vol_db=-18.5, target_t=t_w, ease_lead_s=0.0, kind="emphasis",
                )
                if ev_em:
                    ev_em["vol_db"] = min(-17.0, max(-20.5, float(ev_em.get("vol_db", -18.5))))
                    sfx_events.append(ev_em)
                    em_sfx_added += 1

        for p_t in punch_emphasis_times[:3]:
            if 0.25 <= p_t <= total_timeline_dur - 0.4 and _reserve_sfx(p_t, 1.8):
                ev_p = _pick_sync_sfx(
                    sfx_kit_root, sfx_catalog,
                    ("pops", "swishes-and-zips"), ("soft", "medium"),
                    session_used_sfx, sfx_hist_set, pop_path,
                    base_vol_db=-18.5, target_t=p_t, ease_lead_s=0.0, kind="pop",
                )
                if ev_p:
                    ev_p["vol_db"] = min(-17.0, max(-20.5, float(ev_p.get("vol_db", -18.5))))
                    sfx_events.append(ev_p)

    label_prefix = f"Reel {reel_index}/{reel_total}: " if reel_total > 1 else ""
    emit_progress(prog_start + int(prog_span * 0.15), f"{label_prefix}Tracking subject, applying skills & rendering...")

    # Pre-normalize 4K/UHD (>1080p) sources once with -threads 2 into 1080p SDR H.264
    # to prevent FFmpeg HEVC Dolby Vision get_buffer() OOM crashes (0xC0000005) during multi-trim filter_complex.
    render_input_path = input_path
    render_meta = dict(meta)
    render_user_crop = dict(user_crop) if user_crop else None
    render_win_start = win_start
    render_win_end = win_end
    if meta["width"] > 1920 or meta["height"] > 1920:
        emit_progress(prog_start + int(prog_span * 0.18), f"{label_prefix}Preparing 1080p SDR proxy for 4K source...")
        proxy_path = tmp_dir / f"proxy_{reel_index}.mp4"
        proxy_cmd = [ffmpeg_bin, "-y", "-threads", "2"]
        if win_start > 0.05:
            proxy_cmd.extend(["-ss", f"{win_start:.3f}"])
        if win_end < meta["duration"] - 0.1:
            proxy_cmd.extend(["-t", f"{win_dur + 0.5:.3f}"])
        proxy_scale_expr = "scale=1920:-2:flags=lanczos" if meta["width"] >= meta["height"] else "scale=-2:1920:flags=lanczos"
        proxy_cmd.extend([
            "-i", str(input_path),
            "-vf", f"{proxy_scale_expr},format=yuv420p",
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "16",
            "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
            str(proxy_path),
        ])
        proxy_res = run_cmd(proxy_cmd, check=False)
        if not proxy_path.exists() or proxy_path.stat().st_size < 10240:
            raise RuntimeError(f"4K proxy transcode failed (code {proxy_res.returncode}): {proxy_res.stderr[-400:]}")
        proxy_meta = probe_media(ffmpeg_bin, str(proxy_path))
        if render_user_crop and all(k in render_user_crop for k in ("x", "y", "width", "height")):
            sx = proxy_meta["width"] / max(1, meta["width"])
            sy = proxy_meta["height"] / max(1, meta["height"])
            render_user_crop = {
                "x": max(0, int(round(render_user_crop["x"] * sx))),
                "y": max(0, int(round(render_user_crop["y"] * sy))),
                "width": max(2, int(round(render_user_crop["width"] * sx)) & ~1),
                "height": max(2, int(round(render_user_crop["height"] * sy)) & ~1),
            }
        render_input_path = proxy_path
        render_meta = proxy_meta
        render_win_start = 0.0
        render_win_end = proxy_meta["duration"]

    ff_inputs: List[str] = ["-y", "-threads", "2"]
    if render_win_start > 0.05:
        ff_inputs.extend(["-ss", f"{render_win_start:.3f}"])
    if render_win_end < render_meta["duration"] - 0.1:
        ff_inputs.extend(["-t", f"{win_dur + 0.5:.3f}"])
    ff_inputs.extend(["-i", str(render_input_path)])

    for slot in broll_slots:
        ff_inputs.extend(["-threads", "1"])
        b_ss = float(slot.get("broll_ss", 0.0))
        b_dur = float(slot.get("broll_dur", 0.0))
        s_dur = float(slot.get("dur", 2.8))
        if b_ss > 0.05:
            ff_inputs.extend(["-ss", f"{b_ss:.2f}"])
        if b_dur >= b_ss + s_dur + 0.4:
            ff_inputs.extend(["-t", f"{s_dur + 0.35:.3f}"])
        else:
            ff_inputs.extend(["-stream_loop", "-1", "-t", f"{s_dur + 0.35:.3f}"])
        ff_inputs.extend(["-i", slot["path"]])

    next_in_idx = 1 + len(broll_slots)
    overlay_in_indices: List[Tuple[int, float, float]] = []
    for ov_path, ov_t0, ov_t1 in overlay_pngs:
        ff_inputs.extend(["-threads", "1", "-i", str(ov_path)])
        overlay_in_indices.append((next_in_idx, ov_t0, ov_t1))
        next_in_idx += 1

    dialog_override_in_idx: Optional[int] = None
    if has_audio and dialog_wav_override is not None and dialog_wav_override.exists():
        dialog_override_in_idx = next_in_idx
        ff_inputs.extend(["-i", str(dialog_wav_override)])
        next_in_idx += 1

    bgm_in_idx: Optional[int] = None
    if use_bgm:
        bgm_in_idx = next_in_idx
        ff_inputs.extend(["-threads", "1", "-stream_loop", "-1", "-i", str(bgm_path)])
        next_in_idx += 1

    sfx_in_entries: List[Tuple[int, Dict[str, Any]]] = []
    for ev in sfx_events:
        sfx_in_entries.append((next_in_idx, ev))
        ff_inputs.extend(["-threads", "1", "-i", str(ev["path"])])
        next_in_idx += 1

    filter_parts: List[str] = []
    v_concat_labels: List[str] = []
    a_concat_labels: List[str] = []

    crop_chain = ""
    if render_user_crop and all(k in render_user_crop for k in ("x", "y", "width", "height")):
        ux = max(0, min(render_meta["width"] - 2, int(render_user_crop["x"]) & ~1))
        uy = max(0, min(render_meta["height"] - 2, int(render_user_crop["y"]) & ~1))
        uw = max(2, min(render_meta["width"] - ux, int(render_user_crop["width"]) & ~1))
        uh = max(2, min(render_meta["height"] - uy, int(render_user_crop["height"]) & ~1))
        # On landscape footage in auto speaker-tracking mode, ALWAYS let PersonTracker follow the active speaker
        use_manual_crop = not (
            person_focus == "auto" and render_meta["width"] >= render_meta["height"] * 1.3
        )
        if use_manual_crop and uw >= 120 and uh >= 120:
            crop_chain = f"crop={uw}:{uh}:{ux}:{uy},"

    lut_path = resolve_lut_path(skills_dir, lut_id)
    lut_suffix = f",lut3d='{esc_ffmpeg(str(lut_path))}'" if lut_path is not None else ""

    if style_id == "ref-3-kinetic":
        target_w, target_h = 1080, 608
        pad_after = ",pad=1080:1920:0:656:color=black"
        color_grade = f"eq=contrast=1.20:saturation=0.90:gamma=0.95,colorbalance=rs=0.04:gs=0.01:bs=-0.04{lut_suffix}"
        broll_v_fmt = "scale=1080:608:force_original_aspect_ratio=increase,crop=1080:608,setsar=1"
        broll_y = 656
        broll_x = 0
    elif style_id == "ref-rounded-career":
        target_w, target_h = 990, 960
        pad_after = ",pad=1080:1920:45:520:color=black"
        color_grade = f"eq=contrast=1.16:saturation=1.12:gamma=0.96,colorbalance=rs=0.03:bs=-0.025{lut_suffix}"
        broll_v_fmt = "scale=990:960:force_original_aspect_ratio=increase,crop=990:960,setsar=1"
        broll_y = 520
        broll_x = 45
    elif style_id in ("ref-11-banner", "ref-header-banner"):
        target_w, target_h = 1080, 940
        pad_after = ",pad=1080:1920:0:558:color=black"
        color_grade = f"eq=contrast=1.17:saturation=1.08:gamma=0.96,colorbalance=rs=0.032:gs=0.005:bs=-0.03{lut_suffix}"
        broll_v_fmt = "scale=1080:940:force_original_aspect_ratio=increase,crop=1080:940,setsar=1"
        broll_y = 558
        broll_x = 0
    elif style_id == "ref-4-split":
        target_w, target_h = 1080, 1920
        pad_after = ""
        color_grade = f"eq=contrast=1.17:saturation=1.06:gamma=0.96,colorbalance=rs=0.03:gs=0.004:bs=-0.03{lut_suffix}"
        broll_v_fmt = "scale=1080:608:force_original_aspect_ratio=increase,crop=1080:608,setsar=1,pad=1080:1920:0:656:color=black"
        broll_y = 0
        broll_x = 0
    elif style_id == "ref-kinetic-script":
        target_w, target_h = 1080, 1920
        pad_after = ""
        color_grade = f"eq=contrast=1.19:saturation=1.16:gamma=0.96,colorbalance=rs=0.032:bs=-0.025{lut_suffix}"
        broll_v_fmt = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1"
        broll_y = 0
        broll_x = 0
    elif style_id == "ref-cardone-glow":
        target_w, target_h = 1080, 1920
        pad_after = ""
        color_grade = f"eq=contrast=1.22:saturation=1.20:gamma=0.94,colorbalance=rs=0.035:bs=-0.03{lut_suffix}"
        broll_v_fmt = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1"
        broll_y = 0
        broll_x = 0
    elif style_id in ("ref-backseat-qa", "ref-white-banner-2027"):
        target_w, target_h = 1080, 1920
        pad_after = ""
        color_grade = f"eq=contrast=1.17:saturation=1.12:gamma=0.96,colorbalance=rs=0.028:bs=-0.024{lut_suffix}"
        broll_v_fmt = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1"
        broll_y = 0
        broll_x = 0
    else:
        target_w, target_h = 1080, 1920
        pad_after = ""
        color_grade = f"eq=contrast=1.18:saturation=1.14:gamma=0.96,colorbalance=rs=0.028:bs=-0.024{lut_suffix}"
        broll_v_fmt = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1"
        broll_y = 0
        broll_x = 0

    custom_grade = str(ov.get("colorGradeFilter", "") or "").strip()
    is_weak_legacy_grade = bool(
        re.fullmatch(r"eq=contrast=1\.0[0-9](?::saturation=1\.0[0-9])?(?::brightness=[-0-9.]+)?", custom_grade.replace(" ", ""))
    )
    if custom_grade and custom_grade != "null" and not is_weak_legacy_grade:
        color_grade = f"{custom_grade}{lut_suffix}"

    # Global Rule 5: Fit an adaptive 3D .cube LUT via color_lut_engine (reference match + S-curve + skin-safe tone)
    # so EVERY video in EVERY reference receives genuine filmic color grading (never raw or flat).
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import color_lut_engine as cle  # type: ignore

        ref_vid = _resolve_reference_video(style_id, reel_dir, ov)
        gen_cube = tmp_dir / f"grade_ref_{reel_index}.cube"
        lut_meta = cle.generate_grade_cube_and_filter(
            source_video=Path(render_input_path),
            style_id=style_id,
            out_cube_path=gen_cube,
            ffmpeg_bin=ffmpeg_bin,
            reference_video=ref_vid,
            base_lut_path=lut_path,
        )
        if gen_cube.exists():
            color_grade = f"lut3d='{esc_ffmpeg(str(gen_cube))}',unsharp=3:3:0.28"
        elif lut_meta.get("ffmpegFallbackFilter"):
            color_grade = str(lut_meta["ffmpegFallbackFilter"])
    except Exception as cle_exc:
        print(f"Color LUT engine notice: {cle_exc}", file=sys.stderr)

    is_dual_split = (
        style_id == "ref-4-split"
        and not crop_chain
        and render_meta["width"] >= render_meta["height"] * 1.45
    )
    two_speakers = (
        person_tracker.detect_two_speakers(win_start, win_end)
        if (is_dual_split and person_tracker is not None)
        else None
    )

    sx_proxy = render_meta["width"] / max(1, meta["width"])
    sy_proxy = render_meta["height"] / max(1, meta["height"])

    if person_tracker is not None and not is_dual_split and not crop_chain:
        person_tracker.prepare_reel_anchor(render_win_start, render_win_end, person_focus)

    # Pass A: Render each segment video-only onto exact 30fps frame counts (-frames:v N -an)
    # and assemble dialogue audio in one sample-exact PCM WAV filtergraph (zero AAC concat drift).
    seg_files: List[Path] = []
    used_person_tracking = False
    tl_cursor = 0.0
    for idx, seg in enumerate(ordered_segs):
        use_punch = (idx % 2 == 0) and not crop_chain
        prim_fh = float(getattr(person_tracker, "primary_face_h", 0.0) or 0.0) if person_tracker is not None else 0.0
        if style_id in ("ref-backseat-qa", "ref-cardone-glow", "ref-white-banner-2027", "ref-3-kinetic", "ref-rounded-career") and not crop_chain:
            if render_meta["width"] >= render_meta["height"] * 1.3:
                zoom_val = 1.06
            elif person_focus == "auto" and 0.025 <= prim_fh <= 0.105:
                # Tall/classroom portrait shot with small standing speaker: punch in cleanly so tracking has real pan room
                zoom_val = round(min(1.42, max(1.26, 0.105 / max(0.055, prim_fh))), 2)
            else:
                zoom_val = 1.02
        elif person_focus == "auto" and render_meta["width"] >= render_meta["height"] * 1.3 and not crop_chain:
            zoom_val = 1.12 if use_punch else 1.04
        elif style_id == "ref-kinetic-script" and not crop_chain:
            zoom_val = 1.16 if use_punch else 1.08
        else:
            zoom_val = 1.15 if (style_id in ("ref-5-viral", "ref-11-banner", "ref-header-banner") and use_punch) else 1.0
        bw_beat = ""

        if is_dual_split:
            if two_speakers:
                (lx, ly), (rx, ry) = two_speakers
                lx, ly = lx * sx_proxy, ly * sy_proxy
                rx, ry = rx * sx_proxy, ry * sy_proxy
                used_person_tracking = True
            else:
                lx, ly = render_meta["width"] * 0.25, render_meta["height"] * 0.5
                rx, ry = render_meta["width"] * 0.75, render_meta["height"] * 0.5
            cw_l, ch_l, x0_l, y0_l = _compute_subject_crop(render_meta["width"], render_meta["height"], 1080, 960, lx, ly)
            cw_r, ch_r, x0_r, y0_r = _compute_subject_crop(render_meta["width"], render_meta["height"], 1080, 960, rx, ry)
            seg_fc = (
                f"[0:v]fps=30,split=2[vspL][vspR];"
                f"[vspL]crop={cw_l}:{ch_l}:{x0_l}:{y0_l},scale=1080:960:flags=lanczos,setsar=1[vtop];"
                f"[vspR]crop={cw_r}:{ch_r}:{x0_r}:{y0_r},scale=1080:960:flags=lanczos,setsar=1[vbot];"
                f"[vtop][vbot]vstack=inputs=2,drawbox=x=0:y=959:w=1080:h=2:color=black:t=fill[vseg]"
            )
        elif crop_chain:
            seg_fc = (
                f"[0:v]fps=30,{crop_chain}scale={target_w}:{target_h}:force_original_aspect_ratio=increase,crop={target_w}:{target_h},setsar=1{pad_after}{bw_beat}[vseg]"
            )
        else:
            traj = (
                person_tracker.track_segment_trajectory(
                    render_win_start + seg["start"], render_win_start + seg["end"], person_focus
                )
                if person_tracker is not None
                else []
            )
            if traj:
                used_person_tracking = True
                crop_boxes = []
                cw, ch = 1080, 1920
                for rel_t, raw_cx, raw_cy in traj:
                    bcw, bch, bx0, by0 = _compute_subject_crop(
                        render_meta["width"], render_meta["height"], target_w, target_h,
                        raw_cx * sx_proxy, raw_cy * sy_proxy, zoom=zoom_val
                    )
                    cw, ch = bcw, bch
                    crop_boxes.append((rel_t, bx0, by0))
                xs_b = [b[1] for b in crop_boxes]
                ys_b = [b[2] for b in crop_boxes]
                if len(crop_boxes) >= 2 and (max(xs_b) - min(xs_b) > 20 or max(ys_b) - min(ys_b) > 20):
                    def _build_pwl(pairs: List[Tuple[float, float]], snap_thresh: float) -> str:
                        if len(pairs) == 1:
                            return str(int(round(pairs[0][1])))
                        expr = str(int(round(pairs[-1][1])))
                        for k in range(len(pairs) - 2, -1, -1):
                            t0_k, v0_k = pairs[k]
                            t1_k, v1_k = pairs[k + 1]
                            dt_k = max(0.05, t1_k - t0_k)
                            dv = v1_k - v0_k
                            if abs(dv) > snap_thresh or abs(dv / dt_k) < 0.5:
                                # Instant crisp switch across two-speaker cuts or stationary hold
                                seg_str = str(int(round(v0_k)))
                            else:
                                slope = dv / dt_k
                                seg_str = f"{v0_k:.1f}+({slope:.2f})*(t-{t0_k:.2f})"
                            expr = f"if(lt(t,{t1_k:.2f}),{seg_str},{expr})"
                        return f"'{expr}'"

                    is_locked_prim = person_tracker is not None and person_tracker.reel_speaker_mode == "locked_primary"
                    x_expr = _build_pwl([(b[0], float(b[1])) for b in crop_boxes], 1e9 if is_locked_prim else cw * 0.55) if (max(xs_b) - min(xs_b) > 20) else str(int(round(sorted(xs_b)[len(xs_b) // 2])))
                    y_expr = _build_pwl([(b[0], float(b[2])) for b in crop_boxes], 1e9 if is_locked_prim else ch * 0.45) if (max(ys_b) - min(ys_b) > 20) else str(int(round(sorted(ys_b)[len(ys_b) // 2])))
                    seg_fc = (
                        f"[0:v]fps=30,crop={cw}:{ch}:{x_expr}:{y_expr},scale={target_w}:{target_h}:flags=lanczos,setsar=1{pad_after}{bw_beat}[vseg]"
                    )
                else:
                    med_x = int(round(sorted(xs_b)[len(xs_b) // 2])) & ~1
                    med_y = int(round(sorted(ys_b)[len(ys_b) // 2])) & ~1
                    seg_fc = (
                        f"[0:v]fps=30,crop={cw}:{ch}:{med_x}:{med_y},scale={target_w}:{target_h}:flags=lanczos,setsar=1{pad_after}{bw_beat}[vseg]"
                    )
            else:
                cw, ch, x0, y0 = _compute_subject_crop(render_meta["width"], render_meta["height"], target_w, target_h, None, None, zoom=zoom_val)
                seg_fc = (
                    f"[0:v]fps=30,crop={cw}:{ch}:{x0}:{y0},scale={target_w}:{target_h}:flags=lanczos,setsar=1{pad_after}{bw_beat}[vseg]"
                )

        n_frames = int(seg["n_frames"])
        seg_dur = n_frames / 30.0
        # Global Rule 3.6: Apply speaker-safe punch-in emphasis when no matching B-roll covers a topic trigger
        if not is_dual_split and not crop_chain and punch_emphasis_times:
            local_punches: List[Tuple[float, float]] = []
            for p_t in punch_emphasis_times:
                if tl_cursor <= p_t <= tl_cursor + seg_dur - 0.35:
                    lp0 = max(0.04, p_t - tl_cursor)
                    lp1 = min(seg_dur - 0.04, lp0 + 1.35)
                    if lp1 - lp0 >= 0.4:
                        local_punches.append((lp0, lp1))
            if local_punches:
                p_cond = "+".join(f"between(t,{a:.2f},{b:.2f})" for a, b in local_punches[:4])
                y_fac = "0.45" if pad_after else "0.28"
                seg_fc = seg_fc[:-len("[vseg]")] + f",scale=w='1080*(1+0.05*min(1,{p_cond}))':h='1920*(1+0.05*min(1,{p_cond}))':eval=frame,crop=1080:1920:(iw-1080)/2:(ih-1920)*{y_fac},setsar=1[vseg]"
        tl_cursor += seg_dur + (1.0 if idx == pause_after_idx else 0.0)
        seg_out = tmp_dir / f"seg_{reel_index}_{idx}.mp4"
        seg_src_ss = render_win_start + float(seg["start"])
        seg_cmd = [
            ffmpeg_bin, "-y", "-threads", "1",
            "-ss", f"{seg_src_ss:.6f}", "-t", f"{seg_dur + 0.15:.6f}",
            "-i", str(render_input_path),
            "-filter_complex_threads", "1",
            "-filter_complex", seg_fc,
            "-map", "[vseg]",
            "-an",
            "-frames:v", str(n_frames),
            "-r", "30",
            "-threads", "1",
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "16", "-pix_fmt", "yuv420p",
            str(seg_out),
        ]
        seg_res = run_cmd(seg_cmd, check=False)
        if not seg_out.exists() or seg_out.stat().st_size < 1024:
            raise RuntimeError(f"Segment {idx} render failed (code {seg_res.returncode}): {seg_res.stderr[-400:]}")
        seg_files.append(seg_out)

        if idx == pause_after_idx:
            pause_out = tmp_dir / f"seg_{reel_index}_pause.mp4"
            pause_cmd = [
                ffmpeg_bin, "-y", "-threads", "1",
                "-f", "lavfi", "-i", "color=c=#0A0A0A:s=1080x1920:r=30:d=1.0",
                "-frames:v", "30", "-r", "30", "-an",
                "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p",
                str(pause_out),
            ]
            run_cmd(pause_cmd, check=False)
            if pause_out.exists() and pause_out.stat().st_size > 512:
                seg_files.append(pause_out)

    base_video = tmp_dir / f"base_{reel_index}.mp4"
    if len(seg_files) == 1:
        base_video = seg_files[0]
    else:
        concat_txt = tmp_dir / f"concat_{reel_index}.txt"
        concat_txt.write_text(
            "\n".join(f"file '{str(sf).replace(chr(39), chr(39) + chr(92) + chr(39) + chr(39))}'" for sf in seg_files),
            encoding="utf-8",
        )
        run_cmd([ffmpeg_bin, "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-c", "copy", str(base_video)])

    # Detect actual face band on the cropped 1080x1920 video so hook title & subtitles NEVER cover faces
    safe_text_top_y: Optional[int] = None
    safe_sub_y: Optional[int] = None
    if base_video.exists():
        safe_text_top_y, safe_sub_y = _find_safe_text_zones(ffmpeg_bin, base_video, total_timeline_dur)

    title_y_off = int(ov.get("titleYOffset", 0) or 0)
    sub_y_off = int(ov.get("subtitleYOffset", 0) or 0)
    title_scale = float(ov.get("titleScale", 1.0) or 1.0)
    sub_scale = float(ov.get("subtitleScale", 1.0) or 1.0)
    accent_hex = str(ov.get("accentColor", "") or "")
    title_text_hex = str(ov.get("titleTextColor", "") or "")
    title_bg_hex = str(ov.get("titleBgColor", "") or "")
    allow_ta_script = bool(ov.get("allowTamilScript", False))
    sub_floor = 1380 if style_id in ("ref-kinetic-script", "ref-5-viral") else 1240
    eff_sub_y = (
        max(sub_floor, min(1550, (safe_sub_y or (1505 if style_id in ("ref-kinetic-script", "ref-5-viral") else 1420)) + sub_y_off))
        if (safe_sub_y is not None or sub_y_off != 0 or style_id in ("ref-kinetic-script", "ref-5-viral"))
        else None
    )

    overlay_pngs, sticker_pop_t, hook_title_meta = build_style_overlay_pngs(
        style_id=style_id,
        banner_title=banner_title,
        total_timeline_dur=total_timeline_dur,
        hook_end_t=hook_end_t,
        reel_dir=reel_dir,
        tmp_dir=tmp_dir,
        reel_index=reel_index,
        safe_text_top_y=safe_text_top_y,
        full_text=full_text,
        title_scale=title_scale,
        title_y_offset=title_y_off,
        accent_hex=accent_hex,
        title_text_hex=title_text_hex,
        title_bg_hex=title_bg_hex,
        allow_tamil_script=allow_ta_script,
    )
    banner_title = str(hook_title_meta.get("text") or banner_title)
    avoid_win = (
        float(hook_title_meta.get("t0", 0.0)),
        float(hook_title_meta.get("t1", 3.0)),
        int(hook_title_meta.get("y0", 240)),
        int(hook_title_meta.get("y1", 440)),
    ) if hook_title_meta else None
    has_ass = build_ass_subtitles(
        timeline_words,
        style_id,
        ass_path,
        safe_sub_y=eff_sub_y,
        sub_scale=sub_scale,
        accent_hex=accent_hex,
        allow_tamil_script=allow_ta_script,
        subtitle_font_override=str(ov.get("subtitleFont", "") or ""),
        avoid_title_window=avoid_win,
    )

    if use_sfx and sticker_pop_t is not None and _reserve_sfx(sticker_pop_t, 1.0):
        ev_pop = _pick_sync_sfx(
            sfx_kit_root, sfx_catalog,
            ("pops", "appear-and-vanish"), ("soft", "medium"),
            session_used_sfx, sfx_hist_set, pop_path,
            base_vol_db=-18.0, target_t=sticker_pop_t, ease_lead_s=0.0, kind="pop",
        )
        if ev_pop:
            ev_pop["vol_db"] = min(-16.8, max(-20.5, float(ev_pop.get("vol_db", -18.0))))
            sfx_events.append(ev_pop)

    if sfx_events:
        try:
            new_sfx_hist = sfx_hist_list + [e["id"] for e in sfx_events]
            sfx_hist_file.write_text(json.dumps(new_sfx_hist[-80:]), encoding="utf-8")
        except Exception:
            pass

    dialog_wav: Optional[Path] = None
    if has_audio:
        has_override_a = dialog_wav_override is not None and dialog_wav_override.exists()
        audio_src = str(dialog_wav_override) if has_override_a else str(render_input_path)
        audio_base_ss = 0.0 if has_override_a else render_win_start
        a_parts: List[str] = []
        a_labels: List[str] = []
        for idx, seg in enumerate(ordered_segs):
            sdur = seg["n_frames"] / 30.0
            a_st = audio_base_ss + float(seg["start"])
            a_parts.append(
                f"[0:a]atrim=start={a_st:.6f}:duration={sdur:.6f},asetpts=PTS-STARTPTS,"
                f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
                f"apad,atrim=0:{sdur:.6f}[da{idx}]"
            )
            a_labels.append(f"[da{idx}]")
            if idx == pause_after_idx:
                a_parts.append("anullsrc=r=48000:cl=stereo:d=1.0,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[dapause]")
                a_labels.append("[dapause]")
        if len(a_labels) == 1:
            a_parts.append(f"{a_labels[0]}acopy[daout]")
        else:
            a_parts.append(f"{''.join(a_labels)}concat=n={len(a_labels)}:v=0:a=1[daout]")
        dialog_wav = tmp_dir / f"dialog_{reel_index}.wav"
        a_res = run_cmd([
            ffmpeg_bin, "-y", "-threads", "1", "-i", audio_src,
            "-filter_complex_threads", "1", "-filter_complex", ";".join(a_parts),
            "-map", "[daout]", "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", str(dialog_wav),
        ], check=False)
        if not dialog_wav.exists() or dialog_wav.stat().st_size < 1024:
            raise RuntimeError(f"Audio timeline assembly failed (code {a_res.returncode}): {a_res.stderr[-400:]}")

    # Rebuild Pass B inputs: input 0 = base_video (video only), optional input 1 = lossless dialog_wav
    ff_inputs = ["-y", "-threads", "1", "-i", str(base_video)]
    dialog_in_idx: Optional[int] = None
    next_in_idx = 1
    if has_audio and dialog_wav is not None:
        dialog_in_idx = next_in_idx
        ff_inputs.extend(["-i", str(dialog_wav)])
        next_in_idx += 1
    broll_base_idx = next_in_idx
    for slot in broll_slots:
        ff_inputs.extend(["-threads", "1"])
        b_ss = float(slot.get("broll_ss", 0.0))
        b_dur = float(slot.get("broll_dur", 0.0))
        s_dur = float(slot.get("dur", 2.8))
        if b_ss > 0.05:
            ff_inputs.extend(["-ss", f"{b_ss:.2f}"])
        if b_dur >= b_ss + s_dur + 0.4:
            ff_inputs.extend(["-t", f"{s_dur + 0.35:.3f}"])
        else:
            ff_inputs.extend(["-stream_loop", "-1", "-t", f"{s_dur + 0.35:.3f}"])
        ff_inputs.extend(["-i", slot["path"]])
        next_in_idx += 1
    overlay_in_indices = []
    for ov_path, ov_t0, ov_t1, is_hook_ov in overlay_pngs:
        ff_inputs.extend(["-threads", "1", "-i", str(ov_path)])
        overlay_in_indices.append((next_in_idx, ov_t0, ov_t1, is_hook_ov))
        next_in_idx += 1
    bgm_in_idx = None
    if use_bgm:
        bgm_in_idx = next_in_idx
        ff_inputs.extend(["-threads", "1", "-i", str(bgm_path)])
        next_in_idx += 1
    sfx_in_entries = []
    for ev in sfx_events:
        sfx_in_entries.append((next_in_idx, ev))
        ff_inputs.extend(["-threads", "1", "-i", str(ev["path"])])
        next_in_idx += 1

    # Global Rule 4.1: Simple clean transitions (subtle soft alpha dissolve, zero blur smearing or harsh flashes)
    trans_by_t = {round(t_ev, 3): t_kind for t_ev, t_kind, _ in transition_seq}
    soft_fade_windows = [t_ev for t_ev, t_kind, _ in transition_seq if t_kind == "soft_fade"][:10]
    trans_filters: List[str] = []
    if soft_fade_windows:
        s_cond = "+".join(f"between(t,{max(0.0, ct - 0.05):.3f},{ct + 0.05:.3f})" for ct in soft_fade_windows)
        trans_filters.append(f"eq=brightness=-0.08:enable='{s_cond}'")
    trans_chain = ("," + ",".join(trans_filters)) if trans_filters else ""

    filter_parts = [f"[0:v]{color_grade}{trans_chain}[vstyled]"]

    if has_audio and dialog_in_idx is not None:
        # Global Rule 6: Clean background noise, level dialogue for Instagram Reels (-14 LUFS)
        dn_nr = 8 if (dialog_wav_override is not None and dialog_wav_override.exists()) else 14
        filter_parts.append(
            f"[{dialog_in_idx}:a]highpass=f=85,lowpass=f=13500,"
            f"afftdn=nr={dn_nr}:nf=-24:tn=1,"
            f"acompressor=threshold=-20dB:ratio=2.5:attack=10:release=120:makeup=1.5,"
            f"loudnorm=I=-14:TP=-1.5:LRA=8,"
            f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[dialog]"
        )

    cur_v = "[vstyled]"
    cardone_pip_y = min(1260, max(1220, (eff_sub_y or 1140) + 120))
    for b_idx, slot in enumerate(broll_slots):
        in_idx = broll_base_idx + b_idx
        ts = float(slot["timeline_start"])
        te = float(slot["timeline_end"])
        bd = float(slot["dur"])
        # Global Rule 5.5 + Rule 4.1: Exact same color grade + simple clean dissolve on B-roll seams
        is_cardone_pip = (style_id == "ref-cardone-glow" and b_idx % 2 == 1 and ts >= 3.1)
        if not effective_transitions_on:
            fade_in_out = ""
        else:
            fade_d = 0.16
            fade_out_b = max(0.25, bd - fade_d)
            fade_in_out = f",format=yuva420p,fade=t=in:st=0:d={fade_d:.2f}:alpha=1,fade=t=out:st={fade_out_b:.3f}:d={fade_d:.2f}:alpha=1"
        if is_cardone_pip:
            slot_fmt = "scale=800:360:force_original_aspect_ratio=increase,crop=800:360,setsar=1"
            pip_border = ",pad=808:368:4:4:color=white@0.96"
            bx_expr = "80"
            by_expr = str(cardone_pip_y)
        else:
            slot_fmt = broll_v_fmt
            pip_border = ""
            bx_expr = str(broll_x)
            by_expr = str(broll_y)
        pix_wrap = ",format=yuva420p" if fade_in_out else ""
        filter_parts.append(
            f"[{in_idx}:v]setpts=PTS-STARTPTS,trim=0:{bd:.3f},fps=30,{slot_fmt},{color_grade}{pip_border}{pix_wrap}{fade_in_out},setpts=PTS+{ts:.3f}/TB[vb{b_idx}]"
        )
        next_v = f"[vov{b_idx}]"
        filter_parts.append(
            f"{cur_v}[vb{b_idx}]overlay=x='{bx_expr}':y='{by_expr}':eof_action=pass:enable='between(t,{ts:.3f},{te:.3f})'{next_v}"
        )
        cur_v = next_v

    fonts_dir = reel_dir / "assets" / "fonts"

    for ov_idx, (in_idx, ov_t0, ov_t1, is_hook_ov) in enumerate(overlay_in_indices):
        next_v = f"[vpov{ov_idx}]"
        if is_hook_ov and ov_t1 > 0.35:
            # Rule 1B.5: Animate in within first <=0.25s (slide+alpha) and animate out in last <=0.25s
            ad = round(min(0.25, ov_t1 * 0.2), 3)
            fout = round(max(ad + 0.05, ov_t1 - ad), 3)
            slide_y = (
                f"if(lt(t,{ad:.3f}),42*(1-t/{ad:.3f})*(1-t/{ad:.3f}),"
                f"if(gt(t,{fout:.3f}),-28*((t-{fout:.3f})/{ad:.3f})*((t-{fout:.3f})/{ad:.3f}),0))"
            )
            filter_parts.append(
                f"[{in_idx}:v]loop=-1:size=1:start=0,setpts=PTS-STARTPTS,trim=0:{ov_t1:.3f},fps=30,format=yuva420p,"
                f"fade=t=in:st=0:d={ad:.3f}:alpha=1,fade=t=out:st={fout:.3f}:d={ad:.3f}:alpha=1[ovh{ov_idx}]"
            )
            filter_parts.append(
                f"{cur_v}[ovh{ov_idx}]overlay=x=0:y='{slide_y}':eof_action=pass:enable='between(t,{ov_t0:.3f},{ov_t1:.3f})'{next_v}"
            )
        else:
            filter_parts.append(
                f"{cur_v}[{in_idx}:v]overlay=x=0:y=0:eof_action=repeat:enable='between(t,{ov_t0:.3f},{ov_t1:.3f})'{next_v}"
            )
        cur_v = next_v

    post_filters: List[str] = []

    if has_ass:
        fonts_arg = f":fontsdir='{esc_ffmpeg(str(fonts_dir))}'" if fonts_dir.exists() else ""
        post_filters.append(f"ass='{esc_ffmpeg(str(ass_path))}'{fonts_arg}")

    post_filters.extend(["fps=30", "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709", "format=yuv420p"])
    filter_parts.append(f"{cur_v}{','.join(post_filters)}[vout]")

    if has_audio or use_bgm:
        mix_inputs: List[str] = []
        if has_audio and dialog_in_idx is not None:
            if use_bgm and bgm_in_idx is not None:
                filter_parts.append("[dialog]asplit=2[dialog_mix][dialog_sc]")
                mix_inputs.append("[dialog_mix]")
            else:
                mix_inputs.append("[dialog]")

        if use_bgm and bgm_in_idx is not None:
            fade_out_st = max(0.0, total_timeline_dur - 1.5)
            # Dialogue is normalized to -14 LUFS; keep Tamil BGM MILD (~-19.5 dB under speech = -33.5 LUFS, ducking slightly more during voice)
            bgm_base_i = -33.5 if (has_audio and dialog_in_idx is not None) else -18.0
            bgm_start_s = max(0.0, float(bgm_meta.get("bgm_trim_start") or 0.0))
            bgm_loop_e = float(bgm_meta.get("bgm_loop_end") or 0.0)
            has_loop_bounds = bgm_loop_e > bgm_start_s + 4.0
            trim_span = (bgm_loop_e - bgm_start_s) if has_loop_bounds else 0.0
            trim_slice = f"atrim=start={bgm_start_s:.3f}:end={bgm_loop_e:.3f}" if has_loop_bounds else f"atrim=start={bgm_start_s:.3f}"
            loop_seg = (
                f",aloop=loop=-1:size={max(48000, int(round(trim_span * 48000)))}"
                if has_loop_bounds and trim_span < total_timeline_dur + 0.25
                else ""
            )
            filter_parts.append(
                f"[{bgm_in_idx}:a]{trim_slice},asetpts=PTS-STARTPTS,"
                f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo"
                f"{loop_seg},atrim=0:{total_timeline_dur:.3f},asetpts=PTS-STARTPTS,"
                f"loudnorm=I={bgm_base_i:.1f}:TP=-2.0:LRA=5,"
                "equalizer=f=1200:t=q:w=1.4:g=-3.0,"
                "equalizer=f=2600:t=q:w=1.5:g=-3.5,"
                "lowpass=f=9500,"
                f"afade=t=in:st=0:d=0.45,afade=t=out:st={fade_out_st:.3f}:d=1.4[bgm_bed]"
            )
            if has_audio and dialog_in_idx is not None:
                # Calibrated mild sidechain: smooth Tamil song/BGM (-19 to -22 dB under -14 LUFS voice, gently rises on pauses)
                filter_parts.append(
                    "[bgm_bed][dialog_sc]sidechaincompress=threshold=0.032:ratio=4.0:attack=15:release=320:makeup=1:level_sc=1[bgm_duck]"
                )
                mix_inputs.append("[bgm_duck]")
            else:
                mix_inputs.append("[bgm_bed]")

        for si, (s_in_idx, ev) in enumerate(sfx_in_entries):
            trim_pfx = f"atrim=start={ev['trim_ss']:.3f},asetpts=PTS-STARTPTS," if ev.get("trim_ss", 0.0) > 0.005 else ""
            ms = int(ev.get("delay_ms", 0))
            vdb = float(ev.get("vol_db", -18.0))
            filter_parts.append(
                f"[{s_in_idx}:a]{trim_pfx}volume={vdb:.1f}dB,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,adelay={ms}|{ms},apad=whole_dur={total_timeline_dur:.3f}[sfx_d{si}]"
            )
            mix_inputs.append(f"[sfx_d{si}]")

        if len(mix_inputs) == 1:
            filter_parts.append(f"{mix_inputs[0]}alimiter=limit=0.891:attack=5:release=50[aout]")
        else:
            filter_parts.append(
                f"{''.join(mix_inputs)}amix=inputs={len(mix_inputs)}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.891:attack=5:release=50[aout]"
            )

    mix_has_audio = bool(has_audio or use_bgm)
    staged_output = tmp_dir / f"staged_{reel_index}_{output_path.name}"
    emit_progress(prog_start + int(prog_span * 0.25), f"{label_prefix}Rendering styled 9:16 reel...")
    ff_cmd = [
        ffmpeg_bin,
        *ff_inputs,
        "-progress", "pipe:1",
        "-nostats",
        "-filter_complex_threads", "1",
        "-filter_complex", ";".join(filter_parts),
        "-map", "[vout]",
        *(["-map", "[aout]"] if mix_has_audio else ["-an"]),
        "-t", f"{total_timeline_dur:.3f}",
        "-threads", "1",
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-rc-lookahead", "6",
        "-crf", "19",
        "-max_muxing_queue_size", "512",
        "-pix_fmt", "yuv420p",
        "-color_primaries", "bt709",
        "-color_trc", "bt709",
        "-colorspace", "bt709",
        *(["-c:a", "aac", "-b:a", "192k"] if mix_has_audio else []),
        "-movflags", "+faststart",
        str(staged_output),
    ]

    proc = subprocess.Popen(ff_cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    assert proc.stdout is not None and proc.stderr is not None
    stderr_chunks: List[str] = []

    def drain_stderr() -> None:
        assert proc.stderr is not None
        for err_line in proc.stderr:
            stderr_chunks.append(err_line)
            if len(stderr_chunks) > 200:
                stderr_chunks.pop(0)

    err_thread = threading.Thread(target=drain_stderr, daemon=True)
    err_thread.start()

    for line in proc.stdout:
        m = re.match(r"^out_time_us=(\d+)", line.strip())
        if m and total_timeline_dur > 0:
            sec = int(m.group(1)) / 1_000_000.0
            frac = min(1.0, max(0.0, sec / total_timeline_dur))
            pct = prog_start + int(prog_span * (0.25 + 0.68 * frac))
            emit_progress(pct, f"{label_prefix}Rendering styled 9:16 reel...")

    ret = proc.wait()
    err_thread.join(timeout=2.0)
    stderr_out = "".join(stderr_chunks)
    if ret != 0:
        err_lines = [ln for ln in stderr_out.splitlines() if any(k in ln.lower() for k in ("error", "invalid", "fail", "cannot", "unable", "no such"))]
        summary_err = "\n".join(err_lines[-15:]) if err_lines else stderr_out[-1000:]
        print(f"FFmpeg render failed (code {ret}):\n{summary_err}", file=sys.stderr)
        return ret, {}

    # Global Rule 7: Mandatory Pre-Export Checklist Verification & remediation before moving to final output_path
    emit_progress(prog_start + int(prog_span * 0.94), f"{label_prefix}Verifying 7 Global Editing Rules before export...")
    checklist_ok, checklist_report = verify_reel_checklist(
        video_path=staged_output,
        ffmpeg_bin=ffmpeg_bin,
        ass_path=ass_path if has_ass else None,
        timeline_words=timeline_words,
        allow_tamil_script=allow_ta_script,
        bgm_path=bgm_path if use_bgm else None,
        bgm_meta=bgm_meta,
        broll_slots=broll_slots,
        punch_emphasis_times=punch_emphasis_times,
        transition_seq=transition_seq,
        transitions_enabled=bool(effective_transitions_on),
        sfx_events=sfx_events,
        color_grade=color_grade,
        expect_audio=mix_has_audio,
        hook_title_meta=hook_title_meta,
        overlay_windows=[(t0, t1, is_h) for _p, t0, t1, is_h in overlay_pngs],
        total_duration=total_timeline_dur,
    )
    if not checklist_ok:
        failed_items = [k for k, v in (checklist_report.get("checks") or {}).items() if not v.get("ok")]
        print(f"[GlobalChecklist] Verification warning/failure on {output_path.name}: {failed_items}", file=sys.stderr)
        if not (checklist_report.get("checks", {}).get("safe_zone_aspect", {}).get("ok", True)):
            return 1, {"checklist": checklist_report}

    output_path.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(str(staged_output), str(output_path))

    orig_win_start = source_win_start if source_win_start is not None else win_start
    summary = {
        "index": reel_index,
        "total": reel_total,
        "outputPath": str(output_path),
        "styleId": style_id,
        "title": banner_title,
        "hookTitleMeta": hook_title_meta,
        "duration": round(total_timeline_dur, 2),
        "clips": [
            {
                "start": round(orig_win_start + s["start"], 3),
                "end": round(orig_win_start + s["end"], 3),
                "role": s["role"],
            }
            for s in ordered_segs
        ],
        "wordCount": len(timeline_words),
        "brollCount": len(broll_slots),
        "brollFiles": [s.get("name", "") for s in broll_slots],
        "punchCount": len(punch_emphasis_times),
        "bgmMeta": bgm_meta,
        "transitions": [{"t": t, "type": k, "dur": d} for t, k, d in transition_seq],
        "sfxFiles": [ev.get("id", "") for ev in sfx_events],
        "sfxEvents": [
            {"id": ev.get("id", ""), "kind": ev.get("kind", ""), "delay_ms": ev.get("delay_ms", 0), "vol_db": ev.get("vol_db", -18.0)}
            for ev in sfx_events
        ],
        "colorGrade": color_grade,
        "usedWhisper": used_whisper,
        "usedBgm": use_bgm,
        "usedTransitions": bool(effective_transitions_on),
        "usedPersonTracking": bool(used_person_tracking),
        "checklist": checklist_report,
    }
    return 0, summary


def verify_reel_checklist(
    *,
    video_path: Path,
    ffmpeg_bin: str,
    ass_path: Optional[Path],
    timeline_words: List[Dict[str, Any]],
    allow_tamil_script: bool,
    bgm_path: Optional[Path],
    bgm_meta: Dict[str, Any],
    broll_slots: List[Dict[str, Any]],
    punch_emphasis_times: List[float],
    transition_seq: List[Tuple[float, str, float]],
    sfx_events: List[Dict[str, Any]],
    color_grade: str,
    expect_audio: bool,
    hook_title_meta: Optional[Dict[str, Any]] = None,
    overlay_windows: Optional[List[Tuple[float, float, bool]]] = None,
    total_duration: float = 0.0,
    transitions_enabled: bool = True,
) -> Tuple[bool, Dict[str, Any]]:
    """Verifies all Global Editing Rules (1, 1B, 2-6) before final export and fixes audio clipping/gain if needed."""
    checks: Dict[str, Dict[str, Any]] = {}

    def _parse_ass_t(ts: str) -> float:
        parts = ts.strip().split(":")
        return int(parts[0]) * 3600.0 + int(parts[1]) * 60.0 + float(parts[2])

    # 1B. Hook Title check (0:00-0:03 once only, upper-middle safe zone, <=8 words, SFX, zero subtitle collision)
    ht_issues: List[str] = []
    hm = hook_title_meta or {}
    h_txt = str(hm.get("text") or "").strip()
    h_words = h_txt.split()
    h_t0 = float(hm.get("t0", -1.0))
    h_t1 = float(hm.get("t1", -1.0))
    expected_t1 = round(min(max(0.5, total_duration), 3.0), 3) if total_duration > 0 else 3.0
    hook_ovs = [w for w in (overlay_windows or []) if w[2]]
    if not h_txt or len(h_words) < 2 or len(h_words) > 8:
        ht_issues.append(f"word_count={len(h_words)}")
    if not allow_tamil_script and re.search(r"[\u0B80-\u0BFF]", h_txt):
        ht_issues.append("tamil_unicode_in_title")
    if len(hook_ovs) != 1 or abs(h_t0 - 0.0) > 0.02 or abs(h_t1 - expected_t1) > 0.06:
        ht_issues.append(f"timing={h_t0}..{h_t1}_exp_{expected_t1}_cnt={len(hook_ovs)}")
    hy0, hy1 = int(hm.get("y0", 0)), int(hm.get("y1", 0))
    hx0, hx1 = int(hm.get("x0", 0)), int(hm.get("x1", 1080))
    if hy0 < 180 or hy1 > 1220 or hx0 < 20 or hx1 > 1060:
        ht_issues.append(f"bounds=({hx0},{hy0})..({hx1},{hy1})")
    if expect_audio and not any(int(e.get("delay_ms", 9999)) <= 250 for e in sfx_events):
        ht_issues.append("missing_title_intro_sfx")

    # 1. Subtitles check (including non-overlap with 0:00-0:03 Hook Title)
    sub_issues: List[str] = []
    if timeline_words and (ass_path is None or not ass_path.exists()):
        sub_issues.append("missing_ass")
    elif ass_path is not None and ass_path.exists():
        txt = ass_path.read_text(encoding="utf-8", errors="ignore")
        min_w_t = min(float(w["t_start"]) for w in timeline_words) if timeline_words else 0.0
        max_w_t = max(float(w["t_end"]) for w in timeline_words) if timeline_words else 9999.0
        max_words_seen = 0
        max_lines_seen = 0
        has_tamil_script = False
        safe_x_bad = False
        safe_y_bad = False
        bound_bad = False
        title_sub_overlap = False
        for line in txt.splitlines():
            if not line.startswith("Dialogue:"):
                continue
            cols = line.split(",", 9)
            if len(cols) < 10:
                continue
            ev_s = _parse_ass_t(cols[1])
            ev_e = _parse_ass_t(cols[2])
            body = cols[9]
            pos_m = re.search(r"\\pos\((\d+),(\d+)\)", body)
            if pos_m:
                px, py = int(pos_m.group(1)), int(pos_m.group(2))
                if px > 540:
                    safe_x_bad = True
                if py > 1580 or py < 220:
                    safe_y_bad = True
                if ev_s < h_t1 and ev_e > h_t0 and hy1 > 0:
                    if not (py + 65 < hy0 - 8 or py - 65 > hy1 + 8):
                        title_sub_overlap = True
            visible = re.sub(r"\{[^}]*\}", "", body).strip()
            lines = [ln.strip() for ln in visible.split("\\N") if ln.strip()]
            max_lines_seen = max(max_lines_seen, len(lines))
            wc = len(re.findall(r"\S+", " ".join(lines)))
            max_words_seen = max(max_words_seen, wc)
            if not allow_tamil_script and re.search(r"[\u0B80-\u0BFF]", visible):
                has_tamil_script = True
            if timeline_words and (ev_s < min_w_t - 0.14 or ev_e > max_w_t + 0.25):
                bound_bad = True
        if max_words_seen > 5:
            sub_issues.append(f"max_words={max_words_seen}")
        if max_lines_seen > 2:
            sub_issues.append(f"max_lines={max_lines_seen}")
        if has_tamil_script:
            sub_issues.append("tamil_unicode_detected")
        if safe_x_bad or safe_y_bad:
            sub_issues.append("outside_safe_zone")
        if bound_bad:
            sub_issues.append("subtitle_outside_speech_bounds")
        if title_sub_overlap:
            ht_issues.append("title_overlaps_subtitle")
            sub_issues.append("subtitle_overlaps_hook_title")
    checks["hook_title"] = {
        "ok": len(ht_issues) == 0,
        "text": h_txt,
        "t0": h_t0,
        "t1": h_t1,
        "box": [hx0, hy0, hx1, hy1],
        "issues": ht_issues,
    }
    checks["subtitles"] = {"ok": len(sub_issues) == 0, "issues": sub_issues}

    # 2. Music check (require Tamil Trending BGM when Tamil library exists on disk)
    music_ok = bgm_path is not None and bgm_path.exists()
    has_tamil_lib = bgm_path is not None and (bgm_path.parent / "trending_music").exists() and any((bgm_path.parent / "trending_music").glob("tamil-*.mp3"))
    is_tamil_track = bool(bgm_meta.get("tamil_vibe"))
    if has_tamil_lib and not is_tamil_track:
        music_ok = False
    checks["music"] = {
        "ok": music_ok,
        "track": bgm_meta.get("title") or (bgm_path.name if bgm_path else ""),
        "mood": bgm_meta.get("detected_mood", ""),
        "bpm": bgm_meta.get("bpm", 0),
        "tamilVibe": is_tamil_track,
        "license": bgm_meta.get("license", ""),
    }

    # 3. B-roll / punch-in fallback check
    broll_durs_ok = all(1.45 <= float(s.get("dur", 0.0)) <= 4.1 for s in broll_slots)
    broll_ok = (len(broll_slots) >= 1 and broll_durs_ok) or len(punch_emphasis_times) >= 1
    checks["broll"] = {
        "ok": broll_ok,
        "count": len(broll_slots),
        "punchCount": len(punch_emphasis_times),
        "dursOk": broll_durs_ok,
    }

    # 4. Transitions & SFX check
    max_consec = 0
    cur_consec = 0
    prev_k = ""
    for _t, tk, _d in transition_seq:
        if tk == prev_k:
            cur_consec += 1
        else:
            prev_k = tk
            cur_consec = 1
        max_consec = max(max_consec, cur_consec)
    trans_durs_ok = all(0.10 <= d <= 0.40 for _, _, d in transition_seq)
    need_sfx = bool(transition_seq or (transitions_enabled and punch_emphasis_times))
    max_sfx_db = max((float(e.get("vol_db", -20.0)) for e in sfx_events), default=-20.0)
    trans_sfx_ok = (max_consec <= 2) and trans_durs_ok and ((not need_sfx) or (len(sfx_events) >= 1 and max_sfx_db <= -15.5))
    checks["transitions_and_sfx"] = {
        "ok": trans_sfx_ok,
        "transitions": len(transition_seq),
        "maxConsecutiveSame": max_consec,
        "sfxCount": len(sfx_events),
        "maxSfxDb": round(max_sfx_db, 2),
    }

    # 5. Color grade check (applied across clips & signalstats not crushed/blown)
    grade_issues: List[str] = []
    if not color_grade.strip():
        grade_issues.append("missing_grade")
    y_avg = None
    try:
        st_cmd = [
            ffmpeg_bin, "-v", "info", "-i", str(video_path),
            "-vf", "fps=0.5,signalstats,metadata=mode=print:file=-",
            "-frames:v", "6", "-f", "null", "-",
        ]
        st_res = run_command_text(st_cmd)
        y_vals = [float(m.group(1)) for m in re.finditer(r"lavfi\.signalstats\.YAVG=([0-9.]+)", st_res)]
        if y_vals:
            y_avg = round(sum(y_vals) / len(y_vals), 1)
            if y_avg < 20.0:
                grade_issues.append(f"crushed_blacks_yavg={y_avg}")
            elif y_avg > 235.0:
                grade_issues.append(f"blown_highlights_yavg={y_avg}")
    except Exception:
        pass
    checks["color_grade"] = {"ok": len(grade_issues) == 0, "yavg": y_avg, "issues": grade_issues}

    # 6. Audio cleanup / zero clipping & Reels loudness check (+ auto remediation once)
    audio_issues: List[str] = []
    mean_db = None
    max_db = None
    if expect_audio:
        for attempt in (0, 1):
            vd_cmd = [ffmpeg_bin, "-v", "info", "-i", str(video_path), "-af", "volumedetect", "-vn", "-f", "null", "-"]
            vd_out = run_command_text(vd_cmd)
            m_mean = re.search(r"mean_volume:\s*([-\d.]+)\s*dB", vd_out)
            m_max = re.search(r"max_volume:\s*([-\d.]+)\s*dB", vd_out)
            mean_db = float(m_mean.group(1)) if m_mean else None
            max_db = float(m_max.group(1)) if m_max else None
            needs_fix = (max_db is not None and max_db > -0.25) or (mean_db is not None and (mean_db < -24.5 or mean_db > -8.5))
            if needs_fix and attempt == 0:
                fixed_p = video_path.with_name(f"remediated_{video_path.name}")
                fix_res = run_cmd([
                    ffmpeg_bin, "-y", "-i", str(video_path),
                    "-c:v", "copy",
                    "-af", "loudnorm=I=-14:TP=-1.5:LRA=8,alimiter=limit=0.891:attack=5:release=50",
                    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(fixed_p),
                ], check=False)
                if fix_res.returncode == 0 and fixed_p.exists() and fixed_p.stat().st_size > 1024:
                    shutil.move(str(fixed_p), str(video_path))
                    continue
            if max_db is not None and max_db > -0.2:
                audio_issues.append(f"clipping_max={max_db}")
            if mean_db is not None and (mean_db < -25.0 or mean_db > -8.0):
                audio_issues.append(f"loudness_mean={mean_db}")
            break
    checks["audio_cleanup"] = {"ok": len(audio_issues) == 0, "meanDb": mean_db, "maxDb": max_db, "issues": audio_issues}

    # 7. Safe zone & aspect ratio (1080x1920 9:16 + A/V sync) check
    aspect_issues: List[str] = []
    pm = probe_media(ffmpeg_bin, str(video_path))
    if pm.get("width") != 1080 or pm.get("height") != 1920:
        aspect_issues.append(f"dim={pm.get('width')}x{pm.get('height')}")
    if expect_audio and not pm.get("has_audio"):
        aspect_issues.append("missing_audio_stream")
    checks["safe_zone_aspect"] = {"ok": len(aspect_issues) == 0, "width": pm.get("width"), "height": pm.get("height"), "issues": aspect_issues}

    all_ok = all(bool(v.get("ok")) for v in checks.values())
    return all_ok, {"passed": all_ok, "checks": checks}


def run_command_text(cmd: List[str]) -> str:
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=20)
        return (res.stdout or "") + "\n" + (res.stderr or "")
    except Exception:
        return ""


def _score_scan_wavs_in_process(items: List[Dict[str, Any]], whisper_model: str) -> List[Dict[str, Any]]:
    """Scores short scan WAV slices inside the current (preferably isolated) Python process."""
    _ensure_pylibs_path()
    hf_cache = _resolve_hf_cache_dir()

    fw_model = None
    tiny_model = None
    try:
        try:
            from faster_whisper import WhisperModel  # type: ignore

            if (hf_cache / "models--Systran--faster-whisper-tiny").exists():
                fw_name = "tiny"
            elif (hf_cache / "models--Systran--faster-whisper-small").exists():
                fw_name = "small"
            else:
                fw_name = whisper_model
            local_only = (hf_cache / f"models--Systran--faster-whisper-{fw_name}").exists()
            fw_model = WhisperModel(
                fw_name,
                device="cpu",
                compute_type="int8",
                cpu_threads=2,
                download_root=str(hf_cache) if hf_cache.exists() else None,
                local_files_only=local_only,
            )
        except Exception:
            import whisper  # type: ignore

            tiny_model = whisper.load_model("tiny")

        results: List[Dict[str, Any]] = []
        for it in items:
            wav_p = str(it["wav"])
            scan_len = float(it.get("scan_len", 16.0))
            best_score = 0.0
            try:
                segs: List[Dict[str, Any]] = []
                if fw_model is not None:
                    probe_segs, _info = fw_model.transcribe(
                        wav_p,
                        task="transcribe",
                        word_timestamps=False,
                        beam_size=1,
                        chunk_length=16,
                        vad_filter=False,
                        condition_on_previous_text=False,
                        no_repeat_ngram_size=4,
                        repetition_penalty=1.15,
                    )
                    for rs in probe_segs:
                        segs.append({
                            "start": float(rs.start),
                            "end": float(rs.end),
                            "text": str(getattr(rs, "text", "") or ""),
                        })
                elif tiny_model is not None:
                    res = tiny_model.transcribe(
                        wav_p,
                        word_timestamps=False,
                        fp16=False,
                        condition_on_previous_text=False,
                        no_speech_threshold=0.8,
                    )
                    segs = res.get("segments") or []

                speech_dur = sum(max(0.0, float(s.get("end", 0)) - float(s.get("start", 0))) for s in segs)
                word_count = sum(len(str(s.get("text", "")).split()) for s in segs)
                top_scores = sorted([score_segment(s) for s in segs], reverse=True)[:3]
                opening_scores = [score_segment(s) for s in segs if float(s.get("start", 99.0)) <= 10.0]
                density_bonus = 1.5 if speech_dur >= scan_len * 0.42 and word_count >= 10 else 0.0
                best_score = sum(top_scores) + (max(opening_scores, default=0.0) * 0.6) + density_bonus
            except Exception:
                best_score = 0.0
            results.append({"idx": int(it["idx"]), "score": round(best_score, 4)})
        return results
    finally:
        try:
            import gc
            del fw_model
            del tiny_model
            gc.collect()
        except Exception:
            pass


def _transcribe_isolated(wav_path: str, model_name: str, tmp_dir: Path) -> Dict[str, Any]:
    """Runs Whisper transcription in an isolated child Python process so MKL/Torch commit memory frees on exit."""
    out_json = tmp_dir / f"tr_{abs(hash(wav_path)) % 100000}.json"
    try:
        proc = subprocess.run(
            [
                sys.executable, "-u", str(Path(__file__).resolve()),
                "--_whisper-subtask", "transcribe", wav_path, model_name, str(out_json),
            ],
            stderr=sys.stderr,
            timeout=420,
        )
        if proc.returncode == 0 and out_json.exists():
            return json.loads(out_json.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"Isolated whisper subprocess fallback notice: {exc}", file=sys.stderr)
    return transcribe_with_whisper(wav_path, model_name)


def _scan_windows_isolated(items: List[Dict[str, Any]], whisper_model: str, tmp_dir: Path) -> List[Dict[str, Any]]:
    """Runs candidate hook slice scoring in an isolated child process so scanner MKL memory is reclaimed immediately."""
    manifest_p = tmp_dir / "scan_manifest.json"
    out_p = tmp_dir / "scan_scores.json"
    manifest_p.write_text(json.dumps({"model": whisper_model, "items": items}), encoding="utf-8")
    try:
        proc = subprocess.run(
            [
                sys.executable, "-u", str(Path(__file__).resolve()),
                "--_whisper-subtask", "scan", str(manifest_p), str(out_p),
            ],
            stderr=sys.stderr,
            timeout=360,
        )
        if proc.returncode == 0 and out_p.exists():
            return json.loads(out_p.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"Isolated scan subprocess fallback notice: {exc}", file=sys.stderr)
    return _score_scan_wavs_in_process(items, whisper_model)


def discover_windows_for_reels(
    *,
    ffmpeg_bin: str,
    full_wav_path: Optional[Path],
    duration: float,
    count: int,
    style_id: str,
    whisper_model: str,
    user_clips: List[Dict[str, float]],
    tmp_dir: Path,
) -> List[Tuple[float, float, Optional[Dict[str, Any]]]]:
    """
    Choose `count` non-overlapping viral windows [(win_start, win_end, cached_transcript_or_None)].
    For long videos (> 180s), scans M candidate slices quickly with Whisper `tiny` and picks
    top-scoring non-overlapping windows so full word-timestamp Whisper only runs on chosen windows.
    """
    max_reel_len = 58.0 if style_id in ("ref-header-banner", "ref-11-banner", "ref-rounded-career", "ref-4-split", "ref-kinetic-script") else 85.0

    # Respect user manual range if trimmed
    range_start = 0.0
    range_end = duration
    if user_clips and (
        len(user_clips) > 1
        or (len(user_clips) == 1 and (user_clips[0]["start"] > 0.25 or user_clips[0]["end"] < duration - 0.5))
    ):
        range_start = max(0.0, float(user_clips[0]["start"]))
        range_end = min(duration, float(user_clips[-1]["end"]))
        if range_end - range_start < 2.0:
            range_start, range_end = 0.0, duration

    avail_dur = max(0.5, range_end - range_start)

    if count == 1 and avail_dur <= 180.0:
        return [(range_start, range_end, None)]

    # If video is short relative to requested reel count, divide evenly along natural boundaries
    if avail_dur <= count * 30.0 or full_wav_path is None:
        win_len = avail_dur / count
        return [
            (round(range_start + i * win_len, 3), round(range_start + (i + 1) * win_len, 3), None)
            for i in range(count)
        ]

    # Pre-detect natural pauses across the source track so every candidate starts at a clean speech onset
    all_silences: List[Tuple[float, float]] = []
    try:
        all_silences = detect_silences(ffmpeg_bin, str(full_wav_path), duration)
    except Exception:
        all_silences = []

    # Give pick_editorial_plan a slightly wider slice (~52-66s) so it can trim at clean sentence boundaries up to max_reel_len
    target_win = min(max_reel_len + 8.0, max(48.0, avail_dur / max(count, 1.5)))
    min_valid_win = min(avail_dur, max(42.0, min(max_reel_len, target_win) * 0.82))
    max_start = max(range_start, range_end - min_valid_win)

    def _snap_to_pause_onset(raw_t: float) -> float:
        if not all_silences:
            return round(min(max(range_start, raw_t), max_start), 3)
        best_t: Optional[float] = None
        best_cost = 999.0
        for s_start, s_end in all_silences:
            pause_len = s_end - s_start
            if pause_len < 0.25:
                continue
            onset = max(range_start, s_end - 0.12)
            if onset > max_start:
                continue
            if raw_t - 6.0 <= onset <= raw_t + 9.0:
                cost = abs(onset - raw_t) - min(1.8, pause_len * 0.9)
                if cost < best_cost:
                    best_cost = cost
                    best_t = onset
        return round(best_t, 3) if best_t is not None else round(min(max(range_start, raw_t), max_start), 3)

    if avail_dur <= 180.0:
        emit_progress(22, "Transcribing audio to find top viral reels...")
        slice_wav = tmp_dir / "full_range.wav"
        if range_start > 0.05 or range_end < duration - 0.1:
            run_cmd([
                ffmpeg_bin, "-y", "-ss", f"{range_start:.3f}", "-t", f"{avail_dur:.3f}",
                "-i", str(full_wav_path), str(slice_wav),
            ])
        else:
            slice_wav = full_wav_path
        transcript = _transcribe_isolated(str(slice_wav), whisper_model, tmp_dir)
        segs = transcript.get("segments") or []
        candidates: List[Tuple[float, float, float]] = []
        usable = max(0.0, (max_start - range_start))
        step = max(16.0, usable / max(1, count * 3))
        pos = 0.0
        while range_start + pos <= max_start + 0.5:
            cs = _snap_to_pause_onset(range_start + pos)
            ce = round(min(range_end, cs + target_win), 3)
            rel_s = cs - range_start
            rel_e = ce - range_start
            win_segs = [s for s in segs if float(s.get("end", 0)) > rel_s and float(s.get("start", 0)) < rel_e]
            best_s = sum(sorted([score_segment(s) for s in win_segs], reverse=True)[:3]) if win_segs else 0.5
            candidates.append((best_s, cs, ce))
            pos += step
        candidates.sort(reverse=True)
        picked: List[Tuple[float, float, Optional[Dict[str, Any]]]] = []
        for _sc, cs, ce in candidates:
            if any(not (ce <= ps + 2.0 or cs >= pe - 2.0) for ps, pe, _ in picked):
                continue
            picked.append((round(cs, 3), round(ce, 3), None))
            if len(picked) >= count:
                break
        if len(picked) < count:
            seg_span = max(min_valid_win, (range_end - range_start) / count)
            picked = []
            for i in range(count):
                raw_cs = min(max_start, range_start + i * seg_span)
                cs = _snap_to_pause_onset(raw_cs)
                ce = round(min(range_end, cs + target_win), 3)
                picked.append((cs, ce, None))
        return sorted(picked, key=lambda x: x[0])

    # Long recording (> 180s): fast scan with cached faster-whisper tiny INT8 inside isolated subprocess across evenly spread slices
    emit_progress(18, f"Scanning long video for top {count} viral reel moments...")
    num_samples = min(8, max(count * 2 + 2, 6))
    scan_len = 16.0
    usable_span = max(0.0, max_start - range_start)
    scan_items: List[Dict[str, Any]] = []
    cand_bounds: List[Tuple[float, float]] = []

    for i in range(num_samples):
        raw_start = range_start + (usable_span * i / max(1, num_samples - 1))
        cand_start = _snap_to_pause_onset(raw_start)
        cand_end = round(min(range_end, cand_start + target_win), 3)
        if cand_end - cand_start < min_valid_win * 0.9:
            cand_start = round(max(range_start, range_end - target_win), 3)
            cand_end = round(range_end, 3)
        sample_wav = tmp_dir / f"scan_{i}.wav"
        run_cmd([
            ffmpeg_bin, "-y", "-ss", f"{cand_start:.3f}", "-t", f"{scan_len:.3f}",
            "-i", str(full_wav_path), str(sample_wav),
        ])
        scan_items.append({"idx": i, "wav": str(sample_wav), "scan_len": scan_len})
        cand_bounds.append((cand_start, cand_end))

    emit_progress(22, f"Analyzing {num_samples} candidate hook segments...")
    scan_scores = _scan_windows_isolated(scan_items, whisper_model, tmp_dir)
    score_by_idx = {int(r["idx"]): float(r.get("score", 0.0)) for r in scan_scores}
    scored_windows: List[Tuple[float, float, float]] = [
        (score_by_idx.get(i, 0.0), cs, ce)
        for i, (cs, ce) in enumerate(cand_bounds)
    ]
    emit_progress(30, "Selected top viral hook windows...")

    scored_windows.sort(reverse=True)
    picked_long: List[Tuple[float, float, Optional[Dict[str, Any]]]] = []
    for _sc, cs, ce in scored_windows:
        if any(not (ce <= ps + 4.0 or cs >= pe - 4.0) for ps, pe, _ in picked_long):
            continue
        picked_long.append((round(cs, 3), round(ce, 3), None))
        if len(picked_long) >= count:
            break

    # Fallback fill without tail scraps or overlap
    if len(picked_long) < count:
        for i in range(count):
            raw_cs = range_start + (usable_span * i / max(1, count - 1)) if count > 1 else range_start
            cs = _snap_to_pause_onset(raw_cs)
            ce = round(min(range_end, cs + target_win), 3)
            if any(not (ce <= ps + 4.0 or cs >= pe - 4.0) for ps, pe, _ in picked_long):
                continue
            picked_long.append((cs, ce, None))
            if len(picked_long) >= count:
                break

    return sorted(picked_long, key=lambda x: x[0])


def main() -> int:
    if len(sys.argv) >= 3 and sys.argv[1] == "--_whisper-subtask":
        sub_mode = sys.argv[2]
        if sub_mode == "transcribe" and len(sys.argv) >= 6:
            res = transcribe_with_whisper(sys.argv[3], sys.argv[4])
            Path(sys.argv[5]).write_text(json.dumps(res, ensure_ascii=False), encoding="utf-8")
            return 0
        if sub_mode == "scan" and len(sys.argv) >= 5:
            manifest = json.loads(Path(sys.argv[3]).read_text(encoding="utf-8"))
            scores = _score_scan_wavs_in_process(manifest.get("items") or [], str(manifest.get("model") or "base"))
            Path(sys.argv[4]).write_text(json.dumps(scores), encoding="utf-8")
            return 0
        return 2

    parser = argparse.ArgumentParser(description="LLBS Cuts Auto Analyze & Full Style Reel Pipeline")
    parser.add_argument("--input", required=True)
    parser.add_argument("--style", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--ffmpeg-bin", required=True)
    parser.add_argument("--reel-dir", required=True)
    parser.add_argument("--title", default="")
    parser.add_argument("--clips-json", default="[]")
    parser.add_argument("--crop-json", default="null")
    parser.add_argument("--whisper-model", default="base")
    parser.add_argument("--count", type=int, default=1)
    parser.add_argument("--music", default="auto", choices=["auto", "none", "ref5", "flute", "epic", "bed"])
    parser.add_argument("--transitions", default="on", choices=["on", "off"])
    parser.add_argument("--person-focus", default="auto", choices=["auto", "left", "right", "center"])
    parser.add_argument("--skills-dir", default="")
    parser.add_argument("--vendor-dir", default="")
    parser.add_argument("--broll-dirs", default="[]")
    parser.add_argument("--lut", default="none")
    parser.add_argument("--overrides-json", default="{}")
    parser.add_argument("--clean-vocals", action="store_true")
    parser.add_argument("--refresh-tamil-music", action="store_true")
    args = parser.parse_args()

    input_path = Path(args.input).resolve()
    output_path = Path(args.output).resolve()
    reel_dir = Path(args.reel_dir).resolve()
    skills_dir = Path(args.skills_dir).resolve() if args.skills_dir else None
    vendor_dir = Path(args.vendor_dir).resolve() if args.vendor_dir else None
    if vendor_dir is None:
        fallback_vd = reel_dir.parent / "vendor-repos"
        if fallback_vd.exists():
            vendor_dir = fallback_vd
    if vendor_dir and vendor_dir.exists():
        os.environ["LLBS_VENDOR_REPOS_DIR"] = str(vendor_dir)
        # Only append pure library roots AFTER venv site-packages/stdlib so scripts like
        # video-Kit/scripts/queue.py never shadow Python built-ins (e.g., queue.Queue).
        for sub in (
            reel_dir,
            vendor_dir / "reel-editor",
            vendor_dir / "tamil-nlp-catalog" / "src",
        ):
            if sub.exists() and str(sub) not in sys.path:
                sys.path.append(str(sub))
    broll_dir_list: List[Path] = []
    for preferred_bd in [
        Path(r"D:\llbs-brolls"),
        Path.home() / "llbs-brolls",
    ]:
        if preferred_bd.exists() and preferred_bd not in broll_dir_list:
            broll_dir_list.append(preferred_bd)
    try:
        for bd in json.loads(args.broll_dirs or "[]"):
            p = Path(bd).resolve()
            if p.name.lower() == "brolls" and p.parent.name.lower() == "reel editor":
                continue
            if p.exists() and p not in broll_dir_list:
                broll_dir_list.append(p)
    except Exception:
        pass
    for fallback_bd in [
        reel_dir / "assets" / "brolls",
        reel_dir / "assets" / "brolls_6596",
        Path.home() / ".gemini" / "antigravity" / "scratch" / "reel-editor" / "assets" / "brolls_6596",
    ]:
        if fallback_bd.exists() and fallback_bd not in broll_dir_list:
            broll_dir_list.append(fallback_bd)

    ffmpeg_bin = args.ffmpeg_bin
    style_id = args.style
    count = max(1, min(20, int(args.count)))
    music_mode = args.music
    transitions_on = args.transitions == "on"
    person_focus = args.person_focus
    lut_id = args.lut or "none"
    clean_vocals = bool(args.clean_vocals)
    if bool(args.refresh_tamil_music):
        updater = Path(__file__).resolve().parent / "update_tamil_trending_music.py"
        if updater.exists():
            subprocess.run([sys.executable, str(updater), "--refresh-live"], capture_output=True, text=True, timeout=180, check=False)

    # Wire bundled indic_viral_hook_analyzer triggers into global TRIGGER_KEYWORDS
    hook_engine = load_indic_hook_engine(reel_dir)
    if hook_engine is not None and hasattr(hook_engine, "triggers"):
        for tk in hook_engine.triggers.keys():
            TRIGGER_KEYWORDS.add(str(tk).lower())

    if not input_path.exists():
        print(f"Input file not found: {input_path}", file=sys.stderr)
        return 1

    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix="llbs_auto_reel_"))
    person_tracker: Optional[PersonTracker] = None

    try:
        signal.signal(signal.SIGTERM, lambda _s, _f: sys.exit(143))
        emit_progress(4, "Probing video & audio...")
        meta = probe_media(ffmpeg_bin, str(input_path))
        duration = meta["duration"]
        has_audio = meta["has_audio"]
        if meta["width"] <= 1920 and meta["height"] <= 1920:
            person_tracker = PersonTracker(input_path, meta["width"], meta["height"], tmp_dir, ffmpeg_bin=ffmpeg_bin)

        user_clips = json.loads(args.clips_json) if args.clips_json else []
        user_crop = json.loads(args.crop_json) if args.crop_json and args.crop_json != "null" else None

        full_wav_path: Optional[Path] = None
        if has_audio:
            ext_ws = Path.home() / ".gemini" / "antigravity" / "scratch" / "reel-editor"
            cached_wav_candidates = [
                reel_dir / f"{input_path.stem}_audio_16k.wav",
                ext_ws / f"{input_path.stem}_audio_16k.wav",
            ]
            found_cached = next(
                (
                    cw for cw in cached_wav_candidates
                    if cw.exists() and cw.stat().st_size > 1024 and cw.stat().st_mtime >= input_path.stat().st_mtime
                ),
                None,
            )
            if found_cached is not None:
                emit_progress(17, "Loaded cached 16kHz audio track for analysis...")
                full_wav_path = found_cached
            else:
                emit_progress(10, "Extracting audio track for speech & hook analysis...")
                full_wav_path = tmp_dir / "audio_16k.wav"
                wav_proc = subprocess.Popen(
                    [
                        ffmpeg_bin, "-y", "-i", str(input_path),
                        "-vn", "-ac", "1", "-ar", "16000",
                        "-progress", "pipe:1", "-nostats", str(full_wav_path),
                    ],
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True,
                )
                assert wav_proc.stdout is not None and wav_proc.stderr is not None
                wav_err: List[str] = []

                def drain_wav_err() -> None:
                    assert wav_proc.stderr is not None
                    for ln in wav_proc.stderr:
                        wav_err.append(ln)
                        if len(wav_err) > 100:
                            wav_err.pop(0)

                wav_t = threading.Thread(target=drain_wav_err, daemon=True)
                wav_t.start()
                for ln in wav_proc.stdout:
                    mm = re.match(r"^out_time_us=(\d+)", ln.strip())
                    if mm and duration > 0:
                        sec = int(mm.group(1)) / 1_000_000.0
                        pct = 10 + min(7, int((sec / duration) * 7))
                        emit_progress(pct, "Extracting audio track for speech & hook analysis...")
                wav_ret = wav_proc.wait()
                wav_t.join(timeout=2.0)
                if wav_ret != 0:
                    raise subprocess.CalledProcessError(wav_ret, wav_proc.args, stderr="".join(wav_err))

        windows = discover_windows_for_reels(
            ffmpeg_bin=ffmpeg_bin,
            full_wav_path=full_wav_path,
            duration=duration,
            count=count,
            style_id=style_id,
            whisper_model=args.whisper_model,
            user_clips=user_clips,
            tmp_dir=tmp_dir,
        )

        reel_summaries: List[Dict[str, Any]] = []
        session_used_brolls: set = set()
        session_used_bgms: set = set()
        session_used_titles: set = set()
        session_used_sfx: set = set()
        total_reels = len(windows)
        per_reel_span = max(1, (98 - 32) // max(1, total_reels))

        for idx, (win_start, win_end, cached_tr) in enumerate(windows):
            reel_num = idx + 1
            win_dur = max(0.5, win_end - win_start)
            p_base = 32 + idx * per_reel_span
            out_file = (
                output_path
                if total_reels == 1
                else output_path.parent / f"{output_path.stem}_reel_{reel_num}{output_path.suffix}"
            )

            segments: List[Dict[str, Any]] = []
            silences: List[Tuple[float, float]] = []
            used_whisper = False

            # Materialize window slice <=1080p FIRST so Whisper audio & Pass A video share exact t=0.000s keyframes
            slice_input_path = input_path
            slice_meta = meta
            slice_crop = user_crop
            slice_win_start = win_start
            slice_win_end = win_end
            slice_tracker = person_tracker
            temp_slice_tracker: Optional[PersonTracker] = None

            if (
                win_start > 0.05
                or win_end < duration - 0.1
                or meta["width"] > 1920
                or meta["height"] > 1920
                or abs(float(meta.get("fps", 30.0)) - 30.0) > 0.02
                or input_path.suffix.lower() in (".mov", ".mp4", ".mkv", ".webm")
            ):
                emit_progress(p_base + 1, f"Reel {reel_num}/{total_reels}: Preparing frame-locked 1080p clip slice...")
                slice_path = tmp_dir / f"slice_{reel_num}.mov"
                slice_cmd = [ffmpeg_bin, "-y", "-threads", "2"]
                if win_start > 0.05:
                    slice_cmd.extend(["-ss", f"{win_start:.3f}"])
                if win_end < duration - 0.1:
                    slice_cmd.extend(["-t", f"{win_dur + 0.5:.3f}"])
                scale_expr = (
                    ("scale=1920:-2:flags=bicubic," if meta["width"] >= meta["height"] else "scale=-2:1920:flags=bicubic,")
                    if (meta["width"] > 1920 or meta["height"] > 1920)
                    else ""
                )
                # CFR 30fps, zero B-frames, 0.5s GOP, and uncompressed PCM audio eliminate VFR & AAC encoder-delay drift
                slice_cmd.extend([
                    "-i", str(input_path),
                    "-avoid_negative_ts", "make_zero",
                    "-vf", f"{scale_expr}fps=30,format=yuv420p",
                    "-fps_mode", "cfr", "-r", "30", "-g", "15", "-bf", "0",
                    "-c:v", "libx264", "-preset", "ultrafast", "-crf", "16",
                    *(["-af", "aresample=async=1:first_pts=0", "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2"] if has_audio else ["-an"]),
                    str(slice_path),
                ])
                sl_res = run_cmd(slice_cmd, check=False)
                if slice_path.exists() and slice_path.stat().st_size > 10240:
                    slice_meta = probe_media(ffmpeg_bin, str(slice_path))
                    if slice_crop and all(k in slice_crop for k in ("x", "y", "width", "height")):
                        sx_s = slice_meta["width"] / max(1, meta["width"])
                        sy_s = slice_meta["height"] / max(1, meta["height"])
                        slice_crop = {
                            "x": max(0, int(round(slice_crop["x"] * sx_s))),
                            "y": max(0, int(round(slice_crop["y"] * sy_s))),
                            "width": max(2, int(round(slice_crop["width"] * sx_s)) & ~1),
                            "height": max(2, int(round(slice_crop["height"] * sy_s)) & ~1),
                        }
                    slice_input_path = slice_path
                    slice_win_start = 0.0
                    slice_win_end = slice_meta["duration"]
                    temp_slice_tracker = PersonTracker(slice_input_path, slice_meta["width"], slice_meta["height"], tmp_dir, ffmpeg_bin=ffmpeg_bin)
                    slice_tracker = temp_slice_tracker

            dialog_wav_override: Optional[Path] = None
            if has_audio:
                win_wav = tmp_dir / f"win_{reel_num}.wav"
                norm_af = ["-af", "highpass=f=85,dynaudnorm=f=150:g=15"]
                if slice_input_path != input_path:
                    run_cmd([ffmpeg_bin, "-y", "-i", str(slice_input_path), "-vn", *norm_af, "-ac", "1", "-ar", "16000", str(win_wav)])
                elif full_wav_path is not None:
                    if win_start > 0.05 or win_end < duration - 0.1:
                        run_cmd([
                            ffmpeg_bin, "-y", "-ss", f"{win_start:.3f}", "-t", f"{win_dur:.3f}",
                            "-i", str(full_wav_path), *norm_af, str(win_wav),
                        ])
                    else:
                        run_cmd([ffmpeg_bin, "-y", "-i", str(full_wav_path), *norm_af, str(win_wav)])

                if win_wav.exists() and win_wav.stat().st_size > 512:
                    if clean_vocals:
                        emit_progress(p_base + 2, f"Reel {reel_num}/{total_reels}: Running Demucs AI vocal isolation...")
                        cleaned = clean_audio_with_demucs(win_wav, tmp_dir, ffmpeg_bin)
                        if cleaned is not None:
                            dialog_wav_override = cleaned

                    emit_progress(p_base + 3, f"Reel {reel_num}/{total_reels}: Detecting speech & word timestamps...")
                    actual_slice_dur = slice_meta["duration"] if slice_input_path != input_path else win_dur
                    silences = detect_silences(ffmpeg_bin, str(win_wav), actual_slice_dur)
                    try:
                        transcript = cached_tr or _transcribe_isolated(str(win_wav), args.whisper_model, tmp_dir)
                        segments = transcript.get("segments") or []
                        used_whisper = len(segments) > 0
                    except Exception as exc:
                        print(f"Whisper warning on reel {reel_num}: {exc}", file=sys.stderr)
                        segments = []

            try:
                ret, summary = render_single_reel(
                    input_path=slice_input_path,
                    style_id=style_id,
                    output_path=out_file,
                    ffmpeg_bin=ffmpeg_bin,
                    reel_dir=reel_dir,
                    skills_dir=skills_dir,
                    broll_dirs=broll_dir_list,
                    custom_title=args.title,
                    user_crop=slice_crop,
                    user_clips=user_clips if total_reels == 1 and win_start == 0.0 and abs(win_end - duration) < 0.2 else None,
                    has_audio=has_audio,
                    meta=slice_meta,
                    win_start=slice_win_start,
                    win_end=slice_win_end,
                    segments=segments,
                    silences=silences,
                    used_whisper=used_whisper,
                    reel_index=reel_num,
                    reel_total=total_reels,
                    prog_start=p_base + 4,
                    prog_span=max(8, per_reel_span - 4),
                    tmp_dir=tmp_dir,
                    music_mode=music_mode,
                    transitions_on=transitions_on,
                    person_focus=person_focus,
                    person_tracker=slice_tracker,
                    lut_id=lut_id,
                    dialog_wav_override=dialog_wav_override,
                    source_win_start=win_start,
                    session_used_brolls=session_used_brolls,
                    session_used_bgms=session_used_bgms,
                    session_used_titles=session_used_titles,
                    session_used_sfx=session_used_sfx,
                    overrides=json.loads(args.overrides_json or "{}"),
                )
            finally:
                if temp_slice_tracker is not None:
                    temp_slice_tracker.close()
            if ret != 0:
                return ret

            reel_summaries.append(summary)
            print("REEL_DONE " + json.dumps(summary), flush=True)

        emit_progress(100, "Complete")
        if total_reels == 1 and reel_summaries:
            final_payload = {**reel_summaries[0], "reels": reel_summaries}
        else:
            final_payload = {
                "outputPath": reel_summaries[0]["outputPath"] if reel_summaries else str(output_path),
                "styleId": style_id,
                "reels": reel_summaries,
            }
        print("RESULT " + json.dumps(final_payload), flush=True)
        return 0
    finally:
        if person_tracker is not None:
            person_tracker.close()
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
