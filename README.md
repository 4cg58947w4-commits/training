# Training

Hülle einer installierbaren Trainings-App (Web-App). Hier liegt nur der allgemeine Code: Start, Installation,
Speicher auf dem Gerät, Abgleich und Offline-Betrieb. Plan, Übungen, Regeln und Einträge liegen in einem
privaten Bereich und werden erst nach dem Verbinden auf das Gerät geladen. Ohne Zugangsschlüssel zeigt die App nichts.

- `index.html`, `huelle.css`, `kern.js`: Startseite, Aussehen der Hülle, Kern
- `sw.js`: hält die Hülle auf dem Gerät. Bei jeder Änderung an der Hülle `FASSUNG` hochzählen
- Der Zweig `gh-pages` wird ausgeliefert, `main` ist die Quelle. Beide sind immer gleich

Hier keine persönlichen Angaben ablegen. Lizenzen: siehe `LIZENZEN.md`.
