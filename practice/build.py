"""Build private MCQ pages from course files and saved lesson folders."""
import json
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit

site = Path(__file__).resolve().parents[1]
out = site / 'target' / 'practice'
default_course = Path.home() / 'Documents' / 'Agentic System Design'
library = Path.home() / 'Documents' / 'Field Notes' / 'Practice'


def slug(text):
    value = re.sub('[^a-z0-9]+', '-', text.lower().replace('&', ' and ')).strip('-')
    if not value:
        raise ValueError(f'Cannot make a page name from {text!r}')
    return value


def saved_course(folder):
    """Adapt the original Hello Interview export and verify each excerpt."""
    items = json.loads((folder / 'Questions.json').read_text())
    passages = json.loads((folder / 'Passages.json').read_text())
    lessons = {}
    for path in (folder / 'Lessons').glob('*.txt'):
        url, _, body = path.read_text().partition('\n\n')
        if url.startswith('https://www.hellointerview.com/learn/'):
            lessons[url] = body
    if len(passages) != len(items) or set(passages) != {q['id'] for q in items}:
        raise ValueError('Expected a passage set for each unique question ID')
    topics = {}
    for q in items:
        key = q['id']
        title = q['concept'].strip()
        if not passages[key]:
            raise ValueError(f'Missing feedback for {key}')
        for passage in passages[key]:
            body = lessons.get(passage['url'].partition('#')[0])
            if not body or not passage['heading'].strip():
                raise ValueError(f'Unknown lesson or missing heading for {key}')
            start = body.find(passage['heading'] + '\n')
            if start < 0 or not passage['paragraphs']:
                raise ValueError(f'Missing source section for {key}')
            for text in passage['paragraphs']:
                if not text.strip() or body.find(text, start) < 0:
                    raise ValueError(f'Passage differs from saved lesson for {key}')
        topic = topics.setdefault(q['lesson'], dict(title=title, questions=[]))
        if topic['title'] != title:
            raise ValueError(f'Inconsistent title for {key}')
        q['passages'] = passages[key]
        topic['questions'].append(q)
    return dict(title=folder.name, publisher='Hello Interview', topics=[topics[i] for i in sorted(topics)])


def normalize_question(q, ids):
    key = q['id'].strip()
    if not key or key in ids or not q['stem'].strip() or not q['explanation'].strip():
        raise ValueError(f'Expected a unique ID, prompt and explanation for {key!r}')
    ids.add(key)
    options = [text.strip().casefold() for text in q['options']]
    if len(set(options)) != len(options) or '' in options:
        raise ValueError(f'Expected distinct nonempty options for {key}')
    passages = q.get('passages', [])
    for passage in passages:
        url = urlsplit(passage['url'])
        if (url.scheme != 'https' or not url.hostname or not passage['heading'].strip()
                or not passage['paragraphs'] or not all(t.strip() for t in passage['paragraphs'])):
            raise ValueError(f'Invalid source passage for {key}')
    return dict(id=key, stem=q['stem'], options=q['options'], answer=q['answer'],
                explanation=q['explanation'], passages=passages)


def load_courses(paths):
    courses = []
    titles, routes = set(), set()
    for path in paths:
        # Preserve existing filenames for lesson folders. New files get course-specific URLs.
        legacy = path.is_dir()
        data = saved_course(path) if legacy else json.loads(path.read_text())
        title = data['title'].strip()
        if not title or title.casefold() in titles:
            raise ValueError(f'Missing or duplicate course title in {path}')
        titles.add(title.casefold())
        prefix = '' if legacy else slug(title) + '-'
        topics = []
        for topic in data['topics']:
            name = topic['title'].strip()
            route = prefix + slug(name)
            if route in routes:
                raise ValueError(f'Expected distinct, nonempty concepts. Duplicate route {route} in {path}')
            routes.add(route)
            ids = set()
            questions = [normalize_question(q, ids) for q in topic['questions']]
            topics.append(dict(title=name, slug=route, questions=questions))
        courses.append(dict(title=title, publisher=data.get('publisher', 'Source'), topics=topics))
    return courses


if __name__ == '__main__':
    paths = [Path(arg).resolve() for arg in sys.argv[1:]]
    if not paths:
        if default_course.is_dir():
            paths.append(default_course)
        paths.extend(sorted(library.glob('*.json')))
    if not paths:
        raise SystemExit(f'Add a course file in {library} or pass a path to practice/build.py')
    courses = load_courses(paths)
    subprocess.run(['blood', 'run', '--frozen', 'preview.main'], cwd=site, check=True,
                   input=json.dumps(courses, ensure_ascii=False).encode())
    subprocess.run(['node', 'diagrams/build.mjs', '.', 'target/practice'], cwd=site, check=True)
    print(f'Open {out / "index.html"}')
