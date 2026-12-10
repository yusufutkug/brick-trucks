// Original tableaux, drawn top-to-bottom. The letters stand for the Turkish
// colour names: kırmızı, mavi, yeşil, sarı, mor (F), turuncu, camgöbeği.
const campaignInk = 'KMYSFTC';
const campaign = [
  {
    title: 'İkiz İskele',
    hint: 'İki kırmızı iskele var. İlk kamyon soldaki beş tuğlayı alır.',
    picture: [
      'MMMMSSSMMMM',
      'MMMSSSSSMMM',
      'MMMSSSSSMMM',
      'MMMMSSSMMMM',
      'MMMMMMMMMMM',
      'YYYMMMMMYYY',
      'YYYYMMMYYYY',
      'YYYYYYYYYYY',
      'MMMMMMMMMMM',
      'MKKKMMMKKKM',
      'MMKMMMMMKKM',
      'MMKMMMMMKKM',
    ],
    dispatch: 'K5 M12 K7 M12 M8 Y12 Y13 M16 M16 M15 S8 S8',
    yard: [
      '.......',
      '.hHcC.A',
      'gGbB..a',
      '.IJED.F',
      '.ijed.f',
      '...K..L',
      '...k..l',
    ],
  },
  {
    title: 'Çifte Yelken',
    hint: 'Yeşil dalga çekilince kırmızı gövde dibe iner.',
    picture: [
      'MMMMMYMMMMM',
      'MMMMSYMMMMM',
      'MMMSSYKMMMM',
      'MMSSSYKKMMM',
      'MSSSSYKKKMM',
      'SSSSSYKKKKM',
      'MMMMMYMMMMM',
      'MKKKKKKKKKM',
      'MMKKKKKKKMM',
      'YYYKKKKKYYY',
      'MMYYYKYYYMM',
      'MMMMYYYMMMM',
    ],
    dispatch: 'M6 K12 Y15 M12 K10 K10 Y7 M11 S7 M11 S8 M11 M12',
    yard: [
      'c..EeJj',
      'C..DdGg',
      '....kK.',
      'Aa..Mm.',
      '.......',
      '.B.FfIi',
      '.b.HhLl',
    ],
  },
  {
    title: 'Kemerli Köprü',
    hint: 'Yeşil kıyılar mor ayakları, mor ayaklar kemeri tutuyor.',
    picture: [
      'SSSSSSSSSSS',
      'SSSSSSSSSSS',
      'YYSSSSSSSYY',
      'YYYSSSSSYYY',
      'YYYYSSSYYYY',
      'KSKSKSKSKSK',
      'KKKKKKKKKKK',
      'FFKKKKKKKFF',
      'FFFMMMMMFFF',
      'FFMMMMMMMFF',
      'FFMMMMMMMFF',
      'YYYYMMMMYYY',
    ],
    dispatch: 'Y8 K12 S10 F11 M11 F7 Y9 M12 K12 Y8 S10 S11 S11',
    yard: [
      '.dDAbB.',
      '.eEacC.',
      '...H...',
      'iIFh.G.',
      'jJf..g.',
      '..K.mL.',
      '..k.Ml.',
    ],
  },
  {
    title: 'Fener Nöbeti',
    hint: 'Mor suyu boşalt; yeşil ada çekilince fenerin şeritleri sırayla düşer.',
    picture: [
      'FFFTTKTTFFF',
      'FFTTKKKTTFF',
      'FTTSSSSSTTF',
      'SSSSTSTSSSS',
      'TTTTKKKTTTT',
      'TTTTSSSTTTT',
      'TTTTKKKTTTT',
      'TTTSSSSSTTT',
      'MMMKKKKKMMM',
      'MMYYYYYYYMM',
      'MYYYFFFYYYM',
      'FFFFMMMFFFF',
    ],
    dispatch: 'F11 K9 Y9 M8 S11 M7 Y4 K6 S11 F12 T11 T11 T11 T11',
    yard: [
      '.c.BEe.',
      '.C.bDd.',
      'Aa.....',
      'H.IiGF.',
      'h.Jjgf.',
      'l.M.K.n',
      'L.m.k.N',
    ],
  },
  {
    title: 'Kale Kapısı',
    hint: 'Kapının altındaki yol turuncu. Son yeri ikinci turuncu kamyona bırak.',
    picture: [
      'YSYMMMMMYSY',
      'YYYMMKMMYYY',
      'YYYMMKKMYYY',
      'FYFFFFKFFYF',
      'FYFFFFFFFYF',
      'FFFSFFFSFFF',
      'FFFFKKKFFFF',
      'FFFKKKKKFFF',
      'CCCKKKKKCCC',
      'CCTTTTTTTCC',
      'TTTTTTTTTTT',
      'TTTTTTTTTTT',
    ],
    dispatch: 'T10 C10 F9 K9 M12 Y12 T10 T9 F10 F10 K8 Y8 F11 S4',
    yard: [
      'Ff.....',
      '..Aa...',
      '...B..E',
      'JgGbcDe',
      'jI.KCdL',
      'MiHk..l',
      'm.h..Nn',
    ],
  },
];

// One letter per dispatch: capital = cab, lowercase = rear. Thus each yard
// describes both the occupancy and the exit directions of every vehicle.
function campaignTruck(spec, i, yard) {
  const cab = String.fromCharCode(65 + i);
  const y = yard.findIndex((row) => row.includes(cab));
  const x = yard[y].indexOf(cab);
  const rear = cab.toLowerCase();
  const ry = yard.findIndex((row) => row.includes(rear));
  const rx = yard[ry].indexOf(rear);
  const dir = x > rx ? 0 : y > ry ? 1 : x < rx ? 2 : 3;
  return { color: campaignInk.indexOf(spec[0]), cap: Number(spec.slice(1)), x, y, dir };
}

export function campaignLevel(number) {
  const design = campaign[number - 1];
  if (!design || !Number.isInteger(number)) return null;
  const { picture, title, hint, dispatch, yard } = design;
  const board = Array.from(picture[0], (_, c) =>
    picture.map((line) => campaignInk.indexOf(line[c])).reverse(),
  );
  const colors = Math.max(...board.flat()) + 1;
  const trucks = dispatch.split(' ').map((spec, i) => campaignTruck(spec, i, yard));
  return { title, hint, board, colors, trucks };
}
