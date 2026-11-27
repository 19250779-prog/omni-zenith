export function getOfficialDomain(spoof) {
  if (!spoof) return { status: 'NOT_DETERMINED', brand: null, official: null }

  return {
    status: 'SUSPECTED',
    brand: spoof.brand,
    official: spoof.officialDomains.join(', '),
    strength: spoof.strength,
  }
}
