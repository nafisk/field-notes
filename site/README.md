# [nGuides](https://nafisk.github.io/nGuides/)

The [first guide](guides/01-language-models/index.md) and its diagrams are the only published lesson. Edit that Markdown file to update the guide. Keep a plain title on the first line, a short introductory paragraph, and level-two headings for the section links.

From this directory, with [Blood 0.0.29](https://github.com/anomalyco/blood/releases/tag/v0.0.29) on your path, Python 3, Node.js 22 or later, npm, and Google Chrome installed, run

```sh
blood pkg fetch
npm ci --prefix diagrams --ignore-scripts
blood test --frozen
npm --prefix diagrams test
blood run --frozen
npm --prefix diagrams run build
python3 check.py
```

The build replaces the generated `dist/` folder. Mount it at `/nGuides/` to preview with the project URLs. The checks enforce the two-page release and its eight sections. When intentionally adding content, update the route list in [main.blood](main.blood) and the expected pages in [check.py](check.py).

Blood inlines the stylesheet in both pages. Each page shows fallback text while the browser loads a local Latin subset of [Geist](assets/OFL.txt). Hovering over a guide, focusing it or touching it fetches only its HTML. The browser can reuse the cached HTML and font when the reader opens the guide.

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

GitHub Actions runs Blood first, then converts diagram references in its HTML to local SVG images with reserved dimensions. The browser gives the first diagram high priority and loads later ones lazily. The reader needs no rendering library. Only generated images go into the Pages artifact. To rebuild after an edit, rerun the final three commands above. The renderer operates on the fresh output of Blood.
