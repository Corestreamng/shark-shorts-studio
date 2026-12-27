# UX audit: steps 0–5, Simple and Pro mode (2026-12-26)

> **Status, 2026-12-26:** the findings below describe the app before the fixes. They have since been worked through
> (uncommitted). Still open: film-style looks can't redraw a single scene; "note a problem" is done as scene comments
> (tap a moment in the video), not as timestamped notes.

## Method and limits

- Read the app code for every step.
- Rendered steps 1–5 in both modes at 1920×1040, using a copy of the "noise-cancelling headphones" project.
- Step 0 and the "no script yet" state are from code only.
- Not covered: phone layout, live clicking, timing of AI runs.
- **Seen** = visible in the renders. **Code** = established by reading code, not reproduced.

## Summary

The pipeline is sound: edits only rebuild what they affect, AI edits show a before/after, and script history can be restored.
The weak part is refinement. Script editing can silently lose work, pictures can barely be refined, and the screens do not
lead the user from a problem to the place that fixes it. Simple and Pro are almost the same where it matters most.

## Fix first

| # | Problem | Evidence | Suggested fix |
|---|---|---|---|
| 1 | **Unsaved script edits can overwrite newer changes.** While Script has unsaved edits, it ignores newer scripts from the server. Changing a character voice, rewriting, polishing, using another version, or "Fix with AI" from Publish, then pressing Save, writes the old draft over it. | Code: `script_step.dart:353`, `:207`; `voice_step.dart` `_setCastVoice`; `publish_step.dart` `_Issue` | Save (or ask) before any action that changes the script. Warn when the script changed underneath a draft. |
| 2 | **Leaving the project drops unsaved edits without asking.** | Code: Back in `project_screen.dart` has no dirty check | Confirm "Save / Discard / Stay". |
| 3 | **Simple mode has no way to pick a look on the Pictures step**, although the step says "Pick how it looks. Try different looks" and lists "Pick a look". The look chip is on Script; `LookTryCard` exists but is not used anywhere. | Seen and code | Put the look chip and "try this look" at the top of Pictures. |
| 4 | **"All set" while the review says 55/100, NEEDS WORK, with blockers.** The sidebar tick is green and Next is offered. Facts and review are not required items. | Seen; `engine/checklist.ts` | Keep Next available, but say "Ready, with N problems" and link to them, as Publish already does. |
| 5 | **The voice chosen in "Hear your own words" changes the global setting**, so it affects every project. Nothing on screen says so. | Code: `saveSettings` in `voice_step.dart` | Label it "for all videos", or store the voice per project. |

## Step by step

### 0 · Brief
- Simple mode cannot set writer notes, characters, source folder or custom length when **creating**; all appear when editing. Offer a collapsed "More options" at creation.
- Custom length accepts 10–300 s, the engine accepts up to 900 s on creation and clamps to 300 s on edit.
- Script, voice and pictures have their own settings (conversation, voice, look, presenter) spread across steps, so "what did I choose?" has no single answer.

### 1 · Script
- **Very long:** about 9,500 px (Simple) and 10,200 px (Pro), roughly nine screens. In both, the review card comes **before** the hook and scenes, so the first editable line is thousands of pixels down. (Seen)
- The fact list shows every claim, including verified ones, with each sentence printed twice (claim, then basis). Collapse verified claims. (Seen)
- "15 suggestions" but only 8 are shown, with no "show more". (Code: `issues.take(8)`)
- Each "Fix this" is a separate AI run and review. Let the user tick several issues and fix them in one pass.
- AI proposals are all-or-nothing. Allow accepting changes one by one.
- After Apply, the review goes "out of date" and has to be re-run by hand. Offer "Apply and re-check".
- Storyboard numbers scenes 1, 2, 3…, while cards, review and file names use ids, here s1, s2, **s8, s9**, s3. Show the position number everywhere and keep ids internal. (Seen)
- History restores whole versions but cannot show what a version contains before restoring.
- Camera motion shows raw values (`push-in`, `pan-left`). (Code)

### 2 · Voice
- Narration rows cannot be played or edited. The user can preview a sample but cannot hear a recorded scene, and has to find the scene again in Script to change a word. Add ▶ and "Edit line" per row. (Seen)
- "Length 73 s is outside 35–65 s" offers no action. Offer "Shorten with AI" or "Speed up". (Seen)
- Simple and Pro are identical.

### 3 · Pictures
- **One scene cannot be refined.** A tile offers Upload/Replace and Copy only. There is no "redraw this scene", no edit of its picture idea, and no larger view of a still. "Draw the pictures" acts on the whole video. (Code, seen)
- Tiles do not say whether a picture is out of date.
- "Drawn by code" sits above "4 empty" tiles that show prompt text, which reads as a failure. Say "not drawn yet". (Seen)
- The media-folder card with three lines of instructions comes before the pictures. Collapse it. (Seen)

### 4 · Video
- "Frame → script line" opens Script at its current scroll position, not at that scene, then asks the user to find it. (Code)
- On desktop the preview opens an external player, so watching and fixing cannot happen side by side. (Seen)
- No way to note a problem at a moment in the video and jump to the voice, picture or text behind it.

### 5 · Publish
- Title, description and pinned comment can only be copied, not edited. (Code)
- One check is shown by its internal name, "review-run". (Seen; missing in `_title`)
- "Go to scene s1" opens Script without scrolling to scene 1. (Code)
- "Fix with AI" is disabled as "Make it again first" whenever anything is stale. The reason is clear, but there is no rebuild button beside it. (Seen)

## Simple vs Pro

| Area | Simple | Pro adds |
|---|---|---|
| Brief (create) | topic, length, format, look | custom length, writing controls, notes, voices, folder |
| Script | opens on Storyboard | opens on All; locks and conversation options in All |
| Voice | same | nothing |
| Pictures | presenter, folder, tiles | style customisation, direction |
| Video | quality, build | step chips, logs on success |
| Publish | checks, kit | pacing benchmark |

- On Script, Simple still shows everything technical: the fact-check detail, "Picture — what the viewer sees", camera motion and lock chips. The Settings text says Simple "hides raw prompts, continuity locks", which is not true of the scene cards.
- The mode switch is only in Settings. Nothing in a step says more controls exist. The Script view is chosen once, so switching mode with a project open does not change it.

Suggested split: **Simple** shows one line per scene (words, picture, ▶, "change with AI"), a short "N things to fix" panel and one Next button.
**Pro** shows the current full cards, fact detail, locks, motion and logs.

## Suggested order

1. Items 1 and 2 (lost work).
2. Items 3, 4 and 5.
3. Jump-to-scene from Video, Publish and the storyboard; scene numbering.
4. Per-scene actions: play and edit on Voice; redraw and edit idea on Pictures.
5. Restructure Script (scenes first, review collapsed) and make Simple and Pro really differ.
