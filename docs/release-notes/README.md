# Release notes

One release note per release of OpenNSIS: what the release brings, for the
people who use and administer an installation. The note is written here as a
web page and sent to the FAO communication team as a PDF for layout and
clearance before it is published.

| File | What it is |
|---|---|
| `26.12/index.html` | the release note of version 26.12 (text and layout) |
| `26.12/img/` | its figures |
| `release-note.css` | the stylesheet shared by all release notes, for screen and PDF |
| `build.py` | makes the PDF and a single-file HTML from a release note |

## Making the files to send

```bash
python3 docs/release-notes/build.py 26.12
```

writes `OpenNSIS-26.12-release-note.pdf` (A4, page numbers in the footer and
in the table of contents) and `OpenNSIS-26.12-release-note.html` (one file,
stylesheet and pictures inside it) into `26.12/build/`, which git ignores.
`--out DIR` writes them elsewhere. It needs Google Chrome or Chromium and
`pdftotext` (poppler-utils).

## Writing the note of the next release

1. Copy the folder of the last release under the new number, for example
   `26.12/` to `27.02/`, and empty its `img/`.
2. In `index.html` change the version and the month in the `<title>`, in the
   footer line of the `<style>` block and on the cover, then rewrite the
   abstract, the list of updates and the chapters from the entries of
   `NEWS.md` since the last release. Chapters are `<h1 id="c1">`, sections
   `<h2 id="c1-1">`; the table of contents is built from them.
3. Take the figures on a demonstration instance, with invented data only.
4. Run `build.py` and read the PDF.
