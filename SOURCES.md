# Bus Dividend sources

The current machine-readable source register and per-route evidence are in [public/data/source-manifest.json](public/data/source-manifest.json). [The generated source note](public/data/SOURCES.md) records the collection time, source updates and number of observations shipped. Every data response is archived under [public/data/raw](public/data/raw). SHA-256 values hash the original uncompressed response bytes. The browser’s bundled snapshot is identified by its own SHA-256. Archive names, column schemas and exact Socrata queries appear under `pulls`.

- [MTA monthly speeds, cudb-vcni](https://data.ny.gov/d/cudb-vcni) supplies mileage, operating hours, service type and period. The route catalog query covers all operators represented by the dataset. There is no operator column in this source.
- [MTA automated camera enforcement register, ki2b-sg5y](https://data.ny.gov/d/ki2b-sg5y) supplies the route, program (ABLE/ACE) and register implementation date.
- [MTA segment speeds beginning 2025, kufs-yh3x](https://data.ny.gov/d/kufs-yh3x) supplies a Tuesday 08:00 street-context slice for available route IDs. [The historical 2023–2024 segment dataset, 58t6-89vi](https://data.ny.gov/d/58t6-89vi) is cataloged separately and supplies no values to the route-speed comparison.
- [NYC borough boundaries, gthc-hcne](https://data.cityofnewyork.us/d/gthc-hcne) supply background map geometry. The raw response and simplified map each have a checksum.
- [Method, date discrepancies, M14 branches and Bx20](docs/next-phase/coverage-phase/METHOD.md) explains the limits on individual event and media claims.

The source API has no fee, sign-in or app token in this workflow. Review a fresh dataset by following [the isolated refresh procedure](docs/next-phase/DATA-REFRESH.md). The prepared candidate must clear validation and cross-route proof before promotion.
