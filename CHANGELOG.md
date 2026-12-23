# Changelog

## 1.5.0 — lecture download and transcript export (review candidate)
- Invoke the enabled Udemy download command and export locally available captions or transcript panel text separately.
- Queue UTF-8 TXT and source-timed SRT alongside tab recordings. No new permissions.
- 73 simulated tests passed. Live Udemy Business and Defender verification pending.

## 1.4.2 — player menu cleanup (review candidate)
- Close quality and caption menus in order, including Lab playback. Recheck panels after a delayed render and temporarily hide confirmed persistent options panels. Restore on user interaction or navigation.
- 66 simulated tests passed. Live Udemy Business and Windows Defender verification pending.

## 1.4.1 — caption menu dismissal (review candidate)
- Check the visible caption panel after selecting English, Vietnamese or Off, including manual selections. Cancel pending dismissal on user input or lesson changes. Avoid re-opening a menu that already disappeared.
- 62 simulated tests passed. Live Udemy and Defender checks are pending.

## 1.4.0 — bilingual caption handling (security review candidate)
- Normalize English and Vietnamese captions, including translated auto labels, locale codes and the spelling “Vietnameses”.
- Support open caption menus, scrolling lists, menu options and native caption tracks. Wait for late options before choosing Off when the requested language is absent.
- Respect a manual player selection until a new clip or a changed popup preference. Report unreadable and conflicting menus separately.
- 57 simulated tests passed. Live Udemy and Windows Defender verification are pending.

## 1.3.0 — workspace exit flow (security review candidate)
- Add Lab Workspace setting: close X then Next (default), end workspace then Next (explicit data-loss consent), or manual.
- Pause recorder while recognized workspace dialog overlays the lesson; finalize and queue before navigating. Keep recording capture armed for subsequent lesson.
- If a previously observed player disappears for at least three seconds under the recognized dialog, finalize as partial and close X then Next. Do not skip an unfinished playable/paused video or unknown blank page.
- Fix asynchronous save acknowledgment, route/clip validation, one-click guards and explicit blocked states on save failure.
- 47/47 passing simulated tests. No live Udemy/Windows Defender verification. Retains 1.2.1 security restrictions and review status.

## 1.2.1 — security review candidate, not cleared by antivirus
- Reported Microsoft Defender detection `Trojan:Script/Ulthar.A!ml` on background.js in v1.2.0; do not install the flagged archive.
- Restrict the download dispatcher to same-extension local blob URLs and generated MP4/WebM paths; reject remote URLs, foreign blobs and filesystem traversal.
- Verify each reconciled download belongs to this extension and the exact recording before removing temporary data.
- Restrict offscreen message sender to coordinator rather than content scripts and unrelated extension pages; explicit extension-page CSP blocks network connections and remote resources.
- 38/38 passing simulated contract tests. No Microsoft/Windows antivirus result is available; this does not establish that either detection is a false positive. See SECURITY.md.

## 1.2.0
- New Auto Skip Non-Video toggle enabled by default; optional quiz, assignment, standalone reading/document, exercise routes.
- Prefer explicit skip in English/Vietnamese, then positively identified curriculum navigation; never auto-answer, submit, mark complete, or bypass access restrictions.
- Separate item identity for successive non-video pages; guard slow video loading and attached resources.
- Keep recording session armed while skipping; recognized non-video items never reserve a recording sequence number.
- Video-only sidebar hides positively identified non-video rows; preserve Labs with possible tutorials and video attachments.
- Highest available source quality selection, bounded attempts and visible status.
- Sync recorder pause/resume to player; recover interrupted recordings of unfinished video with partial-file salvage, same-lesson numbering, bounded retries and permission fallback.
- Lab instructional video support in accessible course page; preserve Lab workspace, never auto-confirm destructive exit; safely recognize subsequent tutorial videos in same route.
- Popup skip/quality/recovery status, 34/34 passing contract tests.

## 1.1.0
- Vietnamese/English optional rating dismiss handling, end-of-course deferral priority.
- Exact English or Vietnamese captions preference (no automatic language fallback).
- Silent recording: separate playback monitoring GainNode.
- Per-course folder and persistent sequence, Unicode filenames with number-dot prefix.
- Storage statistics, managed-file deletion with explicit confirmation, temporary cache cleanup, download folder shortcut.
- 15 contract tests covering old and new behavior.

## 1.0.0
- MV3 tab capture and MediaRecorder in an offscreen document.
- Lesson boundary detection, Auto Next, optional survey/promo handling.
- MP4/WebM fallback, downloads/retry, sequential filenames.
