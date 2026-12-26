# Notebook

A private notebook for your phone's home screen. It writes down conversations as they happen, then says who was speaking, and lets you color, favourite, search, correct and share them. Each finished transcript gets a one-paragraph summary of its key remarks, picked on the phone. Folders group conversations by event, person, company or anything else, and one conversation can be in several. A calendar shows what was recorded when and holds upcoming meetings; it cannot send reminders itself, but any meeting can be added to the phone's own calendar. Works on iPhone, Android and any device with an up-to-date browser.

## Put it online with GitHub (about 5 minutes)

**First, protect your GitHub account:** turn on two-factor authentication and, under **Settings > Emails**, *Keep my email addresses private*.

**Then make a free organization used only for this app** (**+ > New organization > Free**). It gives the app an address of its own. Every site under one `name.github.io` shares an address, and another page there could read a notebook while it is open. (GitHub allows one free account per person, so use an organization, not a second account.)

1. Open GitHub Desktop, choose **File > Add local repository**, pick this folder, and accept its offer to create a repository.
2. Click **Publish repository**, choose the organization under **Organization**, and untick *Keep this code private*. (Free GitHub accounts can only host public repositories. The code is public; nobody's conversations are in it.)
3. On github.com, open the repository, then **Settings > Pages**, and set **Source** to **GitHub Actions**.
4. Open the **Actions** tab, choose **Publish app**, and click **Run workflow**. After a few minutes your address appears there, like `https://yourorganization.github.io/notebook/`.

Use GitHub Desktop, not the *Upload files* button on github.com: Desktop leaves out the `engine` folder if you have one, while the website would try to upload it and refuse its large files. What you upload is about 230 KB. GitHub itself adds the speech engine (about 360 MB, in files under 100 MB) while publishing. Every later push to `main` republishes the app.

## Put it on a phone

- **iPhone or iPad:** open the address in Safari, tap **Share**, then **Add to Home Screen**. Open it from the home screen *before* creating a passcode, because Safari and the home-screen app keep separate notebooks.
- **Samsung, Pixel and other Android phones:** open the address in Chrome or Samsung Internet and choose **Install app** or **Add to Home screen**.

The first recording downloads the speech and voice models (about 110 MB), so use Wi-Fi. After that it works offline. **High accuracy** in Settings uses a larger model (about 280 MB): it makes fewer mistakes but is slower, so try it on the phone before relying on it. GitHub Pages asks sites to stay under about 100 GB of downloads a month, or roughly 350 people choosing High accuracy.

## Teaching it voices

- **Before talking:** tap the voices button, then *Teach it my voice* or *Add another person*. It needs 15 seconds of talking, or an audio file.
- **Afterwards:** open a conversation and tap *Speaker 1* or any name to say who it was. The app learns that voice, relabels their other lines, and recognizes them from then on.
- **Main speaker:** whoever talks the most is shown first. The first time, the app asks whether that is you.
- If it gets someone wrong, tap the name on that line and pick the right person. It learns from the correction.

A voiceprint can count as biometric data (for example in Illinois, Texas and the EU). Ask people before saving their voice. *Forget voice* deletes it.

## Who can see the recordings

- There is no server, account or analytics. Conversations stay on the phone that recorded them, so the person who published the app never receives them.
- Transcripts, notes, audio and voiceprints are encrypted with AES-256. The key is locked by the user's passcode, which is never stored. **A forgotten passcode cannot be reset by anyone.**
- The app's security policy stops the page and the speech engine from connecting to any other address. Publishing fails if that policy is loosened or an outside address is added to the code.
- **Phone dictation** is an optional setting, off by default and behind a warning. If someone turns it on, Apple, Google or the phone's maker may process their audio.
- The notebook locks after five minutes without use, except while recording. Locking or erasing in one window does the same in the others.
- Spell checking, writing suggestions and translation are switched off, because browsers may send that text to other companies. Browser extensions and phone keyboards are outside the app's control.
- Emailed, shared and exported files are ordinary, unencrypted copies.
- Nothing the publisher can open, download or be asked for contains anyone's recordings. The one thing users still trust is the code itself: whoever can push to this repository could publish a changed app. Keep the repository public so every change can be seen, and protect the GitHub account with two-factor authentication.
- Other sites published under the same `github.io` name share this one's address. **They could read a notebook while it is open, or delete it,** so publish nothing else from that organization.

## Limits

- It hears through the microphone. Phones do not let web apps record phone calls. If your phone has its own call recorder, save that recording and use **Import**.
- Keep the app open with the screen on while recording. Phones pause web apps in the background; the transcript marks any gap.
- Private transcription is English only.
- Speakers are told apart at pauses. When people talk over each other or answer without a gap, their words can share one line. Very short replies may stay unlabeled. Phone dictation cannot recognize voices.
- Laws differ on recording conversations. Get permission first.

## For developers

No build step. `bash fetch-engine.sh` downloads the engine for local use, `node test.mjs` runs the checks, then serve the folder over `http://localhost`.

Uses [Transformers.js](https://github.com/huggingface/transformers.js) (Apache 2.0) and OpenAI's [Whisper](https://github.com/openai/whisper) base.en model. Voice recognition uses [WeSpeaker](https://github.com/wenet-e2e/wespeaker)'s VoxCeleb ResNet34-LM model ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), in the [ONNX version](https://huggingface.co/onnx-community/wespeaker-voxceleb-resnet34-LM) by the ONNX Community.
