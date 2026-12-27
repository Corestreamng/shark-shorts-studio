# How we write

For the website, the app, emails and error messages. `saas/tests/wording.php` checks the word list below on every test run.

## Who reads it

Someone who wants a video and has never edited one, perhaps reading in a second language on a phone. They are not stupid; they are busy. A professional reads the same words faster.

## Rules

1. **Say what happens.** "Making your video. You can close this page." Not "Processing".
2. **Use the short, common word.** Use, not utilise. Start, not initiate. Look, not aesthetic.
3. **One action per screen is the main one.** Its button says what it does: "Make video", "Choose Creator". Never "Submit", "OK" or "Continue" when a real verb fits.
4. **The same thing has the same name everywhere:** project, script, look, voice, scene, plan, pack. A button that says "Publish" leads to a message that says "Published".
5. **An error says what happened, whether it cost anything, and what to do now.** "Our AI is very busy right now. This did not use up any of your plan. Try again in a few minutes."
6. **Say the price, the limit and the end date before asking for money.** "₦4,500 a month. Cancel any time." No countdowns, no crossed-out prices that were never charged.
7. **No claim we cannot show.** No invented reviews, customer numbers or logos. Example videos are called sample clips.
8. **Full sentences, sentence case, no exclamation marks.** No apologies and no jokes in errors.
9. **Money and tokens:** customers see "AI writing" and a percentage in the app. The number of tokens is on the pricing page, with an explanation. Admin shows exact numbers.
10. **Never name other channels, studios or their styles,** also not as "like X".

## Words we do not use

| Not | Write |
|---|---|
| seamless, effortless, frictionless | say what the person does not have to do |
| unlock, unleash, supercharge, elevate, empower | get, make, add |
| leverage, utilize, utilise | use |
| revolutionary, game-changing, cutting-edge, next-generation, state-of-the-art, world-class | leave it out |
| AI-powered, powered by AI | say what it does: "writes the script" |
| oops, whoops, uh-oh | say what went wrong |
| invalid | say what is expected: "Use a password of at least 10 characters." |
| quota, render, rendering, payload, webhook, token expired | your plan's limit, make, making; developers' words stay in admin and docs |
| in order to, please note that, simply, just | leave it out |
| dash joining two thoughts (—) | a full stop or a comma |

## Emails

The subject says the news: "Your account is open". The first sentence repeats it. One link. Admin can change the wording under Emails; the originals are in `saas/src/Mailer.php`.
