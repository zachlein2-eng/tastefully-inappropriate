// Counts visits with Metricool, on the real site only (not previews or a local copy).
// The hash is the brand's public tracking ID from Metricool, not a password.
if (/^(www\.)?tastefullyinappropriate\.com$/.test(location.hostname)) {
  const tracker = document.createElement('script');
  tracker.src = 'https://tracker.metricool.com/resources/be.js';
  tracker.async = true;
  tracker.onload = () => window.beTracker?.t({ hash: 'c8e8eb48d68a540317b6fd07445e8b0d' });
  document.head.append(tracker);
}
