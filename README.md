# Tastefully Inappropriate

A men's lifestyle and entertainment site: cars, bourbon, music, sports, travel and relationships. Good taste, bad influence.

The pages are plain HTML, built from `content/` with Node and no packages:

```bash
node build.mjs
```

- **Add a story:** copy a file in `content/stories/`, edit it, add its name to `ORDER` in `build.mjs`, then build.
- **Add a one-liner:** add it to `content/lines.json`, then build.
- **Change the look:** edit `styles.css`. Colors are on the first line.

Commit the built pages too. They are what the web host serves.
