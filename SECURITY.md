# Security review — 22 December 2026

## Reported detection

- Product: Udemy_helper 1.2.0, Chrome Manifest V3.
- Affected file: `Udemy_helper/background.js` inside `dist/Udemy_helper_1.2.0.zip`.
- Report: Microsoft Defender Antivirus, Trojan:Script/Ulthar.A!ml, Severe / Active. Earlier alert: Trojan:Script/Wacatac.H!ml.
- Original ZIP SHA-256: `620e90dafde11a89dc8654153e3292658568b3f211c5dab9e558e887e029cd8e`.
- The GitHub ZIP was verified to match the local build byte-for-byte; it contains plain text scripts, manifest, HTML/CSS and tests, no executable binaries. This integrity check is **not** malware clearance.
- The exact Defender signature trigger is unknown. Microsoft has no detailed public behavioral breakdown for Ulthar.A!ml. We cannot assert false positive.

## Immediate action

Quarantine or remove the affected files using Windows Security, update security intelligence and run a full scan. If the extension was installed, disable it; do not run either package until the detection is investigated. Do not add exclusions, disable Defender or restore quarantined files merely to install this extension.

## Security hardening in 1.2.1 (review candidate)

The extension retains user-authorized recording, local MP4/WebM storage, and explicit user-confirmed deletion. Background download handling now validates same-extension blob URL, UUID format, safe course folder, and video suffix, before any download. Reconciliation additionally verifies the actual browser download URL and owning extension ID. Offscreen rejects direct messages from tabs and unrelated extension pages. Manifest CSP restricts external network, scripts and frames in extension pages. No obfuscation or attempt to evade detection. 38/38 simulated tests passed, including invalid URLs, foreign blobs, path traversal, wrong file types, wrong download IDs and sender restriction.

This is a source-level security review, not a Windows runtime test, certification, or guarantee. Chrome/Windows end-to-end behaviors (including actual sender URL and download metadata) still require verification. No clean antivirus result is available in this build environment.

## 1.3.0 workspace update

Version 1.3.0 preserves the security restrictions above. Adds an explicit, default-off destructive workspace exit choice (user must confirm data loss), guarded by local recording finalization and route/clip validation. The default only closes the recognized warning and attempts normal course navigation. The 47/47 simulated tests now include workspace exit and save failure. No Microsoft/Windows Defender clearance is available for this revision either.

## External verification

Submit the original detected file/hash and, separately, the review candidate to [Microsoft Security Intelligence file submission](https://www.microsoft.com/en-us/wdsi/filesubmission) for analysis. Sign in as needed, give the detection name, affected path and original hash, and describe the suspected incorrect detection without claiming certainty. The candidate archive is intended only for security analysis until cleared. Do not restore or download blocked files to bypass the warning. Follow Microsoft guidance and wait for analyst results before recommending installation.

[Microsoft threat description](https://www.microsoft.com/en-us/wdsi/threats/malware-encyclopedia-description?Name=Trojan%3AScript%2FUlthar.A%21ml)

## 1.4.0 caption update

No new permissions. This revision inherits the security review status above. No live Windows Defender clearance has been obtained.

## 1.5.0
In addition to video, the download queue permits transcript-tagged local extension blobs with .en, .vi or .panel plus TXT or SRT suffix. Direct lecture downloads use the available player control. No new permissions. Windows Defender clearance is still pending.

## Lite 1.6.0
Separate review candidate. No new permissions. Removes transcript capture, automatic workspace exit and downloaded video deletion. No Windows antivirus clearance yet.
