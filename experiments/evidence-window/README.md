# One line. Two windows.

A small Bus Dividend review prototype: follow the M15 SBS result down to its monthly observations, then try changing the baseline rather than the route. No package install or client JavaScript. C++17 builds twelve static comparison pages; a Python standard-library adapter selects the relevant rows from the existing pinned snapshot.

```sh
sh experiments/evidence-window/build.sh public/data/snapshot.json /tmp/bus-evidence
python3 -m http.server 8780 --bind 127.0.0.1 --directory /tmp/bus-evidence
# Open http://127.0.0.1:8780/
python3 experiments/evidence-window/verify.py public/data/snapshot.json
```

The release’s weekday/all-hours example starts at 7.63 mph in March–May 2024 and 7.43 mph in September–November 2024. The alternate baseline uses September–November 2023. Trips stay aggregated at route level: the monthly source does not identify directions, and the separate street-context map cannot stand in for a paired timepoint comparison. This preview makes no camera-effect claim. It is separate from the Next.js app, without any change to its production route or data.

The keyboard controls are ordinary links and a native details panel; they do not require hovering. Each comparison has a distinct URL. Missing months withhold a headline change instead of filling in zero.
