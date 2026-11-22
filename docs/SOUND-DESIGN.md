# AuraFlow Sound Design Reference

Goal: every soundscape should make the listener feel **physically present** in the place, and feel like a real high-end recording, not a generated one.
The rules below are in code at `lib/sound-design.ts`. They are used in two places:

1. **AI Director brief**: the director's system prompt gets a "SOUND DESIGN BRIEF" for the niche (mic technique, distance, space, frequency focus, stereo, things to avoid, volume ranges, layering rules).
2. **Prompt enhancer**: before each sound is generated, `enhanceSoundPrompt()` appends the technical descriptors the prompt is still missing. It always keeps "ultra-low noise floor, no hiss, no clipping, no music, no voices" and stays under 480 characters, because kie.ai Suno Sounds accepts at most 500.

Beds (long layers) are generated as seamless loops. Triggers (short one-shots) are generated without looping.

## The automatic audio team

The AI Director works as six roles at once, all automatic:

| Role | What it does in AuraFlow |
|---|---|
| Sound Designer | Picks every source, its exact material and texture, and how layers form one believable world. |
| Binaural Recording Engineer | Places sounds around the head (left/right, front/back, near/far) with dummy-head and close-mic cues. |
| Field Recordist | Describes sounds as real on-location recordings (low-noise mics, wind protection, contact mics, hydrophones). |
| Ambient / Soundscape Composer | Builds a calm 1–2 hour arc: far bed, near detail, sub layer, well-spaced triggers that never startle. |
| Audio Post-Production Engineer | Keeps it clean: ultra-low noise floor, no hum, hiss, clicks, AI artifacts, music or voices. |
| Mixing & Mastering Engineer | Sets layer volumes per niche; the renderer then masters automatically (below). |

## Automatic mixing & mastering (renderer)

After all layers are mixed, `masterFilter()` applies a per-category chain, then a 2-pass EBU R128 loudnorm to −14 LUFS / −1.5 dBTP:

1. **High-pass** to remove inaudible rumble (20 Hz for nature/noise so thunder and surf keep their sub-bass, 50–60 Hz for whisper, mouth and body-care niches).
2. **De-harsh EQ**: a −1 to −3 dB cut around 4.2 kHz, the band that becomes tiring over hours.
3. **Warmth low-pass** for steady noise niches (14 kHz).
4. **Stereo width** (1.0 for whispers so ear placement stays exact, up to 1.25 for nature and sound healing).
5. **Distance cues on triggers**: a share of trigger hits (0% for close ASMR, up to 55% for nature) is placed far away with air absorption (low-pass 3.5–6.5 kHz, −3 to −7 dB). The rest stay close and crisp, so the space feels deep.

## Terms and what they do for the listener

| Term | What it is | Effect on the listener |
|---|---|---|
| Proximity effect | Bass and low-mid boost when a directional mic is very close (about 2–15 cm). | Whispers, brushes and mouth sounds feel warm, full and right at the ear. |
| Ultra-low noise floor | No hiss, hum or preamp noise under the sound (silence below about −90 dBFS). | Quiet detail stays clean, with no listening fatigue over 1–2 hours. |
| High detail & transient response | The fast attack of each tap, crunch, droplet or click is kept sharp. | The crisp, tingly "I can almost touch it" quality. |
| Binaural recording (dummy head, HRTF) | Mics inside the ears of a model head (for example a Neumann KU100 or 3Dio) capture timing, level and ear-shape cues. | On headphones the sound is outside your head: left/right, front/back, near/far. |
| Stereo separation / wide image | Left and right carry different (decorrelated) content. | The space feels wide and enveloping instead of flat and centered. |
| ORTF / XY / spaced pair (AB) | Classic stereo mic setups. | ORTF = natural field width, XY = tight and mono-safe for close objects, AB = very spacious for rooms, rain and instruments. |
| Close-miking vs perspective | How far the mic is from the source. | Close = intimate and dry. Far = the sound sits in a place. A close layer over a distant bed creates depth. |
| Room tone / early reflections | The first echoes from walls, roof and floor. | The brain hears the size and material of the space (wooden cabin, tiled kitchen, cave). |
| Reverb tail / RT60 / natural decay | How long sound rings out in the space. | Long for singing bowls and halls, short and dry for whispers and tapping. |
| Air absorption / distance cues | Far sounds lose highs and become softer and more reverberant. | Puts thunder far away and drips close by. |
| Spectral balance (pink/brown tilt) | How energy is spread from lows to highs. | Warm tilt feels sleepy and calm; too much 3–6 kHz feels harsh. |
| Sub-bass extension | Rumble below about 60 Hz. | Thunder, surf and engines feel physical. |
| Natural dynamic range | Soft-to-loud variation is left intact. | Sounds real; over-compression sounds artificial and tiring. |
| Material specificity | Naming the exact surface (tin roof, pine needles, ceramic mug, kraft paper). | The single biggest realism cue: material decides the timbre. |
| Contact mic / hydrophone | Pick up vibration through solids or water. | The inside-the-object sound of purring, ice cracking, underwater bubbles. |
| Seamless loop | Start and end match. | Beds repeat for hours without an audible seam. |
| Sibilance / plosive control | De-essing and a pop filter. | Whispers stay soft at high volume, with no sharp "s" or "p" bursts. |
| Phase coherence / mono compatibility | Left and right don't cancel each other. | Still full on phone speakers. |
| Movement / 3D panning | Sources move slowly around the listener. | A strong "someone is here with me" feeling and tingles. |
| No clipping, no artifacts | No distortion, crackle or metallic AI artifacts. | Nothing breaks the immersion. |

## Profile per niche category

All 728 niches fall into 14 categories. Each category has a recording profile:

| Category | Mic technique | Perspective | Space | Stereo | Avoid |
|---|---|---|---|---|---|
| Nature & Weather | Binaural or ORTF field recording | Close detail layer over a mid-distance bed | Real outdoor space | Very wide, 360° | Music, voices, traffic, mic wind |
| Ambience & Noise | Omni or AB pair | Listener in the middle | The real room or machine | Wide, decorrelated | Sudden events, tonal beeps |
| Whisper & Vocal | KU100-style binaural, 5–15 cm | At the ear | Small treated, dry room | Precise ear placement | Echo, sibilance, pops |
| Roleplay | Binaural, performer moving | 10–50 cm, moving | The scenario's room | 3D movement | Harsh "s", loud echo |
| Food & Mukbang | Close condenser/binaural, 10–20 cm | Close | Dry room | Centered, slight width | Talking, clipping |
| Cooking & Drinks | Close + room pair | Close with kitchen air | Kitchen/café reflections | Moderate | Fan hum, clipping |
| Tapping & Tactile | Binaural or small-diaphragm pair | Very close, L/R | Dry room | Strong L/R | Echo, clipping |
| Satisfying & Crafts | Close + contact mic | Close-up | Quiet workshop | Moderate | Tool whine |
| Cleaning & Restoration | Close + room pair | Close to medium | Room/garage/bathroom | Moderate | Motor whine, harshness |
| Beauty & Body Care | Binaural, 3–10 cm | At ear/scalp | Treated, dry | Ear to ear | Harsh scratching |
| Sound Healing & Music | AB/ORTF + spot mic | 1–2 m | Resonant room, 3–6 s reverb | Wide, spacious | Startling strikes |
| Animals & Pets | Close + contact mic | Close | Home/habitat | Moderate | Barking, sudden calls |
| Retro Tech & Objects | Close + a little room | Close-up | Vintage room | Moderate, centered | Electrical hum |
| Visual & Style | Binaural | Close, moving | Dry room | 3D / 8D rotation | Harshness |

Source refinements (matched on the niche name or the layer prompt): thunderstorm, rain, fire, ocean, flowing water, wind and snow, forest, night insects, café and public spaces, steady noise (white/brown/fan), heartbeat/womb, resonant instruments, ear-close vocal, tapping, crinkle and paper, eating, mechanical typing, brushing and skin, purring. Each one adds specific bed and trigger descriptors. For example, rain adds "dense rain with individual droplet detail, rain on specific surfaces, close drips over a distant rain wash".

## Mixing rules the director must follow

- Layer for depth: one wide distant bed, one closer detail bed, an optional low sub layer, and 3–6 triggers at different distances.
- Volume ranges per category (for example Nature: beds −14 to −4 dB, triggers −16 to −4 dB; Whisper: beds −20 to −10 dB, triggers −14 to −4 dB).
- The final mix is normalized to −14 LUFS (YouTube's loudness target) by the renderer.

## Background sources

These are the standard references for the concepts above (general audio engineering knowledge, not quoted):

- Shure and Sennheiser microphone guides on the proximity effect and polar patterns.
- Neumann KU100 documentation on binaural (dummy head) recording and HRTF.
- DPA Microphones "Mic University" on stereo techniques (XY, ORTF, AB, MS).
- EBU R128 and YouTube's loudness normalization (about −14 LUFS).
- Field recording practice (wind protection, low self-noise mics, contact mics and hydrophones).
