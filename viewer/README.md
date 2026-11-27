# NAR Studio

Run `node serve.mjs` here and visit http://127.0.0.1:8787. Drop a Nokia .nar capture onto the page. The PWA also works on a static HTTPS host and caches its application files for offline use.

Tap a subject to refocus. For Smart captures, browse moments starting with the camera's favorite. For Rich flash captures, switch the flash on or off. Save photo downloads the selected original JPEG.

Cinemagraphs play automatically unless reduced motion is enabled. Choose Edit motion, then brush with Animate or Freeze. Green highlights the moving area. Adjust the brush size for finer details, or restore the saved mask. Changes apply to the current session. The original .nar is preserved.

Save GIF creates a looping 256-color GIF up to 640 pixels on its longest side. Save video creates one silent WebM loop at the original resolution. Both exports apply the edited mask, orientation, playback range, bounce setting and capture timing. The editing tint is excluded. Video requires a browser with lossy WebP canvas encoding, such as Edge or Chrome. Nokia's proprietary loop crossfade is not emulated.
