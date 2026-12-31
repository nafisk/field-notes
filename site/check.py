"""Validate the complete Pages artifact using only the Python standard library."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
import re

root = Path(__file__).parent / "dist"
base = "https://nafisk.github.io/nGuides/"
files = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()}
expected = {"index.html", "language-models/index.html",
            "assets/geist-sans-variable.woff2", "assets/OFL.txt"}
for name, suffix in [("reader", "js"), ("style", "css"), ("prediction", "svg")]:
    matches = [f for f in files if re.fullmatch(rf"assets/{name}\.[0-9a-f]{{12}}\.{suffix}", f)]
    assert len(matches) == 1, matches
    expected.update(matches)
assert files == expected, files ^ expected
assert not any(p.is_symlink() for p in root.rglob("*"))


class Page(HTMLParser):
    paired = {"details", "summary", "u", "sub", "sup", "kbd", "mark", "a"}

    def __init__(self, path):
        super().__init__()
        self.tags = []
        self.sections = []
        self.in_nav = False
        self.open_tags = []
        self.url = base + path
        self.text = (root / path / "index.html").read_text(encoding="utf-8")
        self.feed(self.text)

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

    def check(self):
        assert not self.open_tags, f"Unclosed tags in {self.url} {self.open_tags}"
        ids = [a["id"] for _, a in self.tags if "id" in a]
        assert len(ids) == len(set(ids))
        assert [a["href"] for t, a in self.tags if a.get("rel") == "canonical"] == [self.url]
        assert sum(t == "h1" for t, _ in self.tags) == 1
        assert "<footer>" in self.text and "© 2026 Nafis Khan" in self.text
        for _, attrs in self.tags:
            for key in ("href", "src"):
                if key not in attrs:
                    continue
                url = urlsplit(urljoin(self.url, attrs[key]))
                if url.hostname != "nafisk.github.io":
                    assert url.scheme in ("https", "mailto") and key == "href"
                    continue
                assert url.path.startswith("/nGuides/"), url
                path = url.path.removeprefix("/nGuides/")
                if url.path.endswith("/"):
                    path += "index.html"
                assert path in files, path
                if url.fragment:
                    assert url.fragment in ids, url


home, guide = Page(""), Page("language-models/")
home.check()
guide.check()
assert [a["href"] for t, a in home.tags if t == "a"] == ["/nGuides/", "/nGuides/language-models/"]
sections = [a["id"] for t, a in guide.tags if t == "h2"]
assert len(sections) == 8 and "attention" in sections
assert guide.sections == [f"#{heading}" for heading in sections] * 2
assert '<a href="#top">' in guide.text
assert all(f"<{tag}" in guide.text for tag in ("figure", "figcaption", "table", "pre", "code"))
assert "KV cache" in guide.text and "How language models generate text" in home.text
print("Verified two pages, eight sections, and all local assets.")
