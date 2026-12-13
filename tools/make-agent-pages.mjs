// Builds the plain version of this site for AI agents (and anyone without JavaScript) from the same sources the full
// pages use, so the two never drift apart:
//   data/about-data.js, data/resume-data.js, data/github-stats.json, the <ol id="list"> in projects.html,
//   the intro on index.html and the "About the server" text and parts list on how-it-runs.html.
// Run it after changing any of those:   node tools/make-agent-pages.mjs        (from anywhere; no installs needed)
// It writes, at the site root:
//   llms.txt              the index agents look for first (llmstxt.org format)
//   llms-full.txt         everything in one Markdown file
//   *.html.md             one Markdown file per page (index.html.md, about.html.md, ...), the llms.txt convention
//   agents.html           everything as one plain HTML page with no scripts
// and refreshes the block between <!-- agent:begin --> and <!-- agent:end --> in each page's <head>: link tags pointing
// at the plain versions, plus JSON-LD structured data (who I am on every page, the project list on projects.html).
// Anything still marked [TODO ...] or [PHOTO ...] is left out. Private repos get no link (only what projects.html links).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = f => readFileSync(join(root, f), 'utf8');
const SITE = 'https://braydenpaterson.ca';
const { PLACES, ME, EQUIPMENT, JOURNAL } = await import(join(root, 'data/about-data.js'));
const { VARIANTS, GENERAL } = await import(join(root, 'data/resume-data.js'));
const STATS = JSON.parse(read('data/github-stats.json')).repos;

// --- small helpers ---
const todo = s => /\[(TODO|PHOTO)\b/.test(s);
const text = html => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const clean = s => s.replace(/\s*\[(TODO|PHOTO)[^\]]*\]/g, '').trim();   // drop placeholders inside a sentence
const attr = (tag, name) => (tag.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];
const abs = href => /^(https?:|mailto:)/.test(href) ? href : `${SITE}/${href.replace(/^\//, '')}`;
const year = iso => iso && iso.slice(0, 4);

// Top-level <li> elements of a list, nested lists kept inside their parent.
function items(html) {
  const out = []; let depth = 0, start = 0;
  for (const m of html.matchAll(/<li\b[^>]*>|<\/li>/g)) {
    if (m[0] !== '</li>') { if (depth++ === 0) start = m.index; }
    else if (--depth === 0) out.push(html.slice(start, m.index));
  }
  return out;
}

// --- read the pages ---
const index = read('index.html');
const lede = text(index.match(/<p class="tt-lede">([\s\S]*?)<\/p>/)[1])
  .replace(/ I run my own server, and you're reading this off it\.$/, '');   // that line only makes sense on the live page
const offer = [...index.match(/<dl class="tt-offer">([\s\S]*?)<\/dl>/)[1].matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g)]
  .map(([, k, v]) => [text(k), text(v)]);

const hir = read('how-it-runs.html');
const serverText = clean(text(hir.match(/<p class="svc-text">([\s\S]*?)<\/p>/)[1]));
// the main specs from the 3D model's hover labels (the rest, like the fan and the cables, only make sense on the model)
const SPECS = ['cpu', 'ram', 'ssd', 'mirror', 'pool2'];
const parts = [...hir.match(/<ul class="parts" id="parts">([\s\S]*?)<\/ul>/)[1].matchAll(/<li data-part="(\w+)"><b>(.*?)<\/b>(.*?)<\/li>/g)]
  .filter(([, id]) => SPECS.includes(id)).map(([, , k, v]) => [text(k), text(v).replace(/, under this cooler/, '')]);

const ow = read('other-work.html');
const owBlurb = text(ow.match(/<p class="ow-blurb">([\s\S]*?)<\/p>/)[1]).replace(/ Pick one.*$/, '');
const owSites = ow.slice(ow.indexOf('<section class="ow-site"'), ow.indexOf('</section>', ow.indexOf('<section class="ow-site"')));
const clients = [...new Set([...owSites.matchAll(/<p class="ow-kicker">(.*?)<\/p>/g)].map(([, k]) => text(k)).filter(k => k.includes(' · ') && !todo(k)))]
  .map(k => k.replace(' · ', ' (') + ')');   // "Bandits Custom Tables · a mobile sawmill..." -> "Bandits Custom Tables (a mobile sawmill...)"

const list = read('projects.html').match(/<ol id="list">([\s\S]*?)<\/ol>/)[1].replace(/<!--[\s\S]*?-->/g, '');
const PROJECTS = items(list).map(li => {
  const open = li.match(/^<li[^>]*>/)[0];
  const sub = li.match(/<ul>([\s\S]*?)<\/ul>/);
  const body = sub ? li.replace(sub[0], '') : li;
  const links = [...body.matchAll(/<a href="([^"]+)">(.*?)<\/a>/g)].map(([, h, t]) => [text(t), abs(h)]);
  return {
    name: text(body.match(/<h2>(.*?)<\/h2>/)[1]),
    tag: attr(open, 'data-tag') || '',
    status: attr(open, 'data-status') || '',
    about: text(body.match(/<p>([\s\S]*?)<\/p>/)[1]).replace(/ Press Play.*$/, ''),   // how to play the 3D cabinet
    repo: attr(open, 'data-repo'),
    links,
    games: sub ? items(sub[1]).map(g => ({
      name: text(g.match(/<a data-play[^>]*>(.*?)<\/a>/)[1]),
      about: attr(g.match(/^<li[^>]*>/)[0], 'data-about'),
      repo: attr(g.match(/^<li[^>]*>/)[0], 'data-repo'),
      play: abs(g.match(/<a data-play href="([^"]+)"/)[1]),
      source: (g.match(/<a href="(https:\/\/github\.com[^"]+)"/) || [])[1],
    })) : [],
  };
});

// GitHub numbers for a repo, never its link (the link only comes from projects.html, so private repos stay unlinked).
function gh(repo) {
  const s = repo && STATS[repo];
  if (!s || s.private) return '';
  const langs = Object.entries(s.languages || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l]) => l);
  return [`${s.commits} commit${s.commits === 1 ? '' : 's'}`, s.created && `started ${year(s.created)}`, langs.length && langs.join(', ')].filter(Boolean).join(' · ');
}

// --- the Markdown sections (one per page) ---
const contact = ME.contact.filter(([, h]) => !h.endsWith('.html'));
const facts = ME.facts.filter(([, v]) => !todo(v));
const numbers = (ME.numbers || []).filter(([, v]) => v && v !== '–' && !todo(v));
const work = PLACES.filter(p => p.kind === 'work');
const school = PLACES.filter(p => p.kind === 'school');
const bullet = a => a.filter(s => !todo(s)).map(s => `- ${s}`).join('\n');

const PAGES = {
  'index.html': ['Brayden Paterson', `${ME.name}: ${lede} He hosts this site himself, on a home server ([how it runs](${SITE}/how-it-runs.html.md)).

${offer.map(([k, v]) => `- **${k.charAt(0)}${k.slice(1).toLowerCase()}:** ${v}`).join('\n')}

## Contact
${contact.map(([k, h]) => `- ${k}: ${h.replace(/^mailto:/, '')}`).join('\n')}

## Pages
- [About](${SITE}/about.html.md): work history, education, skills and hobbies
- [Resume](${SITE}/resume.html.md): the three resume versions (PDF)
- [Projects](${SITE}/projects.html.md): software, hardware and games
- [How this site runs](${SITE}/how-it-runs.html.md): the home server that serves this site
- [Other work](${SITE}/other-work.html.md): websites and custom PCs built for people`],

  'about.html': ['About Brayden Paterson', `${facts.map(([k, v]) => `- **${k}:** ${v}`).join('\n')}
- **Status:** ${ME.status}

## Work experience
${work.map(p => `### ${p.role}, ${p.place} (${p.dates})\n${bullet(p.did)}`).join('\n\n')}

## Education
${school.map(p => [`### ${p.role}, ${p.place}${todo(p.dates) ? '' : ` (${p.dates})`}`, bullet(p.did)].filter(Boolean).join('\n')).join('\n\n')}
${numbers.length ? `\n## In numbers\n${numbers.map(([k, v]) => `- ${k}: ${v}`).join('\n')}\n` : ''}
## Skills and tools
${[...new Set(EQUIPMENT.map(e => e.group))].map(g => `### ${g}\n` + EQUIPMENT.filter(e => e.group === g)
    .map(e => `- **${e.name}**${todo(e.text) ? '' : `: ${e.text}`}`).join('\n')).join('\n\n')}

## Off the clock
${JOURNAL.map(j => `- ${j.title} (${j.kind.toLowerCase()})`).join('\n')}`],

  'resume.html': ['Resume', `Three versions of the same resume, each leading with different strengths. The general one is **${VARIANTS[GENERAL].name}**.

${Object.values(VARIANTS).map(v => `- [${v.name}](${abs(v.file)}) (PDF): ${v.why}`).join('\n')}

Work history, education and skills are on the [About page](${SITE}/about.html.md).`],

  'projects.html': ['Projects', `Things ${ME.name} has built: software, hardware and a few games.

${PROJECTS.map(p => {
    const head = `## ${p.name}\n${[p.tag, p.status].filter(Boolean).join(' · ')}`;
    const stats = gh(p.repo);
    const links = p.links.map(([t, h]) => `[${t}](${h})`).join(' · ');
    const games = p.games.map(g => `- **${g.name}**: ${g.about} [Play](${g.play})${g.source ? ` · [Source](${g.source})` : ''}${gh(g.repo) ? ` (${gh(g.repo)})` : ''}`).join('\n');
    return [head, p.about, games, stats && `GitHub: ${stats}`, links].filter(Boolean).join('\n\n');
  }).join('\n\n')}`],

  'how-it-runs.html': ['How this site runs', `${serverText}

## The machine
${parts.map(([k, v]) => `- **${k}:** ${v}`).join('\n')}`],

  'other-work.html': ['Other work', `${owBlurb}

- **Custom PCs:** ${(EQUIPMENT.find(e => e.name === 'PC building') || {}).text || ''}
- **Websites:** ${clients.join(' and ')}.

To ask about a build: ${contact.find(([k]) => /contact/i.test(k))[1].replace(/^mailto:/, '')}`],
};

const md = (page, [title, body]) => `# ${title}\n\n${body.trim()}\n\nFull, interactive page: ${SITE}/${page === 'index.html' ? '' : page}\n`;
for (const [page, sec] of Object.entries(PAGES)) writeFileSync(join(root, `${page}.md`), md(page, sec));

// --- llms.txt (index) and llms-full.txt (everything) ---
const lc = s => s.charAt(0).toLowerCase() + s.slice(1);
const want = Object.fromEntries(offer);   // LOOKING FOR / IN / WHERE on the home page
const summary = `${ME.name}: ${lede} Looking for ${lc(want['LOOKING FOR'])} in ${lc(want.IN)}, in ${want.WHERE}.`;
writeFileSync(join(root, 'llms.txt'), `# ${ME.name}

> ${summary}

This is the plain version of ${SITE} for AI agents. The full site is interactive (3D scenes, games) and says the same things.
Everything below in one file: ${SITE}/llms-full.txt · as one plain HTML page: ${SITE}/agents.html

## Pages
${Object.entries(PAGES).map(([page, [title, body]]) => `- [${title}](${SITE}/${page}.md): ${({
  'index.html': 'who he is, what he is looking for, how to contact him',
  'about.html': 'work history, education, skills and hobbies',
  'resume.html': 'resume versions as PDFs',
  'projects.html': 'software, hardware and games, with GitHub links',
  'how-it-runs.html': 'the self-hosted FreeBSD server behind this site',
  'other-work.html': 'websites and custom PCs built for people',
})[page]}`).join('\n')}

## Elsewhere
${contact.filter(([, h]) => h.startsWith('http')).map(([k, h]) => `- [${k}](${h})`).join('\n')}
`);
writeFileSync(join(root, 'llms-full.txt'), Object.entries(PAGES).map(([page, sec]) => md(page, sec)).join('\n---\n\n'));

// --- agents.html: the same Markdown as one plain HTML page (a tiny converter for the few things used above) ---
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, t, h) => `<a href="${h.replace(SITE + '/', '/').replace(/^\/(.+)\.html\.md$/, '#$1')}">${t}</a>`)   // other pages' .md: their section below
  .replace(/(^|[\s(])((https?:\/\/[^\s)<]+))/g, '$1<a href="$2">$2</a>').replace(/(^|\s)([\w.+-]+@[\w-]+\.[\w.]+)/g, '$1<a href="mailto:$2">$2</a>');
function html(mdText, shift) {
  const out = []; let ul = false;
  for (const line of mdText.split('\n')) {
    const h = line.match(/^(#+) (.*)/);
    if (line.startsWith('- ')) { if (!ul) { out.push('<ul>'); ul = true; } out.push(`<li>${inline(line.slice(2))}</li>`); continue; }
    if (ul) { out.push('</ul>'); ul = false; }
    if (h) out.push(`<h${h[1].length + shift}>${inline(h[2])}</h${h[1].length + shift}>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (ul) out.push('</ul>');
  return out.join('\n');
}
writeFileSync(join(root, 'agents.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${ME.name} (plain version)</title>
<meta name="description" content="${esc(summary)}">
<link rel="canonical" href="${SITE}/agents.html">
<link rel="alternate" type="text/plain" title="llms.txt" href="/llms.txt">
<!-- Made by tools/make-agent-pages.mjs. Don't edit by hand: change the sources and run it again. -->
<style>body{max-width:46rem;margin:2rem auto;padding:0 1rem;font:16px/1.55 system-ui,sans-serif;color:#111;background:#fff}h2{margin-top:2.5rem;border-top:1px solid #ccc;padding-top:1rem}a{color:#0645ad}</style>
${jsonld('index.html')}
</head>
<body>
<p>This is the plain version of <a href="/">${SITE.replace('https://', '')}</a>, with no scripts, for AI agents and anyone who wants just the facts. The <a href="/">full site</a> is interactive. Also as <a href="/llms.txt">llms.txt</a> and <a href="/llms-full.txt">one Markdown file</a>.</p>
<main>
<h1>${ME.name}</h1>
${Object.entries(PAGES).map(([page, [title, body]]) => page === 'index.html' ? `<section id="index">\n${html(body, 0)}\n</section>`
  : `<section id="${page.replace('.html', '')}">\n<h2>${esc(title)}</h2>\n${html(body, 1)}\n<p><a href="/${page}">Full, interactive page</a></p>\n</section>`).join('\n')}
</main>
</body>
</html>
`);

// --- JSON-LD and link tags in each full page's <head> ---
function jsonld(page) {
  const person = {
    '@context': 'https://schema.org', '@type': 'Person', '@id': `${SITE}/#me`, name: ME.name, url: `${SITE}/`,
    description: lede,
    email: ((contact.find(([, h]) => h.startsWith('mailto:')) || [])[1] || '').replace(/^mailto:/, ''),
    sameAs: contact.filter(([, h]) => h.startsWith('http')).map(([, h]) => h),
    affiliation: { '@type': 'CollegeOrUniversity', name: ME.school },
    knowsAbout: [...ME.marks.map(([k]) => k), ...EQUIPMENT.map(e => e.name)],
    seeks: { '@type': 'Demand', description: offer.map(([k, v]) => `${k.toLowerCase()}: ${v}`).join('; ') },
  };
  const blocks = [person];
  if (page === 'projects.html') blocks.push({
    '@context': 'https://schema.org', '@type': 'ItemList', name: `Projects by ${ME.name}`,
    itemListElement: PROJECTS.map((p, i) => {
      const src = p.links.find(([, h]) => h.startsWith('https://github.com/'));
      return { '@type': 'ListItem', position: i + 1, item: {
        '@type': src ? 'SoftwareSourceCode' : 'CreativeWork', name: p.name, description: p.about,
        author: { '@id': `${SITE}/#me` }, ...(src && { codeRepository: src[1] }) } };
    }),
  });
  return blocks.map(b => `<script type="application/ld+json">${JSON.stringify(b).replace(/</g, '\\u003c')}</script>`).join('\n');
}
for (const page of Object.keys(PAGES)) {
  const f = join(root, page), src = readFileSync(f, 'utf8');
  const block = `<!-- agent:begin (made by tools/make-agent-pages.mjs: a plain version of this page for AI agents) -->
<link rel="alternate" type="text/markdown" href="/${page}.md">
<link rel="alternate" type="text/plain" title="llms.txt" href="/llms.txt">
${jsonld(page)}
<!-- agent:end -->`;
  const next = /<!-- agent:begin[\s\S]*?<!-- agent:end -->/.test(src)
    ? src.replace(/<!-- agent:begin[\s\S]*?<!-- agent:end -->/, block)
    : src.replace(/(<link rel="canonical"[^>]*>\n)/, `$1${block}\n`);
  if (next === src && !src.includes(block)) throw new Error(`no canonical link to put the agent block after in ${page}`);
  writeFileSync(f, next);
}
console.log('agent pages written:', ['llms.txt', 'llms-full.txt', 'agents.html', ...Object.keys(PAGES).map(p => p + '.md')].join(', '));
