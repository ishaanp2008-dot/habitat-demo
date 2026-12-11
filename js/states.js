// US states: postal codes and the page's state hues. Labels always come from
// the run file's own contexts; this table only gives the two-letter code and a
// name for a state the run does not list (the question box can name any state).

export const STATES = {
  alabama: ['AL', 'Alabama'], alaska: ['AK', 'Alaska'], arizona: ['AZ', 'Arizona'], arkansas: ['AR', 'Arkansas'],
  california: ['CA', 'California'], colorado: ['CO', 'Colorado'], connecticut: ['CT', 'Connecticut'],
  delaware: ['DE', 'Delaware'], district_of_columbia: ['DC', 'District of Columbia'], florida: ['FL', 'Florida'],
  georgia: ['GA', 'Georgia'], hawaii: ['HI', 'Hawaii'], idaho: ['ID', 'Idaho'], illinois: ['IL', 'Illinois'],
  indiana: ['IN', 'Indiana'], iowa: ['IA', 'Iowa'], kansas: ['KS', 'Kansas'], kentucky: ['KY', 'Kentucky'],
  louisiana: ['LA', 'Louisiana'], maine: ['ME', 'Maine'], maryland: ['MD', 'Maryland'],
  massachusetts: ['MA', 'Massachusetts'], michigan: ['MI', 'Michigan'], minnesota: ['MN', 'Minnesota'],
  mississippi: ['MS', 'Mississippi'], missouri: ['MO', 'Missouri'], montana: ['MT', 'Montana'],
  nebraska: ['NE', 'Nebraska'], nevada: ['NV', 'Nevada'], new_hampshire: ['NH', 'New Hampshire'],
  new_jersey: ['NJ', 'New Jersey'], new_mexico: ['NM', 'New Mexico'], new_york: ['NY', 'New York'],
  north_carolina: ['NC', 'North Carolina'], north_dakota: ['ND', 'North Dakota'], ohio: ['OH', 'Ohio'],
  oklahoma: ['OK', 'Oklahoma'], oregon: ['OR', 'Oregon'], pennsylvania: ['PA', 'Pennsylvania'],
  rhode_island: ['RI', 'Rhode Island'], south_carolina: ['SC', 'South Carolina'], south_dakota: ['SD', 'South Dakota'],
  tennessee: ['TN', 'Tennessee'], texas: ['TX', 'Texas'], utah: ['UT', 'Utah'], vermont: ['VT', 'Vermont'],
  virginia: ['VA', 'Virginia'], washington: ['WA', 'Washington'], west_virginia: ['WV', 'West Virginia'],
  wisconsin: ['WI', 'Wisconsin'], wyoming: ['WY', 'Wyoming'],
};

export function abbrOf(id) {
  if (STATES[id]) return STATES[id][0];
  const s = String(id || '').replace(/[^a-z]/gi, '');
  return s ? s.slice(0, 2).toUpperCase() : '··';
}

export function nameOf(id, contexts) {
  const c = (contexts || []).find((x) => x.id === id);
  if (c && c.label) return c.label;
  return STATES[id] ? STATES[id][1] : null;
}

// The six named state hues from the spec, then the rest in order.
const NAMED = { california: 'ca', florida: 'fl', georgia: 'ga', new_york: 'ny', ohio: 'oh', texas: 'tx' };
const ORDER = ['ca', 'fl', 'ga', 'ny', 'oh', 'tx'];

// A CSS class for the state's hue: st-ca ... st-tx, or st-other.
export function hueClass(id, contexts) {
  if (NAMED[id]) return 'st-' + NAMED[id];
  const i = (contexts || []).findIndex((c) => c.id === id);
  return i >= 0 ? 'st-' + ORDER[i % ORDER.length] : 'st-other';
}
