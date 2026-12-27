# UX audit 2: creator-first, commercial SaaS bar (2026-12-26)

Scope: every step and sub-screen, Simple and Pro, at 1440×900 and 390×844, rendered from the current uncommitted code against a scratch copy of the headphones project plus one empty project. Nothing was changed by this audit.

## Status (2026-12-26, after the fixes)

The findings below describe the app before the fixes. SaaS foundations were left out on request.

**Done:** all seven P0 items; plain wording and one reason per status; per-video narrator; shorter Simple script page with the checklist at the end; scenes first on Pictures, with instructions under "Advanced"; idea box on Home; six suggested looks plus "Browse all"; per-platform copy on Publish; Simple | Pro control in Settings.

**Done later (2026-12-26):** a single player-and-timeline editor; in-app video playback on Linux (Windows not built); format guessed from the idea; "Posted" status; first-run setup screen; plain names for setup checks; short-lived signed links instead of the studio key; file downloads. A hosted (SaaS) build with accounts and an admin dashboard is in `saas/README.md`.

**Still open:** billing. Not tried: a real AI redraw, the installed package, video playback on Android, any macOS, iOS or Windows build.

## Verdict

The pipeline is strong (facts, review, per-scene redraw, history). The interface still reads as a developer's control panel for that pipeline. A creator wants: idea → look → watch it → change what bothers me → post. Today they get five forms, each with its own instructions, checklist and status system, and the video is not visible until step 4.

## P0: broken or harmful

| # | Finding | Where |
|---|---------|-------|
| 1 | **"Copy video URL" copies the studio access token** (`?token=…` is part of the URL). Anyone sent that link gets full control of the studio. | `api.dart` `mediaUrl`, Video and Publish |
| 2 | **Look preview card overflows**: 214 px on a phone (text drawn over the button), 7 px on desktop. It is on the first screen a new user meets. | Create |
| 3 | **"Fix with AI: make it again first" button overflows** on a phone. | Publish › Quality check |
| 4 | **Publish checklist says "< 60s"** while the app offers 90s and 2 min and this video is 73s. It also says "Upload the MP4 from out/", a folder path. | `pipeline/meta.ts` |
| 5 | **Wrong hashtags**: an explainer gets `#story #animation #storytime #general`. Only how-to and mythic have their own set. | `pipeline/meta.ts:58` |
| 6 | **"More options" is unreachable in practice**: it sits below the full list of 244 looks. (Added in the last round of fixes.) | Create |
| 7 | **The screens contradict each other**: Script says "Length is right, 1 min 4 s", Voice says 73s is too long. Script shows a 55/100 review, Publish says "not been reviewed". "Your video is ready" sits under "out of date". | Script, Voice, Video, Publish |

## Across all screens

- **Too much before the content.** Script shows progress bar, goal, "Your turn", storyboard, checklist, two buttons, view chips, look chips and a review banner before the first editable line. On a phone that is well over one screen. Pictures and Voice follow the same pattern. "Your turn" and "Ready to move on?" say the same thing twice. The auto-opened checklist and the review banner from the last round made this worse.
- **Developer language.** "Engine · 127.0.0.1:8799", "CLI · on host computer", "Writer: mock · Voice: kokoro", "rendering, and QA", "26 to rebuild", "The voice engine or voice model changed", "Judged by claude-cli", "Remove lock1 and every reference to it", "s2" and "=== MASTER STYLE LOCK ===" in scene instructions, ffmpeg and a home-folder path in Settings.
- **Status noise.** One engine change marks all 11 scenes "voice to update", lists the same reason 11 times, and shows orange on four steps. Say once: "Your video needs updating" with one button and a time estimate.
- **Too many equal buttons.** Publish and the review card show 4 to 6 actions of similar weight. Each screen should have one primary action.
- **No live result.** The thing being made is a video, but Script, Voice and Pictures never show it playing.

## Step by step

### Home and first run
- New user sees a setup warning, a server address and "Finish setup for real videos" before anything creative.
- Phone: "244 Style Templates" breaks mid-word into four lines; the app name truncates; on the empty state the "New short" floating button covers the in-card button.
- Four unlabeled icons in the header.
- Cards have no thumbnail. "26 to rebuild" tells a creator nothing.
- **Do:** one box, "What's your video about?", three example ideas, then a grid of the user's videos with thumbnails and Draft / Ready / Posted. Move setup to a one-time wizard.

### Step 0: Brief
- Order: title, length, 6 formats (with prose), then 244 looks inline with 11 filter chips. The page is more than 14,000 px tall on desktop. A sticky create button helps, but choosing is the work.
- On a phone the filter chips alone fill most of a screen.
- Format asks the user to classify before they have seen anything. "Mythic realistic AI story" and "HyperFrames" are not creator words.
- The first suggested idea is the existing project's topic.
- Simple and Pro are nearly identical here.
- **Do:** idea + length only; pick format automatically with a "change" link; show 6 recommended looks with motion on hover, "Browse all" opens a full-screen gallery.

### Step 1: Script
- Simple: one card per scene with a text box, "~s spoken", a thumbnail, "More for this scene" and an unlabeled wand icon. 11 cards is a long form, not a script.
- Unwritten thumbnails are old frames that show only captions, so they look broken.
- "All / Storyboard / Cast & Locks / Review & Facts" are Pro concepts, shown in Simple too.
- The storyboard strip repeats the text that is editable just below, and its cards don't read as tappable.
- Review: 55/100 "needs work" with 9 score bars, fact list, 15 blocker cards. A new creator will read this as "my video failed". Blockers that ask to delete or weaken a line are not one tap to judge.
- Pro: defaults to "All": characters and locks come before scene 1, and every scene repeats "Who/what is in this picture" and a camera dropdown (about 9,800 px).
- **Do:** Simple = one continuous script, one line per scene, ▶ and ✨ beside each. Review collapses to "3 things to check" with Accept / Keep mine. Pro = same list with a side inspector for the selected scene.

### Step 2: Voice
- One narrator dropdown with no way to hear voices side by side without picking each.
- "Use this voice" changes every video. Commercial users expect per-video, with "make this my default".
- 11 rows repeating one technical reason; ▶ is absent when lines are out of date, so the old audio cannot be heard.
- Simple and Pro are the same screen.
- **Do:** voice cards with ▶ on the user's own first line, a speed control, one "Play whole narration" player, and line problems only where they differ.

### Step 3: Pictures
- Grid is clear. But 10 of 11 tiles are large "Not drawn yet" placeholders repeating the picture idea; "Draw the pictures" is a small secondary button at the top.
- Each tile has "Change" plus an unexplained upload icon; tile tap and "Change" do the same thing.
- "Project media folder" asks for a folder path, which makes no sense for a hosted product. Use a media library with drag and drop.
- "Drawn by code" is an implementation note.
- Pro adds "Customize this look" and "Art direction" (font names, "backdrop risograph") above the grid.
- Scene screen: preview is good. Actions are Redraw, Start over, Save comment, Upload, then a long raw instruction box in Simple mode too.
- **Do:** primary "Create all pictures"; scene screen = preview, one comment box with "Apply", Replace; instructions and picture idea under "Advanced".

### Step 4: Video
- Desktop cannot play the video in the app; it says to use the system player. This is the most important screen.
- A separate "short draft" box, then "Build" with three quality levels, then the preview.
- Scene strip thumbnails are tiny and several scene numbers are missing from the visible set.
- **Do:** large inline player with a scene timeline under it; tap a moment → change words or picture in a side panel. One "Update video" button. Quality moves to export.

### Step 5: Publish
- No publishing: the user copies title, description and comment by hand, then ticks a checklist.
- Quality check is for an older version but still lists issues and "22 checks passed".
- "Pacing benchmark" and missing export files compete with the task.
- "Ready to move on?" on the last step.
- **Do:** video + Download as the hero; per-platform tabs (TikTok, Reels, Shorts) with length limits and "Copy all"; direct posting and scheduling later.

### Settings, sheets, guide
- The mode switch is labelled "Simple mode (streamlined)" while switched off, then renames itself. Use a two-option control: Simple | Pro.
- Readiness lists ffmpeg, HyperFrames, Chrome and a cache path. "Fix AI" shows a missing-character box.
- The guide tells users to run `npm` and Docker and mentions Claude usage limits.
- "Edit with AI" sheet is good: short and clear. Keep it as the model for other sheets.

## Simple vs Pro

Today the two differ little (Create, Voice and Video are almost the same) and Simple still shows Pro concepts. Define them by task:

| | Simple | Pro |
|--|--------|-----|
| Layout | One editor: player + scene list | Same, plus inspector panel |
| Script | Words, ▶, ✨ | On-screen text, picture idea, characters, motion |
| Voice | Narrator, speed | Per-character voices, delivery |
| Pictures | Comment, replace | Art direction, full instructions |
| Review | "Things to check" | Scores, sources, variants |
| Never shown | ids, engines, providers, paths | Raw logs only in diagnostics |

## Missing for a commercial SaaS

These are product work, not UI polish:

1. Accounts and sign-in. Access is one shared token.
2. Hosted processing with a queue. One job runs at a time for the whole server.
3. No setup: AI, voice and pictures work on day one, with no CLI or API keys.
4. Plans, credits, and cost and time shown before each action; a free first video.
5. Publishing and scheduling to platforms; post status.
6. Brand kit (colours, font, logo, default voice) and series/templates.
7. Notification when a long job finishes, and leaving the page safely while it runs.
8. Product analytics and error reporting, with consent.
9. Terms, rights and AI-disclosure handling in the flow.
10. Accessibility pass: much small grey text looks low in contrast (not measured), and icon-only buttons need labels.

## Suggested order

1. **P0 list** (small, contained fixes).
2. **Plain language and one status:** remove developer strings, merge the two checklists, one "Update video" action.
3. **Create flow:** idea box, recommended looks, gallery.
4. **Unified editor** (player + scene list) replacing Script, Voice, Pictures and Video as separate forms. The largest change and the biggest gain.
5. **SaaS foundations**, if it will be hosted: accounts, queue, billing.

## Limits of this audit

- Screens were rendered in Flutter's test renderer, where button labels draw as solid blocks, so button wording was judged from code, not from the images.
- Not exercised: real video playback, uploads, a real AI, animations, keyboard and screen reader use, and the installed app.
- Not tested with users. The recommendations are expert judgement.
