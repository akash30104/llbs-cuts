---
name: indic-viral-hooks
description: "AI-driven Viral Hook extraction, analysis, and optimization pipeline for Indic (Tamil, Hindi, Telugu, Malayalam) podcast reels and short-form video. Integrates Vyral Content 3-layer hook frameworks, OpenAI Whisper millisecond alignment, Pyannote Audio speaker detection and conversational diarization, AI4Bharat IndicTrans2 and Indic Speech Suite cross-lingual translation, and Tamil NLP Catalog emotional trigger lexicons."
license: MIT
metadata:
  author: Antigravity AI
  version: 1.0.0
  category: content-creation
  tags: [indic, tamil, hooks, viral, pyannote, whisper, indictrans2, ai4bharat, short-form, reels]
---

# Indic Viral Hook Engine (Tamil & Multilingual Podcasts)

Extracts, structures, and optimizes high-retention viral hooks for Tamil and Indic podcast reels using an ensemble of 6 specialized tools:

1. **Vyral Content (`viral-hooks`)**: The 3-layer hook architecture (Visual, Verbal, On-Screen Text) and proven retention archetypes.
2. **OpenAI Whisper**: Colloquial speech-to-text with millisecond-accurate word boundaries to eliminate leading silence.
3. **Pyannote Audio (`pyannote.audio`)**: Speaker diarization and conversational turn detection (Host vs Guest tension).
4. **AI4Bharat IndicTrans2**: Colloquial Tamil to viral English semantic translation.
5. **AI4Bharat Indic Language Suite**: Offline speech translation and acoustic phoneme mapping.
6. **Tamil NLP Catalog**: Emotional trigger lexicon and sentiment scoring for Tamil social media virality.

---

## The 3-Layer Indic Hook Architecture

```
Layer 1: VISUAL HOOK (0.0s - 2.5s)
  ├─ Speaker intense facial expression / animated hand gesture / physical prop (e.g. Casio watch)
  └─ Dynamic cut to thematic 4K B-roll by second 2 (crosswalk, silhouette, golden light)

Layer 2: VERBAL HOOK (0.0s - 3.0s)
  ├─ Instant vocal onset (0.0s) with zero throat-clearing, silence, or intro music
  └─ High-energy opening punchline or uncomfortable question in colloquial spoken Tamil

Layer 3: ON-SCREEN TEXT HOOK (Persistent Banner)
  ├─ 3 to 7 bold English words in high-contrast Orange (#EA8207) banner at top
  ├─ Emotional/contextual emojis (💔, 🔥, 🏠, ⌚, 🥺)
  └─ Running karaoke subtitles below speaker (Spoken word Orange, others White)
```

---

## 5 Proven Indic Hook Archetypes

1. **The Taboo Debate / Moral Conflict** (e.g., *IS PDA IN PUBLIC WRONG? 💔🔥*)
   - *Framework*: Galloway / Hormozi
   - *Retention Mechanic*: Forces viewer to take sides in the comments within 1.5 seconds.
2. **The Sacred Emotional Dilemma** (e.g., *CAN A WIFE EVER REPLACE A MOTHER? 🥺❤️*)
   - *Framework*: Kallaway Emotional Anchor
   - *Retention Mechanic*: Taps into core cultural reverence and visceral emotional debate.
3. **The Uncomfortable Direct Question** (e.g., *WOULD YOU ACCEPT YOUR MOM'S EX? 💔⚠️*)
   - *Framework*: Brunson Open Loop
   - *Retention Mechanic*: Leaves an open loop the viewer's brain must resolve.
4. **The Counter-Intuitive Truth** (e.g., *A HOUSE WITHOUT A WOMAN IS JUST A ROOM! 🏠❤️*)
   - *Framework*: Hormozi Contrarian
   - *Retention Mechanic*: Disrupts casual assumptions with an unarguable life reality.
5. **The Pattern Interrupt Metaphor** (e.g., *CASIO WATCH: REPAIR, DON'T REPLACE! ⌚💎*)
   - *Framework*: MrBeast Specific Noun / Welsh
   - *Retention Mechanic*: Uses a tangible everyday physical object to illustrate profound relationship loyalty.

---

## Tool Integration & Pipeline Workflow

```mermaid
flowchart TD
    RawAudio["Podcast Audio / Video (Tamil)"] --> Pyannote["Pyannote Audio: Speaker Diarization"]
    RawAudio --> Whisper["OpenAI Whisper: Millisecond Tamil ASR"]
    
    Pyannote --> Diarize["Identify Host Question vs Guest Punchline"]
    Whisper --> Timestamps["Extract Exact Word Timestamps [t_start, t_end]"]
    
    Diarize --> HookSegment["Select 0.0s-3.0s Verbal Hook Window"]
    Timestamps --> HookSegment
    
    HookSegment --> TamilNLP["Tamil NLP Catalog: Emotional Trigger Weighting"]
    TamilNLP --> IndicTrans["IndicTrans2: Colloquial Tamil -> Viral English Title"]
    
    IndicTrans --> Vyral["Vyral Content: 3-Layer Synthesis"]
    Vyral --> Output["Rendered Native 4K Reel (Title + Video + B-Roll + Running Subs)"]
```

---

## Installed Locations

- **Tool Scripts & Repos**:
  - IndicTrans2: `/Users/pgi/.gemini/antigravity/scratch/tools/IndicTrans2`
  - INDIC-LANGUAGE-SUITE: `/Users/pgi/.gemini/antigravity/scratch/tools/INDIC-LANGUAGE-SUITE`
  - pyannote-audio: `/Users/pgi/.gemini/antigravity/scratch/tools/pyannote-audio` (Package `pyannote.audio` 4.1.1 installed in `.venv`)
  - tamil-nlp-catalog: `/Users/pgi/.gemini/antigravity/scratch/tools/tamil-nlp-catalog`
  - Whisper: Installed in `.venv`
  - Vyral Content Skills: `/Users/pgi/.gemini/config/skills/viral-*`
- **Hook Analyzer Engine**:
  - `/Users/pgi/.gemini/antigravity/scratch/reel-editor/indic_viral_hook_analyzer.py`
