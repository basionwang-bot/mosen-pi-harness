# Mosen Pi Harness Archive

Automated generational archive and Git mirror of [`earendil-works/pi`](https://github.com/earendil-works/pi) (**MIT License**) used as the underlying agent loop and unified LLM protocol layer for Mosen.

为 Mosen 核心依赖的 **Pi Agent Harness**（`earendil-works/pi`，MIT 协议）建立的每代源码与离线包自动归档仓库，用于防止上游不兼容变更、保留历代完整源码，并支持按特定版本拉出分支做单模型微调。

## Branch & Release Layout

| Ref | Purpose |
| :--- | :--- |
| `archive` *(default)* | Automated archival scripts, GitHub Actions workflow, and per-version manifests (`versions/*.json`). |
| `upstream-main` | Verbatim Git mirror of `earendil-works/pi` `main` branch (full commit history). |
| `v*` tags | Verbatim Git tags from upstream (e.g. `v1.8.0`). Ready to branch for per-model tuning: `git checkout v1.8.0 -b mosen/v1.8.0`. |
| `mosen/*` | Reserved namespace for Mosen per-model fine-tuning / custom branches (never overwritten by sync). |
| GitHub Releases (`release-v*`) | Immutable snapshot per generation containing the full source tarball (`pi-source-<tag>.tar.gz`), compiled npm `.tgz` packages (`pi-agent-core`, `pi-ai`, `pi-telemetry`, `pi-schema`), `MANIFEST.json`, and `SHA256SUMS.txt`. |

## Archived Generations

<!-- VERSIONS_START -->
| Generation | Commit | Commit Date | Archived Assets | Release |
| :--- | :--- | :--- | :--- | :--- |
| `v1.12.0` | [`145f6b3a1f`](https://github.com/earendil-works/pi/commit/145f6b3a1f9239e82e587ad60a17290227ae1b55) | 2026-12-25 | source.tar.gz + 4 npm .tgz | [`release-v1.12.0`](https://github.com/basionwang-bot/mosen-pi-harness/releases/tag/release-v1.12.0) |
| `v1.11.0` | [`968e93846b`](https://github.com/earendil-works/pi/commit/968e93846beaa5c881d32ed95dd8b7be072e323f) | 2026-12-21 | source.tar.gz + 4 npm .tgz | [`release-v1.11.0`](https://github.com/basionwang-bot/mosen-pi-harness/releases/tag/release-v1.11.0) |
| `v1.10.0` | [`23b38e60d3`](https://github.com/earendil-works/pi/commit/23b38e60d3506a7fefc2b31db65e680f4d7a8350) | 2026-12-11 | source.tar.gz + 4 npm .tgz | [`release-v1.10.0`](https://github.com/basionwang-bot/mosen-pi-harness/releases/tag/release-v1.10.0) |
| `v1.9.1` | [`85d8aa1104`](https://github.com/earendil-works/pi/commit/85d8aa1104042064da11f68c1f77cbd931dbb769) | 2026-12-10 | source.tar.gz + 4 npm .tgz | [`release-v1.9.1`](https://github.com/basionwang-bot/mosen-pi-harness/releases/tag/release-v1.9.1) |
| `v1.9.0` | [`1a6ac0bd5f`](https://github.com/earendil-works/pi/commit/1a6ac0bd5f435e21e35f1f9314ac24765664820d) | 2026-12-09 | source.tar.gz + 4 npm .tgz | [`release-v1.9.0`](https://github.com/basionwang-bot/mosen-pi-harness/releases/tag/release-v1.9.0) |
| `v1.8.0` | [`867444aa64`](https://github.com/earendil-works/pi/commit/867444aa64f64a5dd69efe74a620530fa5fd37ea) | 2026-12-03 | source.tar.gz + 4 npm .tgz | [`release-v1.8.0`](https://github.com/basionwang-bot/mosen-pi-harness/releases/tag/release-v1.8.0) |
| `v1.7.0` | [`fb0fe82353`](https://github.com/earendil-works/pi/commit/fb0fe823539f6d04850f6e34748c01f01f212e1f) | 2026-11-27 | source.tar.gz + 4 npm .tgz | [`release-v1.7.0`](https://github.com/basionwang-bot/mosen-pi-harness/releases/tag/release-v1.7.0) |
| `v1.6.1` | [`ef4a1cfcca`](https://github.com/earendil-works/pi/commit/ef4a1cfcca62b77ad3558337ff3e1c7f6beeadfe) | 2026-11-25 | source.tar.gz + 4 npm .tgz | [`release-v1.6.1`](https://github.com/basionwang-bot/mosen-pi-harness/releases/tag/release-v1.6.1) |
<!-- VERSIONS_END -->

## Automated Daily Archival

The workflow [`.github/workflows/sync-pi.yml`](.github/workflows/sync-pi.yml) runs automatically every day at `04:00 UTC` (`12:00 CST`) and can also be triggered manually via **Actions → Sync & Archive Pi Releases → Run workflow**:

- Checks upstream `earendil-works/pi` for any new stable `vX.Y.Z` tags.
- Archives the full source tree (`git archive`) and all 4 published npm tarballs (`@earendil-works/pi-agent-core`, `@earendil-works/pi-ai`, `@earendil-works/pi-telemetry`, `@earendil-works/pi-schema`) with SHA-256 checksums into an immutable GitHub Release.
- Optionally mirrors raw Git history (`upstream-main` + raw `v*` tags) if a repository secret `SYNC_PAT` (with `repo` + `workflow` scopes) is configured, or locally via `bash scripts/sync-git-mirror.sh`.

## Offline Recovery / Local Fine-Tuning

```bash
# 1. Start a custom fine-tuning branch from any archived generation
git clone https://github.com/basionwang-bot/mosen-pi-harness.git
cd mosen-pi-harness
git checkout v1.8.0 -b mosen/v1.8.0-tuning

# 2. Or download a self-contained Release snapshot (source + npm .tgz tarballs)
gh release download release-v1.8.0 -R basionwang-bot/mosen-pi-harness -D ./pi-v1.8.0
sha256sum -c ./pi-v1.8.0/SHA256SUMS.txt
```

## Multi-Harness Archive

For broader open-source coding agent harnesses (OpenAI Codex, Google Gemini CLI, OpenCode, Kimi Code, Qwen Code, Pi), see [`basionwang-bot/ai-harness-archive`](https://github.com/basionwang-bot/ai-harness-archive).
