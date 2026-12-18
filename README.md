# PMP Quiz PWA

602 questions (Ch 1–14 + 200-question Final Exam) from "PMP Exam Prep: Over 600 Practice Questions", each with the book's explanation.

## Run it
A PWA needs `http://localhost` or `https://` (not `file://`) for install/offline support.

    cd pmp-quiz
    python3 -m http.server 8000     # then open http://localhost:8000

To publish: upload the folder to any static host (GitHub Pages, Netlify, Cloudflare Pages, Vercel).
Open the site once online, then use "Install" / "Add to Home Screen"; it then works offline.

## Files
index.html · style.css · app.js · sw.js · manifest.webmanifest · data/questions.js · img/ · icons/

If you update questions.js, bump `CACHE` in sw.js (e.g. pmpquiz-v2) so devices refresh.
