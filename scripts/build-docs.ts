// Build the documentation site: docs/*.md rendered to HTML under dist/docs.
//
//   npm run docs                      # → dist/docs   (entry: scripts/docs.ts)
//   npm run build                     # the app first, then this
//
// WHY A BUILD STEP. The Pages workflow publishes `dist`, which is the Vite app, so
// the Markdown under docs/ was never served: .../wsn-codegen/docs/index.html was a
// 404. This renders a CURATED list of pages into the same artifact, so the paper can
// cite one address for the tool and its documentation.
//
// WHAT IS PUBLISHED, AND WHAT IS NOT. PUBLISHED below is the whole decision and it is
// one list on purpose.
//
//   Rendered:     the pages a reader needs to use the tool or to check a claim of the
//                 paper (guide, case studies, the rule catalog and its evidence).
//   Not in the repo: the simulation harnesses and the dated findings notes were moved
//                 out of docs/ (2026-12-15). They named local paths and scratch folders, so
//                 nothing here may link to them.
//
// A link to anything that is not rendered becomes a GitHub link; a link to something
// that does not exist, or that leaves the repository, is a BUILD ERROR. A page that
// builds and points nowhere is the failure this guards against.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, readdirSync, copyFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep, posix as pp } from "node:path";
import { fileURLToPath } from "node:url";
import { Marked, type Tokens } from "marked";
import JSZip from "jszip";
import { generateMerged } from "../src/engine/pipeline";
import { loadProject } from "./projects";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");

const GITHUB = "https://github.com/komenpetch/wsn-codegen";
const APP = "https://komenpetch.github.io/wsn-codegen/";

/** Paths relative to docs/, posix. The order is the order of the build log only. */
export const PUBLISHED: readonly string[] = [
  "index.md",
  "documentation.md",
  "installation.md",
  "how-it-works.md",
  "usage.md",
  "about.md",
  "case-studies/index.md",
  "case-studies/sensorapp.md",
  "case-studies/mintroute.md",
  "case-studies/aodv.md",
  "case-studies/dsr.md",
  "TRANSLATION_RULES.md",
  "INTERFACE_MAPPING.md",
  "rule-map.md",
];

/**
 * Files the build MAKES instead of copying, so they cannot go stale: the repository's own
 * application-layer fixture as a project zip, and what the generator emits from it. A page
 * links to them as `downloads/<name>`. They derive only from tests/fixtures/example, which is
 * public. The case studies' downloads are different: they are committed under docs/downloads.
 */
export const DOWNLOADS: readonly string[] = [
  "downloads/example-project.zip",
  "downloads/example-generated-structure2.zip",
  "downloads/example-generated-structure3.zip",
  "downloads/example-simulation.zip",
];

/** Committed under docs/downloads and copied as they are: each case study's module and benchmark. */
export const STORED_DOWNLOADS: readonly string[] = ["mintroute", "aodv", "dsr"].flatMap((p) =>
  [`downloads/${p}-generated.zip`, `downloads/${p}-benchmark.zip`]);

const FIXED_DATE = new Date("2026-01-01T00:00:00Z");

async function zipOf(files: { path: string; content: string }[]): Promise<Buffer> {
  const z = new JSZip();
  for (const f of files) z.file(f.path, f.content, { date: FIXED_DATE });
  return z.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

/** Write the downloads; returns what was written. Skips quietly when the fixture is absent. */
async function makeDownloads(repoRoot: string, out: string): Promise<string[]> {
  const fixture = join(repoRoot, "tests", "fixtures", "example");
  if (!existsSync(fixture)) return [];
  const project = loadProject(fixture);
  const dest = (name: string) => join(out, name);
  mkdirSync(join(out, "downloads"), { recursive: true });
  const written: string[] = [];
  const put = async (name: string, files: { path: string; content: string }[]) => {
    writeFileSync(dest(name), await zipOf(files));
    written.push(dest(name));
  };
  await put(DOWNLOADS[0], project.map((f) => ({ path: `example/${f.name}`, content: f.xml })));
  await put(DOWNLOADS[1], generateMerged(project, undefined, 2));
  await put(DOWNLOADS[2], generateMerged(project, undefined, 3));
  // The runnable example: its network and configuration, with the files generated from the same fixture.
  const example = join(repoRoot, "examples", "sensorapp");
  if (existsSync(example))
    await put(DOWNLOADS[3], [
      // One folder, with the IDE's project files, so it can be imported as it is unpacked.
      ...[".project", ".cproject", ".oppbuildspec", "SensorNetwork.ned", "omnetpp.ini"]
        .map((n) => ({ path: "sensorapp/" + n, content: readFileSync(join(example, n), "utf8") })),
      ...generateMerged(project, undefined, 2).map((f) => ({ path: "sensorapp/" + f.path, content: f.content })),
    ]);
  return written;
}

const NAV: readonly { label: string; page: string }[] = [
  { label: "Home", page: "index.md" },
  { label: "Documentation", page: "documentation.md" },
  { label: "Installation", page: "installation.md" },
  { label: "Usage", page: "usage.md" },
  { label: "About", page: "about.md" },
];

/** Pages reached from the Documentation tab, which stays marked while reading them. */
const UNDER_DOCUMENTATION = /^(documentation|how-it-works|TRANSLATION_RULES|INTERFACE_MAPPING|rule-map)\.md$|^case-studies\//;

export interface BuildOptions {
  /** Where the Markdown is. Default: docs/ of this repository. */
  docsDir?: string;
  /** Where the HTML goes. */
  outDir: string;
  /** What to render. Default: PUBLISHED. */
  pages?: readonly string[];
  /** Make the downloads from the repository's fixture. Default: true. */
  downloads?: boolean;
}

export interface BuildResult {
  written: string[];
  problems: string[];
}

const toPosix = (p: string): string => p.split(sep).join("/");

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const slugOf = (text: string, seen: Map<string, number>): string => {
  const base =
    text
      .toLowerCase()
      .replace(/<[^>]*>/g, "")
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-") || "section";
  const n = seen.get(base) ?? 0;
  seen.set(base, n + 1);
  return n === 0 ? base : `${base}-${n}`;
};

/** Posix path from one folder to a file, both relative to the output root. */
const relFrom = (fromDir: string, to: string): string => {
  const r = pp.relative(fromDir === "" ? "." : fromDir, to);
  return r === "" ? "." : r;
};

export async function buildDocs(opts: BuildOptions): Promise<BuildResult> {
  const docsDir = resolve(opts.docsDir ?? join(REPO, "docs"));
  const repoRoot = resolve(docsDir, "..");
  const docsInRepo = toPosix(relative(repoRoot, docsDir));
  const pages = opts.pages ?? PUBLISHED;
  const published = new Set(pages);
  const out = resolve(opts.outDir);
  const problems: string[] = [];
  const written: string[] = [];

  /** Where a link written in `src` should point in the rendered site. */
  const target = (src: string, href: string): string => {
    if (/^(https?:|mailto:|tel:)/i.test(href) || href.startsWith("#")) return href;
    const [pathPart, ...hashParts] = href.split("#");
    const hash = hashParts.length > 0 ? `#${hashParts.join("#")}` : "";
    const abs = pp.normalize(pp.join(pp.dirname(src), decodeURI(pathPart)));
    // Made by this build, or copied from docs/assets: both land beside the pages.
    if ((opts.downloads !== false && DOWNLOADS.includes(abs)) ||
        ((abs.startsWith("assets/") || abs.startsWith("downloads/")) && existsSync(join(docsDir, abs))))
      return relFrom(pp.dirname(src), abs) + hash;
    if (published.has(abs)) {
      const html = abs.replace(/\.md$/, ".html");
      return relFrom(pp.dirname(src), html) + hash;
    }
    const repoRel = pp.normalize(pp.join(docsInRepo, abs));
    if (repoRel.startsWith("..")) {
      problems.push(`${src}: link "${href}" leaves the repository`);
      return "#";
    }
    const onDisk = join(repoRoot, repoRel);
    if (!existsSync(onDisk)) {
      problems.push(`${src}: link "${href}" points at ${repoRel}, which does not exist`);
      return "#";
    }
    const kind = statSync(onDisk).isDirectory() ? "tree" : "blob";
    return `${GITHUB}/${kind}/main/${repoRel.replace(/\/$/, "")}${hash}`;
  };

  const render = (src: string, md: string): { html: string; title: string } => {
    const seen = new Map<string, number>();
    let title = "";
    const marked = new Marked({ gfm: true });
    marked.use({
      walkTokens(token) {
        if (token.type === "link" || token.type === "image") {
          const t = token as Tokens.Link | Tokens.Image;
          t.href = target(src, t.href);
        }
        if (token.type === "heading" && (token as Tokens.Heading).depth === 1 && title === "") {
          title = (token as Tokens.Heading).text.replace(/`/g, "");
        }
      },
      renderer: {
        heading(this, token: Tokens.Heading) {
          const id = slugOf(token.text, seen);
          return `<h${token.depth} id="${id}">${this.parser.parseInline(token.tokens)}</h${token.depth}>\n`;
        },
      },
    });
    const text = md;
    return { html: marked.parse(text) as string, title: title || src };
  };

  const shell = (src: string, title: string, body: string): string => {
    const dir = pp.dirname(src) === "." ? "" : pp.dirname(src);
    const nav = NAV.map((n) => {
      const href = relFrom(dir, n.page.replace(/\.md$/, ".html"));
      const here = n.page === src || (n.page === "documentation.md" && UNDER_DOCUMENTATION.test(src));
      return `<a href="${href}"${here ? ' aria-current="page"' : ""}>${n.label}</a>`;
    }).join("\n      ");
    const css = relFrom(dir, "docs.css");
    const home = relFrom(dir, "index.html");
    const logo = relFrom(dir, "assets/psu-logo.png");
    // The page's first heading is shown in the banner band under the header.
    const h1 = body.match(/<h1[^>]*>[\s\S]*?<\/h1>\n?/);
    const hero = h1 ? h1[0] : "";
    const rest = h1 ? body.replace(h1[0], "") : body;
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title === "WSN-CodeGen" ? title : `${title} | WSN-CodeGen`)}</title>
<link rel="stylesheet" href="${css}">
</head>
<body>
<header class="site">
  <div class="bar">
    <a class="brand" href="${home}"><img src="${logo}" alt="Prince of Songkla University"><span>WSN-CodeGen</span></a>
    <nav>
      ${nav}
      <a href="${APP}">Tool</a>
      <a href="${GITHUB}">Source</a>
    </nav>
  </div>
</header>
<div class="hero${src === "index.md" ? " home" : ""}"><div>${hero}</div></div>
<main>
${rest}
</main>
<footer class="site">Copyright &copy; 2026, College of Computing, Prince of Songkla University, Phuket Campus.</footer>
<script>
for (const pre of document.querySelectorAll("pre")) {
  const b = document.createElement("button");
  b.className = "copy"; b.type = "button"; b.textContent = "Copy";
  b.onclick = () => navigator.clipboard.writeText(pre.querySelector("code").textContent)
    .then(() => { b.textContent = "Copied"; setTimeout(() => (b.textContent = "Copy"), 1500); });
  const box = document.createElement("div");
  box.className = "code";
  pre.replaceWith(box);
  box.append(pre, b);
}
</script>
</body>
</html>
`;
  };

  for (const src of pages) {
    const file = join(docsDir, src);
    if (!existsSync(file)) {
      problems.push(`${src}: listed as published, but not found in ${docsInRepo}/`);
      continue;
    }
    const { html, title } = render(src, readFileSync(file, "utf8"));
    const dest = join(out, src.replace(/\.md$/, ".html"));
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, shell(src, title, html));
    written.push(dest);
  }

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "docs.css"), CSS);
  written.push(join(out, "docs.css"));

  // Committed downloads (the case studies' modules and benchmarks), copied as they are.
  const stored = join(docsDir, "downloads");
  if (existsSync(stored)) {
    mkdirSync(join(out, "downloads"), { recursive: true });
    for (const name of readdirSync(stored)) {
      copyFileSync(join(stored, name), join(out, "downloads", name));
      written.push(join(out, "downloads", name));
    }
  }
  // Figures: every file under docs/assets, copied as it is.
  const assets = join(docsDir, "assets");
  if (existsSync(assets)) {
    mkdirSync(join(out, "assets"), { recursive: true });
    for (const name of readdirSync(assets)) {
      copyFileSync(join(assets, name), join(out, "assets", name));
      written.push(join(out, "assets", name));
    }
  }
  if (opts.downloads !== false) written.push(...(await makeDownloads(repoRoot, out)));
  return { written, problems };
}

const CSS = `:root{
  color-scheme:light;
  --bg:#ffffff;--fg:#1c2530;--muted:#5b6673;--line:#d9dee4;--accent:#1f5fa8;--code:#f2f4f7;--navy:#153c6c;--sky:#2ca9e1;--band:#eef2f6;
}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header.site{background:#fff;color:var(--navy);border-bottom:1px solid var(--line)}
.bar{max-width:64rem;margin:0 auto;padding:.5rem 1rem;display:flex;flex-wrap:wrap;gap:.5rem 1.5rem;align-items:center;justify-content:space-between}
.brand{display:flex;align-items:center;gap:.8rem;font-weight:700;font-size:1.15rem;color:var(--navy);text-decoration:none}
.brand img{height:2.6rem;width:auto}
.brand span{border-left:1px solid #cfd7e0;padding-left:.8rem}
nav{display:flex;flex-wrap:wrap;gap:.25rem 1.3rem}
nav a{color:var(--navy);text-decoration:none;padding:.3rem 0;border-bottom:3px solid transparent}
nav a:hover{border-bottom-color:#cfd7e0}
nav a[aria-current=page]{border-bottom-color:var(--sky);font-weight:600}
.hero{background:var(--navy) radial-gradient(circle at 85% 20%,rgba(44,169,225,.35),transparent 55%);color:#fff}
.hero>div{max-width:64rem;margin:0 auto;padding:1.6rem 1rem}
.hero.home>div{padding:3.2rem 1rem}
.hero h1{margin:0;font-size:2rem;line-height:1.2}
.hero.home h1{font-size:2.8rem}
.hero.home h1::after{content:"Code generation from Event-B models for wireless sensor networks";display:block;margin-top:.6rem;font-size:1.1rem;font-weight:400;opacity:.9}
main{max-width:64rem;margin:0 auto;padding:1.25rem 1rem 3rem}
h2{font-size:1.4rem;margin:2.2rem 0 .6rem;padding-top:.4rem;border-top:1px solid var(--line)}
h3{font-size:1.15rem;margin:1.6rem 0 .4rem}
a{color:var(--accent)}
code{font:.9em ui-monospace,SFMono-Regular,Consolas,monospace;background:var(--code);padding:.1em .3em;border-radius:3px}
pre{background:var(--code);padding:.8rem 1rem;border-radius:6px;overflow-x:auto;line-height:1.4}
pre code{background:none;padding:0}
.code{position:relative}
.copy{position:absolute;top:.4rem;right:.4rem;font:inherit;font-size:.75rem;padding:.15rem .6rem;border:1px solid var(--line);border-radius:4px;background:var(--bg);color:var(--muted);cursor:pointer}
table{border-collapse:collapse;margin:1rem 0;display:block;overflow-x:auto;max-width:100%}
th,td{border:1px solid var(--line);padding:.4rem .65rem;text-align:left;vertical-align:top}
th{background:var(--code)}
table:has(td img){display:table;width:100%;table-layout:fixed}
table:has(td img) th,table:has(td img) td{border:0;background:none;text-align:center;padding:.4rem}
table:has(td img) td img{width:100%;height:13rem;object-fit:contain;background:#fff;border:1px solid var(--line);border-radius:6px;padding:.4rem}
.buttons{display:flex;flex-wrap:wrap;gap:.75rem;margin:1.2rem 0}
.buttons a{background:var(--navy);color:#fff;text-decoration:none;padding:.55rem 1.1rem;border-radius:6px}
.buttons a+a{background:transparent;color:var(--accent);border:1px solid var(--accent)}
.person{display:flex;justify-content:space-between;align-items:center;gap:1.5rem;padding:1rem 1.2rem;margin:1rem 0;border:1px solid var(--line);border-radius:8px}
.person p{margin:.15rem 0}
.person img{width:8.5rem;height:10.6rem;object-fit:cover;object-position:top;border-radius:6px;flex:none}
@media (max-width:30rem){.person{flex-direction:column-reverse;align-items:flex-start}}
blockquote{margin:1rem 0;padding:.2rem 1rem;border-left:4px solid var(--accent);background:var(--code)}
img{max-width:100%;height:auto}
hr{border:0;border-top:1px solid var(--line);margin:2rem 0}
footer.site{background:var(--band);color:var(--muted);font-size:.85rem;text-align:center;padding:1.2rem 1rem;border-top:1px solid var(--line)}
@media (max-width:40rem){.hero.home h1{font-size:2rem}main{padding-inline:.75rem}table:has(td img),table:has(td img) tbody,table:has(td img) tr,table:has(td img) td{display:block}table:has(td img) thead{display:none}}
`;
