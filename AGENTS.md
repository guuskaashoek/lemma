<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Auth rule

Every page outside `(auth)` calls `requireOnboardedUser()` (or `requireUser()` / `requireAdmin()`) itself. A layout guard is not enough: on client-side navigations (`RSC: 1` + `Next-Router-State-Tree`) Next renders only the changed segments and skips the shared layout. Every server action checks the session itself too.
