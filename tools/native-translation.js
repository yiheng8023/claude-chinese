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
  return Boolean(key && (patch.intlLayer === 'dynamic' ? dynamicEn[key] && dynamicZh[key] : en[key] && zh[key]));
}

module.exports = { hasNativeTranslation };
