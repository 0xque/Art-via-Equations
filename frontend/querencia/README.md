# Querencia Design 0.12.0

These files come from `public/library` in the supplied `0xque/design` checkout at `2767661eb437d409cdfbe2cafd73b52eee137405`. The published `registry.json` names the distribution Querencia Design and specifies AGPL-3.0. The vendored files match the published files byte for byte except for the optional `sidebarLabel` prop in `ProductInteractions.tsx`. The prop lets the original split pane say **Hide source** and **Resize source**. Its default preserves the published labels. The [license](LICENSE) and [upstream notice](UPSTREAM-NOTICE.md) accompany them.

`frontend/main.tsx` imports the following source modules directly.

| Workbench role | Published module and export |
| --- | --- |
| Input card, actions, file fallback, settings, view selector, status and readouts | `Primitives.tsx` exports `Surface`, `Button`, `TextField`, `Select`, `Segmented`, `Status`, `Stat`, and `Empty`. The library publishes no OS file picker attachment or drop zone. The workbench adds a hidden file input and file drop event to its `Surface` and `Button`. |
| Help and keyboard shortcuts | `Collections.tsx` exports `Popover`. |
| Desmos import guide | `Primitives.tsx` exports `Modal`. |
| Source and vector comparison | `ProductInteractions.tsx` exports `ConstraintSplitPanes`. At narrow widths, the same two previews stack in document order. The inline SVG Graph uses the real traced output and mathematical coordinates. |
| Trace activity | `MotionPatterns.tsx` exports `ActivityIsland`. The UI forwards the worker's real phases and supplies indeterminate progress semantics because the server reports no percentage. |
| Export and clipboard | `MotionPatterns.tsx` exports `LiquidMenu` for file actions and `NotificationStack` for recent outcomes. |
| Contour settings and the equation inspector | `FileDisclosure.tsx` exports `FileDisclosure`. `TextField` shows native range, step, and required validation as inline errors. |
| Copy selected LaTeX | `AdvancedInteractions.tsx` exports `ContextualToolbar` and passes the real DOM selection to the clipboard action. |
| Icons | `Icon.tsx` exports `Icon`. |

`PhysicsMotion.tsx` and `spring-physics.ts` are source dependencies of the imported modules. The CSS imports use the distributed styles and dark semantic tokens. Workbench CSS sets the page and image layout, the comparison frame size, and the Graph axes. The host supplies the published token families Plus Jakarta Sans and Geist Mono as local Latin WOFF2 faces. The build publishes their OFL notices with the corresponding source archive.
