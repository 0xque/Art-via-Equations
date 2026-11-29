# Querencia workbench checkpoint

PR #1 branch `feat/art-equations-workbench` starts at `7aaaf2dd5761d325ea8b3ac2e26088e4bc967dcd`. The local handoff is [art-via-equations-querencia.bundle](evidence/art-via-equations-querencia.bundle). Its single commit uses that exact parent. The original checkout's HEAD is the base, and the review worktree contains the changes.

The React UI imports published Querencia Design 0.12.0 modules from the supplied snapshot `2767661eb437d409cdfbe2cafd73b52eee137405`. I inspected `public/library/index.ts`, the source exports, `registry.json`, AGPL-3.0, and the upstream notice before copying. The vendored files match the published distribution byte for byte except for the optional `sidebarLabel` prop. It lets the original comparison pane announce **Hide source** and **Resize source**. The design checkout passed a clean-status check.

Flask serves the browser entry, build assets, and worker on the same origin as the API. The footer links to the corresponding workbench source archive, AGPL text, and upstream notice. The build includes the OFL notices for the two local fonts. The Python app and processor and the upload and export worker all matched their base blobs.

## Component mapping

| Workbench role | Direct Querencia import |
| --- | --- |
| Input surface and primary, secondary, and inspector actions | `Surface` and `Button` from `Primitives.tsx`. |
| File chooser, filename, size, and drop affordance | `Surface` and `Button` from `Primitives.tsx` and `Icon` from `Icon.tsx`. The published React exports have no attachment or file drop zone. The host wraps the button with a file drop target and uses a hidden OS picker input. |
| Palette and contour constraints | `TextField` from `Primitives.tsx`. The host uses native required, range, and step checks and passes inline errors to the field. An invalid contour field opens its disclosure before receiving focus. |
| Trace resolution and view toolbar | `Select` and `Segmented` from `Primitives.tsx`. The segmented control selects Split, Source, Vector, or Graph. |
| Desktop comparison | `ConstraintSplitPanes` from `ProductInteractions.tsx`. It sizes and snaps the real source and vector panes and supports a focusable, keyboard-resizable separator. The figures stack at narrow widths. |
| Preview empty states, status, and metrics | `Empty`, `Status`, and `Stat` from `Primitives.tsx`. The previews display real image blobs. Graph uses the existing Cartesian projection, axes, and selected polygon. |
| In-flight progress | `ActivityIsland` from `MotionPatterns.tsx`. It shows real upload and preview-preparation phases with indeterminate progress semantics. |
| Export choices and outcomes | `LiquidMenu` and `NotificationStack` from `MotionPatterns.tsx`. The menu downloads SVG, LaTeX, and Desmos or copies Desmos. The stack shows recent export and clipboard outcomes. |
| Help and Desmos guide | `Popover` from `Collections.tsx` and `Modal` from `Primitives.tsx`. |
| Contour settings and equation details | `FileDisclosure` from `FileDisclosure.tsx`. |
| Copy the selected LaTeX text | `ContextualToolbar` from `AdvancedInteractions.tsx`. It receives the actual browser selection. The inspector's **Copy equation** button copies the full equation. |

The browser imports the published dark semantic tokens and uses their Plus Jakarta Sans and Geist Mono families. The [vendor notes](frontend/querencia/README.md) identify the dependencies and source adaptation.

## Render and visual hierarchy

At 1440px, the comparison spans most of the page and the artwork is the largest element. The white action follows the task. It starts on **Choose image** and moves to **Trace image** after a valid attachment. The mode switch and Export sit in one row. Metrics and one equation disclosure sit below the previews. Contour settings, help, and export choices appear on demand. At 390px, a full-width input card comes first, followed by full-width source and vector previews in reading order. Both opaque and transparent images were traced through Flask for these renders.

The first review found a recent-action card covering part of an open export menu. Desktop feedback now sits under the input card, and the mobile menu paints above feedback. The final browser run checked the hit target on both widths. The mobile menu temporarily covers part of the Graph while open. Closing it returns the full preview.

| Render | Evidence |
| --- | --- |
| Desktop, 1440px | [Empty](evidence/querencia-0.12/run-1795953365841294043/desktop-empty.png) · [Tracing](evidence/querencia-0.12/run-1795953365841294043/desktop-tracing.png) · [Split](evidence/querencia-0.12/run-1795953365841294043/desktop-split.png) · [Graph and equation](evidence/querencia-0.12/run-1795953365841294043/desktop-graph.png) · [Export](evidence/querencia-0.12/run-1795953365841294043/desktop-export.png) |
| Mobile, 390px | [Empty](evidence/querencia-0.12/run-1795953365841294043/mobile-390-empty.png) · [Alpha comparison](evidence/querencia-0.12/run-1795953365841294043/mobile-390-split.png) · [Graph and equation](evidence/querencia-0.12/run-1795953365841294043/mobile-390-graph.png) · [Export](evidence/querencia-0.12/run-1795953365841294043/mobile-390-export.png) |

## Verification

- A clean offline `npm ci`, `npm run check`, and `npm run build` passed. Flask returned the build, original worker, standalone Desmos guide, health check, and source archive. The archived files tested matched the worktree.
- The [Flask smoke test](evidence/querencia-0.12/final-flask.log) passed with generated images. It covered settings, format and size guards, EXIF orientation, alpha holes, the busy guard, and cancellation with retry.
- The [Firefox run](evidence/querencia-0.12/final-browser.log) used the built React UI and the original trace worker. Worker upload and cancellation used a file and stdout bridge to real Flask test-client requests. The cancellation scenario held the active decode until the matching DELETE. Flask returned `204` for DELETE and `409` for the interrupted POST. A subsequent real trace passed. Invalid palette and contour values stayed local and moved focus to the offending field.
- The opaque fixture yielded 12 equations and 985 vertices. The 256px resolution setting produced a decoded 256px SVG. The 390px alpha fixture yielded 117 equations and 468 vertices. Both image previews decoded. The Firefox run checked keyboard resize, collapse and expand, view shortcuts, modal and menu focus, Graph selection, clipboard success and denial feedback, matching SVG, LaTeX, and Desmos output, and object URL revocation. Desmos output ran against a small calculator API receiver to compare the resulting ordered expressions and styling.
- The sandbox denied the Flask loopback socket and Chromium's startup socket operations. Firefox drove the DOM and real worker with test-dispatched interactions. Download and clipboard adapters captured the exact exported bytes and text before the OS boundary. The PNGs render the laid-out DOM captured during those live React sessions with the real raster and vector blobs embedded. The [standard Playwright smoke](tools/browser-smoke.mjs) is syntax-checked and ready for the independent ordinary loopback run, which covers native file chooser, mouse drag, browser downloads, and clipboard permissions.

The evidence directory, browser build, and installed dependencies are ignored by Git. The bundle contains the scoped source changes and this checkpoint. The tests used synthetic inputs. The public-photo benchmark is separate.
