"""Validate the complete Pages artifact using only the Python standard library."""
from html.parser import HTMLParser
from hashlib import sha256
from pathlib import Path
from math import ceil
from xml.etree import ElementTree
from urllib.parse import unquote, urljoin, urlsplit
import re
import json

root = Path(__file__).parent / "dist"
base = "https://nafisk.github.io/field-notes/"
prefix = urlsplit(base).path
files = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()}
expected = {"index.html", "assets/OFL.txt", "sw.js"}
practice = root.parent / "practice"
courses = json.loads((practice / "public.json").read_text())
common = (root.parent / "assets/common.js").read_bytes() + b"\n"
if courses:
    script, = [f for f in files if re.fullmatch(r"assets/practice\.[0-9a-f]{12}\.js", f)]
    assert (root / script).read_bytes() == common + (practice / "practice.js").read_bytes()
    expected.add(script)
assert (root / "sw.js").read_bytes() == (root.parent / "assets/sw.js").read_bytes()
for name, suffix in [("reader", "js"), ("engineering", "js"), ("geist-latin", "woff2"), ("favicon", "png")]:
    matches = [f for f in files if re.fullmatch(rf"assets/{name}\.[0-9a-f]{{12}}\.{suffix}", f)]
    assert len(matches) == 1, matches
    if suffix == "js":
        assert (root / matches[0]).read_bytes() == common + (root.parent / "assets" / (name + ".js")).read_bytes()
    expected.update(matches)
favicon = next(path for path in expected if path.endswith(".png"))
assert (root / favicon).read_bytes() == (root.parent / "assets/favicon.png").read_bytes()
font = next(path for path in expected if path.endswith(".woff2"))
assert (root / font).stat().st_size < 30_000
css = "".join((root.parent / "assets" / name).read_text(encoding="utf-8") for name in ("theme.css", "style.css"))
css = css.replace("geist-latin.woff2", prefix + font)
assert not any(p.is_symlink() for p in root.rglob("*"))


class Page(HTMLParser):
    paired = {"details", "summary", "u", "sub", "sup", "kbd", "mark", "a", "figure", "figcaption", "dl", "dt", "dd"}

    def __init__(self, path):
        super().__init__()
        self.tags = []
        self.sections = []
        self.in_nav = False
        self.open_tags = []
        self.url = base + path
        self.quiz = path.endswith(".html")
        file = root / path if self.quiz else root / path / "index.html"
        self.text = file.read_text(encoding="utf-8")
        self.feed(self.text)
        self.ids = [a["id"] for _, a in self.tags if "id" in a]
        self.diagrams = [a for tag, a in self.tags if tag == "img"]
        self.mobile = [a for tag, a in self.tags if tag == "source"]

    def handle_starttag(self, tag, attrs):
        self.tags.append((tag, dict(attrs)))
        if tag in self.paired:
            assert tag != "a" or tag not in self.open_tags, "Nested link"
            self.open_tags.append(tag)
        if tag == "nav":
            self.in_nav = True
        if self.in_nav and tag == "a":
            self.sections.append(dict(attrs)["href"])

    def handle_endtag(self, tag):
        if tag in self.paired:
            assert self.open_tags and self.open_tags.pop() == tag, f"Unmatched </{tag}>"
        if tag == "nav":
            self.in_nav = False

    def check(self, pages):
        assert not self.open_tags, f"Unclosed tags in {self.url} {self.open_tags}"
        assert len(self.ids) == len(set(self.ids)), f"Duplicate ID on {self.url}"
        assert all("open" not in a for tag, a in self.tags if tag == "details"), self.url
        assert [a["href"] for t, a in self.tags if a.get("rel") == "canonical"] == [self.url]
        assert [a["href"] for t, a in self.tags if t == "link" and a.get("rel") == "icon"] == [prefix + favicon]
        extra = (practice / "practice.css").read_text() if self.quiz else ""
        if self.url == base + "engineering/":
            extra = (root.parent / "assets/engineering.css").read_text()
        assert f"<style>{css}{extra}</style>" in self.text and prefix + font in css
        assert not any(a.get("rel") == "stylesheet" or a.get("as") == "font" for _, a in self.tags)
        assert sum(t == "h1" for t, _ in self.tags) == 1
        assert self.text.count("<footer>") == 1 and "© 2026 Nafis Khan" in self.text
        assert '<a href="#top">Back to top ↑</a>' in self.text
        for _, attrs in self.tags:
            for key in ("href", "src"):
                if key not in attrs:
                    continue
                url = urlsplit(urljoin(self.url, attrs[key]))
                if url.hostname != urlsplit(base).hostname:
                    assert url.scheme in ("https", "mailto") and key == "href"
                    continue
                assert url.path.startswith(prefix), url
                path = url.path.removeprefix(prefix)
                if url.path.endswith("/"):
                    path += "index.html"
                assert path in files, path
                if url.fragment:
                    assert path in pages and unquote(url.fragment) in pages[path].ids, url


def checked_svg(path, svg):
    assert path == f"assets/diagram.{sha256(svg).hexdigest()[:12]}.svg"
    assert not re.search(rb"@import|url\(\s*['\"]?(?:https?:|//)", svg, re.I), path
    assert not re.search(rb"<!(?:DOCTYPE|ENTITY)|<\?xml-stylesheet", svg, re.I), path
    tree = ElementTree.fromstring(svg)
    assert tree.tag == "{http://www.w3.org/2000/svg}svg"
    for node in tree.iter():
        tag = node.tag.split("}")[-1].lower()
        assert tag not in {"script", "foreignobject", "iframe", "animate", "set", "animatetransform", "animatemotion"}, tag
        for key, value in node.attrib.items():
            name = key.split("}")[-1].lower()
            assert not name.startswith("on"), name
            if name in ("href", "src"):
                assert value.startswith(("#", "data:image/png;", "data:image/jpeg;", "data:image/webp;")), name
    return tree


def check_guide(guide):
    revision = sha256(guide.text[guide.text.index("<main"):].encode()).hexdigest()[:16]
    assert f'<html data-revision="{revision}"' in guide.text
    sections = [a["id"] for t, a in guide.tags if t == "h2"]
    assert guide.sections == [f"#{heading}" for heading in sections] * 2, guide.url
    assert not any(t == "code" and a.get("class") in {"language-mermaid", "language-excalidraw", "language-math"}
                   for t, a in guide.tags), guide.url
    diagrams, mobile = guide.diagrams, guide.mobile
    for image in diagrams + mobile:
        if "srcset" in image:
            assert image["media"] == "(max-width: 599px)"
            url = image["srcset"]
        else:
            assert image["alt"].strip() and image["decoding"] == "async"
            if image is diagrams[0]:
                assert image["loading"] == "eager" and image["fetchpriority"] == "high"
            else:
                assert image["loading"] == "lazy" and "fetchpriority" not in image
            url = image["src"]
        assert url.startswith(prefix + "assets/")
        path = url.removeprefix(prefix)
        assert re.fullmatch(r"assets/diagram\.[0-9a-f]{12}\.svg", path), path
        tree = checked_svg(path, (root / path).read_bytes())
        assert int(image["width"]) > 0 and int(image["height"]) > 0
        width, height = map(float, tree.get("viewBox").split()[2:])
        assert (ceil(width), ceil(height)) == (int(image["width"]), int(image["height"]))
        expected.add(path)


def check_language_models(home, guide):
    # Regression checks for the original article, independent of route discovery.
    sections = [a["id"] for t, a in guide.tags if t == "h2"]
    diagrams, mobile = guide.diagrams, guide.mobile
    assert len(sections) == 8 and sections[-1] == "appendix"
    assert guide.text.count('href="#appendix"') == 3
    assert 'id="prerequisites-symbols-and-definitions"' in guide.text
    assert 'id="helpful-background-before-reading"' in guide.text
    assert guide.text.count('<details class="reference">') == 3
    assert re.findall(r'<summary data-letter="[A-C]"><h3 id="([^"]+)">.*?</h3><small>(\d+)</small>', guide.text) == [
        ("prerequisites", "4"), ("symbols-and-notation", "11"), ("glossary-of-terms", "35")]
    assert sum(tag == 'dt' for tag, _ in guide.tags) == guide.text.count('<dd>') == 42
    definitions = {a["id"] for t, a in guide.tags if t == "dt" and "id" in a}
    assert len(definitions) == 35
    assert definitions == {a["href"][1:] for t, a in guide.tags if t == "a" and a.get("class") == "glossary-link"}
    assert guide.text.count('<dl>') == 3 and '\n: ' not in guide.text
    assert '<h3 id="glossary-of-terms">Glossary of terms</h3>' in guide.text
    numbers = "1A 2A 3A 3B 4A 5A 5B 6A 7A 7B".split()
    assert [img["alt"].split(".")[0] for img in diagrams if img["alt"].startswith("Figure ")] == [
        f"Figure {number}" for number in numbers]
    assert len(mobile) == guide.text.count("<picture>") == len(numbers)
    assert len(diagrams) == len(numbers)
    assert re.findall(r'</picture><figcaption>(?:<em>)?Figure (\d+[A-Z])\.', guide.text) == numbers
    assert '<p><em>Figure ' not in guide.text
    assert guide.text.count("<table>") == 6
    assert 'class="language-text"' not in guide.text
    assert '<mfrac>' in guide.text and '<msqrt>' in guide.text and 'language-math' not in guide.text
    assert guide.text.count('display="block"') >= 2
    assert all(f"<{tag}" in guide.text for tag in ("figure", "figcaption", "table", "math", "code"))
    assert "KV cache" in guide.text and "How an LLM Generates a Reply" in home.text


home = Page("")
assert 'katex' not in home.text.replace(f'<style>{css}</style>', '')
pages = {"index.html": home}
routes = [a["href"] for tag, a in home.tags if tag == "a" and a.get("class") == "row"]
assert routes.pop() == prefix + "engineering/"
engineering = pages["engineering/index.html"] = Page("engineering/")
expected.add("engineering/index.html")
posts, = [json.loads(attrs["data-posts"]) for tag, attrs in engineering.tags if "data-posts" in attrs]
assert len(posts) == len({post["url"] for post in posts})
publishers, = [json.loads(attrs["data-publishers"]) for tag, attrs in engineering.tags if "data-publishers" in attrs]
assert publishers == json.loads((root.parent / "assets/publishers.json").read_text())
for name, source in publishers.items():
    assert re.fullmatch(r"#[0-9a-fA-F]{6}", source["color"])
    assert source["articles"].startswith("https://") and source["articles"].endswith("/")
    assert source.get("feed", source.get("listing", "")).startswith("https://")
assert all(p["url"].startswith(publishers[p["source"]]["articles"]) for p in posts)
assert {name for name, source in publishers.items() if source.get("default")} == {"Anthropic", "Baseten", "OpenAI"}
snapshot = "engineering/posts.json"
if snapshot in files:
    from datetime import date, datetime
    expected.add(snapshot)
    archive = json.loads((root / snapshot).read_text())
    datetime.fromisoformat(archive["updated"].replace("Z", "+00:00"))
    assert set(archive["stale"]) <= publishers.keys()
    assert archive["posts"] and archive["posts"] == sorted(archive["posts"], key=lambda p: p["date"], reverse=True)
    for item in archive["posts"]:
        url = urlsplit(item["url"])
        assert item["source"] in publishers and item["title"].strip()
        assert url.scheme == "https" and url.hostname and not url.username and not url.password
        publisher = publishers[item["source"]]
        assert item["url"].startswith(publisher["articles"]) or url.hostname in publisher.get("also", [])
        date.fromisoformat(item["date"])
course_rows = [prefix + c["topics"][0]["slug"] + ".html" for c in courses]
assert [r for r in routes if r.endswith(".html")] == course_rows
routes = [r for r in routes if not r.endswith(".html")]
for course in courses:
    for topic in course["topics"]:
        path = topic["slug"] + ".html"
        assert re.fullmatch(r"[a-z0-9-]+\.html", path) and path not in pages
        page = pages[path] = Page(path)
        expected.add(path)
        assert [a["src"] for t, a in page.tags if t == "script"] == [prefix + script]
        questions = topic["questions"]
        keys = [(q["id"], q["answer"]) for q in questions]
        assert len({key for key, _ in keys}) == len(questions)
        assert [(a["data-id"], a["data-answer"]) for t, a in page.tags if t == "section"] == keys
        assert all(q["stem"].strip() and q["explanation"].strip() and
                   len({o.strip().casefold() for o in q["options"] if o.strip()}) == 4 for q in questions)
        assert "<blockquote" not in page.text, "Keep saved passages local"
        refs = [ref for q in questions for ref in q["passages"]]
        assert all(not ref["paragraphs"] and ref["url"].startswith("https://") for ref in refs)
        assert [a["href"] for t, a in page.tags if t == "a" and a.get("target") == "_blank"] == [
            ref["url"] for ref in refs]
sources = [p for p in (root.parent / "guides").iterdir() if p.is_dir() and not p.name.startswith(".")]
assert len(routes) == len(sources) == len(set(routes)), "Missing or duplicate guide on homepage"
for route in routes:
    assert re.fullmatch(re.escape(prefix) + r"[a-z0-9-]+/", route), route
    path = route.removeprefix(prefix)
    pages[path + "index.html"] = Page(path)
    expected.add(path + "index.html")

for path, page in pages.items():
    page.check(pages)
    if page not in (home, engineering) and not page.quiz:
        check_guide(page)
    if path == "language-models/index.html":
        check_language_models(home, page)
assert files == expected, files ^ expected
print(f"Verified homepage, {len(routes)} guide(s), {sum(p.quiz for p in pages.values())} quizzes, {sum(len(p.diagrams) for p in pages.values())} diagrams and all local assets.")


def retain_diagrams(fetch, today):
    """Keep old lazy images available for readers with cached HTML."""
    index = "assets/diagrams.json"
    current = {path: None for path in expected if path.endswith(".svg")}
    previous = json.loads(fetch(index))
    for path, retired in previous.items():
        assert re.fullmatch(r"assets/diagram\.[0-9a-f]{12}\.svg", path)
        if path in current:
            continue
        if retired is None:
            retired = today
        if not 0 <= today - retired < 30:
            continue
        svg = fetch(path)
        checked_svg(path, svg)
        (root / path).write_bytes(svg)
        current[path] = retired
    (root / index).write_text(json.dumps(current, sort_keys=True) + "\n")
    print(f"Published inventory of {len(current)} current and retained diagrams.")


if __name__ == "__main__":
    import sys
    if sys.argv[1:] == ["--retain-diagrams"]:
        from time import time
        from urllib.error import HTTPError
        from urllib.request import urlopen

        def fetch(path):
            try:
                with urlopen(base + path + "?build=" + str(int(time())), timeout=20) as response:
                    return response.read()
            except HTTPError as error:
                if error.code == 404 and path == "assets/diagrams.json":
                    return b"{}"  # First deployment with an inventory.
                raise

        retain_diagrams(fetch, int(time() // 86400))
