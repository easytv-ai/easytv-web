# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- Canvas point estimates now account for image quality, output size and reference images. Speech synthesis uses the submitted text, while transcription uses the source duration.

- The home page uses a daylight illustration in light mode and keeps the artwork in proportion on phones and ultrawide displays.
- The home page clears recent projects on sign-out and loads the current account's projects after sign-in.

### Added

- The library shows retention periods and lets creators save expiring media individually or in batches. Inbox reminders link to the matching workspace and source.
- Asset cleanup shows thumbnails, file names and project details before removal. Project transfers recheck dependencies and permissions.
- Skill editors can save a separate draft during review. Work publishing shows what viewers can see and reuse, with an explicit snapshot refresh.

- The work process supports wheel panning, pointer-centered zoom, synchronized selection, asset filters and storyboard detail history.
- Single-clicking a media node in the work process now shows its references, scrollable prompt and saved generation settings on the canvas.
- The read-only work process view now includes a searchable node directory, a media storyboard, canvas navigation controls and a remix action for eligible works.
- `Dockerfile` (Node server preset, runtime-configurable `NUXT_PUBLIC_*`) and multi-arch images on GHCR.
- `SUPPORT.md`, release-notes categories (`.github/release.yml`), label sync, stale bot, Conventional Commits PR-title check and OpenSSF Scorecard workflow.
- Open-source governance: AGPL-3.0 license, contributing guide, code of
  conduct, security policy, issue and pull request templates, Dependabot and
  GitHub Actions CI.
- `NUXT_PUBLIC_MEDIA_HOSTS` and `NUXT_PUBLIC_CONTACT_EMAIL` runtime configuration for self-hosters.
- Dual licensing: AGPL-3.0 remains the public license; [COMMERCIAL-LICENSE.md](COMMERCIAL-LICENSE.md) (and [zh-CN](COMMERCIAL-LICENSE.zh-CN.md)) is the commercial template for closed-source / SaaS use.

### Changed

- Restoring a project brings back all its canvases with old share links disabled. Owners can also recover previously deleted canvases from an active project. Team viewers can choose which canvas to open.
- Language selection uses the page's normal refresh skeleton and responsive grid until the destination page finishes rendering.
- Studio navigation immediately highlights the target and shows loading feedback. Language changes preload hovered languages, isolate page caches by locale, and settle loading after cancellation or failure. Work category refreshes show loading and restore the prior category on failure.
- Server-side media proxies build their allow-list from runtime configuration instead of hard-coded easytv.ai / easyapi.com hosts.
- Legal pages read the contact address from configuration instead of a hard-coded mailbox.
- Single package manager (pnpm, `pnpm-lock.yaml`); removed the stale `package-lock.json` and `yarn.lock`, editor configs, build output and the hosted site's search-engine verification file from git.
- README rewritten for contributors and self-hosters (English + 简体中文); `DESIGN.md` replaced by a token reference for this project.

[Unreleased]: https://github.com/easytv-ai/easytv-web/commits/master
