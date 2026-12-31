# [nGuides](https://nafisk.github.io/nGuides/)

The [first guide](guides/01-language-models/index.md) and its diagram are the only published lesson. Edit that Markdown file to update the guide. Keep a plain title on the first line, a short introductory paragraph, and level-two headings for the section links.

From this directory, with [Blood 0.0.29](https://github.com/anomalyco/blood/releases/tag/v0.0.29) and Python 3 on your path, run

```sh
blood pkg fetch --frozen
blood run --frozen
python3 check.py
```

The build replaces the generated `dist/` folder. Mount it at `/nGuides/` to preview with the project URLs. The checks enforce the two-page release and its eight sections. When intentionally adding content, update the route list in [main.blood](main.blood) and the expected pages in [check.py](check.py).

[Geist](assets/OFL.txt) is served locally under the SIL Open Font License.
