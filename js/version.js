// From arcade-kit (the shared folder next to the games): edit it there, then run `npm run kit` in each game.
// Shows which release is running. version.json is written by the deploy; a copy run from your own disk has none.
function showVersion(el) {
  if (!el) return;
  fetch('version.json', { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(v => {
      if (!v || !v.commit) { el.textContent = 'Version: local copy, not a published release'; return; }
      const d = new Date(v.date);
      el.textContent = `Version ${v.commit} \u00b7 ${isNaN(d) ? v.date : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    })
    .catch(() => { el.textContent = 'Version: unknown (offline, and not loaded online before)'; });
}
