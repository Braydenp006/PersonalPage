# Brayden Paterson's personal site

I really wanted to make a site where I could push the limits of what I thought I could do. That's why a lot of the pages are over the top and extremely stylized. If you're going to make a personal page, it might as well be fun to go through.

It's plain HTML, CSS and JavaScript with no framework and no build step, and I serve it myself from the HP Z420 running FreeBSD in my house.

> Work in progress. The site isn't live yet, so some numbers on the pages are sample data and a few placeholders are still in. The screenshots are from the current build and I'll update them.

<p align="center">
<img width="100%" alt="home" src="https://github.com/user-attachments/assets/a8e8f968-ec92-442d-9adf-6dc9c5e6dcab" />
</p>
<p align="center"><sub><b>Home:</b> a teletext service with page numbers 100 to 600, a 3D laptop, and a rotating ASCII version of me.</sub></p>

<p align="center">
<img width="48%" alt="resume" src="https://github.com/user-attachments/assets/180f187a-403e-4ec7-86ba-6531ce783c05" />
<img width="48%" alt="server" src="https://github.com/user-attachments/assets/98f8f000-e58f-4a63-b9d2-3746cf0f940d" />
</p>
<p align="center"><sub><b>Resume</b> (left) and <b>How this site runs</b> (right)</sub></p>

## The pages

- **Home:** an old teletext screen you can click through or navigate by typing a page number.
- **Resume:** a CRT monitor boots up and asks three quick questions about the role you're hiring for, then hands you the version of my resume that fits. There's a button to skip it if you'd rather not play along.
- **How this site runs:** the server this site is served from, a 3D model of it, how a visit gets here, and stats over time.
- **About me, Projects and Other work:** still being filled in.
- **Plain version for AI agents:** `llms.txt`, `llms-full.txt`, `agents.html` (one page, no scripts) and a Markdown copy of each page (`about.html.md` and so on), plus link tags and JSON-LD in each page's `<head>`. All made from the same data files and pages by `node tools/make-agent-pages.mjs`: run it after changing any page's text, `data/`, or the project list, and commit what it writes. Don't edit those files by hand. On nginx, serve `.md` as `text/markdown; charset=utf-8`.
- **Projects page:** a small solar system in three.js, one world per project. Edit the `<ol id="list">` in `projects.html` (the comment above it lists the `data-` attributes); `js/projects.js` builds the scene from it, `js/space-shaders.js` holds the sun, worlds, orbits and sky, `js/project-props.js` Styli's honey tablet, handoff's ASCII hand and the big bang's hand of god (which sets willbot's head down), and `js/arcade-cabinet.js` the arcade machine, whose screen plays a JS copy of Meteor Shower (sprites in `arcade/meteor-shower/attract/`) until you press Play, when the real game loads onto that screen. The big bang plays on the first visit only (remembered in localStorage; `?intro` or the Replay intro button plays it again). Phones and tablets get a lighter version (fewer pixels, no bloom, less shader noise, plain panels); add `?lite` to try it on a computer. Any device steps its quality down by itself if frames come slowly. Commits, dates and languages come from `data/github-stats.json`: run `tools/github-stats.sh` (curl and jq; set `GITHUB_TOKEN` to include private repos) to refresh it.

<details>
<summary><b>Notes for editing and running it</b></summary>

Brayden Paterson's personal site. Plain HTML + CSS + vanilla JS, no build step.

- **Run locally:** `python3 tools/serve.py` (from any folder; it serves the repo root), then open http://localhost:3000 (it tells the browser not to reuse stale copies; plain `python3 -m http.server` works too, but Firefox may keep running old pages and scripts after edits). (Pages using JS modules, like the resume page, don't work when opened straight from the file.)
- **Colours and fonts:** all in the `:root` block at the top of `css/styles.css`.
- **Home page:** a teletext service (black screen, page numbers 100–600) with a 3D laptop. Words are in the `EDIT HERE` blocks in `index.html`: the intro, the coloured keys, and one `.tt-ch` block per page for the guide by the table (its `data-href`, `data-to` background colour, `data-src` preview and `data-band` colour). Colours are the `--tt-*` tokens on `.tt` in `css/styles.css`. `js/home-teletext.js`: page counter, clock, typing a number, the screen's pages, the Z420 drawing (`Z420` picture) and live stats. `js/laptop3d.js`: the laptop and its scroll flight. `js/head-ascii.js`: me as rotating ASCII on page 100. `js/home.js`: how pages open (static from the screen, row-by-row draw from links). The About work table comes from `PLACES` in `data/about-data.js`, the quick download from `GENERAL` in `data/resume-data.js`. **After changing any page, remake the previews:** serve the site on port 3000, then `node tools/make-home-previews.mjs`. `other-work.html` is a throwaway placeholder.
- **Resume page:** the PDFs live in `assets/Resumes/`. **After adding or changing a PDF, run `sh tools/make-previews.sh`** (it makes the page images shown on the on-screen viewer). The versions, the questions and how each answer scores are all in `data/resume-data.js`. `GENERAL` is the one "Just give me a damn resume" downloads. The monitor is `assets/models/CRT.glb`, drawn by `js/crt3d.js`. If you swap the model, re-measure `TURN` and `GLASS` at the top of that file (they say where its screen is).
- **How this site runs:** the "About the server" paragraph, the request path and the 3D server's hover labels (the `#parts` list) are plain text in `how-it-runs.html` (marked `EDIT HERE`). The 3D server is built in `js/server3d.js`. The stats come from `js/stats.js`: it shows clearly labelled sample numbers until you set `SOURCE` to your stats endpoint (e.g. `'/api/stats'`). The JSON it expects is described at the top of that file.

</details>
