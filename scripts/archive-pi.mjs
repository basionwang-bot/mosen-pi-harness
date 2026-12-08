#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const UPSTREAM_REPO = "earendil-works/pi";
const UPSTREAM_URL = `https://github.com/${UPSTREAM_REPO}.git`;
const NPM_PACKAGES = [
  "@earendil-works/pi-agent-core",
  "@earendil-works/pi-ai",
  "@earendil-works/pi-telemetry",
  "@earendil-works/pi-schema",
];

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: opts.inherit ? "inherit" : ["ignore", "pipe", "pipe"],
    ...opts,
  });
}

function tryRun(cmd, args, opts = {}) {
  try {
    return { ok: true, out: run(cmd, args, opts) };
  } catch (err) {
    return {
      ok: false,
      out: err?.stdout?.toString?.() ?? "",
      err: err?.stderr?.toString?.() ?? err?.message ?? String(err),
    };
  }
}

function parseSemver(tag) {
  const m = /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function compareSemverDesc(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return b.localeCompare(a);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pb[i] - pa[i];
  }
  return 0;
}

function sha256File(filePath) {
  const hash = createHash("sha256");
  hash.update(readFileSync(filePath));
  return hash.digest("hex");
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseArgs(argv) {
  const out = { tag: "", latest: 1, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--tag" && argv[i + 1]) {
      out.tag = argv[++i].trim();
    } else if (arg === "--latest" && argv[i + 1]) {
      out.latest = Math.max(1, Number.parseInt(argv[++i], 10) || 1);
    } else if (arg === "--dry-run") {
      out.dryRun = true;
    }
  }
  return out;
}

function listUpstreamStableTags() {
  const raw = run("git", ["ls-remote", "--tags", "--refs", UPSTREAM_URL]);
  const tags = [];
  for (const line of raw.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length !== 2) continue;
    const tag = parts[1].replace(/^refs\/tags\//, "");
    if (parseSemver(tag)) tags.push(tag);
  }
  tags.sort(compareSemverDesc);
  return tags;
}

function releaseExists(repoRoot, releaseTag) {
  return tryRun("gh", ["release", "view", releaseTag], { cwd: repoRoot }).ok;
}

function detectRepoSlug(repoRoot) {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  const url = run("git", ["-C", repoRoot, "remote", "get-url", "origin"]).trim();
  const m = /github\.com[:/]([^/]+\/[^/.]+)(?:\.git)?$/.exec(url);
  return m ? m[1] : "basionwang-bot/mosen-pi-harness";
}

function updateReadme(repoRoot) {
  const repoSlug = detectRepoSlug(repoRoot);
  const versionsDir = join(repoRoot, "versions");
  mkdirSync(versionsDir, { recursive: true });
  const manifests = readdirSync(versionsDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(versionsDir, f), "utf8")))
    .sort((a, b) => compareSemverDesc(a.tag, b.tag));

  const lines = [
    "| Generation | Commit | Commit Date | Archived Assets | Release |",
    "| :--- | :--- | :--- | :--- | :--- |",
  ];

  for (const m of manifests) {
    const shortSha = m.commitSha.slice(0, 10);
    const commitDate = (m.commitDate || "").slice(0, 10);
    const pkgCount = (m.npmPackages || []).filter((p) => p.archived).length;
    const assetSummary = `source.tar.gz + ${pkgCount} npm .tgz`;
    lines.push(
      `| \`${m.tag}\` | [\`${shortSha}\`](https://github.com/${UPSTREAM_REPO}/commit/${m.commitSha}) | ${commitDate} | ${assetSummary} | [\`${m.releaseTag}\`](https://github.com/${repoSlug}/releases/tag/${m.releaseTag}) |`,
    );
  }

  const readmePath = join(repoRoot, "README.md");
  const readme = readFileSync(readmePath, "utf8");
  const startMarker = "<!-- VERSIONS_START -->";
  const endMarker = "<!-- VERSIONS_END -->";
  const startIdx = readme.indexOf(startMarker);
  const endIdx = readme.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1) {
    throw new Error("README.md is missing VERSIONS_START / VERSIONS_END markers");
  }
  const updated =
    readme.slice(0, startIdx + startMarker.length) +
    "\n" +
    lines.join("\n") +
    "\n" +
    readme.slice(endIdx);
  writeFileSync(readmePath, updated, "utf8");
}

function archiveOneTag(repoRoot, tag, dryRun) {
  const version = tag.replace(/^v/, "");
  const releaseTag = `release-${tag}`;

  if (releaseExists(repoRoot, releaseTag)) {
    console.log(`[skip] Release ${releaseTag} already exists.`);
    return false;
  }

  console.log(`\n=== Archiving ${UPSTREAM_REPO} ${tag} -> ${releaseTag} ===`);
  const workDir = join(tmpdir(), `pi-archive-${tag}-${Date.now()}`);
  const srcDir = join(workDir, "src");
  const outDir = join(workDir, "out");
  mkdirSync(outDir, { recursive: true });

  try {
    console.log(`Cloning ${UPSTREAM_URL} at ${tag}...`);
    run("git", [
      "clone",
      "--depth",
      "1",
      "--branch",
      tag,
      "--single-branch",
      UPSTREAM_URL,
      srcDir,
    ]);

    const commitSha = run("git", ["-C", srcDir, "rev-parse", "HEAD"]).trim();
    const commitDate = run("git", ["-C", srcDir, "show", "-s", "--format=%cI", "HEAD"]).trim();

    const sourceTarName = `pi-source-${tag}.tar.gz`;
    const sourceTarPath = join(outDir, sourceTarName);
    run("git", [
      "-C",
      srcDir,
      "archive",
      "--format=tar.gz",
      `--prefix=pi-${tag}/`,
      "-o",
      sourceTarPath,
      "HEAD",
    ]);
    console.log(`Created ${sourceTarName} (${formatBytes(statSync(sourceTarPath).size)})`);

    const npmPackages = [];
    for (const pkg of NPM_PACKAGES) {
      const spec = `${pkg}@${version}`;
      const packRes = tryRun("npm", ["pack", spec, "--pack-destination", outDir]);
      if (!packRes.ok) {
        console.warn(`[warn] npm pack failed for ${spec}: ${packRes.err.trim()}`);
        npmPackages.push({ name: pkg, version, archived: false });
        continue;
      }
      const filename = packRes.out
        .trim()
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .at(-1);
      const integrityRes = tryRun("npm", ["view", spec, "dist.integrity"]);
      const fullPath = join(outDir, filename);
      console.log(`Downloaded ${filename} (${formatBytes(statSync(fullPath).size)})`);
      npmPackages.push({
        name: pkg,
        version,
        archived: true,
        filename,
        size: statSync(fullPath).size,
        sha256: sha256File(fullPath),
        npmIntegrity: integrityRes.ok ? integrityRes.out.trim() : null,
      });
    }

    const assetFiles = readdirSync(outDir)
      .filter((f) => f.endsWith(".tar.gz") || f.endsWith(".tgz"))
      .sort();

    const manifest = {
      harness: "pi",
      upstreamRepo: UPSTREAM_REPO,
      upstreamUrl: `https://github.com/${UPSTREAM_REPO}`,
      upstreamReleaseUrl: `https://github.com/${UPSTREAM_REPO}/releases/tag/${tag}`,
      license: "MIT",
      tag,
      version,
      releaseTag,
      commitSha,
      commitDate,
      archivedAt: new Date().toISOString(),
      sourceArchive: {
        filename: sourceTarName,
        size: statSync(sourceTarPath).size,
        sha256: sha256File(sourceTarPath),
      },
      npmPackages,
    };

    const manifestOutPath = join(outDir, "MANIFEST.json");
    writeFileSync(manifestOutPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

    const checksumLines = [...assetFiles, "MANIFEST.json"].map((file) => {
      const digest = sha256File(join(outDir, file));
      return `${digest}  ${file}`;
    });
    const checksumPath = join(outDir, "SHA256SUMS.txt");
    writeFileSync(checksumPath, `${checksumLines.join("\n")}\n`, "utf8");

    if (dryRun) {
      console.log("[dry-run] Would commit manifest and create release", releaseTag);
      return true;
    }

    // Write manifest into repo and update README
    const versionsDir = join(repoRoot, "versions");
    mkdirSync(versionsDir, { recursive: true });
    writeFileSync(
      join(versionsDir, `${tag}.json`),
      `${JSON.stringify(manifest, null, 2)}\n`,
      "utf8",
    );
    updateReadme(repoRoot);

    // Commit and push metadata to archive branch
    run("git", ["-C", repoRoot, "add", `versions/${tag}.json`, "README.md"]);
    const status = run("git", ["-C", repoRoot, "status", "--porcelain"]).trim();
    if (status) {
      run("git", ["-C", repoRoot, "commit", "-m", `archive: record Pi ${tag}`]);
      run("git", ["-C", repoRoot, "push", "origin", "HEAD"]);
    }

    const notesLines = [
      `## Pi Harness \`${tag}\` Immutable Archive`,
      "",
      `- **Upstream:** [\`${UPSTREAM_REPO}@${tag}\`](https://github.com/${UPSTREAM_REPO}/releases/tag/${tag})`,
      `- **Commit SHA:** \`${commitSha}\` (${commitDate})`,
      `- **License:** MIT`,
      "",
      "### Archived Artifacts",
      `- \`${sourceTarName}\` (${formatBytes(statSync(sourceTarPath).size)}) — full verbatim upstream source tree`,
      ...npmPackages
        .filter((p) => p.archived)
        .map((p) => `- \`${p.filename}\` (${formatBytes(p.size)}) — \`${p.name}@${p.version}\``),
      "- `MANIFEST.json` — machine-readable provenance & npm integrity hashes",
      "- `SHA256SUMS.txt` — SHA-256 verification sums",
    ];
    const notesPath = join(workDir, "NOTES.md");
    writeFileSync(notesPath, `${notesLines.join("\n")}\n`, "utf8");

    const uploadFiles = [...assetFiles, "MANIFEST.json", "SHA256SUMS.txt"].map((f) =>
      join(outDir, f),
    );
    run(
      "gh",
      [
        "release",
        "create",
        releaseTag,
        "--target",
        "archive",
        "--title",
        `Pi ${tag} Archive`,
        "--notes-file",
        notesPath,
        ...uploadFiles,
      ],
      { cwd: repoRoot, inherit: true },
    );

    console.log(`[done] Published ${releaseTag}`);
    return true;
  } finally {
    if (existsSync(workDir)) rmSync(workDir, { recursive: true, force: true });
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const repoRoot = resolve(process.cwd());

  let targets = [];
  if (args.tag) {
    targets = [args.tag];
  } else {
    const stableTags = listUpstreamStableTags();
    targets = stableTags.slice(0, args.latest).reverse();
  }

  console.log(`Target Pi versions: ${targets.join(", ")}`);
  let archivedCount = 0;
  for (const tag of targets) {
    if (archiveOneTag(repoRoot, tag, args.dryRun)) archivedCount += 1;
  }
  console.log(`\nSummary: archived ${archivedCount} new Pi release(s).`);
}

main();
