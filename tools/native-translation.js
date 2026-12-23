/** A retired fallback needs evidence that the client actually uses the native labels. */
function hasNativeTranslation(patch, source, en, zh, dynamicEn, dynamicZh) {
  if (patch.intlMessages) {
    const entries = Object.entries(patch.intlMessages);
    if (!entries.length || !entries.every(([id, label]) =>
      en[id] === label && zh[id]?.trim() && zh[id] !== label)) return false;
    const fields = entries.map(([id, label]) => {
      const key = label === 'Default' ? 'default' : label;
      return `${key}:{defaultMessage:"${label}",id:"${id}"}`;
    });
    // The 19.28495 compiler emits a flat list of field, text and ID triples.
    const triples = entries.flatMap(([id, label]) => [label === 'Default' ? 'default' : label, label, id]);
    return source.includes('{' + fields.join(',') + '}') ||
      source.includes('(' + triples.map(value => JSON.stringify(value)).join(',') + ')');
  }
  const key = patch.intlKey;
  if (!key) return false;
  if (patch.intlLayer === 'dynamic') return Boolean(dynamicEn[key] && dynamicZh[key]);
  // Builds without i18n/en-US.json still embed descriptor IDs or compiled calls in JS bundles.
  return Boolean(zh[key] && (en[key] || source.includes(`id:"${key}"`) || source.includes(`id:'${key}'`) || source.includes(`,"${key}")`)));
}

module.exports = { hasNativeTranslation };
