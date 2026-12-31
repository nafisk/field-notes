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

[Geist](assets/OFL.txt) is served locally under the SIL Open Font License.

## Writing a guide

Blood renders GitHub Flavored Markdown at build time. Use ordinary Markdown for headings, emphasis, links, images, blockquotes, nested lists, and code. Tables, task lists, automatic links, and strikethrough work too. The original prediction illustration is registered directly in Blood. The build discovers Mermaid and Excalidraw references automatically.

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

## Diagrams

Save editable files next to the guide. Use a simple filename with letters, numbers, underscores, or hyphens and an extension of `.mmd`, `.mermaid`, or `.excalidraw`. Put the image on its own line. Its description becomes both alt text and the visible caption.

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

GitHub Actions runs Blood first, then converts diagram references in its HTML to local SVG images with reserved dimensions and lazy loading. The reader needs no rendering library. Only generated images go into the Pages artifact. To rebuild after an edit, rerun the final three commands above. The renderer operates on the fresh output of Blood.
