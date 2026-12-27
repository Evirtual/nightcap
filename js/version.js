// Copied from arcade-kit by `npx arcade-kit sync`. Do not edit here: change it in arcade-kit, tag a release, bump the game.
// Shows which release is running, with the same number as the Android app where the game has one.
// version.json is written by the deploy; a copy run from your own disk has none.
function showVersion(el) {
  if (!el) return;
  fetch('version.json', { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(v => {
      if (!v || !v.commit) { el.textContent = 'Version: local copy, not a published release'; return; }
      // the app writes "1.0.5 (67f4d6e)"; only its number is shown, unless it was built from changed files
      const app = /^(\d+(?:\.\d+)+) \([0-9a-f]+\)$/.exec(v.commit);
      const n = v.version || (app && app[1]) || v.commit;
      const d = new Date(v.date);
      el.textContent = `Version ${n} \u00b7 ${isNaN(d) ? v.date : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    })
    .catch(() => { el.textContent = 'Version: unknown (offline, and not loaded online before)'; });
}
