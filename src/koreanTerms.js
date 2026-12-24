/**
 * koreanTerms.js
 *
 * The MFDS registries are indexed in Korean, but most users type English. This module
 * turns common English product words, K-beauty brand names, ingredients and a few food
 * words into the Korean spellings used in the registries.
 *
 * It never guesses: a term that cannot be converted completely is reported as unmapped,
 * so the caller can say "not checked" instead of a misleading "no record".
 */

const HANGUL = /[가-힣]/;
const HAS_LATIN = /[a-z]/i;

/** Brand name spellings → Korean spellings found on labels. Alias keys are compared without spaces or punctuation. */
const BRANDS = [
  [['innisfree'], ['이니스프리']],
  [['laneige'], ['라네즈']],
  [['sulwhasoo'], ['설화수']],
  [['etude', 'etudehouse'], ['에뛰드']],
  [['missha'], ['미샤']],
  [['cosrx'], ['코스알엑스']],
  [['thefaceshop', 'faceshop'], ['더페이스샵', '더 페이스샵']],
  [['naturerepublic'], ['네이처리퍼블릭', '네이처 리퍼블릭']],
  [['tonymoly'], ['토니모리']],
  [['skinfood'], ['스킨푸드']],
  [['holikaholika'], ['홀리카홀리카', '홀리카 홀리카']],
  [['thesaem'], ['더샘', '더 샘']],
  [['itsskin'], ['잇츠스킨']],
  [['drjart', 'drjartplus'], ['닥터자르트', '닥터 자르트']],
  [['mediheal'], ['메디힐']],
  [['banilaco'], ['바닐라코', '바닐라 코']],
  [['klairs', 'dearklairs'], ['클레어스']],
  [['somebymi'], ['썸바이미', '썸 바이 미']],
  [['roundlab'], ['라운드랩', '라운드 랩']],
  [['torriden'], ['토리든']],
  [['anua'], ['아누아']],
  [['skin1004'], ['스킨1004', '스킨 1004']],
  [['beautyofjoseon'], ['조선미녀']],
  [['isntree'], ['이즈앤트리']],
  [['medicube'], ['메디큐브']],
  [['tirtir'], ['티르티르']],
  [['numbuzin'], ['넘버즈인']],
  [['biodance'], ['바이오던스']],
  [['vtcosmetics', 'vt'], ['브이티']],
  [['manyo', 'manyofactory'], ['마녀공장']],
  [['heimish'], ['헤이미쉬']],
  [['neogen'], ['네오젠']],
  [['drg'], ['닥터지', '닥터 지']],
  [['aestura'], ['에스트라']],
  [['illiyoon'], ['일리윤']],
  [['purito'], ['퓨리토']],
  [['haruharu', 'haruharuwonder'], ['하루하루']],
  [['mixsoon'], ['믹순']],
  [['abib'], ['아비브']],
  [['dalba'], ['달바']],
  [['clio'], ['클리오']],
  [['peripera'], ['페리페라']],
  [['romnd', 'romand'], ['롬앤']],
  [['goodal'], ['구달']],
  [['benton'], ['벤튼']],
  [['pyunkangyul'], ['편강율']],
  [['axisy'], ['엑시스와이']],
  [['tiam'], ['티암']],
  [['rovectin'], ['로벡틴']],
  [['celimax'], ['셀리맥스']],
  [['nacific'], ['네시픽']],
  [['paparecipe'], ['파파레서피']],
  [['jmsolution'], ['제이엠솔루션']],
  [['ahc'], ['에이에이치씨', 'AHC']],
  [['hera'], ['헤라']],
  [['iope'], ['아이오페']],
  [['mamonde'], ['마몽드']],
  [['ohui'], ['오휘']],
  [['whoo', 'thehistoryofwhoo', 'historyofwhoo'], ['더 히스토리 오브 후', '더후']],
  [['sum37'], ['숨37', '숨 37']],
  [['belif'], ['빌리프']],
  [['cnp', 'cnplaboratory'], ['씨앤피', 'CNP', '차앤박']],
  [['kahi'], ['가히']],
  [['unleashia'], ['언리시아']],
  [['dasique'], ['데이지크']],
  [['fwee'], ['퓌']],
  [['hince'], ['힌스']],
  [['wakemake'], ['웨이크메이크']],
  [['colorgram'], ['컬러그램']],
  [['bringgreen'], ['브링그린']],
  [['bioheal', 'biohealboh'], ['바이오힐']],
  [['espoir'], ['에스쁘아']],
  [['aritaum'], ['아리따움']],
  [['miseenscene'], ['미쟝센']],
  [['happybath'], ['해피바스']],
  [['physiogel'], ['피지오겔']],
  [['atopalm'], ['아토팜']],
  [['zeroid'], ['제로이드']],
  [['realbarrier'], ['리얼베리어']],
  [['cellfusionc'], ['셀퓨전씨']],
  [['makeprem'], ['메이크프렘']],
  [['wellage'], ['웰라쥬']],
  [['jungsaemmool'], ['정샘물']],
  [['toocoolforschool'], ['투쿨포스쿨']],
  [['lador'], ['라도르']],
  [['aromatica'], ['아로마티카']],
  [['mizon'], ['미즌']],
  [['secretkey'], ['시크릿키']],
  [['apieu'], ['어퓨']],
  [['jayjun'], ['제이준']],
  [['iunik'], ['아이유닉']],
  [['marymay', 'maryandmay'], ['메리앤메이']],
  [['cosdebaha'], ['코스드바하']],
  [['jumiso'], ['주미소']],
  [['kundal'], ['쿤달']],
  [['drforhair'], ['닥터포헤어']],
  [['drceuracle'], ['닥터슈라클']],
  [['hanyul'], ['한율']],
  [['vidivici'], ['비디비치']],
  [['lilybyred'], ['릴리바이레드']],
  [['blackrouge'], ['블랙루즈']],
  [['bbia'], ['삐아']],
  [['roundaround'], ['라운드어라운드']],
  [['dermab'], ['더마비']],
  [['dermatory'], ['더마토리']],
];

/** Cosmetic product types. The first matching group with the longest English phrase wins. */
const PRODUCT_TYPES = [
  [['sunscreen', 'sun cream', 'sunblock', 'sun block', 'sun screen'], ['선크림', '썬크림', '선블록', '썬블록', '선스크린', '썬스크린', '자외선차단']],
  [['sun stick'], ['선스틱', '썬스틱']],
  [['sun cushion'], ['선쿠션', '썬쿠션']],
  [['sun serum'], ['선세럼', '썬세럼']],
  [['serum'], ['세럼']],
  [['essence'], ['에센스']],
  [['ampoule', 'ampule'], ['앰플', '앰풀']],
  [['toner pad', 'pad'], ['패드']],
  [['toner'], ['토너']],
  [['lotion', 'emulsion'], ['로션', '에멀젼', '에멀전']],
  [['eye cream'], ['아이크림', '아이 크림']],
  [['hand cream'], ['핸드크림', '핸드 크림']],
  [['cream', 'moisturizer', 'moisturiser'], ['크림']],
  [['body lotion'], ['바디로션', '바디 로션', '보디로션']],
  [['body wash', 'shower gel'], ['바디워시', '바디 워시', '보디워시']],
  [['cleansing oil'], ['클렌징오일', '클렌징 오일']],
  [['cleansing balm'], ['클렌징밤', '클렌징 밤']],
  [['cleansing foam', 'foam cleanser', 'foaming cleanser'], ['클렌징폼', '클렌징 폼', '폼클렌징', '폼 클렌징', '폼클렌저']],
  [['cleansing water', 'micellar water'], ['클렌징워터', '클렌징 워터']],
  [['cleanser', 'cleansing', 'face wash'], ['클렌저', '클렌징']],
  [['sleeping mask', 'sleeping pack'], ['슬리핑마스크', '슬리핑 마스크', '슬리핑팩', '수면팩']],
  [['lip mask', 'lip sleeping mask'], ['립마스크', '립 마스크', '립 슬리핑']],
  [['mask', 'sheet mask', 'mask pack'], ['마스크']],
  [['peeling', 'peeling gel', 'exfoliator'], ['필링']],
  [['scrub'], ['스크럽']],
  [['mist'], ['미스트']],
  [['lip balm'], ['립밤', '립 밤']],
  [['lip tint', 'tint'], ['틴트']],
  [['lipstick', 'lip stick'], ['립스틱']],
  [['lip gloss', 'lipgloss'], ['립글로스', '립 글로스']],
  [['lip oil'], ['립오일', '립 오일']],
  [['cushion', 'cushion foundation'], ['쿠션']],
  [['foundation'], ['파운데이션']],
  [['bb cream'], ['비비크림', '비비 크림', 'BB크림']],
  [['cc cream'], ['씨씨크림', '씨씨 크림', 'CC크림']],
  [['concealer'], ['컨실러']],
  [['primer'], ['프라이머']],
  [['powder'], ['파우더']],
  [['blush', 'blusher'], ['블러셔', '치크']],
  [['highlighter'], ['하이라이터']],
  [['eyeshadow', 'eye shadow'], ['아이섀도', '아이 섀도', '아이쉐도우']],
  [['eyeliner', 'eye liner'], ['아이라이너']],
  [['mascara'], ['마스카라']],
  [['eyebrow', 'brow pencil'], ['아이브로우', '브로우']],
  [['nail polish', 'manicure'], ['네일', '매니큐어']],
  [['shampoo'], ['샴푸']],
  [['conditioner'], ['린스', '컨디셔너']],
  [['treatment', 'hair treatment'], ['트리트먼트']],
  [['hair dye', 'hair color', 'hair colour'], ['염모제', '염색', '헤어컬러']],
  [['perfume', 'fragrance'], ['향수', '퍼퓸']],
  [['deodorant'], ['데오도란트', '데오드란트']],
  [['soap'], ['비누']],
  [['wet wipes', 'wet wipe', 'wet tissue', 'wipes'], ['물티슈', '물휴지']],
  [['bath bomb', 'bath salt'], ['입욕제', '배쓰밤', '배스밤']],
];

/** Ingredient words used in product names and in the ingredient registry. */
const INGREDIENTS = [
  [['niacinamide'], ['나이아신아마이드']],
  [['hyaluronic acid', 'hyaluronic', 'hyaluron'], ['히알루론']],
  [['sodium hyaluronate'], ['소듐하이알루로네이트', '히알루론산나트륨']],
  [['retinol'], ['레티놀']],
  [['panthenol'], ['판테놀']],
  [['adenosine'], ['아데노신']],
  [['vitamin c'], ['비타민C', '비타민 C', '비타민씨']],
  [['collagen'], ['콜라겐']],
  [['ceramide'], ['세라마이드']],
  [['peptide'], ['펩타이드', '펩티드']],
  [['centella', 'cica', 'centella asiatica'], ['센텔라', '시카', '병풀']],
  [['snail', 'snail mucin'], ['달팽이', '스네일']],
  [['propolis'], ['프로폴리스']],
  [['ginseng'], ['인삼', '홍삼', '진생']],
  [['mugwort'], ['쑥']],
  [['heartleaf'], ['어성초']],
  [['green tea'], ['녹차', '그린티']],
  [['tea tree'], ['티트리']],
  [['aloe', 'aloe vera'], ['알로에']],
  [['pdrn'], ['PDRN', '피디알엔']],
];

/** Basic food words, for the registry of foods imported into Korea. */
const FOODS = [
  [['mango'], ['망고']],
  [['almond'], ['아몬드']],
  [['peanut'], ['땅콩', '피넛']],
  [['pistachio'], ['피스타치오']],
  [['walnut'], ['호두']],
  [['cashew'], ['캐슈']],
  [['raisin'], ['건포도']],
  [['chocolate'], ['초콜릿', '초콜렛', '초코']],
  [['candy'], ['캔디', '사탕']],
  [['jelly', 'gummy'], ['젤리']],
  [['cookie', 'biscuit'], ['쿠키', '비스킷', '비스켓']],
  [['snack'], ['스낵', '과자']],
  [['noodle'], ['누들', '국수', '면']],
  [['sauce'], ['소스']],
  [['honey'], ['꿀', '허니']],
  [['cheese'], ['치즈']],
  [['coffee'], ['커피']],
  [['cinnamon'], ['계피', '시나몬']],
  [['black pepper'], ['후추']],
  [['chili', 'chilli', 'red pepper'], ['고추', '칠리']],
  [['olive oil'], ['올리브유', '올리브오일']],
  [['wine'], ['와인']],
  [['shrimp', 'prawn'], ['새우']],
  [['squid'], ['오징어']],
];

/** Words that add no search meaning on their own. */
const STOP_WORDS = new Set([
  'k', 'korea', 'korean', 'kbeauty', 'beauty', 'cosmetic', 'cosmetics', 'skincare', 'skin', 'care', 'face', 'facial',
  'product', 'products', 'the', 'a', 'an', 'of', 'for', 'and', 'with', 'by', 'in', 'to', 'new', 'ml', 'g', 'oz', 'pa', 'spf',
]);
const NUMERIC_TOKEN = /^(?:spf|pa)?\d+(?:ml|g|oz|x)?$/;
const MAX_PHRASE_TOKENS = 5;

/** Lower-case and drop everything except letters and digits: "Rom&nd" → "romnd", "Dr.Jart+" → "drjart". */
function compact(text) {
  return String(text ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
}

function buildIndex(groups) {
  const index = new Map();
  groups.forEach(([aliases, korean], groupId) => {
    for (const alias of aliases) index.set(compact(alias), { groupId, korean });
  });
  return index;
}

const BRAND_INDEX = buildIndex(BRANDS);
const TYPE_INDEX = buildIndex(PRODUCT_TYPES);
const INGREDIENT_INDEX = buildIndex(INGREDIENTS);
const FOOD_INDEX = buildIndex(FOODS);

function lookup(index, key) {
  if (index.has(key)) return index.get(key);
  if (key.length > 3 && key.endsWith('s') && index.has(key.slice(0, -1))) return index.get(key.slice(0, -1));
  return null;
}

function tokenize(text) {
  return String(text ?? '')
    .split(/[\s/,()[\]_-]+/)
    .map((raw) => compact(raw))
    .filter(Boolean);
}

/** Find the longest phrase (in tokens) that an index knows, starting at `start`. */
function longestMatch(tokens, start, indexes) {
  for (let length = Math.min(MAX_PHRASE_TOKENS, tokens.length - start); length >= 1; length--) {
    const key = tokens.slice(start, start + length).join('');
    for (const { kind, index } of indexes) {
      const hit = lookup(index, key);
      if (hit) return { kind, length, korean: hit.korean };
    }
  }
  return null;
}

function findBrand(tokens) {
  for (let start = 0; start < tokens.length; start++) {
    const hit = longestMatch(tokens, start, [{ kind: 'brand', index: BRAND_INDEX }]);
    if (hit) return hit;
  }
  return null;
}

/**
 * Convert one search term into Korean registry search terms.
 *
 * @returns {{
 *   input: string,
 *   matchedBy: 'korean'|'code'|'brand'|'word'|null,
 *   terms: string[],        Korean spellings to search, any of which may match
 *   mustMatch: string[][],  extra word groups the product name must also contain
 *   suggestions: string[],  partial conversions, when the whole term could not be converted
 * }}
 */
export function resolveSearchTerm(input) {
  const text = String(input ?? '').trim();
  const base = { input: text, matchedBy: null, terms: [], mustMatch: [], suggestions: [] };
  if (!text) return base;

  if (HANGUL.test(text)) {
    const brand = findBrand(tokenize(text));
    const terms = [text, ...(brand ? brand.korean : [])];
    return { ...base, matchedBy: 'korean', terms: [...new Set(terms)] };
  }
  if (!HAS_LATIN.test(text)) return { ...base, matchedBy: 'code', terms: [text] };

  const tokens = tokenize(text);
  const brand = findBrand(tokens);
  // A brand search is deliberately broad: it lists every record of that brand rather than risk hiding one.
  if (brand) return { ...base, matchedBy: 'brand', terms: [...brand.korean] };

  const indexes = [
    { kind: 'ingredient', index: INGREDIENT_INDEX },
    { kind: 'type', index: TYPE_INDEX },
    { kind: 'food', index: FOOD_INDEX },
  ];
  const groups = [];
  let unknown = false;
  for (let i = 0; i < tokens.length; ) {
    const hit = longestMatch(tokens, i, indexes);
    if (hit) {
      groups.push(hit);
      i += hit.length;
      continue;
    }
    if (!STOP_WORDS.has(tokens[i]) && !NUMERIC_TOKEN.test(tokens[i])) unknown = true;
    i += 1;
  }

  if (!groups.length || unknown) {
    return { ...base, suggestions: [...new Set(groups.flatMap((group) => group.korean.slice(0, 1)))] };
  }
  // Search by the most specific group, then require the others in the product name.
  const primary = groups.find((group) => group.kind === 'ingredient') ?? groups[0];
  return {
    ...base,
    matchedBy: 'word',
    terms: [...primary.korean],
    mustMatch: groups.filter((group) => group !== primary).map((group) => [...group.korean]),
  };
}

/** Convert a company name. Korean passes through; English works for known brands only. */
export function resolveCompanyName(input) {
  const text = String(input ?? '').trim();
  if (!text) return { input: '', term: '', matched: true };
  if (HANGUL.test(text) || !HAS_LATIN.test(text)) return { input: text, term: text, matched: true };
  const brand = findBrand(tokenize(text));
  return brand ? { input: text, term: brand.korean[0], matched: true } : { input: text, term: '', matched: false };
}

/** Korean ingredient names for the ingredient registry, or [] when the English name is not in the dictionary. */
export function resolveIngredient(input) {
  return [...(lookup(INGREDIENT_INDEX, compact(input))?.korean ?? [])];
}

/** True when a product name contains at least one spelling from every word group (spaces are ignored). */
export function nameMatchesAll(name, wordGroups = []) {
  const haystack = String(name ?? '').replace(/\s+/g, '').toLowerCase();
  return wordGroups.every((group) => group.some((word) => haystack.includes(word.replace(/\s+/g, '').toLowerCase())));
}

export const DICTIONARY_SIZE = {
  brands: BRANDS.length,
  words: PRODUCT_TYPES.length + INGREDIENTS.length + FOODS.length,
};
