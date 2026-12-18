// Oyun kataloğu. Yeni bir oyun eklerken buraya kayıt ekleyip
// public/games/<id>.js dosyasını yazman yeterli (bkz. airhockey.js).
export const GAMES = [
  {
    id: 'airhockey', name: 'Masa Hokeyi', icon: '🏒', players: '2 oyuncu · telefonun dokunmatik pad olur',
    min: 2, max: 2, available: true,
    bg: 'linear-gradient(135deg,#0f3b5c,#1a6f9e)',
  },
  {
    id: 'tower', name: 'Sallanan Kule', icon: '🏗️', players: '1–8 oyuncu · 4 mod · tek düğme + gizli kartlar',
    min: 1, max: 8, available: true,
    modes: [
      { id: 'jealous', icon: '😈', name: 'Kıskanç', min: 2, desc: 'Herkes aynı kuleyi yapar, gizli kartlarla birbirini sabote eder. Kuleyi yıkan –1 puan, turu en çok puan toplayan kazanır.' },
      { id: 'friendly', icon: '🤝', name: 'Dostane', min: 2, desc: 'Birlikte en yüksek kuleyi yapın. Kart yok, ara sıra rüzgâr eser. En iyi kuleniz ve rekorunuz tutulur.' },
      { id: 'versus', icon: '⚔️', name: 'Takım Savaşı', min: 2, desc: 'İki takım, iki kule, kat sınırı yok. Kulesi önce yıkılan takım turu kaybeder.' },
      { id: 'solo', icon: '🧍', name: 'Tek Kişilik', min: 1, desc: 'Tek başına rekor denemesi. Her 5 katta Kule ruhu sana bir kart oynar.' },
    ],
    bg: 'linear-gradient(135deg,#5c2a10,#c0651c)',
  },
  { id: 'pong', name: 'Pong', icon: '🏓', players: '2 oyuncu', min: 2, max: 2, available: false, bg: 'linear-gradient(135deg,#3b1d5c,#6d2f9e)' },
  { id: 'snake', name: 'Yılan Arenası', icon: '🐍', players: '2–8 oyuncu', min: 2, max: 8, available: false, bg: 'linear-gradient(135deg,#17502e,#2c8f52)' },
  { id: 'quiz', name: 'Bilgi Yarışması', icon: '❓', players: '1–8 oyuncu', min: 1, max: 8, available: false, bg: 'linear-gradient(135deg,#5c3a10,#a8651c)' },
];

// Bilgisayarda klavye ve fareyle oynanan oyunlar. Telefon kumandası kullanmazlar;
// kart oyunun kendi sayfasını açar. Dosyaları docs/ klasöründe, GitHub Pages'ten yayınlanır.
export const PC_GAMES = [
  {
    id: 'doruktepe', name: 'Doruktepe: Şafak Nöbeti', icon: '🇹🇷', players: '1 oyuncu · klavye + fare · bilgisayarda',
    url: 'https://sametabbak.github.io/Parti-Konsol/doruktepe/',
    desc: 'Dağ karakolunda gece nöbeti. Yapay zekâlı arkadaşlarınla karakolu savun. İlk açılışta yaklaşık 35 MB indirilir.',
    bg: 'linear-gradient(135deg,#1b2440,#3a4f86)',
  },
];
