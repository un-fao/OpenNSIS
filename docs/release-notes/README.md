# Release notes

One release note per release of OpenNSIS: what the release brings, for the
people who use and administer an installation. The note is written here as a
web page and sent to the FAO communication team as a PDF for layout and
clearance before it is published.

| File | What it is |
|---|---|
| `26.12/index.html` | the release note of version 26.12 (text and layout) |
| `26.12/img/` | its figures |
| `26.12/OpenNSIS-26.12-release-note.pdf`, `.html` | the same note as a PDF and as one HTML file, for download |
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

## Putting the files online for download

The project pages (`https://un-fao.github.io/OpenNSIS/`) serve this folder, so
a release note can be read at
`https://un-fao.github.io/OpenNSIS/release-notes/26.12/` as soon as it is
pushed. To offer the PDF and the single HTML file for download, copy the two
files from `26.12/build/` next to `index.html` and commit them:

```bash
cp docs/release-notes/26.12/build/OpenNSIS-26.12-release-note.* docs/release-notes/26.12/
```

They are then at
`https://un-fao.github.io/OpenNSIS/release-notes/26.12/OpenNSIS-26.12-release-note.pdf`
and `…/OpenNSIS-26.12-release-note.html`. Copy them again whenever the note
changes, so that the downloads match the page.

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
