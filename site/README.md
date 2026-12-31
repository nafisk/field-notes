# [nGuides](https://nafisk.github.io/nGuides/)

The [first guide](guides/01-language-models/index.md) and its diagram are the only published lesson. Edit that Markdown file to update the guide. Keep a plain title on the first line, a short introductory paragraph, and level-two headings for the section links.

From this directory, with [Blood 0.0.29](https://github.com/anomalyco/blood/releases/tag/v0.0.29) and Python 3 on your path, run

```sh
blood pkg fetch
blood test --frozen
blood run --frozen
python3 check.py
```

The build replaces the generated `dist/` folder. Mount it at `/nGuides/` to preview with the project URLs. The checks enforce the two-page release and its eight sections. When intentionally adding content, update the route list in [main.blood](main.blood) and the expected pages in [check.py](check.py).

[Geist](assets/OFL.txt) is served locally under the SIL Open Font License.

## Writing a guide

Blood renders GitHub Flavored Markdown at build time. Use ordinary Markdown for headings, emphasis, links, images, blockquotes, nested lists, and code. Tables, task lists, automatic links, and strikethrough work too. Keep local images alongside the guide and register them in the build and asset check like the existing diagram.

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
