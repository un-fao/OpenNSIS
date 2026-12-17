---
title: "OpenNSIS: technical brief for hosting institutions"
subtitle: "Licensing, technology stack and infrastructure requirements"
date: "17 December 2026"
---

OpenNSIS (Open National Soil Information System) is the open-source software
developed by FAO for national soil information systems. One installation holds
the soil data of one country and offers a public website, a map viewer, an
administration panel, a metadata catalogue and standard web services. This
brief gives an IT institution what it needs to assess hosting it.

## 1. Licensing

OpenNSIS and every component it runs on are open source. **There are no
licence fees**, for the software or for any of its dependencies.

| Item | Licence | What it means for the host |
|---|---|---|
| OpenNSIS code (copyright FAO) | Apache License 2.0 | Free to use, modify and redistribute, also by government bodies |
| Soil property and laboratory method code lists (from the GloSIS ontology) | CC BY-NC-SA 3.0 IGO | Free for non-commercial use, with attribution |
| Data model (derived from ISRIC's iso-28258) | MIT | No restriction in practice |
| Documentation and presentations | CC BY 4.0 | Free to reuse with attribution |

Third-party components, all used unmodified from their official releases:

| Component | Licence | Component | Licence |
|---|---|---|---|
| PostgreSQL | PostgreSQL Licence | nginx | BSD 2-Clause |
| PostGIS | GPL 2.0 or later | OpenLayers | BSD 2-Clause |
| MapServer | MIT | Python, FastAPI | PSF, MIT |
| pyCSW | MIT | Docker Engine, Caddy | Apache 2.0 |

**The data are not affected by the software licence.** The system places no
claim on the data it holds. Each dataset carries the licence chosen by its
owner in the administration panel, and the owner decides what is published.

## 2. Technology stack

The whole system runs as Docker containers on one Linux server, described in
a single Docker Compose file. Nothing else is installed on the host.

| Container | Built on | Role |
|---|---|---|
| `sis-nginx` | nginx | The single entry point: routing, upload and sign-in limits, map tile cache |
| `sis-web-mapping` | OpenLayers 7, static pages served by nginx | Public website, map viewer and administration panel |
| `sis-api` | Python 3.12, FastAPI | Sign-in, data upload, validation, ingestion, settings |
| `sis-web-services` | MapServer 8.4 | Maps served as OGC WMS and WCS |
| `sis-metadata` | pyCSW 3.0 | Metadata catalogue: OGC API Records and CSW |
| `sis-api-glosis` | Python 3.12, FastAPI | Optional, read-only link to the GloSIS federation (off by default) |
| `sis-database` | PostgreSQL 17, PostGIS 3.5 | One database for profiles, metadata, users and settings |
| `sis-caddy` (optional) | Caddy 2 | HTTPS with automatic certificates when the server has a domain name |

Open standards: ISO 28258 (soil data model), OGC WMS and WCS, CSW and OGC API
Records, ISO 19139 metadata, Cloud Optimised GeoTIFF, and a REST API in JSON.
The interface is available in seven languages (Arabic, Chinese, English,
French, Portuguese, Russian and Spanish).

## 3. Infrastructure requirements

| Resource | Minimum | Recommended |
|---|---|---|
| Processor | 2 vCPU | 4 vCPU |
| Memory | 4 GB | 8 GB |
| Disk | 40 GB SSD | 100 GB SSD or more (it grows with the maps) |
| Operating system | 64-bit Linux with long-term support, for example Ubuntu Server LTS (kernel 4.15 or newer) | |
| Software on the host | Docker Engine with the Compose plugin, Git, OpenSSL | |

A virtual machine is entirely suitable. The values are indicative, and a
national system is small. Measured on 17 December 2026 on the Zambia
demonstration instance: seven containers using about 0.45 GB of memory at
rest, 140 MB of maps (2 rasters) and a 44 MB database (400 soil profiles).
The demonstration server (8 vCPU, 16 GB of memory) runs eight country
instances side by side with about 4 GB of memory in use.

**Disk** is the resource to plan. It is taken by the raster maps, and their
size follows the number of pixels: a national map at 30 m resolution takes
about nine times the space of the same map at 90 m.

**Network**

- A fixed public IP address, or a place behind the institution's reverse proxy.
- Inbound: ports 80 and 443 for the public; SSH for administration only.
- A domain name with a DNS record pointing to the server.
- HTTPS: either automatic (Let's Encrypt certificates obtained and renewed by
  the system) or with the institution's own certificate or reverse proxy.
- If the institution's own reverse proxy sits in front, it must accept
  uploads of up to 1 GB, the limit the system itself applies to raster files.
- Outbound: GitHub (code and updates), the container image registries, the
  certificate authority when automatic HTTPS is used and, for the optional
  sampling design tool, the public sources of its covariate data.

## 4. Installation and updates

- **Installation** is one command on an empty Linux server. It installs
  Docker, sets the firewall, fetches the code, generates the secrets, creates
  the database with its code lists and starts the containers.
- **Updates** are one command (`./update.sh`). It fetches the new code,
  applies the numbered database changes and rebuilds only the application
  containers. The data (profiles, maps, catalogue) are never reloaded.
- The administration panel shows the installed version and whether a newer
  one exists. It only checks; nothing updates by itself.

## 5. Backup and recovery

A complete installation is four things; everything else is rebuilt from the
public code.

| What | Where |
|---|---|
| Database | one `pg_dump` of the `sis-database` container |
| Maps | the folder `sis-web-services/volume/` |
| Catalogue records | the folder `sis-metadata/volume/` |
| Configuration and secrets | the file `.env` |

Moving to another server, or recovering from a failure, is the same
procedure: install, copy the backup, restore, point the DNS record. This is
also how a demonstration instance becomes the national server. The procedure
is documented in the repository.

## 6. Security

Built into the system:

- Secrets generated at installation, unique to each server, never in the code.
- No default administration password: a random one is shown once, at the end
  of the installation.
- The database is not reachable from the network; only the entry point
  listens, on ports 80 and 443.
- Accounts lock after five failed sign-in attempts, and sign-in requests are
  rate-limited.
- An append-only audit log of administrative actions.
- The federation link, when switched on, uses a database account that can
  read three views and nothing else.

Left to the hosting institution: the firewall (SSH, 80 and 443 only), SSH
access by key with personal accounts, operating system security updates, and
the storage of backups away from the server.

## 7. Operation and maintenance

For a stable system, about **four hours a month** for one system
administrator: confirming the backups and storing them off the server,
running the update, applying operating system updates, checking disk space,
logs and the certificate, and a restore test every three months.

Skills needed: basic Linux command line and SSH, basic Docker and Compose,
basic networking (DNS, firewall, HTTPS), and backup and restore. No
programming is needed. Soil data are managed by the soil institution through
the administration panel, not by the system administrator.

## 8. Further documentation

- Code, installation guide and change log: <https://github.com/un-fao/OpenNSIS>
- Single-server installation: <https://github.com/un-fao/OpenNSIS/tree/main/ops/single>
- Presentation, hosting the server:
  <https://un-fao.github.io/OpenNSIS/presentations/en-2026-11-23-hosting-the-server.html>
- Presentation, architecture:
  <https://un-fao.github.io/OpenNSIS/presentations/en-2026-11-24-opennsis-architecture.html>

Contact: Eloi Ribeiro, Soil Information and Data, Land and Water Division
(NSL), Food and Agriculture Organization of the United Nations (FAO).
