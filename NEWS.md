# OpenNSIS — news

A chronological record of user-visible features and notable changes, newest
first. Entries describe what changed for people using or administering an
instance; implementation detail stays in the git history. Dates are the day
the change landed on `main`.

## December 2026

### 2026-12-21 — nginx kept up to date by the update
An installation runs nginx twice: at the front, where every request arrives,
and inside the container that serves the web application. Neither was renewed
by `./update.sh`. The one at the front stayed on the version the server was
installed with, and the other was tied to a branch of nginx that stopped
receiving corrections in 2025.

Both now follow the **stable branch** of nginx, and `./update.sh` fetches its
current image at every update, so the corrections nginx publishes reach a
server with its next update. A server that uses the automatic HTTPS front
gets the current Caddy in the same way. Before the running nginx is replaced,
the new one is checked against the configuration of the installation; if the
check fails, the running one stays.

### 2026-12-21 — New installations build again, image library updated
Two corrections with nothing new to see in the application:
- a **new installation** stopped at the build of the web application
  ("Undefined dialect json specified"), because a library the build tool
  depends on changed on 14 December. The build now uses the last version
  that works. Servers already running were not affected;
- the library that re-encodes uploaded photographs and website images
  (Pillow) moves to version 13, which corrects two faults in the reading and
  writing of TIFF files. An unused library was removed from the web
  application.

### 2026-12-21 — Version numbers and releases
OpenNSIS now has version numbers. A release is named after the year and
month it was made, **26.12** for December 2026, and a fix to a release adds a
third number, **26.12.1**. The administration panel shows the installed
version under *Administration → Software update*, and **Check for updates**
now answers with the number of the newer release.

For the administrator of a national server, `./update.sh` changes in three
ways:
- it moves the server to the **latest release** and no longer to whatever is
  on the development branch that day. The server only ever moves forward,
  from one release to a newer one;
- before applying changes to the database it **saves a copy of it** in the
  `backups/` folder of the installation (the three most recent are kept).
  This is a safety net for the update and does not replace the routine
  backup kept away from the server;
- a new installation starts from the latest release.

A server keeps following the development branch only if its `.env` says
`RELEASE_CHANNEL=main`, which is meant for demonstration and test servers.
An update always runs the script as it was before the update, so the new
behaviour starts with the second `./update.sh` after this change. See
*Versions and releases* in the README.

### 2026-12-17 — Profile report on the public map
The data panel of the map, docked on the right, now has a **Report** button
beside the profile code. It opens the soil profile report of the *Database*
tab for the profile shown: identification with a small location map, site
and surface description, the profile sketch with depth plots, the horizon
descriptions with their colours, the analytical table and the photographs.
It can be printed or saved as PDF from there.

A visitor does not need an account. The report is drawn from what the layer
shares and follows the same rules as the rest of the profile data:
- a project that is not published, a profile beyond the project's profile
  limit, or a layer that shares **locations only** has no report, and the
  button is not shown;
- where the coordinates are **blurred**, the report shows the blurred
  position, and location, map sheet and positional accuracy are left out;
- only published projects are named, and sample identifiers are not part
  of it.

No database change.

### 2026-12-17 — More about a profile on the public map
The data panel of the map shows one profile at a time when docked on the
right. Its header had the project, the sampling date, the coordinates and the
altitude. It now also shows what the *Database* tab holds under *General* and
*Photographs*: type, positional accuracy, location, map sheet, authors with
their organisation, remarks, soil classification and the photographs. Only
fields that hold a value are shown, so a profile with nothing more recorded
looks as before.

A photograph opens at full size with a click. When a profile has several, a
click on the right or left half of the picture, the arrows at the edges of
the screen or the arrow keys of the keyboard step to the next or the
previous one. Escape, the close button or a click beside the picture closes
the view.

The same publishing rules apply as for the rest of the profile data:
- a project that is not published, or a profile beyond the project's profile
  limit, gives nothing;
- a layer that shares **locations only** gives nothing more than the points;
- where the coordinates are **blurred**, location, map sheet and positional
  accuracy are left out, since they would give the position back.

No database change.

### 2026-12-16 — Field texture class
The texture class a surveyor estimates by feel can now be recorded for each
horizon. In the *Database* tab it is the field **Texture Field Class**, in
the group *Texture and bulk density* of the horizon's description, with the
eighteen classes of Table 25 of the Guidelines for Soil Description (2006),
from sand (S) to heavy clay (HC).

This is the class as judged in the field. Percentages of sand, silt and clay
remain analytical values, whether measured in the laboratory or estimated by
hand. Applied by migration 050.

### 2026-12-16 — Soil colour of a horizon
A horizon can now carry the colour of its soil matrix in Munsell notation,
as the Guidelines for Soil Description (2006) ask: one colour in the moist
condition and one in the dry condition. In the *Database* tab, edit the
*Horizons* section and select a horizon: the fields **Colour (moist)** and
**Colour (dry)** are at the top of its description. Type the notation as on
the chart, for example *10YR 5/3*; a neutral colour is written *N 4/*. A
notation that is not a Munsell colour is refused with a message.

The profile sketch now draws each horizon in its own colour: the moist
colour, or the dry one when only that is recorded. Horizons without a colour
keep the plain shade they had. A small square beside the notation shows the
same colour, in the form and in the profile report. A screen can only
approximate the chart, so the notation remains the record.

Hue, value and chroma are stored separately, so they can be used later for
queries and classification. Applied by migration 049.

### 2026-12-16 — Authors of a soil profile
A profile can now name the people who described and sampled it. In the
*Database* tab, the *General* section has an **Authors** field: tick the
names, and they appear on the form and in the profile report with their
organisation.

Only people listed as authors of the profile's project can be ticked. Add a
new person to the project first, in the *Projects* tab, with their
organisation. This way the people who made the survey are always part of
the project's credits. For the same reason, a person cannot be taken off a
project while they are still the author of one of its profiles; the message
says how many profiles are involved. Applied by migration 048.

### 2026-12-16 — Remarks, location and soil classification for profiles
The *Database* tab had no place for what a surveyor writes in words, nor for
the name of the soil. Both are now part of a profile:

- **Location, map sheet and remarks** in the *General* section: where the
  profile is, in words; the topographic map sheet; and free remarks about the
  site.
- **Soil classification**, also in *General*: one line per classification
  system, with the system, its version and the name of the soil. A profile
  can have several, for example *FAO 1990*, *WRB 2006* and a local name. All
  three are required; for a local name write *local* as system and version.
- **Remarks for each horizon**, below the horizon's description, and
  **remarks for each sample**, as a column of the horizons table that shows
  when there is something to show.

All of these are plain text, typed as on the field sheet. They appear in the
profile report as well. Applied by migration 047.

### 2026-12-16 — Site properties of the 1990 Guidelines for Soil Description
Many soil surveys were described with the third edition of the FAO
Guidelines for Soil Description (1990), or with a national manual that
follows it. That edition asks for several site properties which the 2006
edition dropped, so they had no place in the *Database* tab. Fourteen lists
are now available in the site description:

- **Landform and topography**: topography (8 classes, from *Flat* to
  *Mountainous*), land element (18, such as *Floodplain*, *Levee*, *Dune*)
  and micro-topography (15, gilgai, hummocks, termite mounds and others).
- **Land use and vegetation**: grass cover (5 classes).
- **Parent material**: effective soil depth (5 classes).
- **Drainage, flooding and groundwater** (a new group in the form): drainage
  class, internal drainage (saturation), external drainage, flood frequency,
  duration and depth, groundwater depth, phreatic water depth and
  groundwater quality.

They are stored under the procedure *FAO GfSD 1990*, apart from the lists of
the 2006 edition. Codes, names and order are the ones printed in the book,
with two exceptions: low gilgai has the code GL (the book prints GI for both
low and unspecified gilgai), and the drainage classes include the two
intermediate classes the text names, WM and IP (migration 046).

### 2026-12-15 — Structure type, root size and soil-water status in the field description
Three properties of the FAO Guidelines for Soil Description (2006) were
missing from the description of a horizon, because the GloSIS code lists the
database is built from do not include them. They can now be recorded in the
*Database* tab, per horizon:

- **Structure type** (Table 49, 23 codes, from *RS Rock structure* to
  *LU Lumpy*), next to structure grade and size.
- **Roots size** (Table 79: very fine, fine, medium, coarse, and the three
  combined codes), next to roots abundance.
- **Soil-water status** (Table 57: very dry, dry, slightly moist, moist,
  wet, very wet).

The lists follow the Guidelines strictly: codes, names and order are the
ones printed in the tables. Table 57 prints no codes, so the name is used
(migration 045).

### 2026-12-15 — Vegetation and crop lists follow the Guidelines strictly
A *None* value was added to the vegetation and crop lists of the field
description earlier the same day (migration 043) and withdrawn again
(migration 044): the lists follow the FAO Guidelines for Soil Description
(2006) strictly, and Tables 9 (crops) and 11 (vegetation) have no such code.
A site without vegetation or without crops is left without a value, as
before. Nothing changes for an instance that had not updated in between.

### 2026-12-10 — Scanned paper maps are shown in their own colours
Many countries hold their legacy soil maps as scans of the printed sheets:
georeferenced pictures with three colour bands (red, green, blue). Until
now every raster was treated as one band of values, so a scan was painted
with the colour ramp of its soil property over the red band alone, and came
out as a one-colour picture.

A GeoTIFF with **3 or 4 bands of 8 bits** is now recognised as an image:

- It is drawn in **true colour**, and smoothed when zoomed out so that
  print, linework and the dot screens of printed maps stay readable.
- It has **no legend** on the map and a click returns no value: the legend
  is the one printed on the sheet. In the *Rasters* tab its legend cell
  reads *RGB*, and it is not offered as an input of the raster calculator.
- On upload it is no longer given a NoData value (black would have become
  transparent), and the rules about NoData and the value range of the
  property do not apply to it. A NoData value or an alpha band that the
  file itself declares is respected.

Upload a scan as any other raster, under the property it depicts (for
instance a soil classification). Scans uploaded before this change are
fixed by the update itself, without uploading them again. Needs migration
`042`.

### 2026-12-08 — Observations with their names, as a database view
For those who work in the database directly: the new view
`soil_data.vw_observation_num` lists the numeric observations (one row per
soil property and analytical method, with unit and bounds) with the **name
of the property and the name of the method** next to their codes. The
table `soil_data.observation_num` itself only carries the codes. The view
is read only. Needs migration `041`.

### 2026-12-03 — Two projects with the same code no longer mix
An instance whose country code was changed after its first projects were
created can hold two projects with the same code, one under each country.
The administration panel treated them as one:

- Profiles ingested into one of them were filed under the other, and
  **Delete** in the *Soil profiles* tab then reported success without
  removing anything. Each project now keeps its own profiles, and Delete,
  the publication settings, the symbology, the order, and the edit and
  delete actions of the *Projects* tab act on the row that was clicked.
- Ingesting a CSV file no longer fails when another project was fed from a
  file of the same name.

### 2026-12-02 — Database tab: List and Form, editing section by section
The **Database** tab is simpler, and harder to change by accident:

- Two views instead of three. The *Horizons* table is gone: the horizons
  of a profile, with all their analytical results, are in the **Form**
  view, next to the sketch. The *Profiles* table is now called **List**
  and only shows the data.
- Editing happens in the Form, **one section at a time**: General,
  Photographs, Site description, Soil surface and Horizons each have their
  own **Edit** button. The section being edited is framed, its Edit button
  gives way to **Cancel** and **Save**, and the other sections cannot be
  opened until it is saved or cancelled. Nothing is written before Save,
  photographs included: new pictures, captions and removals wait with the
  rest. Adding or deleting a whole horizon is the exception: it is done at
  once, after a confirmation for a deletion.
- Projects are chosen with **pills** (one per project, with its number of
  profiles, and *All projects*) instead of a drop-down list, and the
  search by profile code has its own labelled row. Two projects with the
  same code under different countries are now told apart.

### 2026-12-02 — Arabic
The interface is now available in **Arabic**, as a seventh language next to
English, Spanish, French, Portuguese, Russian and Chinese: the public
website, the map viewer and the Admin Panel. With Arabic the pages are
mirrored, right to left; codes, addresses, numbers and the map itself keep
their own direction. Arabic can be the default of an instance
(Administration → Settings → Language) and is in every visitor's language
menu. The content an instance writes itself (website pages, news, layer
titles, data) is shown as entered and is not translated.

## November 2026

### 2026-11-28 — Statistics page counts published data only
The public **Statistics** page counted everything in the database, so a
project that was not published still appeared there by name, with its
number of profiles, and its values entered the summaries. The page now
follows the same rules as the map: profiles count when their project is
published (and up to the project's profile limit, when one is set),
measurements and depths count unless the project shares locations only,
and rasters count when they are published. A project with nothing
published is not listed and not counted.

### 2026-11-27 — Database tab: browse, edit and report soil profiles
A new **Database** tab in the Admin Panel shows the soil profile data as it
sits in the database, for every signed-in user:

- **Profiles** and **Horizons** tables over a project or all projects, with
  a search on the profile code. Besides the analytical results, the tables
  show the field description (site, soil surface and horizon properties
  from the FAO Guidelines for Soil Description code lists), which no screen
  showed before.
- A **Form** view, one profile at a time with first / previous / next /
  last: identification and location with a small map, photographs, site
  and surface description, and a to-scale sketch of the horizons beside a
  horizons table with every analytical result as a column. Pointing at a
  row highlights the horizon in the sketch, and the other way round; the
  description of the selected horizon is listed below.
- A **Columns** button on each of the three tables to show or hide
  columns; the choice is remembered in the browser.
- **View / Edit** buttons; Edit is for administrators and for accounts
  marked *Data editor* (a new Yes/No column under Administration → Users).
  Nothing is written while editing: changed cells and fields are marked
  and wait for **Save**, which writes them together, all or none;
  **Cancel** drops them, and leaving with unsaved changes asks first. New
  profiles and horizons can be keyed in by hand, values and description
  properties added or removed; deleting a whole profile stays with
  administrators. Edits are written to the audit log.
- **Photographs** per profile, with captions. They are re-encoded on upload
  (orientation applied, location metadata removed), kept in the database so
  that backups include them, and shown only to signed-in users. The
  picture viewer moves to the next and previous picture with the arrow
  keys.
- A **profile report**: identification, location map, site description,
  horizon sketch with depth plots, the horizon descriptions, the analytical
  table with its methods and the photographs, laid out for A4. *Print /
  Save as PDF* produces the PDF through the browser's print dialogue.

Deleting a project, a dataset or a project's profile data now also removes
the field descriptions of those profiles; before, a described profile could
not be deleted. Needs migration `040`.

### 2026-11-26 — Hosting and sharing in one short presentation
`docs/presentations/en-2026-11-26-data-sharing-and-hosting.html` draws on
the hosting and data-sharing presentations for a nine-slide talk with
two aims: to show what installing takes (the three hosting options, the
machine and network needed, the one-command installation) and to take
the fear out of publishing data (the usual worries and their answers,
the controls in OpenNSIS, what a licence guarantees, and the six
Creative Commons licences). The two full presentations remain available.

### 2026-11-24 — Database presentation brought up to date
The database presentation (English, Portuguese and French editions) now
shows the tables as they stand after migration 039: the specimen's field
and laboratory identifiers, measurement quality on numeric observations
(uncertainty, coverage factor, limits of detection and quantification),
censored results, the sharing and display columns of map sets and
layers, and the `records` table that holds the catalogue. All 49 tables
of the `soil_data` schema are now drawn, including the seven link and
definition tables that the first version left out. The entity
relationship diagram itself still dates from June 2026, which the slide
showing it now says.

### 2026-11-24 — Presentation on the architecture
`docs/presentations/en-2026-11-24-opennsis-architecture.html` explains how
OpenNSIS is put together in eight slides: the whole system in one
picture, the seven containers and what each does, which address is
answered by which of them, where the data are kept, the separation that
keeps it secure, and how installing and updating work. A French edition,
`fr-2026-11-24-architecture-opennsis.html`, sits next to it, and both
agendas for Tunisia now list the session before the database one.

### 2026-11-23 — Workshop presentations in French
The six presentations for the two days in Tunisia and their agenda now
have French editions in `docs/presentations/`: the standards deck
(`fr-2026-09-10-normes-ouvertes-pour-les-donnees-de-sol.html`), GloSIS,
the database, data sharing and licences, hosting, the exercise guide
(all `fr-2026-11-23-…`) and `fr-2026-11-30-agenda.html`. The exercises
name the interface labels as they read in French, and the screenshots
were taken with the interface in French.

### 2026-11-23 — Four workshop presentations in English
The hosting, GloSIS, data-sharing and exercise-guide presentations now
have English editions in `docs/presentations/`:
`en-2026-11-23-hosting-the-server.html`, `en-2026-11-23-glosis.html`,
`en-2026-11-23-data-sharing-and-licences.html` and
`en-2026-11-23-exercise-guide.html`. Their examples, figures and
screenshots come from the Tunisia demonstration instance, and the
exercises name the interface labels as they read in English. A one-slide
agenda for the two days in Tunisia (30 November and 3 December 2026),
`en-2026-11-30-agenda.html`, links each session to its presentation.

### 2026-11-23 — Presentation on the database
`docs/presentations/en-2026-11-23-opennsis-database.html` explains the
`soil_data` schema in fourteen slides: ISO 28258 in short, the entity
relationship diagram as a whole, then one slide for each of its seven
coloured parts (soil data, descriptive data, wet chemistry, spectral
data, soil map, metadata, translation), each with a simplified drawing
of its tables and a marker showing where the part sits in the full
diagram. It closes with one value followed through the tables and what
the model gives back. A Portuguese edition sits next to it:
`pt-2026-11-23-base-de-dados-opennsis.html`.

### 2026-11-22 — Header: logo only, controls always on the right
The shared header no longer shows the instance title next to the logo.
With a long title and the Admin Panel entry that appears while signed
in, the row ran out of room and the sign-in, theme and language icons
dropped to a second row on the left. The header is now a single row:
logo, navigation, controls. When the window is too narrow the
navigation wraps inside its own space and the controls stay at the
right end. The title remains in the page for screen readers only; an
instance whose logo is removed shows neither logo nor title. The logo
is now a link to the home page.

### 2026-11-22 — Website image uploads after an update
On servers where the install folder belongs to root, uploading a hero
image, a person's photo or a news picture failed with "API Error: 500":
the folder that holds website images (`sis-site/volume`) arrived with a
`git pull` and was not writable by the application, which runs as user
1000. `deploy.sh` now hands that folder to the application together with
the raster and catalogue folders, and `update.sh` checks, once the
containers are recreated, that the application can write to it and
corrects the ownership when it cannot. An affected server is repaired at
once with `sudo chown -R 1000:1000 sis-site/volume`, run from the install
folder; no restart is needed. An update runs the copy of `update.sh` that
was on disk before the pull, so the automatic correction takes effect
from the second update onwards.

### 2026-11-22 — GloSIS update presentation
`docs/presentations/en-2026-11-24-glosis-update-opennsis-and-discovery-hub.html` is a
short English presentation for a twenty-minute slot at the 12th Meeting
of the International Network of Soil Information Institutions (INSII,
24–26 November 2026): what GloSIS now offers, OpenNSIS in one picture,
where it runs, what is new since September, and how the Discovery Hub
connects the nodes, followed by a five-step live demonstration that
follows one dataset from a national node to the Hub. The demonstration
slide carries a screenshot of each step as a backup: the right arrow
skips them, the down arrow opens them.

### 2026-11-13 — Exercise guide for the hands-on day, in Portuguese
`docs/presentations/pt-2026-11-19-guia-de-exercicios.html` guides a practical day
through twelve exercises: creating a project, filling in the soil-profile
upload template, mapping and validating a CSV, sharing controls,
publishing a GeoTIFF, opening it in QGIS, writing a news post, taking a
backup and updating the system, then repeating the workflow with national
data. Each exercise states its steps, how to tell it is finished, and a
question or challenge; a table of common upload errors and their causes
closes the guide.

### 2026-11-13 — Three more workshop presentations in Portuguese
Three further Portuguese presentations sit in `docs/presentations/`,
prepared for the Mozambique workshop: `pt-2026-11-16-glosis.html` (what GloSIS is,
the shared vocabulary, and how a national system joins the federation),
`pt-2026-11-16-partilha-de-dados-e-licencas.html` (data-sharing principles, the
Creative Commons licences, and the sharing and licence controls in
OpenNSIS) and `pt-2026-11-16-alojamento-do-servidor.html` (hosting options, server
requirements, installation, routine operation and the people needed).
Their examples and figures come from the Mozambique demonstration
instance.

### 2026-11-13 — Workshop presentation in Portuguese
The standards presentation, *Open Standards for Soil Data*, gained a
Portuguese edition next to the English and Spanish ones:
`docs/presentations/pt-2026-11-16-normas-abertas-para-dados-de-solo.html`. Its live
examples (the metadata record, the WMS request and the QGIS connection)
use the Mozambique demonstration instance, and it presents the system as
it stands this month, including the public website, laboratory (LIMS)
imports, sampling designs, the catalogue page and cached raster tiles.

### 2026-11-13 — Account lockout now takes effect
The lock after five failed sign-ins, documented since May, never engaged:
the failed-attempt count was discarded together with the "incorrect
username or password" answer, so it never rose above one. It is now
recorded, and an account is locked for 15 minutes after five consecutive
failures, as described; attempts arriving in parallel cannot get more
than five passwords tested. Signing in with a user name that does not
exist used to answer with a server error, which told real user names
from invented ones; it now gets the same generic answer as a wrong
password and is written to the audit log. Administrators should know
that a locked account unlocks only by waiting: there is no manual
unlock.

The raster tile cache introduced the day before no longer forwards
cookies to MapServer. MapServer reads cookies as request parameters, so
a crafted request could have made nginx store a different image under a
genuine tile's address for every visitor. The stored tiles on all
instances were compared with fresh renders and none had been altered.
The admin panel's "Check WMS" button now asks MapServer directly instead
of being answered from that cache.

### 2026-11-12 — Faster map, second pass
Raster layers are now drawn from fixed 512-pixel tiles instead of one
image per view, and nginx keeps a server-side copy of every tile and
legend it has served. Panning loads only the tiles that come into view,
and returning to an area or zoom level already seen loads nothing; a
tile is rendered by MapServer once and then served to every visitor from
the cache (kept 30 days, renewed automatically when a layer's pixels or
styling change). Click values are unchanged: a click still returns the
raster value under the pointer.

nginx also keeps TCP's sending window open across idle moments on a
reused connection. Linux resets it by default, which made every image,
tile and API answer start slowly again; for a visitor 190 ms away this
alone cut raster loading time by about 40 %. It needs a Linux kernel of
4.15 or newer; `update.sh` checks, and on an older kernel keeps the
running nginx and says so.

Pages are lighter. The admin panel's code is fetched only when someone
signs in, and only the language in use is downloaded, not all six: the
map page went from 242 KB to 140 KB of compressed JavaScript and the
landing page from 79 KB to 20 KB.

### 2026-11-12 — Faster map page
The map opens two to three times faster. Its start-up requests (settings,
layers, profiles, boundaries, sampling designs) are now sent together
instead of one after another; each used to wait a full network round trip
for the previous one, which is why even an instance with no data took
almost two seconds on a distant connection. Raster images and legends are
now kept by the browser for 30 days: their addresses already carried a
version token that changes whenever a layer's pixels or styling change,
but the map server's blanket `no-store` header defeated it, so a
one-megabyte image was downloaded again on every visit. The OpenLayers
stylesheet is served by the instance itself instead of a third-party CDN.
Measured against the workshop server over a 190 ms connection, a repeat
visit drops from about 1.8 s to 0.7 s on an empty instance and from 2.6 s
to 1.2 s on one with data; a first visit from about 3.0 s to 2.1 s and
from 4.2 s to 2.7 s.

`update.sh` now applies nginx changes properly: it recreates the nginx
container when its service definition changed and restarts it when
`nginx.conf` changed, after validating the new file. It used to only
reload nginx, which never picked up a pulled configuration. Servers
updated with the older script should run `./update.sh` twice once — see
the README's update section.

### 2026-11-12 — Public website live by default
A fresh instance now serves the public website out of the box — header
and footer with every page (Home, About, News, Map, Catalogue,
Statistics, People, Contact), the default hero image and built-in
texts — instead of hiding everything behind the first Publish. All
pages are published by default, even when empty: About falls back to
the standard system description and People/Contact to a short default
line until real content is written, and a page disappears only when
explicitly unpublished from its Website sub-tab. Instances that had
never published a website go live with these defaults (migration 039);
anything an admin has published or unpublished is left exactly as it
was, and the site can still be taken offline by unpublishing Home from
Website → Home. The header also gained
an **Admin Panel** entry while signed in (it disappears on logout), and
About, People, Contact and the Admin Panel now share the same page
heading style as the rest of the site.

### 2026-11-12 — News page
The public website gained a blog: a **News** page listing posts newest
first, each with its title, author, editable ISO date (YYYY-MM-DD), body
and lowercase **tags** (suggested from the tags already in use). Posts are
written from a new Website → News sub-tab: the editor opens only from the
**New post** button or a row's **Edit**, and each row carries its own
**Edit / Publish / Delete** actions, independent of the site's
draft/publish flow. The Markdown body has a formatting toolbar — bold,
italic, heading, list, link and three image buttons that upload a picture
through the site media pipeline and insert it inline at full width or
floated left/right at a third of the column with the text wrapping around
it. The public page offers a search box with the matched text highlighted
in the posts, plus multi-select **Year** and **Tag** filter pills, all in
a sticky sidebar on the right; the same highlighting and sidebar layout
now also apply to the Catalogue page's search and filters. Like every
other page, News is published by default; its header and footer link can
be hidden from the Website → News sub-tab (migrations 037 and 038).

### 2026-11-11 — Catalogue page
The metadata catalogue became a proper public page at `/catalogue`, replacing
the link out to pyCSW's bare records UI. Every record of the instance is
listed as a card — thumbnail, title, resource type, theme, licence, year and
keyword chips, with the GeoTIFF download and WMS links attached — in the
site's own design and all six interface languages, fed live from the pyCSW
OGC API Records endpoint (the same ISO records held in `soil_data.mapset`).
A search box plus multi-select **Year** and **Keyword** filter pills narrow
the list (choices within a row combine as OR, rows and search as AND), and
the keyword chips on each card toggle the same selection. Clicking a record
opens the map view's metadata popup — abstract, preview, identification,
spatial details, statistics, contacts, online resources and the XML
download — now shared between the two pages; records without a raster
behind them render from the catalogue record itself. The header, footer,
landing quick-card and hero button all point at the new page, and its
visibility stays controlled from Website → Catalogue.

### 2026-11-10 → 11-11 — Landing page redesign and single-language content
The public landing page was rebuilt: a full-width hero over the uploaded
image, quick-link cards (map, catalogue, statistics), an About band, and a
shared footer that now closes every public page. The header shows the
current language code on the globe button, with a consistent control order
(sign-in, theme, language). The public Dashboard page was renamed
**Statistics** in all six interface languages (the `/dashboard` address is
unchanged), and the Sampling design tab reads **Pontos de amostragem** in
Portuguese and **Puntos de muestreo** in Spanish. Website content became
**single-language**: text is published exactly as entered — an address or
a phone number is content, not something to translate — and existing
per-language values are flattened to the instance language on the next
publish. Public pages now open in the instance's configured language
rather than defaulting to English, and selected text is readable in dark
mode.

### 2026-11-10 — Website tab: pages, per-page publishing, unified header
The Website admin tab grew into a full site editor with a sub-tab per
page: Home, About, People (team cards with photos and per-person publish),
Contact (structured address / e-mail / phone with obfuscation, plus a
Markdown body), Catalogue, Statistics and Map — each with its own Preview
and Publish/Unpublish (the Map page's publish toggles its header link).
Saving a page that is already live republishes it immediately; page order
is configurable and the top navigation follows it, with unpublished pages
simply absent. Version history was replaced by a single published copy
(migration 036). The admin panel moved to `/admin` (no map flash,
back-button support), and instance settings — title, language, logo,
colours, map position / zoom / base map — moved from Administration to the
Website tab's General and Map sub-tabs, where a view editor frames exactly
the extent the public map will show and mirrors latitude / longitude /
zoom live as the map moves. One shared header now spans the landing page,
sub-pages, Statistics and the map.

### 2026-11-09 → 11-10 — Sampling design (SoilFER three-stage CSC)
A new admin tab generates SoilFER three-stage cell-stratified sampling
designs (migrations 034–035): draw the region of interest as polygons on
the map (with erase; an equal-area LAEA projection replaces UTM), covariates
are fetched ephemerally — nothing is stored beyond a per-unit snapshot
shown in map popups — and a live run log reports progress and failures.
Finished designs are publishable map layers with a per-layer symbology
editor (targets, replacements, PSU and SSU cells), clickable features,
editable names, an auto-generated abstract, and point / cell export. The
method follows the SoilFER sampling-design implementation
(github.com/un-fao/SoilFER), linked from the tab.

## October 2026

### 2026-10-28 — Public landing page (issue #13, v1)
Each instance can now publish a public website at its root address, edited
from a new admin **Website** tab: headline, subtitle, hero image, an About
section and footer written in Markdown, logo and theme colours — all
per-language with the same fallback as the rest of the interface. Content is
edited as a draft, published as an immutable version and restorable with one
click; Markdown is rendered and sanitised server-side, and uploaded images
are re-encoded before being served. The map lives permanently at `/map`;
while the landing page is disabled (the default), the root address simply
forwards there. The page ships with a stylised soil-profile artwork so it
looks presentable before any image is uploaded. This feature is in active
development: news, partners and navigation editing are planned follow-ups.

### 2026-10-27 — Laboratory measurement quality
The database and the LIMS connector now carry per-procedure measurement
quality: uncertainty (with coverage factor), limit of detection and limit of
quantification, stored on the observation catalogue in canonical units and
republished through the GloSIS API. Censored laboratory results (below
detection or quantification, above range) are ingested as explicit `<LOD` /
`<LOQ` / `>RANGE` markers with no substituted numbers — previously they were
silently dropped.

### 2026-10-21 — Catalogue licences for harvesters
Every record's licence now appears in the OGC API Records JSON that
harvesters such as the GloSIS Discovery Hub read (an upstream pyCSW bug
dropped it from list responses; patched in our image). The map layer panel
also adopted the Discovery Hub's document glyph for metadata links.

### 2026-10-19 — ETL and raster publishing improvements
- **Errors-only review**: after validation, a user-activated filter shows
  every row of each soil profile that has an error anywhere in it — whole
  profiles, because the flagged cell is not always the one holding the
  mistake. Depth-continuity breaks now flag both adjacent layers.
- **Upload template**: a ready-made spreadsheet for soil profile CSVs, with
  all validation rules documented on a second sheet
  (`docs/templates/`, also served from the project website).
- **Categorical legends**: uploading a raster for a categorical property
  seeds a legend from the values actually present in the raster (never a
  min–max fill), ready to rename and recolour in the legend editor.
- **Licences spelt out**: dropdowns show the full licence names
  (e.g. "CC BY 4.0 - Attribution 4.0 International") and link to
  creativecommons.org.

### 2026-10-16 — One-click GloSIS Discovery Hub connection
Joining the GloSIS federation became a single **Connect** button: the node
registers itself with the Discovery Hub, the hub administrator approves, and
the panel shows the live status. **Disconnect** pauses sharing without
losing the listing or approval. The old manual flow (enable, copy the token
and endpoint URLs to the hub by hand) is gone. Supporting fixes: federation
API filters (`bbox`, `property`, `profile_code`), nginx routing for `/csw`
and `/glosis/`, and restored read grants for the federation role.

### 2026-10-13 — Terroir interface restyle
A full visual redesign of the map and admin interface — typography, colour
tokens, light and dark themes — together with the keyword-pill map dialogue
(accumulative property and year filters with derived keyword hierarchy),
grouped raster layer panel with per-year tabs, a floating/dockable profile
data table with a per-profile report view, and fixes for user deletion with
staged uploads and dark-mode legends.

## September 2026

### 2026-09-30 — LIMS connector and ETL robustness
Fetching released samples from a laboratory (LIMS) into the ETL became more
forgiving and better documented: laboratory context shown beside the mapping
dropdowns, re-ingesting the same samples updates rather than fails, one bad
row no longer aborts a whole ingest, and a "Partial" dataset status records
incomplete runs. Licence fields across the admin gained Creative Commons
links.

### 2026-09-23 — Chain-of-custody identifiers
Specimens carry field and laboratory sample identifiers end to end (CSV →
database → API), and datasets fetched from a laboratory API must map the lab
sample ID — legacy CSVs are not burdened with that requirement.

### 2026-09-21 — Dark mode
The whole web application gained a dark theme: a sun/moon toggle, tokenised
colours across the map, popups, admin tables and form controls, and the
visitor's choice remembered. The ETL also learnt to treat NA/NaN/N/A/null as
missing values in numeric columns.

### 2026-09-03 → 09-10 — Map chrome, symbology and boundary layers
A broad map-view polish: stroke-drawn control icons (north arrow, zoom,
scale bar, login), a floating header, per-project soil-profile symbology
(the brown profile-bar marker as default, clusters included), admin-defined
layer ordering, profile clicks opening the attribute table, and a
collapsed-by-default layer panel option. Administrative division boundary
layers became fully styleable: KML/KMZ accepted alongside GeoJSON, zipped
Shapefile and GeoPackage, with text labels from an uploaded attribute, fill
opacity, zoom thresholds and default-on toggles. Workshop presentations
(EN+ES) joined the repository.

### 2026-09-02 — Dynamic legends and the legend editor
Rasters gained a live map legend with a value cursor that streams the pixel
value under the pointer, and an admin legend editor: per-class colours and
labels for categorical rasters, custom class breaks for quantitative ones,
per-layer default opacity, and the EOX Terrain Light hillshade base map.

## August 2026

### 2026-08-27 — OpenNSIS, officially
The project moved to the official UN-FAO organisation as
**un-fao/OpenNSIS** (renamed from SIS-dev), with a GitHub Pages showcase
site, contribution guidelines and issue templates. `update.sh` re-points
stale clones to the new home automatically.

### 2026-08-24 — Six languages and safer administration
Internationalisation landed in two phases and five new languages: Spanish,
French, Portuguese, Russian and Chinese alongside English, with a globe
switcher on the map and in the admin panel and a per-instance default
language setting. User management gained guardrails (admin-rights toggle,
protected default admin, honest error reporting), and deployments an
optional automatic-HTTPS front (Caddy) for single-country servers.

### 2026-08-09 → 08-11 — Boundary layers and data integrity
First release of **Administrative divisions**: upload boundary files, style
them, and publish them as map layers (with on-the-fly reprojection and clear
refusal of unknown CRSes). Plot/profile identity moved from codes to ids,
stopping cross-project capture of same-named profiles, and single-instant
mapset time periods became legal (real single-date surveys exist).

## July 2026

### 2026-07-03 — Projects tab, COGs and licensing
Project management became a first-class admin tab (create, edit, delete,
reassign). A licence became compulsory before soil profiles can be
validated and ingested. All rasters — uploads and raster-calculator outputs
alike — are stored as true Cloud-Optimised GeoTIFFs (DEFLATE, tiled, with
**nearest-neighbour** overviews, deliberately chosen so categorical values
survive resampling). ETL ingest gained per-row savepoints and friendlier
CSV handling.

## June 2026

### 2026-06-29 — In-place updates and privacy controls
The update mechanism arrived: `update.sh` (git pull + idempotent migrations +
app-only rebuild, data preserved) with the `sis-database/migrations/` ledger,
and a read-only **Software update** panel comparing the running version with
GitHub. Soil-profile privacy controls followed: per-project publication
caps, spatial blur with a map warning (radius never exposed), and a
"share locations only" mode that publishes points but withholds
observations. The DST tab was renamed **Raster calculator**.

### 2026-06-08 → 06-26 — Raster calculator, hardened
The raster calculator (DST engine) was completed and then hardened for real
workloads: streamed inputs with bounded memory, orphaned-run recovery,
structured error reporting, an HSV green→red colour ramp, and upload limits
raised to 1 GB. Multi-country workshop installs got dedicated fixes
(country resolved from the project, not the environment) and the first
workshop landing page went up.

## May 2026

### 2026-05-06 → 05-20 — Raster publishing and federation foundations
Raster upload arrived end to end: GeoTIFF upload with metadata capture, an
ISO 19139 record in the catalogue and a generated mapfile per layer, plus
automatic unit conversion against the canonical observation units. The
GloSIS federation connection got its first token mechanism, and security
hardening landed: secrets generated per deployment and `.env` removed from
tracking. ETL validation grew depth, coordinate and country-boundary rules.

## April 2026

### 2026-04-14 → 04-20 — Foundations
The core of the system took shape: the REST API (`sis-api`) and the
read-only federation API (`sis-api-glosis`), a fully functional soil-profile
ETL (upload → preview → describe → map columns → validate → ingest), the
statistics dashboard, publication caps and spatial blur, metadata keywords
flowing into the catalogue, and the default admin bootstrap. Earlier
foundations (the ISO 28258 database derived from ISRIC's iso-28258, the map
viewer and the pyCSW catalogue) date from the project's first months in
late 2025.
