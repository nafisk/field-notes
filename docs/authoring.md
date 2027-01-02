# Writing and building Field Notes

[Back to Field Notes](../README.md) · [Open the published site](https://nafisk.github.io/field-notes/)

## Add a guide

Create a folder such as `guides/02-how-dns-works/` and put an `index.md` inside it. Keep any diagrams beside that file. The build adds a numbered homepage row, search and prefetch support, and a static page at `/field-notes/how-dns-works/`. No route registration is needed.

```markdown
# How DNS Works

Follow a domain name from the browser to an IP address.

## The first lookup

The browser checks its local cache.
```

- Choose a unique number, starting with `01`, `02`, and continuing through `99`, `100` and beyond. Changing the number reorders the homepage and preserves the URL.
- Use a unique slug with lowercase letters, digits and single hyphens. The site reserves `assets`. Changing a slug changes the public URL.
- Start with one plain title, a short description and the body, separated by blank lines. Each `##` heading adds a section link. A short note can omit headings.
- Link to another guide with a relative URL such as `[Token generation](../language-models/#how-a-reply-is-generated)`. When renaming a heading, preserve old links with an optional [bookmarks.json](../guides/01-language-models/bookmarks.json) mapping each current heading ID to its previous IDs.
- Every visible guide folder is included. Keep unpublished drafts outside `guides/`.

## Build and verify

From the repository root, with [Blood 0.0.29](https://github.com/anomalyco/blood/releases/tag/v0.0.29) on your path, Python 3, Node.js 22 or later, npm, and Google Chrome installed, run

```sh
blood pkg fetch
npm ci --prefix diagrams --ignore-scripts
blood test --frozen
npm --prefix diagrams test
blood run --frozen
npm --prefix diagrams run build
python3 check.py
```

The build replaces the generated `dist/` folder. Mount it at `/field-notes/` to preview with the project URLs. For content changes, rerun the final three commands above. The tests build temporary guides outside the project to exercise ordering, route conflicts, bookmarks, diagrams and links between guides.

## Publish MCQs

The Pages build reads only [public.json](../practice/public.json) for practice content. Each course has a title, publisher, and topics. Each topic needs a unique slug for its public URL, a title, and questions. The first topic opens from the homepage. Keep topic slugs stable. Keep an ID for an unchanged question or an explanation edit. Assign a new ID when changing the problem, answer or option order.

Use original questions and explanations. A source reference contains a heading, an HTTPS URL, and an empty `paragraphs` array. Keep saved excerpts outside the repository. The site checker verifies the public links, answer keys, and absence of source passages before deployment.

## Add private MCQs

Use [the course template](../practice/example.json) for a new course. Copy it to `~/Documents/Field Notes/Practice/` with a descriptive JSON filename and edit that copy. To extend an existing course, append to a topic's `questions` array or add a new entry to `topics`. One file creates one searchable homepage row. Topics become separate scrollable pages in array order. The sidebar, next links, scoring and retries are generated for every page.

Each question needs a stable string `id`, `stem`, four distinct `options`, an `answer` from A to D, and an `explanation` in Markdown. IDs must be unique within a topic. Keep the course title, topic title and question IDs stable for saved progress. Give a changed question a new ID if its answer choices change.

For quotations, optionally include a course-level `publisher` and question-level `passages` with `heading`, HTTPS `url` and a list of quoted `paragraphs`. Check these against the source before adding them. Without passages, feedback shows only the explanation and correct option.

From the repository root, rebuild and open the private site.

```sh
python3 practice/build.py
open target/practice/index.html
```

The default build includes the existing `~/Documents/Agentic System Design` course when present, followed by the JSON files in the practice folder in filename order. To preview just a subset, pass one or more course files or saved course directories as arguments. Each build replaces the preview. Keep source files and generated HTML private. The public build writes guides and the explicitly published courses to `dist/`.

### Saved answers and retries

The browser saves selections, checked answers and the last attempted question by ID for each course and concept. Older attempts transfer only when the question ID is unchanged. The first edition of Agentic System Design used the question number for navigation, so a revised ID like `1.03r2` restores the position of `1.03` without transferring its grade. Unchecked selections survive a reload and do not affect the score. Storage has no timer. Private browsing or clearing browser data can remove progress. If storage fails, the score shows “Session only”.

- **Try again** clears one incorrect answer.
- **Retry wrong answers** reopens only incorrect answers in this concept. Their previous grades stay until replacements are checked.
- **End review** keeps checked changes and shows the previous grade for any unfinished retry. Unchecked retry selections return when review resumes.
- **Start over** asks for confirmation and clears selections and grades only for this concept.

### Saved Hello Interview courses

[The importer](../practice/build.py) also accepts the original folder format. `Questions.json` holds an array of questions with numeric `lesson` and text `concept` fields. `Passages.json` maps each ID to its passages. Each `Lessons/*.txt` starts with the lesson URL and a blank line, followed by the saved text. The importer checks the quotations against those files before using the same [components](../practice.blood) and [interactions](../practice/practice.js) as the course template.

Run `npm --prefix diagrams test` to check both formats together using sample content.

## Homepage and colors

Both homepages list their courses after the first guide. Each row opens its first topic. Each concept page shows the same course heading and its own subtitle. Rows use sequential numbers. The last row opens Engineering articles.

## Page width

The shared `--page-width` in [style.css](../assets/style.css) caps the centered column at 721px. Narrow screens keep their side padding. The homepage sets its own 748px limit. To change one page, set the property on its `main` element in the page stylesheet. For example, `.reader:has(#engineering) {--page-width: 800px}` widens only the engineering archive. Leave scrolling on the document so the wheel and trackpad work in the margins.

## Engineering articles

The archive starts with Anthropic, Baseten and OpenAI. Open the publisher button to change the search field from articles to publishers. **Selected** narrows the list to checked names. **Apply** saves the selection in this browser. **Cancel** and Escape discard edits. **Restore defaults** selects the original three. Use **Clear selection** and then **Select all** to browse the whole directory.

Select the publisher beside an article to browse just that publisher without changing saved preferences. **Back to filters**, browser Back, or selecting the same publisher again restores the prior selection, search, and expanded years.

[The directory](../assets/publishers.json) started with [Peter Cooper’s community feed list](https://github.com/peterc/engblogs/blob/master/engblogs.opml), reviewed on January 2, 2027. Field Notes also includes independently verified feeds and uses the engineering feeds for OpenAI and Datadog. Anthropic and Baseten add two listing readers. The directory does not import upstream changes automatically.

To add a short reading prompt, set the optional `note` field on an article in the [offline list](../assets/engineering.json). The archive matches notes by article URL, so a refresh or change in sort order keeps each prompt with its article. Notes appear on hover or keyboard focus and stay visible on touchscreens.

For a new publisher, set the name, HTTPS RSS or Atom URL in `feed`, allowed article URL prefix in `articles` and a hex `color`. Use `also` for reviewed alternate article hostnames and `default` for the initial selection. Keep the original brand color in the directory. The [archive stylesheet](../assets/engineering.css) adjusts lightness and chroma in OKLCH for both labels and dots. Only repository changes can add feeds.

[The Pages workflow](../.github/workflows/pages.yml) schedules updates at minute 17 every four hours UTC and also refreshes on main builds. Pull requests run fixture tests without crawling publishers. The refresh restores the prior public archive, sends conditional feed requests when possible and saves article metadata, timestamps and cache validators. A failed source keeps its saved articles. A failed archive restore or a complete outage stops publication. A first fetch can only recover history still offered by each publisher. The reader makes one same-origin archive request and never contacts publishers until the reader opens an article.

[Refresh settings](../diagrams/refresh.mjs) control timeouts, parallel requests, redirects, size limits and retries. Transient failures get up to three attempts per request, with exponential backoff and random jitter. A server delay of ten seconds or longer defers that request until the next run. Permanent HTTP errors, unsafe URLs and malformed feeds fail immediately.

Each run summarizes refreshed, recovered, unavailable and cached publishers in GitHub Actions. The only persistent log is [feed-errors.jsonl on the feed-history branch](https://github.com/nafisk/field-notes/blob/feed-history/feed-errors.jsonl). Each failed publisher adds one JSON line with the UTC timestamp, publisher and final error. A failed restore uses `Archive` as the publisher. A retry that succeeds leaves no entry. The isolated history job has repository write access and appends only when failures exist, including when publication stops. The build has read access. No alerts or issues are created.

To inspect the last ten failures without changing your checkout, run

```sh
git fetch origin feed-history
git show FETCH_HEAD:feed-errors.jsonl | tail -n 10
```

Local refreshes append to `target/feed-errors.jsonl` and leave GitHub alone.

After building the site, use Node 24 or later and the installed Chrome browser for a local test.

```sh
node diagrams/engineering.mjs --refresh
python3 check.py
node diagrams/engineering.mjs
```

Open [the local archive](http://127.0.0.1:4178/field-notes/engineering/). The server listens only on loopback. The refresh writes `dist/engineering/posts.json` and keeps a local copy at `target/archive.json`. After a rebuild, copy the saved file back into place to reuse it without another crawl. The bundled [seed](../assets/engineering.json) remains available offline.

The site uses a dark palette with blue accents. The Blood icon and link in the footer share the red `--blood` color. Edit [theme.css](../assets/theme.css) and rebuild to change the colors. Use `var(--accent)` for links, keyboard focus and active navigation. Correct and incorrect answers use independent colors.

## Shared page behavior

[The site builder](../main.blood) uses `register` to number and link homepage entries for guides, courses and the archive. The `client_script` helper includes [common browser functions](../assets/common.js) in each fingerprinted script, keeping local file previews self-contained. Use `bindSearch` for the slash and Escape shortcuts, `dismissOnBlur` for focus leaving a panel and `emptyMessage` for search status. The browser storage helpers preserve existing quiz and publisher keys. Each page validates its saved data and chooses its own fallback.

## How the build works

1. [catalog.blood](../catalog.blood) reads numbered folders, validates their names and Markdown, and sorts the guides by number.
2. [main.blood](../main.blood) registers each page and canonical URL with Blood. [components.blood](../components.blood) renders the homepage, rows, reading layout, contents and footer. [markdown.blood](../markdown.blood) handles article formatting.
3. [build.mjs](../diagrams/build.mjs) reads Blood's temporary `dist/routes.tsv` to pair each page with its source directory. It reuses one browser with an isolated page per guide and removes the route file before publication.
4. [check.py](../check.py) checks all generated pages, internal links, fragment targets and allowed assets. The original LLM guide also has regression checks for its diagrams, equations and appendix.

Blood inlines the stylesheet in both pages. Each page shows fallback text while the browser loads a local Latin subset of [Geist](../assets/OFL.txt). For a guide the browser hasn't saved, hovering over its title, focusing it or touching it fetches only its HTML. Saved guides skip that request.

## Guide updates and diagrams

The [reader](../assets/reader.js) registers a [service worker](../assets/sw.js) under `/field-notes/` after the page loads. The browser saves the homepage, visited guides and up to 256 fingerprinted assets locally. The homepage stays fresh for one hour. A saved guide opens without an update request for 24 hours.

On the next visit after 24 hours, the reader shows the saved guide immediately and checks for changes in the background. When the server confirms that the guide is unchanged, the browser reuses its copy for another day. After 14 days without a successful check, the browser tries to load a current copy first. Offline, it can still show a saved page, though images the reader never loaded may be unavailable.

The build hashes the rendered guide content. When that hash changes, **Update guide** appears in the sticky contents. Selecting it reloads the guide and tries to restore the visible paragraph and open disclosures. Dismissing it leaves the current page alone. The next visit uses the downloaded revision.

Hovering over a desktop section link or focusing it with the keyboard loads its diagrams. Opening the mobile contents loads the remaining diagrams at the device's size. Both shortcuts respect the browser's data saver preference.

The Pages workflow reads the previous deployment's `assets/diagrams.json` and keeps replaced SVGs for 30 days so an older page can still load them. The build checks their hashes and SVG contents before publication. Local builds use only the current sources.

## Font coverage

The full Geist font stays in the repository. Only the subset ships. To extend its character coverage, update the Unicode ranges below and regenerate the file with FontTools (tested with 4.39.4). Normal builds use the committed subset.

```sh
pyftsubset assets/geist-sans-variable.woff2 --unicodes='U+0020-00FF,U+2000-206F,U+20AC,U+2190-2193,U+2211-2212,U+221E,U+2248' --flavor=woff2 --output-file=assets/geist-latin.woff2
```

## Writing a guide

Blood renders GitHub Flavored Markdown at build time. Use ordinary Markdown for headings, emphasis, links, images, blockquotes, nested lists, and code. Tables, task lists, automatic links, and strikethrough work too. The build discovers Mermaid and Excalidraw references automatically.

Label a code fence with its language for highlighting. Examples include `python`, `js`, `ts`, `blood`, `rust`, `sql`, `json`, and `sh`. Unlabeled fences, `text`, and unknown languages stay plain.

```python
print("Hello")
```

For a collapsible answer, use a plain summary and leave a blank line on both sides of the body. The body accepts Markdown.

```markdown
<details>
<summary>What changes on the next step?</summary>

The chosen token becomes part of the **input**.

</details>
```

Use `<u>underlined text</u>` for emphasis beyond the usual Markdown syntax. Inline `<sub>`, `<sup>`, `<kbd>`, and `<mark>` also work. Use these tags without attributes. Other raw HTML stays escaped. Wrap literal examples in backticks or a code fence.

For a collapsible appendix, add `## Appendix` and start each dropdown with a `###` heading.

Under `### Glossary` or `### Glossary of terms`, each definition becomes a link target. The build links the first bold mention or definition label in the guide, falling back to the first mention in prose. It recognizes simple plurals and parenthesized expansions such as `TTFT (time to first token)`. Existing links, code, equations, captions, and the appendix stay untouched.

Readers can hover, click, tap, or press Enter on a linked term to read its definition in place. **View in glossary** opens the full entry. Edit the definition once in the appendix. The popover keeps inline formatting and omits trailing section references such as `([Overview](#overview))`. Without JavaScript, the term links directly to the glossary.

For a definition list, put each term on a line of its own. Start the next line with a colon and a space. Leave a blank line between entries.

```markdown
Prefill
: The model reads the prompt and predicts the first token.

Decode
: Each pass reads the latest token and predicts the next one.
```

## Equations

Write inline LaTeX math as `$\sqrt{d}$`. Use `$$x^2 + y^2 = z^2$$` for a short display equation. Put multiline formulas and expressions containing Markdown punctuation in a math fence so Blood preserves their source.

```math
p_i = \frac{e^{z_i/T}}{\sum_j e^{z_j/T}}
```

The build runs the pinned KaTeX renderer on the article and ships native MathML with a TeX annotation. The browser uses its own math fonts. Only KaTeX math syntax is supported. Invalid commands fail the build. Inline code and ordinary code fences stay literal.

## Diagrams

Save editable files next to the guide. Use a simple filename with letters, numbers, underscores, or hyphens and an extension of `.mmd`, `.mermaid`, `.excalidraw`, or `.svg`. Put the image on its own line. The build centers the image description underneath the diagram. To give a figure a separate caption, start the next paragraph with an italic label such as `*Figure 1A.*`. The image description then stays available as alt text.

For a standalone SVG, give it a positive viewBox and include descriptive alt text in Markdown. For example, `![Three passes produce two tokens.](fig-1a.svg)` automatically uses `fig-1a-mobile.svg` below 600 CSS pixels if that file exists. Keep both SVGs self-contained and free of scripts.

```markdown
![Each token ID selects one row of the embedding table.](tokens.mmd)

![Each choice extends the input for the next prediction.](decoding.excalidraw)
```

For short diagrams, a Mermaid code block also works. Use `accTitle` to describe the diagram for screen readers.

```mermaid
flowchart LR
    accTitle: Token IDs become vectors
    A[Token IDs] --> B[Embedding table] --> C[Vectors]
```

An `excalidraw` code block accepts complete scene JSON. A separate file is easier to edit in the drawing app. Use local shapes and text. Remote resources, links in exported images, and interactive HTML are unsupported. Keep sensitive data out of the sources, which are visible in the public repository.

GitHub Actions runs Blood first, then converts diagram references in its HTML to local SVG images with reserved dimensions. The browser gives the first diagram high priority and loads later ones lazily. The reader needs no rendering library. The Pages build ships generated images and leaves editable diagram sources in the repository.

### Animated figures in the language models guide

All ten figures have animations. When adding a figure, register its scene in the player and add its ID to the [guide test](../diagrams/site.test.mjs). Keep the SVGs, mobile variants and Markdown captions. Readers can switch to **Diagram** at any time, and the original figures appear in print and without JavaScript. Each figure has a stable link based on its filename, such as `#fig-6a`.

[Blood](../inference.blood) computes the probabilities and motion curve for this guide. The [player](../diagrams/motion/player.js) maps each figure ID to a scene with three steps. To change a scene, edit its drawing code, step descriptions and accessible summary together. The [shared styles](../diagrams/motion/motion.css) define the graphite palette and gold marker. The renderer bundles the player into this guide so it also works offline.
