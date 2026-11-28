export const sampleChecks = [
  {
    claim_id: 'sample-sun',
    speaker: 'Ari',
    timestamp: '00:00:00',
    claim: 'The Sun is a star.',
    verdict: 'True',
    confidence: 'high',
    explanation: 'The Sun is the star at the center of our solar system.',
    sources: 'https://science.nasa.gov/sun/facts/',
    sample_evidence: [{
      id: 'nasa-sun', url: 'https://science.nasa.gov/sun/facts/', title: 'NASA · Sun facts',
      excerpt: 'NASA classifies the Sun as a G2 V star, also called a yellow dwarf.',
    }],
  },
  {
    claim_id: 'sample-mars',
    speaker: 'Sam',
    timestamp: '00:00:02',
    claim: 'Mars has three moons.',
    verdict: 'False',
    confidence: 'high',
    explanation: 'Mars has two known moons, Phobos and Deimos.',
    sources: 'https://science.nasa.gov/mars/moons/',
    sample_evidence: [{
      id: 'nasa-mars', url: 'https://science.nasa.gov/mars/moons/', title: 'NASA · Moons of Mars',
      excerpt: 'NASA identifies Phobos and Deimos as the two moons that orbit Mars.',
    }],
  },
  {
    claim_id: 'sample-jupiter',
    speaker: 'Ari',
    timestamp: '00:00:04',
    claim: 'Jupiter is the largest planet in our solar system.',
    verdict: 'True',
    confidence: 'high',
    explanation: 'Jupiter is bigger than any other planet in our solar system.',
    sources: 'https://science.nasa.gov/jupiter/jupiter-facts/',
    sample_evidence: [{
      id: 'nasa-jupiter', url: 'https://science.nasa.gov/jupiter/jupiter-facts/', title: 'NASA · Jupiter facts',
      excerpt: 'NASA describes Jupiter as the largest planet in the solar system, with room for roughly 1,000 Earths by volume.',
    }],
  },
];
