#!/bin/sh
# Run after editing styles.css or a script: tags each file with its content hash in
# index.html, so browsers never combine a new page with an old cached file.
cd "$(dirname "$0")" || exit 1
for f in styles.css drag.js script.js detector.js solar.js; do
  v=$(sha256sum "$f" | cut -c1-10)
  sed -i -E "s#\"$f(\?v=[0-9a-f]+)?\"#\"$f?v=$v\"#" index.html
done
