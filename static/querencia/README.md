# Querencia component sources

These files use Ricky's Design Querencia snapshot at `7fb7c8e3af7b45d76a6f9715960d822f4d770ce5`. [The snapshot license](LICENSE) accompanies the copied and adapted code.

| Workbench feature | Snapshot source | Adaptation |
| --- | --- | --- |
| Trace controls, compare buttons and exports | `src/library/Primitives.tsx`, `primitives.css`, `tokens.css` | Preserved the button, field, select, segmented control and status markup and classes. The Flask frontend binds DOM events and applies a light paper and green token theme. |
| File upload | `src/library/Icon.tsx`, `Primitives.tsx` | Reused the projects folder glyph and the same control tokens around a native file input and drop target. |
| Trace progress | `orchard-preview/src/lib/components/ui/Progress.svelte` | Adapted the indeterminate track, sweep and easing to plain CSS. The sweep uses one solid color and stops with reduced motion. The workbench announces real state changes. |
| Equation inspector | `src/library/FileDisclosure.tsx`, `file-disclosure.css` | Preserved the disclosure's file icon, summary and content styles. Using native `details` avoids a spring runtime and keeps one equation in the DOM. |
| Workbench headings | `src/styles/app.css`, `@fontsource-variable/bricolage-grotesque` | Self-hosted the Latin variable face from the snapshot's package dependency. Its [font license](OFL-Bricolage.txt) is included. |

The snapshot CSS for tokens, primitives and file disclosure is copied verbatim. The workbench uses semantic HTML and the existing static JavaScript entry point.
