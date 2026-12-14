# Google Play: listing and launch checklist

Everything to paste into Play Console for Dusk & Dawn, and the order to do it in.

- `feature-graphic.png`: the 1024×500 feature graphic (made from `src/feature-graphic.html`).
- `screenshots/`: 8 phone screenshots, 1080×2160, made with sample data by
  `node play-store/src/screenshots.mjs play-store/screenshots` while `npx vite preview` runs on
  port 4173 (after `npm run build`).
- App icon: `public/icon-512.png`.

## Store listing

**App name** (30 characters max)

> Dusk & Dawn: Dream Journal

**Short description** (80 characters max)

> A private dream journal & habit tracker. No account, nothing leaves your phone.

**Full description** (4000 characters max)

> Dusk & Dawn is a dream journal and habit tracker in one calm, private app. There's no account, no ads and no subscription. Everything you write stays on your phone.
>
> 🌙 DAWN: YOUR DREAM JOURNAL
> • Write down your dreams the moment you wake up, before they fade, or use voice typing when you're still half asleep
> • Tag the mood (Lucid, Nightmare, Recurring, Peaceful, Confusing) and the symbols you notice
> • Add a picture and a private note on what you think a dream means
> • Tap "No dream recalled" on blank nights so your record stays honest
> • Search every dream by title, text, mood or symbol
> • The Dream Web shows how your dreams connect: recurring symbols pull nights together into clusters
> • Progress tracks your recall streaks, lucid dreams and the last 12 weeks at a glance
> • A short guide to lucid dreaming, with practices that actually work
>
> ☀️ DUSK: HABITS AND A DIARY
> • Today: tick off the day's habits around a progress ring and keep your streaks alive
> • Mirror: the honest numbers. Promises kept this week against last week, your strongest and slipping habits, and a 12-week grid where missed days show as gaps
> • No backdating and no cheating: only today and yesterday can be ticked
> • Diary: a notebook for waking life. Thoughts, reading notes, ideas and reflections, kept apart from your dreams
>
> 🔒 PRIVATE BY DESIGN
> • No account and no login
> • Your journal is stored only on your device, never on our servers (we don't have any)
> • Optional PIN lock
> • Back up everything to a single file and restore it on a new phone
> • Export your journal as readable Markdown
>
> Free, with no ads and no in-app purchases.

**Category**: Lifestyle (alternative: Health & Fitness)
**Tags**: Journal, Habit tracker, Diary, Self-improvement
**Contact email**: required, and shown publicly on the listing. A separate address for the app is a good idea.
**Privacy policy URL**: https://sarkau1.github.io/dream-app/privacy.html

## App content (Policy → App content)

| Form | Answer |
| --- | --- |
| Privacy policy | https://sarkau1.github.io/dream-app/privacy.html |
| Ads | No, the app has no ads |
| App access | All functionality is available without special access |
| Content rating (IARC questionnaire) | Category: Utility / Productivity / Other. Answer **No** to violence, sexual content, language, controlled substances, gambling. "Can users interact or share content?" **No** (sharing a backup through Android's share sheet isn't in-app user interaction). Expect a rating of Everyone / PEGI 3 |
| Target audience | **13–15, 16–17 and 18+** (don't choose under 13: that brings in the Families policy). "Could the app unintentionally appeal to children?" No |
| News app | No |
| Health apps | Tick none of the health features (it isn't a medical or health app) |
| Financial features | None |
| Government app | No |
| Data safety | See below |

### Data safety

- **Does your app collect or share any of the required user data types?** → **No.**
  - The journal, habits and diary stay in the app's own storage on the phone and are never sent
    anywhere. Google counts that as not collected.
  - Voice typing hands audio to Android's built-in speech recognition (the system service, not a
    library inside the app), and the app gets back only text, kept on the phone. The privacy
    policy explains this.
  - Backups and Markdown exports go wherever the person sends them through Android's share sheet,
    which counts as user-initiated, not collection.
- With "No" there are no further questions about encryption or deletion. The listing will show
  "No data collected" and "No data shared with third parties".

## Launch steps, in order

1. **Developer account**: play.google.com/console, choose **Yourself** (personal), pay the
   one-time $25, verify your ID and phone number. Approval can take a few days.
2. **Signing secrets**: add the 4 secrets from `C:\Users\saka\Documents\dusk-and-dawn-upload-key\README.txt`
   to GitHub, run the **Android app** workflow by hand, and download the release `.aab` from the
   run's Artifacts.
3. **Test on your own phone first**: install the debug APK from the same run and go through the app: write a
   dream, try voice typing, back up and restore, and set and remove a PIN.
4. **Create the app** in Play Console: name "Dusk & Dawn: Dream Journal", type App, Free.
   ⚠️ Free can never be changed to paid later (fine, it's meant to stay free).
5. Fill in the **store listing** and **App content** above.
6. **Closed testing**: Testing → Closed testing → create a track, upload the `.aab`, and accept
   **Play App Signing** when asked. Add testers by Gmail address (or a Google Group), send them
   the opt-in link, and send the release for review.
7. **Wait for 12+ testers opted in for 14 days in a row.** Ask the testers to really open the app a few
   times. Google's production-access form asks how testing went and what you changed.
8. **Apply for production** (Dashboard → Apply for production), answer the questions, and once
   approved, promote the release to Production. Google reviews it, usually within a few days.

## Later updates

Every push to `main` builds a new `.aab` with a higher version code. Upload it in Play Console
(Production → Create new release). No other step is needed.
