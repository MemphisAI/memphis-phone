'use strict';
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./home-model'));
  else root.HomeScene = factory(root.HomeModel);
})(typeof self !== 'undefined' ? self : this, function (HM) {
  const lower = (s) => String(s || '').toLowerCase();
  function sceneTree(items, name) {
    const rootIt = items.find((x) => lower(x.name) === lower(name));
    if (!rootIt) return { root: null, nodes: [], unplaced: [] };
    const nodes = [], unplaced = [], seen = new Set([lower(rootIt.name)]);
    const walk = (parent, depth) => {
      for (const it of HM.inside(items, parent)) {
        if (seen.has(lower(it.name))) continue;
        seen.add(lower(it.name));
        if (it.spot) {
          nodes.push({ name: it.name, parent, spot: it.spot, turn: it.turn || 0, scan: it.scan || null, appliance: HM.isAppliance(it), depth });
          walk(it.name, depth + 1);
        } else unplaced.push({ name: it.name, parent, scan: it.scan || null });
      }
    };
    walk(rootIt.name, 1);
    return { root: Object.assign({ name: rootIt.name, scan: rootIt.scan || null }, built(items, rootIt)), nodes, unplaced };
  }
  function built(items, it) {
    if (!it.built) return {};
    const photo = (n) => { const m = n && items.find((x) => lower(x.name) === lower(n)); return m && HM.isMaterial(m) ? m.photo : null; };
    const pieces = (it.pieces || []).map((p, i) => { const m = items.find((x) => lower(x.name) === lower(p.of)); return { id: 'piece:' + i, of: m ? m.name : p.of, spot: p.spot, turn: p.turn || 0, scan: m && m.scan ? m.scan : null }; }).filter((p) => p.scan);
    return { built: it.built, floor: it.floor || null, walls: it.walls || null, floorPhoto: photo(it.floor), wallsPhoto: photo(it.walls), pieces };
  }
  const has3D = (items, it) => !!(it && (it.scan || it.built || HM.inside(items, it.name).length));
  function library(items) {
    const byName = (a, b) => a.name.localeCompare(b.name);
    return {
      scans: items.filter((x) => x.scan).sort(byName),
      materials: items.filter((x) => HM.isMaterial(x)).sort(byName),
      built: items.filter((x) => x.built).sort(byName),
    };
  }
  function homes(items) {
    return HM.topLevel(items).filter((it) => has3D(items, it))
      .sort((a, b) => HM.countInside(items, b.name) - HM.countInside(items, a.name) || a.name.localeCompare(b.name)).map((it) => it.name);
  }
  function homeToOpen(items, last) {
    const h = homes(items);
    return h.find((n) => n.toLowerCase() === String(last || '').toLowerCase()) || h[0] || null;
  }
  return { sceneTree, has3D, homes, homeToOpen, library };
});
