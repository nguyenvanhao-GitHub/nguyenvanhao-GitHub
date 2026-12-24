import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'profile', 'config.json');
const PORT = Number(process.env.PORT || 4321);

function buildHtml(config) {
  const p = config.projects.slice(0, 4);
  const l = config.links.slice(0, 4);

  const stackHtml = (mode) => `
    <div class="stack ${mode}">
      <img src="/profile/cards/header-${mode}.svg" alt="Header" class="w100" />
      <img src="/profile/cards/about-${mode}.svg" alt="About" class="w100" />
      <img src="/profile/cards/stack-${mode}.svg" alt="Stack" class="w100" />
      <div class="row">
        <img src="/profile/cards/stats-${mode}.svg" alt="Stats" class="w49" />
        <img src="/profile/cards/languages-${mode}.svg" alt="Languages" class="w49" />
      </div>
      <img src="/profile/cards/streak-${mode}.svg" alt="Streak" class="w100" />
      <img src="/profile/cards/projects-heading-${mode}.svg" alt="Projects" class="w100" />
      <div class="row">
        <a href="${p[0].url}" target="_blank" rel="noreferrer" class="w49"><img src="/profile/cards/project-0-${mode}.svg" alt="${p[0].name}" class="w100" /></a>
        <a href="${p[1].url}" target="_blank" rel="noreferrer" class="w49"><img src="/profile/cards/project-1-${mode}.svg" alt="${p[1].name}" class="w100" /></a>
      </div>
      <div class="row">
        <a href="${p[2].url}" target="_blank" rel="noreferrer" class="w49"><img src="/profile/cards/project-2-${mode}.svg" alt="${p[2].name}" class="w100" /></a>
        <a href="${p[3].url}" target="_blank" rel="noreferrer" class="w49"><img src="/profile/cards/project-3-${mode}.svg" alt="${p[3].name}" class="w100" /></a>
      </div>
      <div class="row links">
        ${l.map((item, i) => `<a href="${item.url}" target="_blank" rel="noreferrer" class="w23"><img src="/profile/cards/link-${i}-${mode}.svg" alt="${item.name}" class="w100" /></a>`).join('\n        ')}
      </div>
      <img src="/profile/cards/footer-${mode}.svg" alt="Footer" class="w100" />
    </div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>GitHub Profile README Preview — ${config.username}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #0d1117;
      color: #e6edf3;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 24px;
      background: #161b22;
      border-bottom: 1px solid #30363d;
    }
    .title { font-size: 14px; font-weight: 600; }
    .controls { display: flex; gap: 8px; }
    button {
      background: #21262d;
      color: #e6edf3;
      border: 1px solid #30363d;
      border-radius: 6px;
      padding: 6px 14px;
      font-size: 13px;
      cursor: pointer;
    }
    button.active { background: #e1141a; border-color: #e1141a; color: #fff; }
    main {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 28px;
      padding: 28px 16px 64px;
    }
    .pane {
      width: 100%;
      max-width: 896px;
      border-radius: 12px;
      padding: 28px 32px;
      border: 1px solid #30363d;
    }
    .pane.light-pane { background: #ffffff; color: #1f2328; border-color: #d0d7de; }
    .pane.dark-pane { background: #0d1117; color: #e6edf3; border-color: #30363d; }
    .pane-label {
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      opacity: 0.7;
      margin-bottom: 16px;
    }
    .stack {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: stretch;
      gap: 2%;
    }
    .w100 { width: 100%; display: block; }
    .w49 { width: 49%; display: block; }
    .w23 { width: 23.5%; display: block; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <header>
    <div class="title">${config.username} / README.md — GitHub width (896px)</div>
    <div class="controls">
      <button id="btn-both" onclick="setView('both')">Light &amp; Dark</button>
      <button id="btn-light" onclick="setView('light')">Light</button>
      <button id="btn-dark" class="active" onclick="setView('dark')">Dark</button>
    </div>
  </header>
  <main>
    <section id="pane-light" class="pane light-pane hidden">
      <div class="pane-label">GitHub Light Mode</div>
      ${stackHtml('light')}
    </section>
    <section id="pane-dark" class="pane dark-pane">
      <div class="pane-label">GitHub Dark Mode</div>
      ${stackHtml('dark')}
    </section>
  </main>
  <script>
    function setView(mode) {
      document.getElementById('pane-light').classList.toggle('hidden', mode === 'dark');
      document.getElementById('pane-dark').classList.toggle('hidden', mode === 'light');
      for (const m of ['both', 'light', 'dark']) {
        document.getElementById('btn-' + m).classList.toggle('active', m === mode);
      }
    }
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(buildHtml(config));
      return;
    }
    if (urlPath.startsWith('/profile/cards/') && urlPath.endsWith('.svg')) {
      const safeName = path.basename(urlPath);
      const filePath = path.join(ROOT, 'profile', 'cards', safeName);
      const svg = await fs.readFile(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
      res.end(svg);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    res.writeHead(500);
    res.end(err.message);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview server running at http://127.0.0.1:${PORT}`);
});
