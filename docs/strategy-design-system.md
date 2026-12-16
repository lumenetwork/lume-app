# Design system

Lume Network's design system turns the brand guide into tokens and components. The brand guide and the official logo suite are the source of truth: the old lumenetwork.org is a source for content only, not for colour, type or layout.

## Where it lives

- **Tokens** are in the `@theme` block of [`app/app.css`](../app/app.css), so each is a Tailwind utility: `bg-surface-alt`, `text-ink-muted`, `border-border-strong`, `text-heading-2`.
- **CSS components** are in the same file: `.btn` (with `.btn-secondary`, `.btn-quiet`, `.btn-sm`), `.link`, `.card` (`.card-tint`, `.card-outline`), `.tag`, `.notice`, `.field`, `.field-label`, `.field-error`, `.form-error` and `.rich-text`.
- **React components** in `app/components/`: `Logo`, `SectionHeading`, `Reveal`, and `HeroShapes`, `InviteShapes` and `ShapeMark` in `brand-shapes.tsx`.

## Colour

Build with the semantic tokens, never raw hex values or the `lume-*` brand colours:

| Token | Use |
|---|---|
| `surface`, `surface-alt` | Page background; alternate sections and card fills |
| `ink`, `ink-muted` | Text; metadata and secondary text |
| `accent`, `accent-hover`, `on-accent` | The main action, links and the logo; text on an accent fill |
| `accent-tint` | Lilac fields and featured cards. Text on it is `ink` |
| `highlight`, `info` | Yellow and pale blue, for tags and notices only. Text on them is `on-highlight` |
| `border-strong`, `border-control`, `border-subtle` | The heavy rule; form controls; hairline dividers |

- Purple is the one strong accent. Never set lilac (`accent-tint`) text on white.
- Flat colour only: no gradients, no shadows. Show depth by moving from `surface` to `surface-alt` to `accent-tint`.
- At most two secondary colours (`lume-black`, `lume-pale-blue`, `lume-warm-grey`, `lume-yellow`) in one view.
- The members' app's older names still work and map to the semantic tokens: `brand` is `accent`, `brand-dark` is `ink`, `brand-light` is `accent-tint`, `muted` is `ink-muted` and `mist` is `surface-alt`. Use the semantic names in new code.

## Type

Inter, from `@fontsource-variable/inter`, at weight 500 for headings and 400 for body text. Bold (700) is for small subheadings (`text-subhead`) and emphasis only. Use `text-display` once per page, `text-heading-1` for page titles, `text-heading-2` for section headings, `text-heading-3` for cards, and `text-body-lg` for lead paragraphs. Keep body text to about 42rem wide.

## Structure

- Open every major section with `SectionHeading`: a short sentence-case title over a 4px `border-strong` rule. `.rich-text` gives its `h2`s the same rule.
- Corners are square on cards, fields of colour, notices and images. Buttons and tags are pills, and avatars are circles.
- Cards sit in grids of two or three with `gap-6`. A linked card is an `a.card`, with its call to action in `.card-cta` and the arrow in `.card-cta-arrow`.
- Never put text on a photo. `Masthead` sets a page's title on a lilac field beside its photo.
- The brand shapes (arches and bowls from the wordmark, discs, blocks) are decoration beside text, in at most three colours per group. Only the home hero's group drifts.

## Words

Sentence case for headings, buttons and navigation ("Meet the board", "Log in"), with proper nouns kept: Lume Network, Converse, Share, Gather. Buttons are two or three words, verb first. Write the strapline as "Curiosity Loves Company". Write currency as US$72. No emoji.

## Interaction and motion

- Every interactive element gets the 2px `accent` focus ring, set globally in `app.css`.
- Errors use `.field-error` or `.form-error`, which add "Error:" and use ink, never colour alone.
- `.btn` and `.btn-secondary` grow slightly on hover and dip when pressed. Linked cards lift. `Reveal` fades content in as it scrolls into view; don't wrap anything above the fold.
- Animate only `transform` and `opacity`, with the `--duration-*` and `--ease-*` variables. Everything stops moving under `prefers-reduced-motion`.
