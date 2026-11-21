'use strict';
/* Sveiki Chat — avatar pictures: THE one shared whitelist for the
 * preset avatar pictures. This single module is loaded by the
 * browser (as the globals `AvatarPics` + `AvatarLib`, via a plain
 * <script> tag before app.js) AND required by the server
 * (server/index.js) to validate PATCH /api/me avatar payloads.
 *
 * A saved avatar is simply one of the whitelisted ids below, and
 * the picture itself is a static file under /avatars/. If an id
 * isn't in this module, it doesn't exist: the server only ever
 * stores ids from here, and the client only ever renders <img>
 * tags for ids from here, so a stored avatar can never smuggle
 * markup into anyone's page.
 *
 * TWO families:
 *   * Faces — 24 glossy 3D animated-movie style portraits
 *     ("p01".."p24", balanced 12 men + 12 women). One square
 *     picture per id, used at every size.
 *   * Dress-up — 4 fixed characters (d1 "Man 1", d2 "Woman 1",
 *     d3 "Man 2", d4 "Woman 2"), each with THREE pickable sets:
 *     50 named full-body outfits ("d1-o01".."d4-o50"), 10 Hats &
 *     Hair pieces ("d1-h01".."d4-h10") and 8 Glasses pieces
 *     ("d1-g01".."d4-g08") — the pieces are portraits of the
 *     character in their base outfit with ONLY that piece
 *     changed. Every dress-up picture has TWO files: the
 *     full-body portrait (<id>.webp, shown on the Profile page
 *     and in the studio) and a face crop (<id>-face.webp, a
 *     head-and-shoulders crop shown in the small round slots —
 *     feed, comments, lists, chat, map pins — where a whole body
 *     would shrink to a speck). avatarUrls() resolves an id to
 *     { small, full } so callers never build these paths by
 *     hand.
 *
 * Old rows written by the retired build-a-character maker hold a
 * JSON config object; they are NOT valid ids, so they read back
 * as "no avatar" and the client falls back to the classic
 * initial-letter circle. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.AvatarPics = api.AVATAR_PICS; root.AvatarLib = api; }
})(typeof self !== 'undefined' ? self : this, function () {

  const AVATAR_PICS = [
    'p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08',
    'p09', 'p10', 'p11', 'p12', 'p13', 'p14', 'p15', 'p16',
    'p17', 'p18', 'p19', 'p20', 'p21', 'p22', 'p23', 'p24',
  ];

  /* The dress-up studio: four fixed characters, each with the
   * same three pickable sets — 50 named outfits (outfit n is
   * DRESSUP_LOOKS[n-1] for every character), 10 Hats & Hair
   * pieces and 8 Glasses pieces (same names for every character,
   * gender-appropriate art per character). */
  const DRESSUP_CHARACTERS = [
    { id: 'd1', name: 'Man 1' },
    { id: 'd2', name: 'Woman 1' },
    { id: 'd3', name: 'Man 2' },
    { id: 'd4', name: 'Woman 2' },
  ];
  const DRESSUP_LOOKS = [
    'Casual Hoodie', 'Tee & Jeans', 'Flannel', 'Denim', 'Sweater',
    'Polo', 'Shorts Set', 'Tracksuit', 'Navy Suit', 'Black Suit',
    'Tuxedo/Evening Gown', 'Burgundy', 'Red Carpet', 'Emerald', 'Gold Party',
    'Cocktail', 'Football', 'Basketball', 'Baseball', 'Gym',
    'Runner', 'Soccer', 'Skate', 'Boxing', 'Red Street',
    'Leather', 'Bomber', 'Camo', 'Puffer Street', 'Graffiti Hoodie',
    'Beach', 'Summer', 'Winter Coat', 'Winter Puffer', 'Rainy Day',
    'Fall Layers', 'Holiday', 'Pumpkin', 'Cowboy/Cowgirl', 'Biker',
    'Pajamas', 'Retro 80s', 'Disco', 'Chef', 'Wedding',
    'Business Casual', 'Pink Pop', 'Royal Blue', 'All Black', 'All White',
  ];
  const DRESSUP_HATS = [
    'Baseball Cap', 'Beanie', 'Flat Cap', 'Sun Hat', 'Cowboy Hat',
    'Winter Pom Hat', 'Headband', 'Longer Hair', 'Short Crop', 'Curly Hair',
  ];
  const DRESSUP_GLASSES = [
    'Black Frames', 'Round Frames', 'Sunglasses', 'Aviator Sunglasses',
    'Reading Glasses', 'Red Frames', 'Clear Frames', 'Sport Shades',
  ];
  function dressupIds(letter, count) {
    const out = [];
    for (const ch of DRESSUP_CHARACTERS) {
      for (let i = 1; i <= count; i++) out.push(ch.id + '-' + letter + String(i).padStart(2, '0'));
    }
    return out;
  }
  const DRESSUP_PICS = dressupIds('o', DRESSUP_LOOKS.length);        // 200 outfits
  const DRESSUP_HAT_PICS = dressupIds('h', DRESSUP_HATS.length);     // 40 hats & hair
  const DRESSUP_GLASS_PICS = dressupIds('g', DRESSUP_GLASSES.length); // 32 glasses
  const DRESSUP_ALL_PICS = [...DRESSUP_PICS, ...DRESSUP_HAT_PICS, ...DRESSUP_GLASS_PICS];

  const DRESSUP_RE = /^d[1-4]-(?:o(?:0[1-9]|[1-4][0-9]|50)|h(?:0[1-9]|10)|g(?:0[1-8]))$/;

  /* True only for a string that is exactly one of the dress-up
   * ids (an outfit "d1-o01".."d4-o50", a hat/hair piece
   * "d1-h01".."d4-h10" or a glasses piece "d1-g01".."d4-g08") —
   * strict shape AND catalog membership, so d1-o51, d5-o01,
   * d1-h11, d1-g09, d1-o00 and d1-o1 are all refused. */
  function isDressupPic(v) {
    return typeof v === 'string' && DRESSUP_RE.test(v) && DRESSUP_ALL_PICS.includes(v);
  }

  /* Which dress-up set an id belongs to: 'o' (outfit), 'h'
   * (hats & hair) or 'g' (glasses); null for anything else. */
  function dressupFamily(v) {
    return isDressupPic(v) ? v.charAt(3) : null;
  }

  /* True only for a string that is exactly one of the storable
   * avatar ids — a face portrait OR a dress-up look. */
  function isAvatarPic(v) {
    return typeof v === 'string' && (AVATAR_PICS.includes(v) || isDressupPic(v));
  }

  /* The stored-avatar reader: a valid id passes through; anything
   * else — null, a retired maker's JSON config, garbage — becomes
   * null, i.e. "no avatar" (the initial-letter circle). */
  function sanitizeAvatarId(raw) {
    return isAvatarPic(raw) ? raw : null;
  }

  /* Resolve an avatar id to its picture URLs:
   *   { small: the face-sized file for small round slots,
   *     full:  the full picture for the Profile page / studio }
   * Face portraits use the same file at both sizes; a dress-up
   * picture's (outfit, hat or glasses) small is its -face crop
   * and its full is the full-body portrait. Anything that isn't
   * a whitelisted id resolves to null, so callers can never be
   * tricked into rendering an arbitrary path. */
  function avatarUrls(id) {
    if (typeof id !== 'string') return null;
    if (AVATAR_PICS.includes(id)) {
      const url = '/avatars/' + id + '.webp';
      return { small: url, full: url };
    }
    if (isDressupPic(id)) {
      return { small: '/avatars/' + id + '-face.webp', full: '/avatars/' + id + '.webp' };
    }
    return null;
  }

  return {
    AVATAR_PICS, DRESSUP_CHARACTERS, DRESSUP_LOOKS, DRESSUP_HATS, DRESSUP_GLASSES,
    DRESSUP_PICS, DRESSUP_HAT_PICS, DRESSUP_GLASS_PICS, DRESSUP_ALL_PICS,
    isAvatarPic, isDressupPic, dressupFamily, sanitizeAvatarId, avatarUrls,
  };
});
