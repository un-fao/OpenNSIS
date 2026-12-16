/**
 * Munsell notation → screen colour, for drawing soil horizons in their own
 * colour.
 *
 * There is no formula from Munsell to RGB: the table below is the Munsell
 * renotation data (Newhall, Nickerson & Judd, 1943; the "real" colours as
 * distributed by the Munsell Color Science Laboratory, Rochester Institute
 * of Technology), converted once to sRGB: luminance from the Munsell value
 * (ASTM D1535), chromaticity adapted from illuminant C to D65 (Bradford),
 * colours outside the screen's range clipped.
 *
 * TABLE holds the 40 hue pages (2.5R, 5R, 7.5R, 10R, 2.5YR … 10RP), each
 * with values 1–9 and chromas 2, 4, 6, 8, six hex digits per chip; "------"
 * is a chip that does not exist. GREYS are the neutral colours, value 0–10.
 * Anything in between (chroma 1 or 3, value 2.5, hue 3.5YR) is interpolated
 * from the neighbouring chips.
 *
 * A screen colour only approximates the chart, and it differs from one
 * monitor or printer to the next: the notation stays the record.
 */

const TABLE =
  '2c151d350e1e3d0320450022412b2f4c252e561d2e600e2e5a4143683a3f74333c802739725a5b8154578e4d539a4450' +
  '8975759a6e70a8676bb66067a38f8fb3898ac38284d07b80bda9a9cda3a4dd9d9eed9598d5c4c4e9bdbdfab7b7ffafb1' +
  'efdfdfffd8d7ffd0d0------2d151b360e1a3f021b47001b412b2d4d252a571d28620e255a4141693a3b743335802830' +
  '725a598254528f4d4c9b45458a74739b6e6caa6765b7605ea48e8db58986c4827ed17b77bea9a7cfa39fdf9d98ee9590' +
  'd6c4c2eabdb9fbb7b1ffafa8f1dfddffd8d2ffd0c9------2d1519370e17400115480015412b2b4d2526571d2161101c' +
  '5b413f693b3774342f7f2a27735a5882544f8f4d469b463d8b75719b6e68aa685eb76154a58e8bb58981c48378d27c6e' +
  'bea9a5d0a39be09d91f09685d6c4c0ecbdb4fdb7a9ffaf9df2dfdbffd8cdffd1c0------2d1617370e1240020f48000c' +
  '412b294d2521571e1a6112125a423d683c337335297e2c1e735b5582554a8e4f3e9a48328b756f9b6f62a96955b66248' +
  'a58e88b6897bc4846fd17d62bfa9a2d0a395e09e88ef9779d7c4beecbeaefdb8a0ffb190f3dfd9ffd8c7ffd2b7------' +
  '2c1613380e0a400404480000402c274c261d5620115f170059423b663d2e71382079320f725b528156448c5136964b26' +
  '8b756c9a705ea76b4eb3653da68f85b58a76c38567cf8057bfa99fd0a490df9f7fec9a6fd8c4bbecbea8fbb998ffb485' +
  'f4dfd5ffd9c0ffd4ae------2b170f361001------------3f2d254a2817522303------584338633f2a6d3b19743700' +
  '715c4f7f573f88532f904f1b8a7569987158a46d46ae6931a58f82b38b71c0875eca834bbfa99ccea58adba177e69d64' +
  'd9c4b6e9c0a2f7bc90ffb77af4dfd0ffdbbaffd6a5------2a180c------------------3e2d23472a124e2700------' +
  '574437604126683e116e3b00705c4d7c593a8456288b530f897667967354a16f3fa96c27a49080b18d6dbc8958c58641' +
  'beaa99cba785d7a470e1a15ad8c5b3e6c29ef3be89febb71f3e0ccffdcb4ffd99effd687281909------------------' +
  '3c2e21442c0d------------5445355d4322634008683f006e5d4b785b367f592184570087776492744f9b7237a2701b' +
  'a1917dac8f67b68c50be8a36bcab96c7a97fd1a768d9a450d6c6afe2c498ecc181f5bf68f1e1c8fedfafffdc97ffda7d' +
  '261a08------------------3a2f20402e07------------51463459451f5e4301------6b5f49735d33795c1b7d5a00' +
  '8578628e774b9575309a740f9e927aa89163b08f4ab68e2db9ac93c3ab7ccba963d1a848d3c7acddc694e5c47bedc361' +
  'efe2c5f8e1abffe091ffde76231b08------------------37301f3d2f04------------4f473354461e594500------' +
  '6860496f5f30735e15765e008179618879488e782c9277029b9379a29361a89245ad9124b6ad92bcad78c2ad5ec7ac41' +
  'd0c8abd6c891dcc876e2c759ece3c3f2e3a8f8e38cfde370211c09------------------353120393103------------' +
  '4c483350481d534800------6560496a612f6c61126f61007f7a61847a47877a29897a009994799d9460a19543a4951f' +
  'b3ae92b8af77bcaf5cbfaf3ecec9aad2c990d6ca74d9ca56e9e4c2ede5a7f1e58bf5e66d1e1d0c------------------' +
  '333221343205------------4a49344b491d4c4a00------6261496562306663126763007c7b627e7c48807d2a817d00' +
  '9695799996609a97439c971fb0af92b3b078b5b15db7b23dcbcaaacecb90d0cc74d2cd57e7e5c2e9e6a7ece78bede86c' +
  '1b1e0f------------------3032232e340c------------464936454b20444c00------5f624c5e64335d65185c6600' +
  '797c63787e4c777f3076800393967b929863919948909b25adb093acb27aacb461abb543c8caaac7cd92c7ce78c6d05c' +
  'e4e6c3e3e8a8e3ea8de2ec6f191e11102100------------2e3325293513223700------444a383f4c253b4e0c355000' +
  '5c634d5865385368214f6900767c65727f506d81386983188f977c8c9967889c4f839e32aab194a6b47ea2b6679eb84d' +
  'c5cbacc2ce95bed17dbad364e0e7c4ddeaaad9ec91d5ef75161f14062204------------2b332822361a153908003b00' +
  '404b3b374e2c2d501b2053005864524e6740456a2d396d14717d696881585f84455587308a9880829b6f799e5c6fa146' +
  'a4b2999cb68793b9748abc5fbecdb1b5d19eadd48aa5d775d9e8c9d0ecb4c7f09ebef388141f1600220c002501------' +
  '29342a1b3720053a16003c083e4b3e304f32205226005418556454486847386c39226f296e7e6c61825f538651428941' +
  '8699847a9d766ca0675ca458a0b39d93b78e87bb8078be70b9ceb6add2a69fd69691da87d3e9cfc6eebeb5f3aba8f79b' +
  '131f1800231100260b00290627342c153726003a20003d1b3b4b41294f3908533200552c52655840694f246d4700703f' +
  '6a7f7059836744875e228b56829988719e7f5ea27545a66c9cb3a18bb89779bc8e62c183b5cebba4d3b090d8a47bdc9a' +
  'ceead4bcefc8a6f5bb90f9b0111f1900231500261200291026342d113829003a25003d233a4c4324503d005339005636' +
  '50655a3b6954186d4f00714b687f7354836d3b8767008b6280998c6b9e8554a27f32a67a99b4a585b99e70bd9853c192' +
  'b2cfbe9fd4b786d9b06bddaaccead8b6f0d09bf6c87efbc1101f1a00231800261700291625342e0d382c003b2a003d29' +
  '384c4420504100533f00563d4f655c376a58086e55007153677f7551847134886d008c6a7f998e689e894fa38624a682' +
  '98b4a783b9a26bbd9e4ac19bb1cfc19cd4bc81d9b763ddb3caeadbb2f0d595f6cf75fbcb0f1f1b00231b00261c00291d' +
  '24343008382f003a2e003d2e374c461b50450053440056434e655e346a5c006e5b00715a667f774f84752f8873008c72' +
  '7e9990659f8e4aa38c0fa78a97b4aa81b9a767bda441c2a2b0cfc499d4c07dd9be5cddbbc9eadeb0f0da91f6d76cfbd4' +
  '0d1f1d00231f002622002924233431033833003a34003d35364c4817504900534a00564b4d6560316a61006d61007162' +
  '657f794d84792a8779008c7a7d9992649e9245a39100a79297b4ac7fb9ab64bdaa37c2aaafcfc697d4c47bd9c355ddc3' +
  'c8eae0aef0df8df6de64fbdd0c1f1f002324002629------223434003837003a3a003d3e354c4a12504e005351005655' +
  '4c65622f6966006d6900716d647f7c4b837e238781008b847d9995629e973fa29a00a69c96b4af7db9b061bdb22bc1b4' +
  'afcec896d4ca78d9cb4cddcdc9eae3adf0e48af6e55afbe70b1f2100232800262e------21343500373b003a40003d45' +
  '354c4d0e505200535800565c4c65652e696a006d70007075647f7e4a83831c8787008b8d7d9998619e9c3da2a100a6a5' +
  '96b3b17cb8b55fbcb924c1beb0cecc96d3cf75d8d446ddd8c9eae6acf0ea87f5ee50fbf30a1f2300222c002534------' +
  '21343700373f003a46003c4e344c4f0e4f5700525e0055654c64672e686f006c76006f7e657e804b82871b868f008a96' +
  '7e989a639da13da1a800a5af97b3b47db8ba5fbcc020c0c8b1cdce96d3d475d7db43dce1cae9e9aceff087f5f6------' +
  '0a1f2500222e002438------21343900374200394b003c55344b510f4f5b00516400546d4d6469306873006b7c006e86' +
  '667e824d828b21859500889e7f989b669ca440a0ae00a4b799b2b57fb7be61bbc72abed0b3cdcf97d2d877d6e146dbeb' +
  'cde8ebaeeef5------------0a1f2600213100233b------21343a003645003850003a5c354b52154e5e005069005274' +
  '4e646a356776006981006c8d687d8350818e2d849a0086a681979d6b9ba84b9eb300a1bf9bb1b784b5c267b9cd3dbcd9' +
  'b6ccd19cd0dd7fd4e950d8f6d0e7ecb2edfa------------0c1e2800203300213e00234922333c063547003753003960' +
  '374a541d4d61004f6c00507950636c3b6578196884006a916a7d85567f913b829d0084aa84969e7199aa579cb72f9fc4' +
  '9eb1b889b4c471b7d14fbadeb9cbd2a2cfdf87d2ed60d6fcd3e6edb8ebfd------------0e1e29001f3400203f00214b' +
  '25323d0f3449003556003763394a55264b62004d6f004e7c53626d42647a2a66860068946d7c865c7e934880a02482ad' +
  '87969f7798ab629ab9479cc7a1b0b890b2c67cb5d363b7e2bbcad2a9cde194d0f074d3ffd6e5edbfe9ff------------' +
  '121d2a011e35001e40001e4d27323e19334a0033570034653c49562f4a64194b71004b7d56616d49627b3a63881d6496' +
  '707b86647c93557da1417eaf8a959f7e96ac6f97bb5e99c9a4afb998b0c789b2d577b3e4bfc9d3b1cbe2a0cdf2------' +
  'dae4ed------------------151c2a0b1c35001c41001b4d2a313f21314b1131580031654048573748642a487215487e' +
  '59606e51617b466189376196737a866b7a94617ba2547bb08d949f8594ad7a95bc6f95caa7aeb99eafc794afd687b0e5' +
  'c1c8d3b7c9e2abcaf4------dde4ed------------------1a1b2b181a3516174017134a2e303f2c2f4b282d57252b63' +
  '4546574145653d44713a427d5d5f6e5a5e7b565d88525c957779877378946f77a26b76af90939f8d92ad8891bc8491c9' +
  'aaadb9a6acc7a1acd69cabe6c5c7d2c0c7e2b9c7f3------e0e3ed------------------1e1a2b20173422133d250f45' +
  '322f3f342c4a352a5437265f4945574943634b416f4c3d7a615e6e615c7a625a876258927a78867a76937a74a07a72ac' +
  '93929f9390ac938fba928dc6adacb8acabc6aca9d4aba7e3c8c7d2c6c5e1c5c3f1c5c1ffe3e2ece1e0ff------------' +
  '21192a25153229103a2d0941352e3e392b473c275041225a4c4456504161533e6c583975645d6e675a796a58836e548e' +
  '7c77857f759182729d866ea996919e988faa9b8cb79f89c2afacb8b2a9c4b5a7d1b8a3dec9c6d1ccc4dfcfc1edd2befd' +
  'e4e1ece7dffc------------2418292914302e0e3732053e372d3c3d294542254c481f564f435555405f5a3b67603670' +
  '665d6c6c59767155807651897f778484738e8a7099906ba398919d9d8ea8a38ab3a886bdb2abb7b7a8c2bca5cdc2a1d8' +
  'cbc6d0d0c3ddd6bfe9dcbbf6e6e1ebebddfa------------2517282b132e300c3536033b3a2c3b4028424624494d1c52' +
  '524353593e5b60396367336c695c6a71587378537b7f4e838176818a728a926d939a689c9b909ba38ca3ac87adb483b5' +
  'b5aab4bda6bdc6a2c6cf9dcfcec5cdd8c1d7e1bce0ecb7ebe9e0e8f5dbf3ffd6fd------2717262d122d330b33390039' +
  '3b2c3943284049224651194d5442505d3d5865375e6d30666b5b6875566f7e5175864b7c8376808e7186986b8da26595' +
  '9d8f99a78ba0b286a7bb80adb6aab2c1a5b9cca0c0d79ac7d0c5ccdcc0d3e8badaf4b4e2ebe0e7f9daefffd4f6------' +
  '2816252f112b3509303b00363d2b3745273c4d204156164756424d613c536a3557732d5d6d5b6578566a834f6f8d4874' +
  '85757d9170829d6a87a9638c9f8f97ab8a9bb784a0c27fa4b8aab0c5a5b4d29fb9de98bed1c5cadfbfceeeb9d3fcb2d8' +
  'ece0e5fcdaeaffd3ee------29162331102838072c3e00313f2b35482638501f3c5a144157424a643b4d6e3450782a54' +
  '6f5b627c5564884e6793466987757b956f7ca2697eaf6180a18f94ae8a96bc8397c87d99baa9aec8a4afd79eb1e596b2' +
  'd2c4c8e3bfc9f3b8caffb0cceddfe3ffd9e4ffd2e5------2a1621330f253a052941002d402b33492535521e385c123b' +
  '594148663b4971334a7c284b705a607e545f8b4d60974560887579976f78a56878b26078a18f92b08992bf8291cb7c90' +
  'bba9accaa4abda9daae896aad3c4c7e5bec5f6b7c4ffafc3eedfe2ffd8e0ffd1de------2b151f340e223b0425430028' +
  '402b314b2532541d335e1035594145673a447333437e2742715a5d80545b8c4d59994458897577996e74a76871b4606f' +
  'a28f90b2898dc2828ace7c88bca9abcca3a7dc9da4eb96a0d4c4c5e7bec1f8b7bdffafbaefdfe0ffd8dbffd0d7------';

const GREYS = ['000000', '1c1c1c', '313131', '474848', '606060', '797979', '939393', 'adadad', 'c8c8c8', 'e3e3e3', 'ffffff'];

const FAMILIES = ['R', 'YR', 'Y', 'GY', 'G', 'BG', 'B', 'PB', 'P', 'RP'];
const NOTATION = /^\s*(?:(N)|(10|[1-9](?:\.5)?)\s*(R|YR|Y|GY|G|BG|B|PB|P|RP))\s*(\d{1,2}(?:\.\d)?)\s*(?:\/\s*(\d(?:\.\d)?)?)?\s*$/i;

const hex = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

// "10YR 5/3" → { hue: '10YR', value: 5, chroma: 3 }; "N 4/" → chroma 0.
// null when the text is not a notation (the same reading as the server's).
export function parseMunsell(text) {
  const m = NOTATION.exec(String(text ?? ''));
  if (!m) return null;
  const value = Number(m[4]);
  if (value > 10) return null;
  if (m[1]) return (m[5] && Number(m[5]) !== 0) ? null : { hue: 'N', value, chroma: 0 };
  if (m[5] === undefined || Number(m[5]) > 8) return null;
  return { hue: m[2] + m[3].toUpperCase(), value, chroma: Number(m[5]) };
}

function grey(value) {
  const v = Math.min(10, Math.max(0, value));
  const lo = Math.floor(v);
  return mix(hex(GREYS[lo]), hex(GREYS[Math.min(10, lo + 1)]), v - lo);
}

// One chip: page 0–39 (2.5R = 0), value 1–9, step 0–4 (chroma 0, 2, 4, 6, 8).
// Where the chart has no chip that strong, the strongest one it has is used.
function chip(page, value, step) {
  for (let s = step; s > 0; s -= 1) {
    const at = ((page * 9 + (value - 1)) * 4 + (s - 1)) * 6;
    const h = TABLE.slice(at, at + 6);
    if (h !== '------') return hex(h);
  }
  return hex(GREYS[value]);
}

// Colour of a whole-number value, between hue pages and chroma steps.
function atValue(pos, value, cpos) {
  const p0 = Math.floor(pos);
  const c0 = Math.floor(cpos);
  const c1 = Math.min(4, c0 + 1);
  const page = (p) => (((p - 1) % 40) + 40) % 40;      // position 1 = 2.5R … 40 = 10RP
  const on = (p) => mix(chip(page(p), value, c0), chip(page(p), value, c1), cpos - c0);
  return mix(on(p0), on(p0 + 1), pos - p0);
}

// [r, g, b], 0–255, or null when the notation cannot be read.
export function munsellRgb(notation) {
  const m = typeof notation === 'string' ? parseMunsell(notation) : notation;
  if (!m) return null;
  let rgb;
  if (m.hue === 'N' || m.chroma === 0) {
    rgb = grey(m.value);
  } else {
    const fam = FAMILIES.indexOf(m.hue.replace(/[\d.]/g, ''));
    const pos = (fam * 10 + parseFloat(m.hue)) / 2.5;   // 2.5R = 1 … 10RP = 40
    const cpos = Math.min(4, m.chroma / 2);
    const v = Math.min(10, Math.max(0, m.value));
    if (v < 1) rgb = mix([0, 0, 0], atValue(pos, 1, cpos), v);
    else if (v > 9) rgb = mix(atValue(pos, 9, cpos), hex(GREYS[10]), v - 9);
    else {
      const v0 = Math.floor(v);
      rgb = mix(atValue(pos, v0, cpos), atValue(pos, Math.min(9, v0 + 1), cpos), v - v0);
    }
  }
  return rgb.map((x) => Math.round(Math.min(255, Math.max(0, x))));
}

export const rgbCss = (rgb) => `rgb(${rgb.join(',')})`;
// Dark enough for white lettering on top.
export const isDark = (rgb) => (rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114) < 140;
