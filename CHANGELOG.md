# Changelog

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
