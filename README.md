<img src="scanner.png" align="right" width="158" alt="Violet point cloud of a face">

# Faceprint

**[Launch Faceprint →](https://salemio.github.io/faceprint/)** · Try it with a fictional sample photo. No camera required.

A browser-based face scanner by [SalemIO](https://github.com/SalemIO). Scan a photo or camera frame, give a face a name, and see suggested matches when that person reappears. The models run on your device.

**JavaScript · TensorFlow.js · Canvas · IndexedDB**

<br clear="right">

## Try it without a camera

1. Select **Try a sample photo** to scan two fictional people.
2. Choose **Save profile** for one face. Enter a name and a note, or leave the name blank and add it later.
3. Select **Rescan**. The saved face should show a possible match while the other stays unnamed.
4. Open **Profiles** to search, edit or delete the saved entry.

## How matching works

Faceprint detects faces, locates 68 facial landmarks and computes a 128-value descriptor for each face. It compares that descriptor with locally saved profiles and rejects ambiguous matches. A live match needs two consecutive observations.

The cheek swatch and facial proportions describe the image under its current lighting and angle. They play no part in the matching decision.

## Run locally

Download and extract this repository, keep the files together and open `index.html` in a modern browser. No package installation, account or API key is needed. If the browser restricts camera access for local files, serve the folder on localhost or use HTTPS.

## Privacy and limits

Only scan people who have given permission. Faceprint processes images locally and saves a cropped face, descriptor, measurements and any name or notes you choose to keep. Anyone with access to that browser profile may see saved data. Clearing site data can erase it.

**Storage on the live demo** — The browser shares storage across all pages at `https://salemio.github.io`. Other apps on that origin can access saved profiles. Use the sample photo for the demo. For personal profiles, run Faceprint on a dedicated origin you control.

Review suggested matches yourself. Photos can fool the scanner, so it should never be used to grant access or verify identity.

## Credits

Built with [FaceAPI 1.7.15](https://github.com/vladmandic/face-api), based on [face-api.js](https://github.com/justadudewhohacks/face-api.js), and [TensorFlow.js](https://www.tensorflow.org/js). Third-party notices are included in `face-api.js`.
