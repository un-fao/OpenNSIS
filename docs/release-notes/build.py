#!/usr/bin/env python3
"""Build the PDF and the single-file HTML of a release note.

    python3 docs/release-notes/build.py 26.12            # writes into 26.12/build/
    python3 docs/release-notes/build.py 26.12 --out DIR

The source of a release note is <version>/index.html with its pictures in
<version>/img/ and the shared stylesheet release-note.css. This script makes
two files to send or publish:

  OpenNSIS-<version>-release-note.pdf    A4, with page numbers in the footer
                                         and in the table of contents
  OpenNSIS-<version>-release-note.html   one file, stylesheet and pictures
                                         inside it

Needs Google Chrome or Chromium (to print the page) and pdftotext, from
poppler-utils (to find the page of each heading).
"""
import argparse
import base64
import html
import mimetypes
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent


def chrome():
    for name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser"):
        if shutil.which(name):
            return name
    sys.exit("Google Chrome or Chromium is needed to make the PDF.")


def print_pdf(browser, url, pdf):
    with tempfile.TemporaryDirectory() as profile:
        subprocess.run(
            [browser, "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
             f"--user-data-dir={profile}", f"--print-to-pdf={pdf}", url],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=180)


def flat(text):
    """Text as one line, so that a heading broken over two lines is still found."""
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", text)).strip()


def heading_pages(pdf, headings):
    """Page of each heading: the last page that holds its text (the first is the contents page)."""
    out = subprocess.run(["pdftotext", str(pdf), "-"], check=True, capture_output=True, text=True).stdout
    pages = [flat(p) for p in out.split("\f")]
    found = {}
    for hid, title in headings:
        hits = [n for n, text in enumerate(pages, start=1) if flat(title) in text]
        if not hits:
            sys.exit(f"Heading not found in the PDF: {title!r}")
        found[hid] = hits[-1]
    return found, len([p for p in pages if p])


def single_file(src, text):
    """The page with its stylesheet and pictures inside it."""
    def css(m):
        return "<style>\n" + (src.parent / m.group(1)).resolve().read_text(encoding="utf-8") + "</style>"

    def img(m):
        path = (src.parent / m.group(2)).resolve()
        mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        data = base64.b64encode(path.read_bytes()).decode("ascii")
        return f'{m.group(1)}data:{mime};base64,{data}"'

    text = re.sub(r'<link rel="stylesheet" href="([^"]+)">', css, text)
    return re.sub(r'(<img\s+src=")(?!data:|https?:)([^"]+)"', img, text)


def main():
    ap = argparse.ArgumentParser(description="Build the PDF and the single-file HTML of a release note.")
    ap.add_argument("version", help="folder of the release note, for example 26.12")
    ap.add_argument("--out", help="folder for the two files (default: <version>/build)")
    args = ap.parse_args()

    src = HERE / args.version / "index.html"
    if not src.is_file():
        sys.exit(f"No release note at {src}")
    if not shutil.which("pdftotext"):
        sys.exit("pdftotext (poppler-utils) is needed to number the table of contents.")
    out = Path(args.out).expanduser().resolve() if args.out else src.parent / "build"
    out.mkdir(parents=True, exist_ok=True)
    name = f"OpenNSIS-{args.version}-release-note"

    text = src.read_text(encoding="utf-8")
    body = text[text.index("<main>"):text.index("</main>")]
    headings = [(hid, html.unescape(re.sub(r"<[^>]+>", "", title)))
                for hid, title in re.findall(r'<h[12] id="([^"]+)">(.*?)</h[12]>', body, flags=re.S)]
    if not headings:
        sys.exit("No numbered headings (<h1 id=…>, <h2 id=…>) inside <main>.")

    browser = chrome()
    pdf = out / f"{name}.pdf"
    with tempfile.TemporaryDirectory() as tmp:
        draft = Path(tmp) / "draft.pdf"
        print_pdf(browser, src.as_uri(), draft)                    # 1. without page numbers
        pages, total = heading_pages(draft, headings)
        query = ",".join(f"{hid}:{page}" for hid, page in pages.items())
        print_pdf(browser, f"{src.as_uri()}?pages={query}", pdf)    # 2. with them
    again, total_again = heading_pages(pdf, headings)
    if again != pages or total_again != total:
        sys.exit("The page numbers moved between the two passes; the table of contents is not reliable.")

    page = out / f"{name}.html"
    page.write_text(single_file(src, text), encoding="utf-8")

    print(f"{pdf}  ({total} pages, {pdf.stat().st_size / 1e6:.1f} MB)")
    print(f"{page}  ({page.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
