# LLBS Cuts: Global Editing Rules

These rules apply to EVERY video, with or without a reference video.
A reference video can change the style (fonts, grade look, pacing),
but it can never turn off a rule below.

## 1. Subtitles
1. Transcribe with Whisper and use word-level timestamps.
2. Language logic (per sentence or segment):
   - Speaker says English -> subtitle in English.
   - Speaker says Tamil -> subtitle in Tanglish (Tamil in English letters).
   - Mixed sentence -> keep each word in the language spoken:
     English words in English, Tamil words in Tanglish.
   - Never output Tamil script unless the user asks for it.
3. Sync:
   - Each word or phrase appears exactly when it is spoken.
   - Maximum drift is 100 ms.
   - Never show a subtitle before the voice starts or after it ends.
4. Format:
   - Maximum 2 lines and 3-5 words per caption (reel-style short chunks).
   - Break lines at natural phrase boundaries, never mid-phrase.
   - Fix spelling, repeated words, and filler noise.
   - Keep the Tanglish spelling consistent for the same word across the whole video.
5. Style:
   - Bold, high-contrast font with outline or shadow, readable on any background.
   - Keep captions inside the safe zone, away from Instagram UI (not at the very bottom or the right edge).
   - Highlight the current word or key words with an accent colour.
   - Use the caption font from the reference if one is given; otherwise use the app default.

## 1B. Hook Title (first 3 seconds)
1. Every video MUST start with a hook title shown for exactly 3 seconds
   (0:00 to 0:03).
2. The title must be directly related to the video's content.
   - Generate it from the transcript: the main topic, the biggest
     promise, or the most surprising line.
   - Never use a generic or unrelated title.
3. Writing rules:
   - Maximum 6-8 words, short and punchy, written to make people
     stop scrolling (curiosity, a question, a number, or a bold claim).
   - Same language logic as subtitles: English video -> English title,
     Tamil video -> Tanglish title.
   - No clickbait that the video doesn't deliver.
4. Colours:
   - Use the colours from the reference video: its title or caption colours
     for text, highlight, and background or box, plus its accent colour.
   - If no reference is given, use the brand kit colours, or the app default.
   - Text must stay readable on any footage
     (use an outline, shadow, or a solid box behind it).
5. Animation:
   - Animate in within the first 0.3 s (pop, slide, or scale), and animate
     out in the last 0.3 s. Stay fully visible in between.
   - Add a small SFX (pop or whoosh) when the title appears.
6. Placement:
   - Keep it inside the safe zone, near the upper-middle of the frame,
     and not over the speaker's face.
   - Don't overlap it with the subtitles. Hold the subtitles back or move
     them lower while the title is on screen.
7. Show the title once only. It must not repeat later in the video.
8. The user can edit the title text before export.

## 2. Music
1. Every video MUST have background music.
2. Use a Tamil Instagram trending track (from the app's trending music library; update it regularly).
3. Pick the track by mood and pace of the video (energetic, emotional, comedy, motivational).
4. Mixing:
   - Voice always stays clear and on top.
   - Music sits at roughly -18 to -22 dB under speech.
   - Auto-duck the music while someone speaks and bring it up in pauses.
   - Fade in at the start and fade out at the end.
5. Cut on the beat where possible (transitions and key cuts land on beats).
6. Use only licensed or Instagram-available tracks.

## 3. B-roll
1. Every video MUST include B-roll.
2. B-roll must be directly related to what is being said at that moment. Match it to the transcript keywords and topic. Never use random or unrelated clips.
3. Place B-roll over the part where the topic is mentioned. Keep the speaker's voice running underneath.
4. Each B-roll clip lasts 1.5-4 seconds. Return to the speaker between clips so it doesn't feel overloaded.
5. Quality: same resolution and aspect ratio as the main video, and colour graded to match.
6. If no related B-roll is found, use a zoom, a punch-in, or text emphasis instead of unrelated footage.

## 4. Transitions and SFX
1. Use a transition at every major cut or B-roll change. Keep them fast (0.1-0.4 s) and clean. Vary them, but don't use the same one more than 2 times in a row.
2. Every transition gets a matching SFX (whoosh, swipe, hit, pop).
3. Add SFX for emphasis:
   - Text pop-ups, key words, number or price reveals.
   - Laughs, reactions, and impact moments.
4. SFX volume stays below the voice and never covers speech.
5. Sync each SFX to the exact frame of its transition or action.

## 5. Color Grading
1. Every video MUST be colour graded. No flat or raw footage.
2. If a reference video is given, match its look exactly (contrast, saturation, temperature, tint, highlights, shadows, skin tone).
3. If no reference is given, apply the default cinematic grade of the app.
4. Keep skin tones natural. Don't crush blacks or blow out highlights.
5. Keep the grade the same across all clips in the video, including B-roll, so it looks like one video.

## 6. Audio Cleanup
1. Remove background noise and interrupting sounds from the voice track.
2. Normalise the voice level across the whole video.
3. Final loudness target is suitable for Instagram reels.

## 7. Final Checklist (verified automatically before export)
- [ ] Hook title shown cleanly from 0:00 to 0:03 once only, in English / Tanglish, inside upper-middle safe zone with no subtitle/face overlap
- [ ] Subtitles synced and in the correct language (English / Tanglish)
- [ ] Tamil trending music added, ducked under voice
- [ ] Related B-roll on all topic moments
- [ ] Transitions with matching SFX
- [ ] Colour grade applied (matching the reference if given)
- [ ] Audio clean, no clipping
- [ ] Safe-zone and aspect ratio correct (9:16 for reels)
If any item fails, fix it and re-check before export.
