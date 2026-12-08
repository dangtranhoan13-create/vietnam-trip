/* Vietnam Trip Planner — Core Planner Module
 * Seam: consumes the deep Translate module via the injected createTranslateModule factory.
 */
export function bootPlanner({ createTranslateModule }) {
  let translate = null;
  /* =========================================================
     Model
     ========================================================= */
  const STORE_KEY = 'vn-trip-planner-2026-v1';
  const APP_BUILD = 'v16';
  const TYPES = {
    flight: { icon: '✈️', label: 'Flight', cat: 'transport', move: true, color: '#2563eb', dash: '8 8' },
    bus: { icon: '🚌', label: 'Bus', cat: 'transport', move: true, color: '#0891b2' },
    car: { icon: '🚗', label: 'Car / taxi', cat: 'transport', move: true, color: '#0d9488' },
    train: { icon: '🚆', label: 'Train', cat: 'transport', move: true, color: '#4f46e5' },
    motorbike: { icon: '🏍️', label: 'Motorbike', cat: 'transport', move: true, color: '#d97706' },
    boat: { icon: '⛴️', label: 'Boat', cat: 'transport', move: true, color: '#0284c7' },
    hotel: { icon: '🏨', label: 'Stay', cat: 'stay', color: '#7c3aed' },
    food: { icon: '🍜', label: 'Food', cat: 'food', color: '#ea580c' },
    activity: { icon: '📍', label: 'Activity', cat: 'activity', color: '#0f766e' },
    other: { icon: '🧾', label: 'Other', cat: 'other', color: '#64748b' },
  };
  const CATS = {
    transport: { label: 'Transport', color: '#2563eb' },
    stay: { label: 'Stay', color: '#7c3aed' },
    food: { label: 'Food', color: '#ea580c' },
    activity: { label: 'Activities', color: '#0f766e' },
    other: { label: 'Other', color: '#64748b' },
  };
  const PALETTE = ['#0f766e', '#e76f51', '#2563eb', '#a855f7', '#db2777', '#ca8a04', '#0891b2', '#65a30d'];

  const uid = () => Math.random().toString(36).slice(2, 9);

  function sample() {
    const C = (amount, currency = 'VND', per = 'person') => ({ amount, currency, per, payer: 'p1', split: [] });
    const I = (date, type, title, o = {}) => Object.assign({
      id: uid(), date, type, title, time: '', endDate: '', endTime: '', from: '', to: '', via: [], place: '',
      note: '', booking: '', cost: C(0), estimate: true
    }, o);
    const items = [
      // 18 Dec
      I('2026-12-18', 'flight', 'Vietjet TPE → Sài Gòn', {
        time: '19:00', endTime: '20:00', from: 'tpe', to: 'sgn', cost: C(10000, 'NTD'), estimate: false,
        note: 'Times as given (19:00 → 20:00). TPE is UTC+8, Vietnam UTC+7 — double-check the arrival time on the ticket.'
      }),
      I('2026-12-18', 'food', 'Quick dinner near the airport — bánh mì / phở', { time: '20:45', place: 'sgn', cost: C(120000) }),
      I('2026-12-18', 'car', 'Overnight sleeper limousine to Buôn Ma Thuột', {
        time: '22:30', endDate: '2026-12-19', endTime: '06:00', from: 'sgn', to: 'bmt', cost: C(400000),
        note: '~350 km, 7–8 h. Phương Trang (Futa) sleeper or a private car. Book a few days ahead.'
      }),
      // 19 Dec
      I('2026-12-19', 'hotel', 'Hotel in Buôn Ma Thuột (2 rooms × 2 nights)', {
        time: '07:00', endDate: '2026-12-21', endTime: '08:00', place: 'bmt', cost: C(2400000, 'VND', 'group'),
        note: 'Estimate 600k ₫ / room / night. Ask for early check-in after the night car.'
      }),
      I('2026-12-19', 'activity', 'World Coffee Museum & Trung Nguyên Coffee Village', { time: '10:00', place: 'bmt', cost: C(100000) }),
      I('2026-12-19', 'food', 'Dinner: bún đỏ, gà nướng cơm lam', { time: '18:30', place: 'bmt', cost: C(150000) }),
      // 20 Dec
      I('2026-12-20', 'car', 'Private car day trip — waterfalls & Buôn Đôn', {
        time: '08:00', endTime: '17:00', from: 'bmt', to: 'drn', via: [], cost: C(1200000, 'VND', 'group'),
        note: '7-seat car with driver for the whole day.'
      }),
      I('2026-12-20', 'activity', 'Dray Nur & Dray Sáp waterfalls', { time: '09:00', place: 'drn', cost: C(60000) }),
      I('2026-12-20', 'activity', 'Buôn Đôn — elephant village & suspension bridge', { time: '14:00', place: 'bdo', cost: C(60000) }),
      // 21 Dec
      I('2026-12-21', 'flight', 'Flight Buôn Ma Thuột → Hà Nội', {
        time: '09:00', endTime: '11:00', from: 'bmt', to: 'han', cost: C(1800000),
        note: 'Vietjet / Vietnam Airlines / Bamboo. A morning flight leaves time in Hà Nội before the night bus.'
      }),
      I('2026-12-21', 'activity', 'Old Quarter walk · Hoàn Kiếm Lake · egg coffee', { time: '13:30', place: 'han', cost: C(100000) }),
      I('2026-12-21', 'food', 'Dinner: bún chả + phở', { time: '18:00', place: 'han', cost: C(150000) }),
      I('2026-12-21', 'bus', 'Sleeper bus Hà Nội → Hà Giang', { time: '21:00', endDate: '2026-12-22', endTime: '04:00', from: 'han', to: 'hgg', cost: C(300000) }),
      // 22–26 Dec: Hà Giang loop — added by applyHaGiangLoop()
      // 27 Dec
      I('2026-12-27', 'food', 'Breakfast in the Old Quarter after the night bus', { time: '05:30', place: 'han', cost: C(80000) }),
      I('2026-12-27', 'other', 'Souvenirs: coffee, tea, snacks', { time: '07:00', place: 'han', cost: C(500000) }),
      I('2026-12-27', 'flight', 'Flight Hà Nội → Taipei', {
        time: '12:00', endTime: '16:00', from: 'han', to: 'tpe', cost: C(7500, 'NTD'), estimate: false,
        note: 'Flight time TBD — update when booked.'
      }),
    ];
    const st = {
      version: 1,
      title: 'Vietnam Winter Trip',
      subtitle: 'Taipei → Sài Gòn → Buôn Ma Thuột → Hà Nội → Hà Giang',
      startDate: '2026-12-18', endDate: '2026-12-27',
      rates: { vndPerNtd: 810, ntdPerUsd: 32 },
      people: [
        { id: 'p1', name: 'Me', color: PALETTE[0] },
        { id: 'p2', name: 'Traveler 2', color: PALETTE[1] },
        { id: 'p3', name: 'Traveler 3', color: PALETTE[2] },
        { id: 'p4', name: 'Traveler 4', color: PALETTE[3] },
      ],
      places: {
        tpe: { name: 'Taipei Taoyuan (TPE)', short: 'TPE', lat: 25.0797, lng: 121.2342, tz: 'Asia/Taipei', major: true, label: true },
        sgn: { name: 'Hồ Chí Minh City (SGN)', short: 'SGN', lat: 10.8188, lng: 106.6519, major: true, label: true },
        bmt: { name: 'Buôn Ma Thuột', short: 'BMT', lat: 12.6667, lng: 108.0378, major: true, label: true },
        drn: { name: 'Dray Nur Falls', short: 'Dray Nur', lat: 12.5367, lng: 107.8889 },
        bdo: { name: 'Buôn Đôn', short: 'Buôn Đôn', lat: 12.8920, lng: 107.7860 },
        lak: { name: 'Lắk Lake', short: 'Lắk', lat: 12.4100, lng: 108.1900 },
        han: { name: 'Hà Nội Old Quarter', short: 'HAN', lat: 21.0340, lng: 105.8500, major: true, label: true },
        hgg: { name: 'Hà Giang city', short: 'Hà Giang', lat: 22.8233, lng: 104.9836, major: true, label: true },
        qba: { name: 'Quản Bạ Heaven Gate', short: 'Quản Bạ', lat: 23.0660, lng: 104.9980 },
        ymi: { name: 'Yên Minh', short: 'Yên Minh', lat: 23.1200, lng: 105.1400 },
        dvn: { name: 'Đồng Văn', short: 'Đồng Văn', lat: 23.2786, lng: 105.3611, major: true },
        lcu: { name: 'Lũng Cú Flag Tower', short: 'Lũng Cú', lat: 23.3636, lng: 105.3164 },
        mpl: { name: 'Mã Pí Lèng Pass', short: 'Mã Pí Lèng', lat: 23.2246, lng: 105.4092 },
        mva: { name: 'Mèo Vạc', short: 'Mèo Vạc', lat: 23.1597, lng: 105.4089, major: true },
        dgi: { name: 'Du Già', short: 'Du Già', lat: 22.9300, lng: 105.2100 },
      },
      items,
      dayInfo: {
        '2026-12-18': { title: 'Fly to Sài Gòn · overnight car north', note: '' },
        '2026-12-19': { title: 'Buôn Ma Thuột · coffee capital', note: 'Rest in the morning after the night car.' },
        '2026-12-20': { title: 'Waterfalls & Buôn Đôn', note: '' },
        '2026-12-21': { title: 'Fly to Hà Nội · night bus to Hà Giang', note: 'Hà Nội ~15°C, Hà Giang 5–10°C at night — bring layers.' },
        '2026-12-27': { title: 'Hà Nội morning · fly home', note: 'Night bus arrives ~04:30. Be at Nội Bài airport 2.5 h before departure.' },
      },
      checklist: [
        ['Vietnam e-visa for Taiwan passports (evisa.gov.vn, ~US$25, 3–5 working days)', false],
        ['Passport valid 6+ months after 27 Dec', false],
        ['Book overnight car Sài Gòn → Buôn Ma Thuột (18 Dec)', false],
        ['Book flight Buôn Ma Thuột → Hà Nội (21 Dec)', false],
        ['Rent motorbikes in Hà Giang for 22–26 Dec + book both sleeper buses', false],
        ['Driving licence valid in Vietnam (a Taiwan licence alone is not)', false],
        ['Book homestays: Yên Minh, Lô Lô Chải, Đồng Văn, Mèo Vạc', false],
        ['Confirm HAN → TPE flight time (27 Dec)', false],
        ['eSIM / Viettel SIM + Grab app installed', false],
        ['Cash in VND + one card without foreign fees', false],
        ['Warm jacket, gloves, rain poncho for Hà Giang', false],
        ['Travel insurance that covers riding as a motorbike passenger', false],
      ].map(([text, done]) => ({ id: uid(), text, done })),
    };
    applyHaGiangLoop(st, '2026-12-22');
    return st;
  }

  /* Hà Giang 5-day / 4-night self-drive loop (~440 km). Replaces everything on the 5 loop days. */
  function applyHaGiangLoop(st, start) {
    const PL = {
      hgg: { name: 'Hà Giang city', short: 'Hà Giang', lat: 22.8233, lng: 104.9836, major: true, label: true },
      han: { name: 'Hà Nội Old Quarter', short: 'HAN', lat: 21.0340, lng: 105.8500, major: true, label: true },
      bsum: { name: 'Bắc Sum Pass', short: 'Bắc Sum', lat: 22.9560, lng: 104.9750 },
      qba: { name: 'Quản Bạ Heaven Gate & Twin Mountains', short: 'Quản Bạ', lat: 23.0660, lng: 104.9980 },
      cty: { name: 'Cán Tỷ', short: 'Cán Tỷ', lat: 23.0480, lng: 105.0750 },
      ymi: { name: 'Yên Minh', short: 'Yên Minh', lat: 23.1200, lng: 105.1400, major: true },
      tma: { name: 'Thẩm Mã Pass', short: 'Thẩm Mã', lat: 23.1720, lng: 105.2050 },
      pca: { name: 'Phố Cáo', short: 'Phố Cáo', lat: 23.1870, lng: 105.1950 },
      sla: { name: 'Sủng Là Valley', short: 'Sủng Là', lat: 23.2330, lng: 105.2560 },
      lcu: { name: 'Lũng Cú Flag Tower', short: 'Lũng Cú', lat: 23.3636, lng: 105.3164 },
      llc: { name: 'Lô Lô Chải village', short: 'Lô Lô Chải', lat: 23.3590, lng: 105.3200, major: true },
      cbac: { name: 'Northernmost Point (Điểm Cực Bắc)', short: 'Cực Bắc', lat: 23.3920, lng: 105.3260 },
      dvn: { name: 'Đồng Văn Old Quarter', short: 'Đồng Văn', lat: 23.2786, lng: 105.3611, major: true },
      mpl: { name: 'Mã Pí Lèng Pass', short: 'Mã Pí Lèng', lat: 23.2246, lng: 105.4092 },
      tsan: { name: 'Nho Quế River · Tu Sản Canyon', short: 'Nho Quế', lat: 23.2330, lng: 105.4230 },
      mva: { name: 'Mèo Vạc', short: 'Mèo Vạc', lat: 23.1597, lng: 105.4089, major: true },
      mdue: { name: 'Mậu Duệ', short: 'Mậu Duệ', lat: 23.0080, lng: 105.2830 },
      dgi: { name: 'Du Già Waterfall', short: 'Du Già', lat: 22.9300, lng: 105.2100 },
      bme: { name: 'Bắc Mê', short: 'Bắc Mê', lat: 22.7380, lng: 105.3500 },
    };
    st.places = st.places || {};
    Object.entries(PL).forEach(([k, p]) => { if (!st.places[k]) st.places[k] = p; else if (p.major) st.places[k].major = true; });

    const d = n => addDays(start, n);
    const payer = ((st.people || [])[0] || {}).id || 'p1';
    const C = (amount, per = 'person') => ({ amount, currency: 'VND', per, payer, split: [] });
    const I = (n, type, title, o = {}) => Object.assign({
      id: uid(), date: d(n), type, title, time: '', endDate: '', endTime: '', from: '', to: '', via: [], place: '',
      note: '', booking: '', cost: C(0), estimate: true
    }, o);
    const BIKE = 300000, MEALS = 250000, STAY = 250000;
    const ride = (n, title, from, to, via, note, time = '08:00', endTime = '16:30') =>
      I(n, 'motorbike', title, { time, endTime, from, to, via, note: note + ' · Motorbike rental 300,000 ₫/day.', cost: C(BIKE) });
    const meals = (n, title, place) => I(n, 'food', title, { time: '12:00', place, cost: C(MEALS) });
    const stay = (n, title, place) => I(n, 'hotel', title, {
      time: '17:30', endDate: d(n + 1), endTime: '08:00', place, cost: C(STAY),
      note: 'Estimate ~250,000 ₫ / person / night.'
    });

    const items = [
      // Loop day 1
      I(0, 'other', 'Pick up motorbikes in Hà Giang city', {
        time: '07:30', place: 'hgg',
        note: 'Check brakes, tyres, lights & horn; photograph the bike. Ask for helmets, raincoats and a phone holder.'
      }),
      I(0, 'other', 'Fuel for the whole loop (~440 km)', {
        time: '07:45', place: 'hgg', cost: C(250000),
        note: '≈ 11–12 L per bike. Fill up whenever you can — few stations between Đồng Văn and Mèo Vạc.'
      }),
      ride(0, 'Loop 1 · Hà Giang → Quản Bạ → Yên Minh (~95 km)', 'hgg', 'ymi', ['bsum', 'qba', 'cty'],
        'QL4C Happiness Road: Bắc Sum pass → Quản Bạ Heaven Gate & Twin Mountains (Núi Đôi) → Cán Tỷ → Yên Minh pine forest'),
      I(0, 'activity', 'Quản Bạ Heaven Gate & Twin Mountains viewpoint', { time: '10:30', place: 'qba' }),
      meals(0, 'Lunch in Quản Bạ · dinner in Yên Minh', 'ymi'),
      stay(0, 'Homestay in Yên Minh', 'ymi'),
      // Loop day 2
      ride(1, 'Loop 2 · Yên Minh → Lũng Cú → Lô Lô Chải (~85 km)', 'ymi', 'llc', ['tma', 'pca', 'sla', 'lcu'],
        'Thẩm Mã pass → Phố Cáo → Sủng Là valley → north to the Lũng Cú flag tower'),
      I(1, 'activity', 'Sủng Là valley & Phố Cáo village', { time: '10:30', place: 'sla' }),
      I(1, 'activity', 'Lũng Cú Flag Tower at sunset', { time: '15:30', place: 'lcu', cost: C(25000), note: 'Climb to the flag — great view over the border valleys.' }),
      meals(1, 'Lunch on the road · dinner at the homestay', 'llc'),
      stay(1, 'Lô Lô Chải village homestay', 'llc'),
      // Loop day 3
      ride(2, 'Loop 3 · Lô Lô Chải → Northernmost Point → Đồng Văn (~30–35 km)', 'llc', 'dvn', ['cbac'],
        'Short riding day. Scenic border back road south to Đồng Văn', '08:00', '12:00'),
      I(2, 'activity', 'Northernmost Point of Vietnam (Điểm Cực Bắc)', { time: '08:30', place: 'cbac', note: '~3 km from the flag tower.' }),
      I(2, 'activity', 'Đồng Văn Old Quarter — evening walk', { time: '16:00', place: 'dvn' }),
      meals(2, 'Lunch + Christmas Eve dinner in Đồng Văn', 'dvn'),
      stay(2, 'Homestay / hotel in Đồng Văn', 'dvn'),
      // Loop day 4
      ride(3, 'Loop 4 · Đồng Văn → Mã Pí Lèng → Nho Quế → Mèo Vạc (~55–85 km)', 'dvn', 'mva', ['mpl', 'tsan'],
        'QL4C over Mã Pí Lèng pass, descend via Xín Cái / Tà Làng to the river, then rejoin QL4C to Mèo Vạc'),
      I(3, 'activity', 'Mã Pí Lèng Pass viewpoints', { time: '09:00', place: 'mpl', note: 'Best in the morning light.' }),
      I(3, 'boat', 'Boat through Tu Sản Canyon on the Nho Quế River', { time: '13:00', place: 'tsan', cost: C(150000) }),
      meals(3, 'Lunch by the river · Christmas dinner in Mèo Vạc', 'mva'),
      stay(3, 'Homestay in Mèo Vạc', 'mva'),
      // Loop day 5
      ride(4, 'Loop 5 · Mèo Vạc → Du Già → Hà Giang (~110 km)', 'mva', 'hgg', ['mdue', 'dgi', 'bme'],
        'DT176 south via Mậu Duệ to Du Già, then Bắc Mê back to Hà Giang city. Longest day — leave early', '07:30', '17:00'),
      I(4, 'activity', 'Du Già Waterfall — swim & lunch in the valley', { time: '11:30', place: 'dgi', cost: C(20000) }),
      meals(4, 'Lunch in Du Già · dinner in Hà Giang', 'hgg'),
      I(4, 'other', 'Return motorbikes', { time: '17:30', place: 'hgg' }),
      I(4, 'bus', 'Night sleeper bus Hà Giang → Hà Nội', {
        time: '20:30', endDate: d(5), endTime: '04:30', from: 'hgg', to: 'han', cost: C(300000),
        note: 'Arrives early on flight day — pick a bus that reaches Hà Nội by ~05:00.'
      }),
    ];
    const titles = [
      'Hà Giang Loop 1 · Quản Bạ → Yên Minh (~95 km)',
      'Loop 2 · Yên Minh → Lũng Cú → Lô Lô Chải (~85 km)',
      'Loop 3 · Northernmost Point → Đồng Văn · Christmas Eve',
      'Loop 4 · Mã Pí Lèng → Nho Quế → Mèo Vạc · Christmas',
      'Loop 5 · Du Già → Hà Giang (~110 km) · night bus',
    ];
    const notes = [
      'Self-drive: a Taiwan licence alone is not valid in Vietnam — check licence + insurance. Nights 5–10°C: jacket, gloves, rain poncho.',
      'Lô Lô Chải homestays are small — book ahead.',
      'Easy riding day — rest and enjoy Đồng Văn.',
      'Merry Christmas 🎄',
      'Longest ride of the loop. Shower / rest before the night bus.',
    ];
    const dates = [0, 1, 2, 3, 4].map(d);
    const removed = (st.items || []).filter(i => dates.includes(i.date));
    st.items = (st.items || []).filter(i => !dates.includes(i.date)).concat(items);
    st.dayInfo = st.dayInfo || {};
    dates.forEach((x, i) => st.dayInfo[x] = { title: titles[i], note: notes[i] });
    if (st.endDate < dates[4]) st.endDate = dates[4];
    st.flags = Object.assign({}, st.flags, { hgLoop: start });
    return removed;
  }

  function hasUndo() { try { return !!localStorage.getItem(STORE_KEY + '-undo'); } catch (e) { return false; } }
  function validCoords(p) {
    return !!p && p.lat !== '' && p.lng !== '' && p.lat != null && p.lng != null
      && Number.isFinite(+p.lat) && Number.isFinite(+p.lng)
      && Math.abs(+p.lat) <= 90 && Math.abs(+p.lng) <= 180;
  }
  function normalizeState(s) {
    if (!s) return s;
    (s.items || []).forEach(it => { if (!Array.isArray(it.attachments)) it.attachments = []; });
    if (!s.checklist) s.checklist = [];
    if (!s.places) s.places = {};
    Object.values(s.places).forEach(p => {
      if (!p || typeof p !== 'object') return;
      if (validCoords(p)) { p.lat = +p.lat; p.lng = +p.lng; }
    });
    if (!s.dayInfo) s.dayInfo = {};
    return s;
  }
  function load() {
    try { const raw = localStorage.getItem(STORE_KEY); if (raw) { const s = JSON.parse(raw); if (s && s.items && s.people) return normalizeState(s); } } catch (e) { }
    return null;
  }
  let saveTimer = null, cloudTimer = null, applyingRemote = false;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { }
      if (!applyingRemote) scheduleCloudPush();
    }, 150);
  }

  let S = load() || sample();
  normalizeState(S);
  const ui = {
    tab: 'plan', day: S.startDate, attachItemId: null,
    tripOpen: false, feesSub: 'summary', settingsSub: 'sync', calMode: 'grid',
    mapStyle: (() => { try { return localStorage.getItem(STORE_KEY + '-mapstyle-v2') || 'clean'; } catch (e) { return 'clean'; } })(),
    mapFilter: 'day', mapPlaceId: null,
  };

  /* Desktop panel sizes & right-edge map drawer state (saved to localStorage) */
  const LAYOUT_KEY = STORE_KEY + '-layout';
  const LAYOUT_DEF = { sidebarW: 290, mapW: 360, mapOpen: false };
  const layout = (() => {
    try {
      const raw = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        return {
          sidebarW: Number.isFinite(+raw.sidebarW) ? Math.max(210, Math.min(520, +raw.sidebarW)) : LAYOUT_DEF.sidebarW,
          mapW: Number.isFinite(+raw.mapW) ? Math.max(260, Math.min(800, +raw.mapW)) : LAYOUT_DEF.mapW,
          mapOpen: typeof raw.mapOpen === 'boolean' ? raw.mapOpen : LAYOUT_DEF.mapOpen,
        };
      }
    } catch (e) { }
    return Object.assign({}, LAYOUT_DEF);
  })();
  function saveLayout() {
    try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); } catch (e) { }
  }
  function applyPanelLayout() {
    const root = document.documentElement;
    root.style.setProperty('--sidebar-w', layout.sidebarW + 'px');
    root.style.setProperty('--map-w', layout.mapW + 'px');
    const vp = $('#view-plan');
    if (vp) vp.classList.toggle('map-collapsed', !layout.mapOpen);
  }
  function setPlanMapOpen(open) {
    layout.mapOpen = !!open;
    saveLayout();
    applyPanelLayout();
    if (layout.mapOpen && ui.tab === 'plan') {
      lastFitDay = null;
      setTimeout(() => {
        if (map) { map.invalidateSize(); renderMap(); }
      }, 60);
    }
  }
  function initPanelResizers() {
    document.querySelectorAll('.panel-resizer').forEach(handle => {
      const kind = handle.dataset.resize;
      handle.addEventListener('dblclick', () => {
        if (kind === 'sidebar') layout.sidebarW = LAYOUT_DEF.sidebarW;
        else layout.mapW = LAYOUT_DEF.mapW;
        applyPanelLayout();
        saveLayout();
        if (map && isMapVisible()) map.invalidateSize();
        toast('Panel size reset ✔', 1800);
      });
      handle.addEventListener('pointerdown', ev => {
        if (window.innerWidth <= 760) return;
        ev.preventDefault();
        handle.setPointerCapture(ev.pointerId);
        handle.classList.add('dragging');
        document.body.classList.add('resizing');
        const startSidebar = layout.sidebarW, startMap = layout.mapW;
        const onMove = e => {
          const vw = window.innerWidth;
          if (kind === 'sidebar') {
            const maxW = Math.min(520, vw - (layout.mapOpen ? layout.mapW + 280 : 320));
            layout.sidebarW = Math.round(Math.max(210, Math.min(Math.max(220, maxW), e.clientX)));
          } else {
            const maxW = Math.min(Math.round(vw * 0.65), vw - layout.sidebarW - 260);
            layout.mapW = Math.round(Math.max(260, Math.min(Math.max(280, maxW), vw - e.clientX)));
          }
          applyPanelLayout();
          if (kind === 'map' && map && isMapVisible()) map.invalidateSize();
        };
        const onUp = () => {
          handle.classList.remove('dragging');
          document.body.classList.remove('resizing');
          handle.removeEventListener('pointermove', onMove);
          handle.removeEventListener('pointerup', onUp);
          handle.removeEventListener('pointercancel', onUp);
          if (layout.sidebarW !== startSidebar || layout.mapW !== startMap) {
            saveLayout();
            if (map && isMapVisible()) map.invalidateSize();
            toast('Panel layout saved ✔', 1800);
          }
        };
        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp);
        handle.addEventListener('pointercancel', onUp);
      });
    });
  }

  /* =========================================================
     IndexedDB tickets + PWA + Firebase PIN sync
     ========================================================= */
  const SYNC_CFG_KEY = 'vn-trip-planner-sync-cfg';
  const DIRTY_KEY = STORE_KEY + '-dirty';
  const THEME_KEY = STORE_KEY + '-theme';
  const DEVICE_ID = (() => {
    try {
      let id = localStorage.getItem(STORE_KEY + '-device');
      if (!id) { id = uid() + uid(); localStorage.setItem(STORE_KEY + '-device', id); }
      return id;
    } catch (e) { return uid(); }
  })();
  let toastTimer = null;
  function toast(msg, ms = 2600) {
    const el = $('#toast'); if (!el) return;
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), ms);
  }
  function isDirty() { try { return localStorage.getItem(DIRTY_KEY) === '1'; } catch (e) { return false; } }
  function setDirty(v) { try { if (v) localStorage.setItem(DIRTY_KEY, '1'); else localStorage.removeItem(DIRTY_KEY); } catch (e) { } }
  function getTheme() { try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch (e) { return 'auto'; } }
  function applyTheme(t) {
    const v = (t === 'light' || t === 'dark') ? t : 'auto';
    try { localStorage.setItem(THEME_KEY, v); } catch (e) { }
    if (v === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', v);
  }
  applyTheme(getTheme());

  const IDB_NAME = 'vn-trip-files-v1';
  function openFilesDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('files')) req.result.createObjectStore('files'); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  function idbOp(mode, fn) {
    return openFilesDB().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction('files', mode);
      const store = tx.objectStore('files');
      const req = fn(store);
      tx.oncomplete = () => resolve(req && 'result' in req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
    }));
  }
  function filePut(id, rec) { return idbOp('readwrite', s => s.put(rec, id)); }
  function fileGet(id) { return idbOp('readonly', s => s.get(id)); }
  function fileDel(id) { return idbOp('readwrite', s => s.delete(id)); }
  function blobToDataUrl(blob) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
  }
  /* Compress oversized phone photos (>1.5 MB / >2000px) so QR codes stay crisp
     while staying fast on 4G and well under Firebase Storage's 12 MB limit. */
  async function prepareTicketBlob(file) {
    if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return file;
    if (file.size <= 1_500_000) return file;
    try {
      const bmp = await createImageBitmap(file);
      const max = 2000;
      const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * scale));
      const h = Math.max(1, Math.round(bmp.height * scale));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(bmp, 0, 0, w, h);
      if (bmp.close) bmp.close();
      const out = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.85));
      if (out && out.size < file.size) return out;
    } catch (e) { }
    return file;
  }
  async function makeThumb(file) {
    if (!file.type.startsWith('image/')) return '';
    try {
      const bmp = await createImageBitmap(file);
      const max = 240, scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(bmp, 0, 0, w, h);
      if (bmp.close) bmp.close();
      return c.toDataURL('image/jpeg', 0.72);
    } catch (e) { return ''; }
  }
  function attOf(it) { return (it && it.attachments) || []; }
  function totalTicketsCount() { return (S.items || []).reduce((n, it) => n + attOf(it).length, 0); }

  const syncState = { status: 'local', error: '', cfg: null, unsub: null, fb: null, fbKey: '', lastSyncAt: 0 };
  const tileState = { count: null, busy: false, done: 0, total: 0, fail: 0 };
  let deferredInstallPrompt = null;
  let vaultObjectUrls = [];
  let openVaultItemId = null;

  function loadSyncCfg() {
    try { return JSON.parse(localStorage.getItem(SYNC_CFG_KEY) || 'null'); } catch (e) { return null; }
  }
  function saveSyncCfg(cfg) {
    try {
      if (cfg) localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(cfg));
      else localStorage.removeItem(SYNC_CFG_KEY);
    } catch (e) { }
  }
  function setSyncStatus(status, error) {
    syncState.status = status; syncState.error = error || '';
    const el = $('#syncPill'); if (!el) return;
    const queued = status === 'offline' && syncState.cfg && isDirty();
    el.className = 'sync-pill' + (status === 'live' ? ' live' : (status === 'error' ? ' err' : (queued ? ' queued' : '')));
    el.textContent = status === 'live' ? 'Live sync' : status === 'connecting' ? 'Connecting…' : status === 'error' ? 'Sync error' : queued ? 'Offline (queued)' : status === 'offline' ? 'Offline' : 'Local';
    el.title = error || (status === 'live' ? 'Changes sync live between phone and laptop' : queued ? 'Edits saved locally — will sync automatically when back online' : 'Saved on this device. Click to configure Cloud sync.');
    const stEl = $('#syncStatusText');
    if (stEl) stEl.innerHTML = `Status: <b>${esc(syncState.status)}</b>${syncState.error ? ' — ' + esc(syncState.error) : ''}${isDirty() && syncState.cfg ? ' · <i>pending offline edits</i>' : ''}`;
  }
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if ([...document.scripts].some(s => s.src === src)) { resolve(); return; }
      const el = document.createElement('script'); el.src = src; el.onload = resolve; el.onerror = () => reject(new Error('Could not load ' + src));
      document.head.appendChild(el);
    });
  }
  async function ensureFirebase() {
    if (window.firebase && firebase.firestore && firebase.storage) return;
    const v = '10.14.1';
    await loadScript(`https://www.gstatic.com/firebasejs/${v}/firebase-app-compat.js`);
    await loadScript(`https://www.gstatic.com/firebasejs/${v}/firebase-firestore-compat.js`);
    await loadScript(`https://www.gstatic.com/firebasejs/${v}/firebase-storage-compat.js`);
  }
  function pinId(pin) { return String(pin || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64); }
  function stripCloud(state) {
    const clone = JSON.parse(JSON.stringify(state));
    (clone.items || []).forEach(it => (it.attachments || []).forEach(a => { delete a.dataUrl; }));
    return clone;
  }
  function scheduleCloudPush() {
    if (!syncState.cfg) return;
    setDirty(true);
    if (!navigator.onLine || !syncState.fb) {
      setSyncStatus('offline', 'Changes saved locally — will sync when online');
      return;
    }
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(pushCloud, 600);
  }
  async function pushCloud() {
    if (!syncState.fb || !syncState.cfg || applyingRemote) return;
    const pin = pinId(syncState.cfg.pin);
    if (pin.length < 6) return;
    if (!navigator.onLine) {
      setDirty(true);
      setSyncStatus('offline', 'Changes saved locally — will sync when online');
      return;
    }
    try {
      await syncState.fb.db.collection('trips').doc(pin).set({
        json: JSON.stringify(stripCloud(S)),
        updatedAt: Date.now(),
        updatedBy: DEVICE_ID,
      });
      setDirty(false);
      syncState.lastSyncAt = Date.now();
      setSyncStatus('live');
    } catch (e) {
      setDirty(true);
      setSyncStatus('error', e.message);
    }
  }
  async function uploadFileCloud(att, blob) {
    if (!syncState.fb || !syncState.fb.storage || !syncState.cfg || !syncState.cfg.storageBucket || !navigator.onLine) return false;
    const pin = pinId(syncState.cfg.pin);
    const path = `trips/${pin}/${att.id}`;
    const task = syncState.fb.storage.ref(path).put(blob, { contentType: att.type || blob.type || 'application/octet-stream' });
    await Promise.race([
      task,
      new Promise((_, rej) => setTimeout(() => { try { task.cancel(); } catch (e) { } rej(new Error('Storage upload timeout')); }, 12000)),
    ]);
    att.storagePath = path;
    try { att.url = await syncState.fb.storage.ref(path).getDownloadURL(); } catch (e) { }
    return true;
  }
  async function syncPendingAttachments() {
    if (!syncState.fb || !syncState.cfg || !navigator.onLine) return 0;
    let uploaded = 0;
    for (const it of S.items || []) {
      for (const att of it.attachments || []) {
        if (att.storagePath) continue;
        try {
          const rec = await fileGet(att.id);
          if (rec && rec.blob) {
            const ok = await uploadFileCloud(att, rec.blob);
            if (ok) uploaded++;
          }
        } catch (e) { console.warn('pending upload', e); }
      }
    }
    if (uploaded > 0) {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { }
      await pushCloud();
      toast(`Synced ${uploaded} offline ticket${uploaded > 1 ? 's' : ''} to cloud ✔`);
    }
    return uploaded;
  }
  async function downloadFileCloud(att) {
    if (!att) return null;
    if (att.url) {
      try { const res = await fetch(att.url); if (res.ok) return await res.blob(); } catch (e) { }
    }
    if (syncState.fb && syncState.fb.storage && att.storagePath) {
      const url = await syncState.fb.storage.ref(att.storagePath).getDownloadURL();
      att.url = url;
      const res = await fetch(url); if (res.ok) return await res.blob();
    }
    return null;
  }
  async function connectSync(cfg, opts = {}) {
    const pin = pinId(cfg && cfg.pin);
    if (!cfg || !cfg.apiKey || !cfg.projectId || pin.length < 6) {
      throw new Error('Need Firebase web config + a PIN of at least 6 letters/numbers');
    }
    if (!navigator.onLine) {
      syncState.cfg = Object.assign({}, cfg, { pin });
      saveSyncCfg(syncState.cfg);
      setSyncStatus('offline', 'Saved sync settings — will connect when online');
      return;
    }
    setSyncStatus('connecting');
    await ensureFirebase();
    const nextKey = [cfg.apiKey, cfg.projectId, cfg.storageBucket].join('|');
    if (syncState.unsub) { syncState.unsub(); syncState.unsub = null; }
    if (firebase.apps.length && syncState.fbKey !== nextKey) {
      await Promise.all(firebase.apps.map(a => a.delete().catch(() => { })));
    }
    if (!firebase.apps.length) {
      firebase.initializeApp({
        apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId,
        storageBucket: cfg.storageBucket, messagingSenderId: cfg.messagingSenderId, appId: cfg.appId,
      });
      syncState.fbKey = nextKey;
    }
    let storage = null;
    try {
      if (cfg.storageBucket) {
        storage = firebase.storage();
        if (storage.setMaxUploadRetryTime) storage.setMaxUploadRetryTime(10000);
        if (storage.setMaxOperationRetryTime) storage.setMaxOperationRetryTime(10000);
      }
    } catch (e) { }
    syncState.fb = { db: firebase.firestore(), storage };
    syncState.cfg = Object.assign({}, cfg, { pin });
    saveSyncCfg(syncState.cfg);
    const ref = syncState.fb.db.collection('trips').doc(pin);
    const snap = await ref.get();
    if (snap.exists) {
      const data = snap.data() || {};
      let shouldPushLocal = false;
      if (!opts.manual && isDirty()) {
        shouldPushLocal = true;
      } else if (opts.manual && localStorage.getItem(STORE_KEY) && data.json) {
        const loadCloud = confirm('Cloud already has a trip saved under this PIN.\n\nOK = Load the Cloud trip onto this device\nCancel = Keep this device’s trip and upload it to Cloud');
        shouldPushLocal = !loadCloud;
      }
      if (shouldPushLocal) {
        await pushCloud();
      } else if (data.json) {
        applyingRemote = true;
        try {
          const remote = JSON.parse(data.json);
          if (remote.items && remote.people) {
            S = normalizeState(Object.assign(sample(), remote));
            ui.day = S.startDate;
            localStorage.setItem(STORE_KEY, JSON.stringify(S));
            setDirty(false);
          }
        } finally { applyingRemote = false; }
      }
    } else {
      await pushCloud();
    }
    syncState.unsub = ref.onSnapshot(doc => {
      if (!doc.exists) return;
      const data = doc.data() || {};
      if (data.updatedBy === DEVICE_ID) { setSyncStatus('live'); return; }
      if (!data.json) return;
      let remote = null;
      try {
        remote = JSON.parse(data.json);
      } catch (e) { setSyncStatus('error', e.message); return; }
      if (!remote || !remote.items || !remote.people) return;
      applyingRemote = true;
      try {
        S = normalizeState(Object.assign(sample(), remote));
        try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { }
        setDirty(false);
        lastFitDay = null;
        setSyncStatus('live');
        try { renderAll(); } catch (e) { console.warn('renderAll after sync', e); }
      } finally { applyingRemote = false; }
    }, err => setSyncStatus('error', err.message));
    setSyncStatus('live');
    try { renderAll(); } catch (e) { console.warn('renderAll after connect', e); }
    syncPendingAttachments().catch(() => { });
  }
  async function pullCloudNow() {
    if (!syncState.fb || !syncState.cfg) { toast('Connect Cloud sync first'); return; }
    const pin = pinId(syncState.cfg.pin);
    const snap = await syncState.fb.db.collection('trips').doc(pin).get();
    if (!snap.exists || !(snap.data() || {}).json) { toast('No cloud backup found for this PIN yet'); return; }
    applyingRemote = true;
    try {
      const remote = JSON.parse(snap.data().json);
      if (remote.items && remote.people) {
        S = normalizeState(Object.assign(sample(), remote));
        try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { }
        setDirty(false);
        lastFitDay = null;
        renderAll();
        toast('Pulled latest plan from cloud ✔');
      }
    } finally { applyingRemote = false; }
  }
  function disconnectSync() {
    if (syncState.unsub) { syncState.unsub(); syncState.unsub = null; }
    syncState.fb = null; syncState.cfg = null; saveSyncCfg(null); setDirty(false);
    setSyncStatus(navigator.onLine ? 'local' : 'offline');
    renderAll();
    toast('Cloud sync disconnected');
  }
  function encodeSyncPayload(obj) {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    bytes.forEach(b => bin += String.fromCharCode(b));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeSyncPayload(str) {
    const pad = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  async function copyPairingLink() {
    const cfg = syncState.cfg || loadSyncCfg();
    const hasSync = !!(cfg && cfg.apiKey && cfg.projectId && cfg.pin);
    const gk = translate.getKey();
    if (!hasSync && !gk) {
      alert('Add a Gemini API key (for Translate) or connect Cloud sync first, then copy the phone setup link.');
      return;
    }
    const payload = {};
    if (hasSync) {
      Object.assign(payload, {
        apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId,
        storageBucket: cfg.storageBucket, messagingSenderId: cfg.messagingSenderId, appId: cfg.appId,
        pin: pinId(cfg.pin),
      });
    }
    if (gk) payload.geminiKey = gk;
    const base = location.origin === 'null' ? location.href.split('#')[0] : (location.origin + location.pathname);
    const url = base + '#sync=' + encodeSyncPayload(payload);
    const label = hasSync && gk ? 'Sync + Translate API key' : hasSync ? 'Cloud sync' : 'Translate API key';
    try {
      await navigator.clipboard.writeText(url);
      toast(`Phone setup link copied (${label})! Open it on your phone ✔`, 3800);
    } catch (e) {
      prompt(`Copy this phone setup link (${label}) and open it on your phone:`, url);
    }
  }

  function destPlace(it) {
    if (!it) return null;
    if (typeOf(it).move) return place(it.to) || place(it.from);
    return place(it.place);
  }
  function mapsUrl(p) {
    if (!validCoords(p)) return '';
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent((+p.lat) + ',' + (+p.lng))}&travelmode=driving`;
  }
  function grabUrl(p) {
    if (!validCoords(p)) return '';
    return `grab://open?screenType=BOOKING&dropOffLatitude=${+p.lat}&dropOffLongitude=${+p.lng}`;
  }

  async function addTicketFiles(itemId, files) {
    const it = S.items.find(i => i.id === itemId); if (!it) return;
    it.attachments = it.attachments || [];
    toast(`Saving ${files.length} file${files.length > 1 ? 's' : ''}…`, 2500);
    const pendingCloud = [];
    let added = 0;
    for (const rawFile of files) {
      try {
        const prepared = await prepareTicketBlob(rawFile);
        const mime = prepared.type || rawFile.type || (/\.pdf$/i.test(rawFile.name) ? 'application/pdf' : 'application/octet-stream');
        /* Materialize into a standalone Blob so Android content:// File handles always save cleanly in IndexedDB. */
        const buf = await prepared.arrayBuffer();
        const safeBlob = new Blob([buf], { type: mime });
        const id = 'f' + uid() + uid();
        let thumb = '';
        try { thumb = await makeThumb(safeBlob); } catch (e) { }
        const att = { id, name: rawFile.name || 'ticket', type: mime, size: safeBlob.size, createdAt: Date.now(), thumb };
        await filePut(id, { blob: safeBlob, meta: att });
        it.attachments.push(att);
        pendingCloud.push({ att, blob: safeBlob });
        added++;
      } catch (err) {
        console.error('attach ticket failed', err);
        toast('Could not attach file: ' + (err && err.message ? err.message : 'read error'), 4000);
      }
    }
    if (!added) return;
    save(); renderAll();
    if ($('#editor').open && (editingId === itemId || $('#editForm').dataset.newId === itemId)) refreshAttachList(itemId);
    if ($('#vault').open && openVaultItemId === itemId) openVault(itemId);
    if (ui.mapPlaceId) openMapSheet(ui.mapPlaceId);
    toast(`Saved ${added} ticket${added > 1 ? 's' : ''} offline ✔`);
    /* Upload to Firebase Storage in background so slow/disabled Storage never blocks phone attachments. */
    if (pendingCloud.length && syncState.fb && syncState.fb.storage && navigator.onLine) {
      (async () => {
        let synced = 0;
        for (const p of pendingCloud) {
          try { if (await uploadFileCloud(p.att, p.blob)) synced++; } catch (e) { console.warn('cloud ticket upload skipped', e); }
        }
        if (synced > 0) {
          save(); renderAll();
          if ($('#editor').open && editingId === itemId) refreshAttachList(itemId);
          toast(`Ticket${synced > 1 ? 's' : ''} synced to cloud ☁️`);
        }
      })();
    }
  }
  async function removeTicket(itemId, fileId) {
    const it = S.items.find(i => i.id === itemId); if (!it) return;
    const target = (it.attachments || []).find(a => a.id === fileId);
    it.attachments = (it.attachments || []).filter(a => a.id !== fileId);
    try { await fileDel(fileId); } catch (e) { }
    if (target && target.storagePath && syncState.fb && syncState.fb.storage && navigator.onLine) {
      try { await syncState.fb.storage.ref(target.storagePath).delete(); } catch (e) { }
    }
    save(); renderAll();
    if ($('#editor').open) refreshAttachList(itemId);
    if ($('#vault').open && openVaultItemId === itemId) openVault(itemId);
  }
  async function openTicketBlob(att) {
    let rec = await fileGet(att.id);
    let blob = rec && rec.blob;
    if (!blob) {
      try { blob = await downloadFileCloud(att); if (blob) await filePut(att.id, { blob, meta: att }); } catch (e) { blob = null; }
    }
    if (!blob) { alert('Ticket file is not on this device yet. Connect sync while online to download it, or re-attach it.'); return; }
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function refreshAttachList(itemId) {
    const box = $('#attBox'); if (!box) return;
    const it = S.items.find(i => i.id === itemId);
    const list = attOf(it);
    if (!list.length) { box.innerHTML = '<p class="hint">No tickets yet. Photos and PDFs stay on this phone/laptop and sync when Cloud sync is on.</p>'; return; }
    box.innerHTML = list.map(a => `
  <div class="att">
    ${a.type.startsWith('image/') && a.thumb ? `<img src="${a.thumb}" alt="">` : `<div class="pdf">📄</div>`}
    <div class="grow"><b>${esc(a.name)}</b><div class="hint">${Math.round((a.size || 0) / 1024)} KB${a.storagePath ? ' · ☁️ synced' : ' · 📱 local'}</div></div>
    <button type="button" class="btn sm" data-action="open-ticket" data-item="${itemId}" data-file="${a.id}">Open</button>
    <button type="button" class="btn sm danger" data-action="del-ticket" data-item="${itemId}" data-file="${a.id}">✕</button>
  </div>`).join('');
  }
  function cleanupVaultUrls() {
    vaultObjectUrls.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) { } });
    vaultObjectUrls = [];
  }
  async function openVault(itemId) {
    const it = S.items.find(i => i.id === itemId); if (!it) return;
    cleanupVaultUrls();
    openVaultItemId = itemId;
    const body = $('#vaultBody');
    const list = attOf(it);
    body.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px">
  <div><h3>🎫 ${esc(it.title)}</h3><p class="muted" style="margin:2px 0 0">${fmtDay(it.date)}${it.time ? ' · ' + esc(it.time) : ''}${it.booking ? ' · Ref: <b>' + esc(it.booking) + '</b>' : ''}</p></div>
  <button type="button" class="btn sm primary" data-action="pick-ticket" data-id="${itemId}">+ Attach</button>
    </div>`;
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'No tickets attached yet. Tap "+ Attach" to add a boarding pass, QR screenshot, or PDF.';
      body.appendChild(empty);
    }
    for (const a of list) {
      let rec = null; try { rec = await fileGet(a.id); } catch (e) { }
      let blob = rec && rec.blob;
      if (!blob && navigator.onLine) {
        try {
          blob = await downloadFileCloud(a);
          if (blob) await filePut(a.id, { blob, meta: a });
        } catch (e) { }
      }
      const row = document.createElement('div');
      row.className = 'att';
      row.innerHTML = `<div class="grow"><b>${esc(a.name)}</b><div class="hint">${Math.round((a.size || 0) / 1024)} KB · ${blob ? '✓ Offline ready' : '☁️ Cloud only (needs signal)'}</div></div>
    <button class="btn sm" data-action="open-ticket" data-item="${itemId}" data-file="${a.id}">Open</button>
    <button class="btn sm danger" data-action="del-ticket" data-item="${itemId}" data-file="${a.id}" title="Remove">✕</button>`;
      body.appendChild(row);
      if (a.type.startsWith('image/')) {
        const img = document.createElement('img'); img.className = 'shot'; img.alt = a.name;
        if (blob) {
          const u = URL.createObjectURL(blob);
          vaultObjectUrls.push(u);
          img.src = u;
        } else if (a.thumb) {
          img.src = a.thumb;
        }
        if (img.src) body.appendChild(img);
      }
    }
    const foot = document.createElement('div');
    foot.className = 'dlg-foot';
    foot.innerHTML = `<button class="btn sm" data-action="all-tickets">All tickets</button><button class="btn sm" data-action="edit-from-vault" data-id="${itemId}">✏️ Edit item</button><span class="sp"></span><button class="btn" data-action="close-vault">Close</button>`;
    body.appendChild(foot);
    if (!$('#vault').open) $('#vault').showModal();
  }
  function openAllTicketsVault() {
    cleanupVaultUrls();
    openVaultItemId = null;
    const body = $('#vaultBody');
    const withTickets = S.items.filter(it => attOf(it).length > 0).sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1);
    let h = `<h3>🎫 Ticket Vault</h3><p class="muted" style="margin:2px 0 12px">${totalTicketsCount()} file(s) attached across ${withTickets.length} item(s). Stored offline in IndexedDB.</p>`;
    if (!withTickets.length) {
      h += `<div class="empty">No tickets attached yet.<br>Open any flight, bus, or hotel item and attach screenshots or PDFs so you can pull them up offline at check-in.</div>`;
    } else {
      withTickets.forEach(it => {
        const t = typeOf(it);
        h += `<div class="vault-group">
      <div class="vault-group-head">
        <div><div class="kicker">Day ${dayNo(it.date)} · ${fmtDay(it.date)} ${esc(it.time)}</div><b>${t.icon} ${esc(it.title)}</b>${it.booking ? ` <span class="badge">🎫 ${esc(it.booking)}</span>` : ''}</div>
        <button class="btn sm primary" data-action="view-tickets" data-id="${it.id}">View (${attOf(it).length})</button>
      </div>
      ${attOf(it).map(a => `<div class="att" style="margin-bottom:4px;background:var(--panel)">
        ${a.type.startsWith('image/') && a.thumb ? `<img src="${a.thumb}" alt="">` : `<div class="pdf">📄</div>`}
        <div class="grow"><b>${esc(a.name)}</b><div class="hint">${Math.round((a.size || 0) / 1024)} KB</div></div>
        <button class="btn sm" data-action="open-ticket" data-item="${it.id}" data-file="${a.id}">Open</button>
      </div>`).join('')}
    </div>`;
      });
    }
    h += `<div class="dlg-foot"><span class="sp"></span><button class="btn" data-action="close-vault">Close</button></div>`;
    body.innerHTML = h;
    if (!$('#vault').open) $('#vault').showModal();
  }

  const MAP_REGIONS = [
    { name: 'Vietnam overview', minLat: 9.5, maxLat: 25.3, minLng: 103.5, maxLng: 121.6, zMin: 5, zMax: 7 },
    { name: 'Hà Nội', minLat: 20.95, maxLat: 21.12, minLng: 105.74, maxLng: 105.92, zMin: 8, zMax: 12 },
    { name: 'Sài Gòn', minLat: 10.72, maxLat: 10.89, minLng: 106.60, maxLng: 106.75, zMin: 8, zMax: 12 },
    { name: 'Buôn Ma Thuột', minLat: 12.55, maxLat: 12.78, minLng: 107.85, maxLng: 108.15, zMin: 8, zMax: 12 },
    { name: 'Hà Giang loop', minLat: 22.70, maxLat: 23.42, minLng: 104.90, maxLng: 105.48, zMin: 8, zMax: 12 },
  ];
  function lon2tile(lon, z) { return Math.floor((lon + 180) / 360 * 2 ** z); }
  function lat2tile(lat, z) {
    const r = lat * Math.PI / 180;
    return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z);
  }
  function tileUrls() {
    const urls = [];
    MAP_REGIONS.forEach(b => {
      for (let z = b.zMin; z <= b.zMax; z++) {
        const x0 = lon2tile(b.minLng, z), x1 = lon2tile(b.maxLng, z);
        const y0 = lat2tile(b.maxLat, z), y1 = lat2tile(b.minLat, z);
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++)
          urls.push(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`);
      }
    });
    return [...new Set(urls)];
  }
  function updateTileUI() {
    const st = $('#tileStatus'), bar = $('#tileBar');
    if (!st) return;
    if (tileState.busy) {
      const pct = tileState.total ? Math.round(tileState.done / tileState.total * 100) : 0;
      st.textContent = `Downloading offline maps: ${tileState.done} / ${tileState.total} tiles (${pct}%)${tileState.fail ? ' · ' + tileState.fail + ' failed' : ''}`;
      if (bar) bar.style.width = pct + '%';
    } else {
      const cnt = tileState.count;
      st.textContent = cnt === null
        ? 'Offline map cache status: open over HTTPS or localhost to pre-cache tiles.'
        : cnt > 0
          ? `Offline maps cached: ${cnt} tiles ready (Vietnam overview, Hà Nội, Sài Gòn, Buôn Ma Thuột, Hà Giang loop).`
          : 'No offline map tiles cached yet. Download on Wi-Fi before heading to Hà Giang.';
      if (bar) bar.style.width = cnt > 0 ? '100%' : '0%';
    }
  }
  function queryTileCacheStatus() {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'TILE_CACHE_STATUS' });
    }
  }
  function cacheOfflineMaps() {
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller) {
      alert('Open this app over HTTPS (GitHub Pages / Cloudflare Pages / Vercel) or localhost so the Service Worker can cache maps.');
      return;
    }
    const urls = tileUrls();
    tileState.busy = true; tileState.done = 0; tileState.total = urls.length; tileState.fail = 0;
    updateTileUI();
    toast(`Downloading ${urls.length} map tiles for offline use…`);
    navigator.serviceWorker.controller.postMessage({ type: 'CACHE_TILES', urls });
  }
  function clearOfflineMaps() {
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller) return;
    navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_TILES' });
    tileState.count = 0; tileState.busy = false;
    updateTileUI();
    toast('Offline map cache cleared');
  }

  /* =========================================================
     Helpers
     ========================================================= */
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MOL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function pd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function ds(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function addDays(s, n) { const d = pd(s); d.setDate(d.getDate() + n); return ds(d); }
  function tripDays() { const out = []; let d = S.startDate, g = 0; while (d <= S.endDate && g++ < 120) { out.push(d); d = addDays(d, 1); } return out; }
  function fmtDay(s) { const d = pd(s); return `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}`; }
  function fmtShort(s) { const d = pd(s); return `${d.getDate()}/${d.getMonth() + 1}`; }
  function fmtLong(s) { const d = pd(s); return `${d.getDate()} ${MO[d.getMonth()]} ${d.getFullYear()}`; }
  function dayNo(s) { return Math.round((pd(s) - pd(S.startDate)) / 864e5) + 1; }
  function di(date) { return S.dayInfo[date] || (S.dayInfo[date] = { title: '', note: '' }); }
  const nf = new Intl.NumberFormat('en-US');
  function fmtMoney(v, cur) { v = Math.round(v || 0); if (cur === 'VND') return nf.format(v) + ' ₫'; if (cur === 'USD') return 'US$' + nf.format(v); return 'NT$' + nf.format(v); }
  function place(id) { return id && S.places[id] ? S.places[id] : null; }
  function pname(id) { const p = place(id); return p ? p.name : ''; }
  function pshort(id) { const p = place(id); return p ? (p.short || p.name) : ''; }
  function tzOf(id) { const p = place(id); return (p && p.tz) || 'Asia/Ho_Chi_Minh'; }
  function typeOf(it) { return TYPES[it.type] || TYPES.other; }
  function sortKey(it) { return it.date + ' ' + (it.time || '99:99'); }
  function itemsOn(date) { return S.items.filter(i => i.date === date).sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1); }
  function staysOn(date) { return S.items.filter(i => i.type === 'hotel' && i.date < date && i.endDate && date < i.endDate); }
  function person(id) { return S.people.find(p => p.id === id); }
  function initials(n) { return (n || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase(); }
  function routeText(it) {
    if (typeOf(it).move && (it.from || it.to)) {
      const via = (it.via || []).filter(place).map(pshort);
      return [pname(it.from) || '?', ...via, pname(it.to) || '?'].join(' → ');
    }
    return pname(it.place);
  }
  function timeText(it) {
    let s = it.time || '';
    if (it.endTime || (it.endDate && it.endDate !== it.date)) {
      const ed = it.endDate && it.endDate !== it.date ? fmtShort(it.endDate) + ' ' : '';
      s += (s ? '' : '');
      return { start: it.time || '—', end: '→ ' + ed + (it.endTime || '') };
    }
    return { start: it.time || '—', end: '' };
  }

  /* money */
  function rateToNTD(cur) { if (cur === 'VND') return 1 / (S.rates.vndPerNtd || 810); if (cur === 'USD') return S.rates.ntdPerUsd || 32; return 1; }
  function splitOf(it) {
    const ids = S.people.map(p => p.id);
    const sp = (it.cost && it.cost.split || []).filter(id => ids.includes(id));
    return sp.length ? sp : ids;
  }
  function itemTotal(it) { const c = it.cost || {}; const a = +c.amount || 0; return c.per === 'person' ? a * splitOf(it).length : a; }
  function itemTotalNTD(it) { return itemTotal(it) * rateToNTD((it.cost || {}).currency || 'NTD'); }
  function totalNTD(list = S.items) { return list.reduce((s, i) => s + itemTotalNTD(i), 0); }
  function catTotals() { const o = {}; Object.keys(CATS).forEach(k => o[k] = 0); S.items.forEach(i => { o[typeOf(i).cat] += itemTotalNTD(i); }); return o; }
  function balances() {
    const ids = S.people.map(p => p.id); const b = {};
    ids.forEach(id => b[id] = { share: 0, paid: 0 });
    if (!ids.length) return b;
    S.items.forEach(it => {
      const t = itemTotalNTD(it); if (!t) return;
      const sp = splitOf(it); sp.forEach(id => b[id].share += t / sp.length);
      const payer = b[it.cost.payer] ? it.cost.payer : ids[0];
      b[payer].paid += t;
    });
    return b;
  }
  function settle(b) {
    const arr = Object.entries(b).map(([id, v]) => ({ id, bal: v.paid - v.share }));
    const cred = arr.filter(a => a.bal > 0.5).sort((x, y) => y.bal - x.bal);
    const debt = arr.filter(a => a.bal < -0.5).sort((x, y) => x.bal - y.bal);
    const out = []; let i = 0, j = 0;
    while (i < debt.length && j < cred.length) {
      const amt = Math.min(-debt[i].bal, cred[j].bal);
      out.push({ from: debt[i].id, to: cred[j].id, amt });
      debt[i].bal += amt; cred[j].bal -= amt;
      if (debt[i].bal > -0.5) i++;
      if (cred[j].bal < 0.5) j++;
    }
    return out;
  }
  function costBadge(it) {
    const c = it.cost || {}; if (!(+c.amount)) return '';
    const per = c.per === 'person' ? ' / person' : ' total';
    const conv = c.currency !== 'NTD' ? ` · ≈ ${fmtMoney(itemTotalNTD(it), 'NTD')}` : (c.per === 'person' && splitOf(it).length > 1 ? ` · ${fmtMoney(itemTotalNTD(it), 'NTD')} all` : '');
    return `<span class="badge">${fmtMoney(c.amount, c.currency)}${per}${conv}</span>` +
      (it.estimate ? '<span class="badge est">estimate</span>' : '<span class="badge ok">confirmed</span>');
  }

  /* =========================================================
     Rendering
     ========================================================= */
  function syncTopbarHeight() {
    const tb = $('#topbar');
    if (tb) document.documentElement.style.setProperty('--topbar-h', tb.offsetHeight + 'px');
  }
  window.addEventListener('resize', syncTopbarHeight);

  function renderTopHeader() {
    const days = tripDays(), tot = totalNTD(), n = S.people.length || 1;
    const bt = $('#brandTitle'); if (bt) bt.textContent = S.title || 'Vietnam Trip';
    const bm = $('#brandMeta'); if (bm) bm.textContent = `${fmtShort(S.startDate)}–${fmtShort(S.endDate)} · ${days.length}d · ${fmtMoney(tot / n, 'NTD')}/pp`;
    const dr = $('#mTripDrawer');
    if (dr) {
      if (ui.tripOpen) {
        dr.innerHTML = `<div class="m-trip-expand">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px">
        <div><b>${esc(S.title)}</b><div class="muted" style="font-size:12px">${esc(S.subtitle)}</div></div>
        <button class="btn sm ghost" data-action="toggle-trip-summary" title="Close">✕</button>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div class="avatars" style="margin:0">${S.people.map(p => `<div class="av" title="${esc(p.name)}" style="background:${esc(p.color)}">${esc(initials(p.name))}</div>`).join('')}</div>
        <div style="font-size:12.5px">Total <b>${fmtMoney(tot, 'NTD')}</b> · <span class="muted">${fmtMoney(tot * S.rates.vndPerNtd, 'VND')}</span></div>
      </div>
    </div>`;
      } else {
        dr.innerHTML = '';
      }
    }
    syncTopbarHeight();
  }

  function renderAll(skip) {
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.tab === ui.tab));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'view-' + ui.tab));
    const fab = $('#fabAdd'); if (fab) fab.hidden = ui.tab !== 'plan';
    const tc = $('#ticketCount');
    if (tc) {
      const n = totalTicketsCount();
      tc.textContent = n ? String(n) : '';
      tc.hidden = !n;
    }
    const days = tripDays();
    if (!days.includes(ui.day)) ui.day = days[0];
    renderTopHeader();
    const R = (id, fn) => { const el = document.getElementById(id); if (el && el !== skip) fn(el); };
    if (ui.tab === 'plan' || ui.tab === 'map') mountMapStage();
    if (ui.tab === 'plan') { R('mPlanTop', renderMobilePlanTop); R('sidebar', renderSidebar); R('detail', renderDetail); renderMap(); }
    if (ui.tab === 'tickets') { R('view-tickets', renderTickets); }
    if (ui.tab === 'map') { renderMap(); }
    if (ui.tab === 'calendar') R('view-calendar', renderCalendar);
    if (ui.tab === 'fees') R('view-fees', renderFees);
    if (ui.tab === 'checklist') R('view-checklist', renderChecklist);
    if (ui.tab === 'translate') R('view-translate', el => translate.render(el));
    if (ui.tab === 'settings') { R('view-settings', renderSettings); updateTileUI(); queryTileCacheStatus(); }
  }

  function renderMobilePlanTop(el) {
    const days = tripDays();
    el.innerHTML = `<div class="day-strip" id="dayStrip">` + days.map(d => {
      const its = itemsOn(d);
      const hasTix = its.some(i => attOf(i).length);
      return `<button class="dpill ${d === ui.day ? 'on' : ''}" data-action="select-day" data-date="${d}">
    <span>Day ${dayNo(d)}${hasTix ? ' 🎫' : ''}</span><b>${fmtShort(d)} ${WD[pd(d).getDay()]}</b>
  </button>`;
    }).join('') + `</div>`;
    const active = el.querySelector('.dpill.on');
    if (active) active.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  function renderTickets(el) {
    const withTickets = S.items.filter(it => attOf(it).length > 0).sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1);
    const needTickets = S.items.filter(it => !attOf(it).length && (typeOf(it).move || it.type === 'hotel' || it.booking))
      .sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1);
    let h = `<div class="page">
  <div class="cal-head">
    <div>
      <h2>🎫 Tickets & Passes</h2>
      <div class="cal-head-meta">
        <span class="cal-pill accent">${totalTicketsCount()} file${totalTicketsCount() === 1 ? '' : 's'} saved</span>
        <span class="cal-pill">Offline ready in device storage</span>
      </div>
    </div>
  </div>`;
    if (!withTickets.length) {
      h += `<div class="card"><div class="empty" style="margin:0">No tickets attached yet.<br>Attach boarding passes, bus QR screenshots, or hotel PDFs below so they open instantly offline.</div></div>`;
    } else {
      h += `<div class="tix-grid">` + withTickets.map(it => {
        const t = typeOf(it);
        return `<div class="tix-card">
      <div class="vault-group-head" style="margin-bottom:2px">
        <div style="min-width:0">
          <div class="kicker">Day ${dayNo(it.date)} · ${fmtDay(it.date)} ${esc(it.time)}</div>
          <b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${t.icon} ${esc(it.title)}</b>
          ${it.booking ? `<span class="badge" style="margin-top:4px;display:inline-block">🎫 ${esc(it.booking)}</span>` : ''}
        </div>
        <div style="display:flex;gap:4px;flex:none">
          <button class="btn sm primary" data-action="view-tickets" data-id="${it.id}">View (${attOf(it).length})</button>
          <button type="button" class="btn sm" data-action="pick-ticket" data-id="${it.id}" title="Attach another file">+📎</button>
        </div>
      </div>
      ${attOf(it).map(a => `<div class="att" style="margin:0;background:var(--panel-2)">
        ${a.type.startsWith('image/') && a.thumb ? `<img src="${a.thumb}" alt="">` : `<div class="pdf">📄</div>`}
        <div class="grow"><b>${esc(a.name)}</b><div class="hint">${Math.round((a.size || 0) / 1024)} KB${a.storagePath ? ' · ☁️ synced' : ' · 📱 local'}</div></div>
        <button class="btn sm" data-action="open-ticket" data-item="${it.id}" data-file="${a.id}">Open</button>
        <button class="btn sm ghost danger" data-action="del-ticket" data-item="${it.id}" data-file="${a.id}" title="Remove">✕</button>
      </div>`).join('')}
    </div>`;
      }).join('') + `</div>`;
    }
    if (needTickets.length) {
      h += `<div style="margin-top:18px"><div class="sec-head"><span>Quick attach to bookings</span><span class="muted" style="font-size:12px;font-weight:500">${needTickets.length} without files</span></div>
    <div class="tix-quick">` + needTickets.map(it => {
        const t = typeOf(it);
        return `<div class="tix-qrow">
      <span style="font-size:18px">${t.icon}</span>
      <div class="grow"><div class="kicker" style="font-size:10px">Day ${dayNo(it.date)} · ${fmtShort(it.date)} ${esc(it.time)}</div><b>${esc(it.title)}</b></div>
      <button type="button" class="btn sm primary" data-action="pick-ticket" data-id="${it.id}">+ Attach</button>
    </div>`;
      }).join('') + `</div></div>`;
    }
    el.innerHTML = h + `</div>`;
  }

  function renderSidebar(el) {
    const days = tripDays(), tot = totalNTD(), n = S.people.length || 1;
    let h = `<div class="trip-card">
  <div class="kicker">Trip plan</div>
  <h1>${esc(S.title)}</h1>
  <p>${esc(S.subtitle)}</p>
  <div class="facts"><span>📅 ${fmtDay(S.startDate)} – ${fmtDay(S.endDate)}</span><span>☀️ ${days.length} days</span><span>🌙 ${Math.max(0, days.length - 1)} nights</span></div>
  <div class="avatars">${S.people.map(p => `<div class="av" title="${esc(p.name)}" style="background:${esc(p.color)}">${esc(initials(p.name))}</div>`).join('')}</div>
  <div class="totals"><div><small>Trip total</small><b>${fmtMoney(tot, 'NTD')}</b></div><div><small>Per person</small><b>${fmtMoney(tot / n, 'NTD')}</b></div></div>
    </div>
    ${!(S.flags && S.flags.hgLoop) ? `<div class="banner"><b>🏍️ Hà Giang 5-day loop is ready</b>
  <p>Replace Day 5–9 (22–26/12) with the self-drive loop from your map (~440 km, bike 300,000 ₫/day). Your other days are kept.</p>
  <button class="btn sm primary" data-action="apply-loop" data-start="2026-12-22">Apply to 22–26/12</button>
  <button class="btn sm ghost" data-action="dismiss-loop">Not now</button></div>` : ''}
    <div class="sec-head"><span>Itinerary</span><span class="muted" style="font-weight:500;font-size:12px">click a day</span></div>`;
    days.forEach(d => {
      const its = itemsOn(d);
      const icons = [...new Set(its.map(i => typeOf(i).icon))].join('');
      const t = totalNTD(its);
      h += `<button class="day ${d === ui.day ? 'on' : ''}" data-action="select-day" data-date="${d}">
    <div class="dn"><span>Day ${dayNo(d)}</span><small>${fmtDay(d)}</small></div>
    <div class="dt">${esc(di(d).title || 'Untitled day')}</div>
    <div class="row"><span class="ic">${icons || '—'}</span><span>${t ? fmtMoney(t, 'NTD') : ''}</span></div>
  </button>`;
    });
    el.innerHTML = h;
  }


  function renderDetail(el) {
    const d = ui.day, info = di(d), its = itemsOn(d), days = tripDays();
    const idx = days.indexOf(d);
    let h = `<div class="detail-head">
  <button class="btn sm" data-action="go-day" data-date="${days[idx - 1] || ''}" ${idx <= 0 ? 'disabled' : ''} title="Previous day">‹</button>
  <div class="grow">
    <div class="kicker">Day ${dayNo(d)} · ${fmtDay(d)}</div>
    <input class="title-input" data-bind="day-title" data-date="${d}" value="${esc(info.title)}" placeholder="Name this day…">
  </div>
  <button class="btn sm" data-action="go-day" data-date="${days[idx + 1] || ''}" ${idx >= days.length - 1 ? 'disabled' : ''} title="Next day">›</button>
    </div>
    <textarea class="note-input" data-bind="day-note" data-date="${d}" placeholder="Notes for this day (weather, reminders, addresses…)">${esc(info.note)}</textarea>`;
    staysOn(d).forEach(s => {
      h += `<div class="stay">🏨 <span>Staying at <b>${esc(s.title)}</b> · checkout ${fmtDay(s.endDate)}</span></div>`;
    });
    if (!its.length) h += `<div class="empty">Nothing planned yet.<br>Add a flight, hotel, meal or activity.</div>`;
    its.forEach(it => {
      const t = typeOf(it), tt = timeText(it);
      h += `<div class="item" style="--c:${t.color}">
    <div class="tm">${esc(tt.start)}<small>${esc(tt.end)}</small></div>
    <button class="ico" data-action="focus-item" data-id="${it.id}" title="Show on map">${t.icon}</button>
    <div>
      <div class="t">${esc(it.title)}</div>
      <div class="sub">${esc(routeText(it))}</div>
      ${it.note ? `<div class="note">${esc(it.note)}</div>` : ''}
      <div class="badges">${costBadge(it)}${it.booking ? `<span class="badge">🎫 ${esc(it.booking)}</span>` : ''}${attOf(it).length ? `<span class="badge ok">📎 ${attOf(it).length}</span>` : ''}</div>
    </div>
    <div class="item-actions">
      ${attOf(it).length
          ? `<button class="btn sm primary" data-action="view-tickets" data-id="${it.id}" title="View attached tickets">🎫 ${attOf(it).length > 1 ? 'Tickets (' + attOf(it).length + ')' : 'Ticket'}</button>
           <button type="button" class="btn sm" data-action="pick-ticket" data-id="${it.id}" title="Attach another photo or PDF">+📎</button>`
          : `<button type="button" class="btn sm" data-action="pick-ticket" data-id="${it.id}" title="Attach boarding pass, screenshot, or PDF">+🎫 PDF/Photo</button>`}
      ${destPlace(it) ? `<a class="btn sm" href="${mapsUrl(destPlace(it))}" target="_blank" rel="noopener" title="Navigate with Google Maps">🗺️ Nav</a>
      <a class="btn sm" href="${grabUrl(destPlace(it))}" title="Open in Grab">🚕</a>` : ''}
      <button class="btn sm" data-action="edit-item" data-id="${it.id}" title="Edit item">✏️ Edit</button>
    </div>
  </div>`;
    });
    const t = totalNTD(its), n = S.people.length || 1;
    h += `<div class="add-row">
    <button class="btn" data-action="add-item" data-date="${d}" data-type="activity">+ Add item</button>
    <button class="btn" data-action="add-item" data-date="${d}" data-type="food">🍜 Meal</button>
    <button class="btn" data-action="add-item" data-date="${d}" data-type="hotel">🏨 Stay</button>
  </div>
  <div class="day-total"><span>Day total</span><b>${fmtMoney(t, 'NTD')} <span class="muted" style="font-weight:500">· ${fmtMoney(t / n, 'NTD')} / person</span></b></div>`;
    el.innerHTML = h;
  }


  /* ---------- map ---------- */
  let map = null, mapLayer = null, baseTileLayer = null, meMarker = null, lastFitDay = null;
  const MAP_TILE_STYLES = {
    clean: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', opt: { attribution: '&copy; Esri', maxZoom: 18 }, cute: false },
    cute: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', opt: { attribution: '&copy; Esri', maxZoom: 18 }, cute: true },
    terrain: { url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', opt: { attribution: '&copy; OpenStreetMap &copy; OpenTopoMap', subdomains: 'abc', maxZoom: 17 }, cute: false },
    sat: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', opt: { attribution: '&copy; Esri', maxZoom: 18 }, cute: false },
  };
  function placeEmoji(id, p) {
    const s = ((id || '') + ' ' + ((p && p.name) || '')).toLowerCase();
    if (/tpe|sgn|airport|taoyuan|nội bài/.test(s)) return '✈️';
    if (/bmt|buôn ma thuột|coffee/.test(s)) return '☕';
    if (/drn|dgi|fall|thác|water/.test(s)) return '💧';
    if (/tsan|lak|river|lake|nho quế|hồ/.test(s)) return '🛶';
    if (/mpl|qba|bsum|tma|pass|gate|đèo|cổng/.test(s)) return '🏔️';
    if (/lcu|cbac|flag|cực bắc/.test(s)) return '🚩';
    if (/han|hà nội|old quarter/.test(s)) return '🏮';
    if (/hgg|hà giang/.test(s)) return '🏍️';
    if (/llc|dvn|mva|ymi|pca|sla|bdo|easup|village|homestay/.test(s)) return '🏡';
    const it = S.items.find(i => i.place === id || i.to === id || i.from === id);
    return it ? typeOf(it).icon : '📍';
  }
  function itemsAtPlace(id) {
    return S.items.filter(it => it.place === id || it.from === id || it.to === id || (it.via || []).includes(id))
      .sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1);
  }
  function curveArc(a, b, steps = 22) {
    const dLat = b[0] - a[0], dLng = b[1] - a[1];
    const dist = Math.hypot(dLat, dLng);
    if (dist < 0.05) return [a, b];
    const lift = Math.min(2.6, dist * 0.18);
    const cx = (a[0] + b[0]) / 2 - (dLng / dist) * lift * 0.55;
    const cy = (a[1] + b[1]) / 2 + (dLat / dist) * lift * 0.55;
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * cx + t * t * b[0], u * u * a[1] + 2 * u * t * cy + t * t * b[1]]);
    }
    return out;
  }
  function mountMapStage() {
    const stage = $('#mapStage'); if (!stage) return;
    const target = ui.tab === 'map' ? $('#view-map') : $('#planMapSlot');
    if (target && stage.parentElement !== target) {
      target.appendChild(stage);
    }
    if (map) setTimeout(() => map.invalidateSize(), 60);
  }
  function setMapStyle(style) {
    const st = MAP_TILE_STYLES[style] ? style : 'clean';
    ui.mapStyle = st;
    try { localStorage.setItem(STORE_KEY + '-mapstyle-v2', st); } catch (e) { }
    const el = $('#map');
    if (el) el.classList.toggle('map-cute', !!MAP_TILE_STYLES[st].cute);
    document.querySelectorAll('#mapStyles button').forEach(b => b.classList.toggle('on', b.dataset.style === st));
    if (map && window.L) {
      if (baseTileLayer) map.removeLayer(baseTileLayer);
      const def = MAP_TILE_STYLES[st];
      baseTileLayer = L.tileLayer(def.url, def.opt).addTo(map);
      baseTileLayer.bringToBack();
    }
  }
  function renderMapDaysBar() {
    const bar = $('#mapDays'); if (!bar) return;
    const days = tripDays();
    bar.innerHTML = `<button class="mdpill ${ui.mapFilter === 'all' ? 'on' : ''}" data-action="map-day" data-date="all">✨ Full Trip</button>` +
      days.map(d => `<button class="mdpill ${ui.mapFilter === 'day' && ui.day === d ? 'on' : ''}" data-action="map-day" data-date="${d}">Day ${dayNo(d)} · ${fmtShort(d)}</button>`).join('');
    document.querySelectorAll('#mapStyles button').forEach(b => b.classList.toggle('on', b.dataset.style === ui.mapStyle));
    const on = bar.querySelector('.mdpill.on');
    if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
  }
  function placeTooltipHtml(id, p, nums) {
    const emo = placeEmoji(id, p);
    const its = itemsAtPlace(id);
    const dayLbl = nums.length ? `Day ${nums.join(', ')}` : 'Saved spot';
    const rows = its.slice(0, 3).map(it => {
      const t = typeOf(it);
      const tix = attOf(it).length ? ' 🎫' : '';
      return `<div class="tip-line"><span>${t.icon}</span><span><b>${esc(it.time || fmtShort(it.date))}</b> ${esc(it.title)}${tix}</span></div>`;
    }).join('');
    const more = its.length > 3 ? `<div class="tip-foot">+${its.length - 3} more · tap to view & navigate</div>` : `<div class="tip-foot">Tap pin for details, tickets & navigate →</div>`;
    return `<div class="tip-head"><span>${emo}</span><span>${esc(p.name)}</span></div><div class="tip-days">${dayLbl}</div>${rows}${more}`;
  }
  function openMapSheet(placeId) {
    const box = $('#mapSheet'); if (!box) return;
    const p = place(placeId);
    if (!p) { closeMapSheet(); return; }
    ui.mapPlaceId = placeId;
    const emo = placeEmoji(placeId, p);
    const its = itemsAtPlace(placeId);
    const firstDay = its[0] ? its[0].date : ui.day;
    box.innerHTML = `<div class="map-sheet-head">
    <div class="map-sheet-ico">${emo}</div>
    <div class="grow">
      <div class="kicker">${its.length ? `Day ${[...new Set(its.map(i => dayNo(i.date)))].join(' · ')}` : 'Saved place'}${validCoords(p) ? ` · ${(+p.lat).toFixed(4)}, ${(+p.lng).toFixed(4)}` : ''}</div>
      <h3 style="margin:2px 0 0;font-size:16px">${esc(p.name)}</h3>
    </div>
    <button class="btn sm ghost" data-action="close-map-sheet" title="Close">✕</button>
  </div>
  <div class="map-sheet-items">
    ${its.length ? its.map(it => {
      const t = typeOf(it), hasTix = attOf(it).length > 0;
      return `<div class="map-sheet-row">
        <span>${t.icon}</span>
        <div class="grow" style="min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.title)}</b>
          <small class="muted">Day ${dayNo(it.date)} · ${esc(it.time || 'Anytime')}${it.booking ? ' · 🎫 ' + esc(it.booking) : ''}</small></div>
        ${hasTix ? `<button class="btn sm primary" data-action="view-tickets" data-id="${it.id}">🎫</button>` : `<button type="button" class="btn sm" data-action="pick-ticket" data-id="${it.id}" title="Attach ticket/PDF">+🎫</button>`}
        <button class="btn sm ghost" data-action="edit-item" data-id="${it.id}" title="Edit">✏️</button>
      </div>`;
    }).join('') : `<div class="hint">No scheduled items at this spot yet.</div>`}
  </div>
  <div class="map-sheet-acts">
    <button class="btn sm primary" data-action="open-day" data-date="${firstDay}">📋 Open Day ${dayNo(firstDay)}</button>
    <a class="btn sm" href="${mapsUrl(p)}" target="_blank" rel="noopener">🗺️ Google Maps</a>
    <a class="btn sm" href="${grabUrl(p)}">🚕 Grab</a>
  </div>`;
    box.hidden = false;
  }
  function closeMapSheet() {
    ui.mapPlaceId = null;
    const box = $('#mapSheet'); if (box) box.hidden = true;
  }
  function locateMe() {
    if (!navigator.geolocation) { toast('GPS not supported on this device'); return; }
    toast('Finding your GPS location…');
    navigator.geolocation.getCurrentPosition(pos => {
      const { latitude: lat, longitude: lng } = pos.coords;
      if (!map) return;
      if (meMarker) map.removeLayer(meMarker);
      meMarker = L.marker([lat, lng], {
        zIndexOffset: 2000,
        icon: L.divIcon({ className: 'pin-wrap', html: '<div class="me-dot"></div>', iconSize: [16, 16], iconAnchor: [8, 8] })
      }).bindTooltip('📍 You are here', { className: 'tip', direction: 'top' }).addTo(map);
      map.flyTo([lat, lng], 13, { duration: .9 });
      toast('Centered on your GPS location ✔');
    }, err => toast('Could not get GPS: ' + err.message, 3200), { enableHighAccuracy: true, timeout: 10000 });
  }
  function initMap() {
    const el = $('#map');
    if (!window.L) { el.innerHTML = '<div class="map-off">🗺️ The map needs an internet connection (Leaflet could not load).<br>Everything else still works.</div>'; return; }
    map = L.map(el, { zoomSnap: 0.5, worldCopyJump: true, zoomControl: false }).setView([16.5, 108], 5);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    setMapStyle(ui.mapStyle);
    mapLayer = L.layerGroup().addTo(map);
    map.on('click', e => {
      if (ui.mapPlaceId) { closeMapSheet(); return; }
      const { lat, lng } = e.latlng;
      const box = document.createElement('div'); box.className = 'pop';
      box.innerHTML = `<b>📍 ${lat.toFixed(4)}, ${lng.toFixed(4)}</b><br>`;
      const b = document.createElement('button'); b.className = 'btn sm primary'; b.textContent = '+ Save as a place'; b.style.marginTop = '6px';
      b.onclick = () => {
        const name = prompt('Name of this place?'); if (!name) return;
        const id = 'x' + uid();
        S.places[id] = { name, short: name, lat: +lat.toFixed(5), lng: +lng.toFixed(5) };
        save(); map.closePopup(); renderAll();
        toast(`Saved “${name}” ✔`);
      };
      box.appendChild(b);
      L.popup().setLatLng(e.latlng).setContent(box).openOn(map);
    });
  }
  function isMapVisible() {
    const el = $('#map');
    return !!(map && el && el.offsetWidth > 20 && el.offsetHeight > 20);
  }
  function safeMapPad(maxPad = 60) {
    const el = $('#map');
    if (!el) return [24, 24];
    const p = Math.max(12, Math.min(maxPad, Math.floor(Math.min(el.offsetWidth, el.offsetHeight) / 4)));
    return [p, p];
  }
  function legPoints(it) {
    const raw = [it.from, ...(it.via || []), it.to].map(place).filter(validCoords).map(p => [+p.lat, +p.lng]);
    if (it.type === 'flight' && raw.length === 2) return curveArc(raw[0], raw[1]);
    return raw;
  }
  function itemPoints(it) {
    if (typeOf(it).move && (it.from || it.to)) return legPoints(it);
    const p = place(it.place); return validCoords(p) ? [[+p.lat, +p.lng]] : [];
  }
  function renderMap() {
    renderMapDaysBar();
    if (!map) return;
    mapLayer.clearLayers();
    const showAll = ui.mapFilter === 'all';
    const d = ui.day;
    const dayDates = id => {
      const out = new Set();
      S.items.forEach(it => {
        if (it.place === id || it.from === id || (it.via || []).includes(id)) out.add(dayNo(it.date));
        if (it.to === id) out.add(dayNo(it.endDate || it.date));
      });
      return [...out].sort((a, b) => a - b);
    };
    const activePlaces = new Set();
    S.items.forEach(it => {
      const on = showAll || it.date === d || it.endDate === d;
      if (on) { [it.place, it.from, it.to, ...(it.via || [])].forEach(x => x && activePlaces.add(x)); }
    });
    if (!showAll) staysOn(d).forEach(s => s.place && activePlaces.add(s.place));

    // legs
    S.items.filter(it => typeOf(it).move && it.from && it.to).sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1).forEach(it => {
      const pts = legPoints(it); if (pts.length < 2) return;
      const t = typeOf(it), on = showAll || it.date === d || it.endDate === d;
      const line = L.polyline(pts, {
        color: t.color, weight: on ? 4.5 : 2.5, opacity: on ? .9 : .32,
        dashArray: t.dash || (it.endDate && it.endDate !== it.date ? '3 8' : null), lineCap: 'round'
      }).addTo(mapLayer);
      const tipHtml = `<div class="tip-head"><span>${t.icon}</span><span>${esc(it.title)}</span></div>
    <div class="tip-days">Day ${dayNo(it.date)} · ${fmtDay(it.date)} ${esc(it.time)}</div>
    <div class="tip-line">${esc(routeText(it))}</div>`;
      line.bindTooltip(tipHtml, { sticky: true, className: 'tip' });
      line.on('click', ev => { L.DomEvent.stopPropagation(ev); ui.day = it.date; ui.mapFilter = 'day'; openMapSheet(it.to || it.from); renderMapDaysBar(); });
      const mid = pts[Math.floor(pts.length / 2)];
      L.marker(mid, {
        icon: L.divIcon({ className: 'pin-wrap', html: `<div class="mode" style="${on ? 'border-color:' + t.color : 'opacity:.65'}">${t.icon}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }),
        interactive: false
      }).addTo(mapLayer);
    });

    // Google Maps–style simple teardrop pins
    const used = new Set();
    S.items.forEach(it => [it.place, it.from, it.to, ...(it.via || [])].forEach(x => x && used.add(x)));
    used.forEach(id => {
      const p = place(id); if (!validCoords(p)) return;
      const nums = dayDates(id); const on = activePlaces.has(id);
      const lbl = nums.length > 2 ? `${nums[0]}–${nums[nums.length - 1]}` : nums.join('·');
      const cls = (!showAll && on) ? 'on' : (on || p.major ? '' : 'dim');
      const fill = (!showAll && on) ? '#ea4335' : (on || p.major ? '#0f766e' : '#64748b');
      const txtFill = (!showAll && on) ? '#b91c1c' : '#14201f';
      const showLbl = p.major || (!showAll && on);
      const fsz = (lbl || '').length > 2 ? 7.5 : 10;
      const marker = L.marker([+p.lat, +p.lng], {
        zIndexOffset: (!showAll && on) ? 1200 : (p.major ? 600 : 100),
        icon: L.divIcon({
          className: 'pin-wrap',
          html: `<div class="gpin ${cls}">
        <svg class="gpin-drop" viewBox="0 0 28 36" fill="none" aria-hidden="true">
          <path d="M14 1C6.82 1 1 6.82 1 14c0 9.75 13 21 13 21s13-11.25 13-21C27 6.82 21.18 1 14 1Z" fill="${fill}" stroke="#fff" stroke-width="2"/>
          <circle cx="14" cy="13.5" r="7.2" fill="#fff"/>
          <text x="14" y="16.8" text-anchor="middle" font-family="Be Vietnam Pro,sans-serif" font-size="${fsz}" font-weight="800" fill="${txtFill}">${esc(lbl || '•')}</text>
        </svg>
        ${showLbl ? `<span class="gpin-lbl">${esc(p.short || p.name)}</span>` : ''}
      </div>`,
          iconSize: [0, 0], iconAnchor: [0, 0]
        })
      });
      marker.bindTooltip(placeTooltipHtml(id, p, nums), { direction: 'top', offset: [0, -18], opacity: 1, className: 'tip' });
      marker.on('click', ev => {
        L.DomEvent.stopPropagation(ev);
        openMapSheet(id);
      });
      marker.addTo(mapLayer);
    });

    const fitKey = showAll ? 'ALL' : d;
    if (isMapVisible() && lastFitDay !== fitKey) {
      lastFitDay = fitKey;
      const pts = [...activePlaces].map(place).filter(validCoords).map(p => [+p.lat, +p.lng]);
      try {
        if (pts.length > 1) map.flyToBounds(pts, { padding: safeMapPad(65), maxZoom: 11, duration: .75 });
        else if (pts.length === 1) map.flyTo(pts[0], 11, { duration: .75 });
      } catch (e) { console.warn('map fly skipped', e); }
    }
    if (ui.mapPlaceId && !place(ui.mapPlaceId)) closeMapSheet();
  }
  function fitAll() {
    if (!isMapVisible()) return;
    const pts = Object.values(S.places).filter(validCoords).map(p => [+p.lat, +p.lng]);
    if (pts.length) {
      try { map.fitBounds(pts, { padding: safeMapPad(55) }); } catch (e) { console.warn('fitAll skipped', e); }
    }
  }

  /* ---------- calendar (focused on trip days only) ---------- */
  function renderCalendar(el) {
    const days = tripDays();
    const mode = ui.calMode || 'grid';
    let h = `<div class="page">
  <div class="cal-head">
    <div>
      <h2>📅 ${days.length}-Day Trip Calendar</h2>
      <div class="cal-head-meta">
        <span class="cal-pill accent">${fmtDay(S.startDate)} – ${fmtDay(S.endDate)}</span>
        <span class="cal-pill">${S.items.length} plans</span>
        <span class="cal-pill">${fmtMoney(totalNTD(), 'NTD')} total</span>
      </div>
    </div>
    <div class="cal-switch">
      <button class="${mode === 'grid' ? 'on' : ''}" data-action="cal-mode" data-mode="grid">▦ Grid</button>
      <button class="${mode === 'agenda' ? 'on' : ''}" data-action="cal-mode" data-mode="agenda">☰ Agenda</button>
    </div>
  </div>`;

    if (mode === 'agenda') {
      h += `<div class="cal-agenda">`;
      days.forEach(s => {
        const its = itemsOn(s), stays = staysOn(s), info = di(s), dt = totalNTD(its);
        h += `<div class="cal-ag-day ${s === ui.day ? 'sel' : ''}">
      <div class="cal-card-top" data-action="open-day" data-date="${s}">
        <span class="cal-dnum">DAY ${dayNo(s)}</span>
        <span class="cal-date">${fmtDay(s)}</span>
        <span class="muted" style="font-size:12px;margin-left:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(info.title || '')}</span>
        <button class="cal-add" data-action="add-item" data-date="${s}" data-type="activity" title="Add item on Day ${dayNo(s)}">+</button>
      </div>`;
        stays.forEach(st => {
          h += `<div class="cal-ag-row" style="--c:${TYPES.hotel.color}" data-action="edit-item" data-id="${st.id}">
        <span class="ag-tm">Stay</span><span>🏨</span>
        <div class="ag-body"><b>${esc(st.title)}</b></div>
      </div>`;
        });
        if (!its.length && !stays.length) {
          h += `<div class="hint" style="margin-top:8px">No plans yet — tap + to add.</div>`;
        }
        its.forEach(it => {
          const t = typeOf(it), tix = attOf(it).length;
          h += `<div class="cal-ag-row" style="--c:${t.color}" data-action="edit-item" data-id="${it.id}">
        <span class="ag-tm">${esc(it.time || '—')}</span><span>${t.icon}</span>
        <div class="ag-body"><b>${esc(it.title)}${tix ? ' 🎫' : ''}</b>${routeText(it) ? `<span class="hint">${esc(routeText(it))}</span>` : ''}</div>
        ${+(it.cost || {}).amount ? `<span class="hint" style="white-space:nowrap;font-weight:700">${fmtMoney(itemTotalNTD(it), 'NTD')}</span>` : ''}
      </div>`;
        });
        if (dt) h += `<div class="cal-foot" style="margin-top:8px"><span>${its.length} item${its.length === 1 ? '' : 's'}</span><b>${fmtMoney(dt, 'NTD')}</b></div>`;
        h += `</div>`;
      });
      h += `</div>`;
    } else {
      h += `<div class="cal10">`;
      days.forEach(s => {
        const its = itemsOn(s), stays = staysOn(s), info = di(s), dt = totalNTD(its);
        const dObj = pd(s);
        h += `<div class="cal-card ${s === ui.day ? 'sel' : ''}">
      <div class="cal-card-top">
        <span class="cal-dnum" data-action="open-day" data-date="${s}">D${dayNo(s)}</span>
        <span class="cal-date" data-action="open-day" data-date="${s}">${WD[dObj.getDay()]} ${fmtShort(s)}</span>
        <button class="cal-add" data-action="add-item" data-date="${s}" data-type="activity" title="Add item">+</button>
      </div>
      <div class="cal-title" data-action="open-day" data-date="${s}">${esc(info.title || 'Open day')}</div>
      <div class="cal-chips">`;
        stays.forEach(st => {
          h += `<div class="chip stay" style="--c:${TYPES.hotel.color}" data-action="edit-item" data-id="${st.id}">🏨 ${esc(pshort(st.place) || st.title)}</div>`;
        });
        its.forEach(it => {
          const t = typeOf(it);
          h += `<div class="chip" style="--c:${t.color}" title="${esc(it.title)}" data-action="edit-item" data-id="${it.id}">${t.icon} ${it.time ? esc(it.time) + ' ' : ''}${esc(it.title)}</div>`;
        });
        if (!its.length && !stays.length) {
          h += `<span class="hint" style="font-size:11px">Tap + to add</span>`;
        }
        h += `</div>
      <div class="cal-foot"><span>${its.length} plan${its.length === 1 ? '' : 's'}</span><b>${dt ? fmtMoney(dt, 'NTD') : '—'}</b></div>
    </div>`;
      });
      h += `</div>`;
    }
    el.innerHTML = h + `</div>`;
  }

  /* ---------- fees ---------- */
  function renderFees(el) {
    const tot = totalNTD(), n = S.people.length || 1, cats = catTotals();
    const est = totalNTD(S.items.filter(i => i.estimate));
    const days = tripDays(); const dayT = days.map(d => totalNTD(itemsOn(d)));
    const maxDay = Math.max(1, ...dayT);
    const b = balances(), st = settle(b);
    const costItems = S.items.filter(i => +(i.cost || {}).amount).sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1);
    const sub = ui.feesSub || 'summary';
    let h = `<div class="page"><h2>Fees & budget</h2>
  <p class="muted" style="margin-bottom:12px">1 NTD = <b>${nf.format(S.rates.vndPerNtd)} ₫</b> · ${n} travelers</p>
  <div class="seg-bar">
    <button class="seg ${sub === 'summary' ? 'on' : ''}" data-action="fees-sub" data-sub="summary">📊 Overview</button>
    <button class="seg ${sub === 'split' ? 'on' : ''}" data-action="fees-sub" data-sub="split">⚖️ Split & Settle</button>
    <button class="seg ${sub === 'expenses' ? 'on' : ''}" data-action="fees-sub" data-sub="expenses">🧾 Expenses (${costItems.length})</button>
  </div>`;
    if (sub === 'summary') {
      h += `<div class="tiles">
      <div class="tile"><small>Trip total</small><b>${fmtMoney(tot, 'NTD')}</b><span>${fmtMoney(tot * S.rates.vndPerNtd, 'VND')}</span></div>
      <div class="tile"><small>Per person (average)</small><b>${fmtMoney(tot / n, 'NTD')}</b><span>${n} people</span></div>
      <div class="tile"><small>Confirmed</small><b>${fmtMoney(tot - est, 'NTD')}</b><span>${tot ? Math.round((tot - est) / tot * 100) : 0}% booked</span></div>
      <div class="tile"><small>Still estimates</small><b>${fmtMoney(est, 'NTD')}</b><span>update as you book</span></div>
    </div>
    <div class="cols">
      <div class="card"><h3>By category</h3>`;
      Object.entries(CATS).forEach(([k, c]) => {
        const v = cats[k]; const pct = tot ? v / tot * 100 : 0;
        h += `<div class="bar-row"><span><span class="dot" style="background:${c.color}"></span>${c.label}</span><div class="bar"><i style="width:${pct}%;background:${c.color}"></i></div><span class="v">${fmtMoney(v, 'NTD')}</span></div>`;
      });
      h += `</div><div class="card"><h3>By day</h3><div class="vbars">`;
      days.forEach((d, i) => {
        h += `<div class="vbar" data-action="open-day" data-date="${d}" title="${fmtDay(d)}: ${fmtMoney(dayT[i], 'NTD')}"><em>${dayT[i] ? Math.round(dayT[i] / 1000) + 'k' : ''}</em><i style="height:${dayT[i] / maxDay * 80}%"></i><small>${fmtShort(d)}</small></div>`;
      });
      h += `</div></div></div>`;
    } else if (sub === 'split') {
      h += `<div class="cols">
      <div class="card"><h3>Who pays what</h3><div class="scroll-x"><table class="tbl"><thead><tr><th>Person</th><th class="num">Share</th><th class="num">Paid</th><th class="num">Balance</th></tr></thead><tbody>`;
      S.people.forEach(p => {
        const v = b[p.id] || { share: 0, paid: 0 }; const bal = v.paid - v.share;
        h += `<tr><td><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.name)}</td><td class="num">${fmtMoney(v.share, 'NTD')}</td><td class="num">${fmtMoney(v.paid, 'NTD')}</td><td class="num ${bal > 0.5 ? 'pos' : bal < -0.5 ? 'neg' : ''}">${bal > 0 ? '+' : ''}${fmtMoney(bal, 'NTD')}</td></tr>`;
      });
      h += `</tbody></table></div><p class="hint">Share = what each person's part costs. Paid = what they paid up front (set the payer on each item).</p></div>
      <div class="card"><h3>Settle up</h3>`;
      if (!st.length) h += `<p class="muted">Everyone is even 🎉</p>`;
      st.forEach(s => {
        const f = person(s.from), t = person(s.to);
        h += `<div class="settle"><span class="dot" style="background:${esc(f.color)}"></span><b>${esc(f.name)}</b> pays <span class="dot" style="background:${esc(t.color)};margin-left:4px"></span><b>${esc(t.name)}</b><span style="margin-left:auto" class="num"><b>${fmtMoney(s.amt, 'NTD')}</b><br><span class="muted">${fmtMoney(s.amt * S.rates.vndPerNtd, 'VND')}</span></span></div>`;
      });
      h += `</div></div>`;
    } else {
      h += `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><h3 style="margin:0">All expenses (${costItems.length})</h3><button class="btn sm primary" data-action="add-item" data-date="${ui.day}" data-type="other">+ Add expense</button></div>
    <div class="scroll-x"><table class="tbl"><thead><tr><th>Date</th><th>Item</th><th class="num">Price</th><th>Per</th><th class="num">Total (NTD)</th><th>Paid by</th><th>Split</th><th>Status</th></tr></thead><tbody>`;
      costItems.forEach(it => {
        const c = it.cost, t = typeOf(it), sp = splitOf(it), payer = person(c.payer) || S.people[0];
        h += `<tr class="click" data-action="edit-item" data-id="${it.id}">
      <td>${fmtShort(it.date)}</td><td>${t.icon} ${esc(it.title)}</td>
      <td class="num">${fmtMoney(c.amount, c.currency)}</td><td>${c.per === 'person' ? 'person' : 'group'}</td>
      <td class="num"><b>${fmtMoney(itemTotalNTD(it), 'NTD')}</b></td>
      <td>${payer ? esc(payer.name) : ''}</td>
      <td>${sp.length === S.people.length ? 'everyone' : sp.map(id => esc((person(id) || {}).name)).join(', ')}</td>
      <td>${it.estimate ? '<span class="badge est">estimate</span>' : '<span class="badge ok">confirmed</span>'}</td></tr>`;
      });
      h += `</tbody></table></div></div>`;
    }
    el.innerHTML = h + `</div>`;
  }

  /* ---------- checklist ---------- */
  function renderChecklist(el) {
    const done = S.checklist.filter(c => c.done).length, total = S.checklist.length || 1;
    let h = `<div class="page" style="max-width:760px"><h2>Before you go</h2>
  <p class="muted">${done} of ${S.checklist.length} done</p>
  <div class="progress"><i style="width:${done / total * 100}%"></i></div><div class="card">`;
    S.checklist.forEach(c => {
      h += `<div class="check"><input type="checkbox" data-bind="check-done" data-id="${c.id}" ${c.done ? 'checked' : ''}><input class="inp" data-bind="check-text" data-id="${c.id}" value="${esc(c.text)}"><button class="btn sm ghost danger" data-action="del-check" data-id="${c.id}" title="Remove">✕</button></div>`;
    });
    h += `<div class="add-row"><button class="btn" data-action="add-check">+ Add task</button></div></div></div>`;
    el.innerHTML = h;
  }


  /* Instantiate deep Translate module at the seam with injected dependencies */
  translate = createTranslateModule({
    storeKey: STORE_KEY,
    esc,
    uid,
    toast,
    onSettingsRefresh: () => { if (ui.tab === "settings") renderAll(); },
  });

  /* ---------- settings ---------- */
  function renderSettings(el) {
    const cfg = syncState.cfg || loadSyncCfg() || {};
    const isConnected = !!syncState.fb;
    const theme = getTheme();
    const sub = ui.settingsSub || 'sync';
    let h = `<div class="page" style="max-width:900px"><h2>Settings & more</h2>
  <div class="seg-bar">
    <button class="seg ${sub === 'sync' ? 'on' : ''}" data-action="settings-sub" data-sub="sync">☁️ Sync & Maps</button>
    <button class="seg ${sub === 'trip' ? 'on' : ''}" data-action="settings-sub" data-sub="trip">👥 Trip & People</button>
    <button class="seg ${sub === 'places' ? 'on' : ''}" data-action="settings-sub" data-sub="places">📍 Places</button>
    <button class="seg ${sub === 'data' ? 'on' : ''}" data-action="settings-sub" data-sub="data">🗄️ Data & Loop</button>
  </div>`;
    if (sub === 'sync') {
      h += `<div class="card" id="syncCard"><h3>☁️ Cloud sync (phone ↔ laptop)</h3>
    <p class="hint" style="margin-top:-6px">Free Firebase project + a shared trip PIN. Both of you can edit live. Tickets sync via Firebase Storage and stay cached in IndexedDB for Hà Giang offline.</p>
    <details style="margin-bottom:10px"><summary class="hint" style="cursor:pointer;font-weight:700">▸ Quick 3-minute Firebase setup steps</summary>
      <ol class="hint" style="padding-left:18px;margin-top:6px">
        <li>Create a free project at <a href="https://console.firebase.google.com" target="_blank" rel="noopener">console.firebase.google.com</a></li>
        <li>Add a <b>Web app</b> and copy the <code>firebaseConfig</code> object below</li>
        <li>Enable <b>Firestore Database</b> and <b>Storage</b>, then paste the rules from <code>firebase/firestore.rules</code> and <code>firebase/storage.rules</code></li>
        <li>Host on Firebase Hosting / GitHub Pages / Cloudflare Pages, connect below, then click <b>Copy phone setup link</b> and open it on your phone</li>
      </ol>
    </details>
    <div class="form-grid">
      <label class="f full">Firebase web config (JSON or JS object)<textarea id="fbConfig" rows="6" placeholder='{"apiKey":"...","authDomain":"...","projectId":"...","storageBucket":"...","messagingSenderId":"...","appId":"..."}'>${esc(cfg.raw || (cfg.apiKey ? JSON.stringify({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId, storageBucket: cfg.storageBucket, messagingSenderId: cfg.messagingSenderId, appId: cfg.appId }, null, 2) : ''))}</textarea></label>
      <label class="f">Shared trip PIN (6+ chars — treat like a password)<input id="tripPin" value="${esc(cfg.pin || '')}" placeholder="e.g. HaGiang-2026-x9k2" autocomplete="off"></label>
    </div>
    <div class="add-row" style="flex-wrap:wrap">
      <button class="btn primary" data-action="sync-connect">${isConnected ? 'Reconnect sync' : 'Connect sync'}</button>
      ${isConnected ? '<button class="btn" data-action="copy-pair-link">🔗 Copy phone setup link</button><button class="btn" data-action="sync-push">↑ Push now</button><button class="btn" data-action="sync-pull">↓ Pull now</button><button class="btn" data-action="sync-disconnect">Disconnect</button>' : '<button class="btn" data-action="copy-pair-link">🔗 Copy phone setup link</button>'}
    </div>
    <p class="hint" id="syncStatusText">Status: <b>${esc(syncState.status)}</b>${syncState.error ? ' — ' + esc(syncState.error) : ''}${isDirty() && syncState.cfg ? ' · <i>pending offline edits</i>' : ''}</p>
  </div>`;
  const ks = translate.getKeyState();
  h += `<div class="card"><h3>🌐 Live Voice Translate (Gemini API Key)</h3>
    <p class="hint" style="margin-top:-6px">Enables 1-button Live Auto 🇹🇼 繁體中文 ↔ 🇻🇳 Tiếng Việt voice translation on Android & iPhone. Saved on this device only (never uploaded to Firestore) and automatically bundled into <b>🔗 Copy phone setup link</b>.</p>
    <div class="add-row" style="flex-wrap:wrap;align-items:center">
      <input type="${ks.reveal ? 'text' : 'password'}" class="inp" id="settingsGeminiKey" value="${esc(ks.key)}" placeholder="AIza... or AQ...." style="flex:1;min-width:200px" autocomplete="off" spellcheck="false">
      <button type="button" class="btn sm" data-action="tr-reveal-key" title="Show or hide key">${ks.reveal ? '🙈' : '👁️'}</button>
      <button type="button" class="btn primary" data-action="settings-save-gemini" ${ks.testing ? 'disabled' : ''}>${ks.testing ? 'Testing…' : 'Save & Test'}</button>
      ${ks.key ? '<button type="button" class="btn" data-action="copy-pair-link">🔗 Copy phone setup link</button><button type="button" class="btn danger" data-action="tr-clear-key">Clear</button>' : ''}
    </div>
    <p class="hint" style="margin-top:6px;${ks.status ? `font-weight:700;color:${ks.ok ? 'var(--accent)' : 'var(--danger)'}` : ''}">${ks.status ? esc(ks.status) : (ks.key ? 'Status: <b>Gemini Live key saved on this device ✔</b>' : 'No key saved yet — using Split Instant mode. Get a free key at <a href="https://aistudio.google.com/api-keys" target="_blank" rel="noopener">aistudio.google.com/api-keys</a>.')}</p>
  </div>
  <div class="card"><h3>🗺️ Offline maps & app</h3>
    <p class="hint" style="margin-top:-6px">Pre-download map tiles on Wi-Fi for Vietnam overview, Hà Nội, Sài Gòn, Buôn Ma Thuột, and the Hà Giang loop so Cute & Clean maps work with zero signal.</p>
    <div class="tile-prog"><i id="tileBar"></i></div>
    <p class="hint" id="tileStatus">Checking offline map cache…</p>
    <div class="add-row" style="flex-wrap:wrap">
      <button class="btn primary" data-action="cache-maps">⬇ Download maps for offline</button>
      <button class="btn" data-action="clear-maps">Clear map cache</button>
      <button class="btn" data-action="check-update">🔄 Check app update</button>
      ${deferredInstallPrompt ? '<button class="btn" data-action="install-pwa">📲 Install App</button>' : ''}
      <label class="f" style="margin-left:auto;min-width:140px">Appearance<select data-bind="theme"><option value="auto" ${theme === 'auto' ? 'selected' : ''}>System auto</option><option value="light" ${theme === 'light' ? 'selected' : ''}>Light</option><option value="dark" ${theme === 'dark' ? 'selected' : ''}>Dark</option></select></label>
    </div>
    <p class="hint" style="margin-top:8px">App build: <b>${APP_BUILD}</b> · Installed phone app auto-updates when opened online.</p>
  </div>`;
    } else if (sub === 'trip') {
      h += `<div class="card"><h3>👥 Travelers</h3>`;
      S.people.forEach(p => {
        h += `<div class="person"><input type="color" data-bind="person-color" data-id="${p.id}" value="${esc(p.color)}"><input class="inp" data-bind="person-name" data-id="${p.id}" value="${esc(p.name)}"><button class="btn sm danger" data-action="del-person" data-id="${p.id}">Remove</button></div>`;
      });
      h += `<button class="btn" data-action="add-person">+ Add person</button></div>
    <div class="card"><h3>🧳 Trip</h3><div class="form-grid">
      <label class="f">Trip name<input data-bind="trip-title" value="${esc(S.title)}"></label>
      <label class="f">Subtitle<input data-bind="trip-subtitle" value="${esc(S.subtitle)}"></label>
      <label class="f">Start date<input type="date" data-bind="start" value="${S.startDate}"></label>
      <label class="f">End date<input type="date" data-bind="end" value="${S.endDate}"></label>
    </div></div>
    <div class="card"><h3>💱 Exchange rates</h3><div class="form-grid">
      <label class="f">1 NTD = ? VND<input type="number" step="1" data-bind="vnd" value="${S.rates.vndPerNtd}"></label>
      <label class="f">1 USD = ? NTD<input type="number" step="0.1" data-bind="usd" value="${S.rates.ntdPerUsd}"></label>
    </div><p class="hint">Check the current rate before you go and update it here — all totals update.</p></div>`;
    } else if (sub === 'places') {
      h += `<div class="card"><h3>📍 Places</h3><p class="hint" style="margin-top:-6px">Tip: on the Map tab, tap anywhere → “Save as a place”. Short name is used in the route strip.</p>
    <div class="scroll-x"><table class="tbl"><thead><tr><th>Name</th><th>Short</th><th>Lat</th><th>Lng</th><th></th></tr></thead><tbody>`;
      Object.entries(S.places).sort((a, b) => a[1].name.localeCompare(b[1].name)).forEach(([id, p]) => {
        h += `<tr><td><input class="inp" data-bind="place-name" data-id="${id}" value="${esc(p.name)}"></td>
      <td><input class="inp" style="width:110px" data-bind="place-short" data-id="${id}" value="${esc(p.short || '')}"></td>
      <td><input class="inp" style="width:100px" type="number" step="0.0001" data-bind="place-lat" data-id="${id}" value="${p.lat}"></td>
      <td><input class="inp" style="width:100px" type="number" step="0.0001" data-bind="place-lng" data-id="${id}" value="${p.lng}"></td>
      <td><button class="btn sm ghost danger" data-action="del-place" data-id="${id}">✕</button></td></tr>`;
      });
      h += `</tbody></table></div><div class="add-row"><button class="btn" data-action="add-place">+ Add place</button></div></div>`;
    } else {
      h += `<div class="card"><h3>🏍️ Hà Giang 5-day loop</h3>
      <p class="hint" style="margin-top:-6px">Self-drive, 5 days / 4 nights, ~440 km. Applying replaces every item on the 5 loop days (a backup is kept for undo).</p>
      <div class="add-row" style="align-items:end;flex-wrap:wrap">
        <label class="f" style="max-width:200px">First loop day<input type="date" id="loopStart" value="${(S.flags && /^\d{4}-/.test(S.flags.hgLoop || '')) ? S.flags.hgLoop : '2026-12-22'}"></label>
        <button class="btn primary" data-action="apply-loop">Apply loop</button>
        ${hasUndo() ? '<button class="btn" data-action="undo-loop">↶ Undo loop</button>' : ''}
      </div></div>
    <div class="card"><h3>🗄️ Backup & restore</h3><div class="add-row" style="flex-wrap:wrap">
      <button class="btn" data-action="export-json">💾 Backup (.json)</button>
      <button class="btn" data-action="import-json">📂 Restore backup</button>
      <button class="btn danger" data-action="reset">↺ Reset to sample plan</button>
    </div></div>`;
    }
    el.innerHTML = h + `</div>`;
  }

  /* =========================================================
     Editor dialog
     ========================================================= */
  let editingId = null;
  function placeOptions(sel) {
    return `<option value="">—</option>` + Object.entries(S.places).sort((a, b) => a[1].name.localeCompare(b[1].name))
      .map(([id, p]) => `<option value="${id}" ${id === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  }
  function openEditor(id, preset) {
    let it = id ? S.items.find(i => i.id === id) : null;
    const isNew = !it;
    if (isNew) {
      it = {
        id: uid(), date: (preset && preset.date) || ui.day, type: (preset && preset.type) || 'activity', title: '', time: '', endDate: '', endTime: '', from: '', to: '', via: [], place: '', note: '', booking: '',
        attachments: [],
        cost: { amount: 0, currency: 'VND', per: 'person', payer: (S.people[0] || {}).id, split: [] }, estimate: true
      };
      S.items.push(it);
    }
    editingId = it.id;
    const c = it.cost || {}; const sp = splitOf(it);
    const f = $('#editForm');
    f.innerHTML = `<h3>${isNew ? 'Add item' : 'Edit item'}</h3>
    <div class="form-grid">
  <label class="f">Type<select name="type">${Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${k === it.type ? 'selected' : ''}>${t.icon} ${t.label}</option>`).join('')}</select></label>
  <label class="f full">Title<input name="title" required value="${esc(it.title)}" placeholder="e.g. Sleeper bus to Hà Giang"></label>
  <label class="f">Date<input type="date" name="date" value="${it.date}" required></label>
  <label class="f">Start time<input type="time" name="time" value="${it.time}"></label>
  <label class="f">End date <span class="hint">(overnight / checkout)</span><input type="date" name="endDate" value="${it.endDate}"></label>
  <label class="f">End time<input type="time" name="endTime" value="${it.endTime}"></label>
  <label class="f mv">From<select name="from">${placeOptions(it.from)}</select></label>
  <label class="f mv">To<select name="to">${placeOptions(it.to)}</select></label>
  <label class="f mv full">Via (optional — Ctrl/⌘-click to pick several)<select name="via" multiple size="4">${Object.entries(S.places).map(([pid, p]) => `<option value="${pid}" ${(it.via || []).includes(pid) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
  <label class="f st">Place<select name="place">${placeOptions(it.place)}</select></label>
  <label class="f">Booking code / ref<input name="booking" value="${esc(it.booking)}"></label>
  <label class="f full">Notes<textarea name="note" rows="3">${esc(it.note)}</textarea></label>
  <fieldset class="full"><legend>🎫 Tickets & screenshots</legend>
    <div id="attBox" class="att-list"></div>
    <button type="button" class="btn" style="margin-top:8px" data-action="pick-ticket" data-id="${it.id}">+ Attach photo / PDF</button>
    <p class="hint">Works offline. Files sync to Firebase Storage when Cloud sync is connected.</p>
  </fieldset>
  <fieldset class="full"><legend>💰 Cost</legend><div class="form-grid">
    <label class="f">Amount<input type="number" min="0" step="any" name="amount" value="${+c.amount || 0}"></label>
    <label class="f">Currency<select name="currency">${['NTD', 'VND', 'USD'].map(k => `<option ${k === c.currency ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
    <label class="f">Price is<select name="per"><option value="person" ${c.per === 'person' ? 'selected' : ''}>per person</option><option value="group" ${c.per !== 'person' ? 'selected' : ''}>total for the group</option></select></label>
    <label class="f">Paid by<select name="payer">${S.people.map(p => `<option value="${p.id}" ${p.id === c.payer ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <div class="full"><div class="hint" style="margin-bottom:6px">Who is this for?</div><div class="splits">${S.people.map(p => `<label><input type="checkbox" name="split" value="${p.id}" ${sp.includes(p.id) ? 'checked' : ''}><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.name)}</label>`).join('')}</div></div>
    <label class="full" style="display:flex;gap:8px;align-items:center;font-size:13px"><input type="checkbox" name="estimate" ${it.estimate ? 'checked' : ''}> This is an estimate (not booked yet)</label>
    <div class="full hint" id="costPreview"></div>
  </div></fieldset>
    </div>
    <div class="dlg-foot">
  ${isNew ? '' : '<button type="button" class="btn danger" data-action="delete-item">🗑 Delete</button><button type="button" class="btn" data-action="dup-item">⧉ Duplicate</button>'}
  <span class="sp"></span>
  <button type="button" class="btn" data-action="close-editor">Cancel</button>
  <button type="submit" class="btn primary">Save</button>
    </div>`;
    f.dataset.newId = '';
    f.dataset.draft = isNew ? '1' : '';
    const sync = () => {
      const mv = (TYPES[f.elements.type.value] || {}).move;
      f.querySelectorAll('.mv').forEach(x => x.style.display = mv ? '' : 'none');
      f.querySelectorAll('.st').forEach(x => x.style.display = mv ? 'none' : '');
      const tmp = readForm(f, { id: 'tmp' });
      $('#costPreview').textContent = +tmp.cost.amount ? `Total: ${fmtMoney(itemTotal(tmp), tmp.cost.currency)} ≈ ${fmtMoney(itemTotalNTD(tmp), 'NTD')} · ${fmtMoney(itemTotalNTD(tmp) / splitOf(tmp).length, 'NTD')} each for ${splitOf(tmp).length} people` : '';
    };
    f.oninput = sync; f.onchange = sync; sync();
    $('#editor').showModal();
    refreshAttachList(it.id);
    setTimeout(() => f.elements.title.focus(), 30);
  }
  function readForm(f, base) {
    const fd = new FormData(f);
    const split = fd.getAll('split');
    return Object.assign({}, base, {
      type: fd.get('type'), title: (fd.get('title') || '').trim() || 'Untitled', date: fd.get('date'),
      time: fd.get('time') || '', endDate: fd.get('endDate') || '', endTime: fd.get('endTime') || '',
      from: fd.get('from') || '', to: fd.get('to') || '', via: fd.getAll('via'), place: fd.get('place') || '',
      booking: fd.get('booking') || '', note: fd.get('note') || '', estimate: !!fd.get('estimate'),
      attachments: (base && base.attachments) || [],
      cost: {
        amount: +fd.get('amount') || 0, currency: fd.get('currency'), per: fd.get('per'), payer: fd.get('payer'),
        split: split.length === S.people.length ? [] : split
      },
    });
  }
  function discardEmptyDraft() {
    const f = $('#editForm');
    if (!f || f.dataset.draft !== '1' || !editingId) return;
    const it = S.items.find(i => i.id === editingId);
    if (it && !(it.title || '').trim() && !attOf(it).length && !(+(it.cost || {}).amount)) {
      S.items = S.items.filter(i => i.id !== editingId);
      save();
    }
  }
  $('#editForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const i = S.items.findIndex(x => x.id === editingId);
    if (i < 0) {
      const it = readForm(f, { id: editingId || uid(), attachments: [] });
      S.items.push(it); ui.day = it.date;
    } else {
      S.items[i] = readForm(f, S.items[i]);
      ui.day = S.items[i].date;
    }
    f.dataset.draft = '';
    lastFitDay = null; save(); $('#editor').close(); renderAll();
  });

  /* =========================================================
     Exports
     ========================================================= */
  function download(name, data, mime) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function slug() { return (S.title || 'trip').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'trip'; }

  function routeStrip() {
    const moves = S.items.filter(it => typeOf(it).move && place(it.from) && place(it.to) && place(it.from).major && place(it.to).major)
      .sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1);
    let h = '', last = null;
    moves.forEach(it => {
      if (it.from !== last) h += `<span class="r-city">${esc(pshort(it.from))}</span>`;
      h += `<span class="r-leg">${typeOf(it).icon}</span><span class="r-city">${esc(pshort(it.to))}</span>`;
      last = it.to;
    });
    return h;
  }
  function routeSVG(W, H) {
    const used = new Set();
    S.items.forEach(it => [it.place, it.from, it.to, ...(it.via || [])].forEach(x => x && place(x) && used.add(x)));
    const pts = [...used].map(id => ({ id, ...place(id) }));
    if (!pts.length) return '';
    const pad = 44;
    let minLat = Math.min(...pts.map(p => p.lat)), maxLat = Math.max(...pts.map(p => p.lat));
    let minLng = Math.min(...pts.map(p => p.lng)), maxLng = Math.max(...pts.map(p => p.lng));
    const kx = Math.cos((minLat + maxLat) / 2 * Math.PI / 180);
    const w = Math.max(0.5, (maxLng - minLng) * kx), hgt = Math.max(0.5, maxLat - minLat);
    const k = Math.min((W - 2 * pad) / w, (H - 2 * pad) / hgt);
    const ox = (W - w * k) / 2, oy = (H - hgt * k) / 2;
    const P = p => [ox + (p.lng - minLng) * kx * k, oy + (maxLat - p.lat) * k];
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg" style="display:block">
  <defs><pattern id="g" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#eef0ea" stroke-width="1"/></pattern></defs>
  <rect width="${W}" height="${H}" rx="10" fill="#f4f8f6"/><rect width="${W}" height="${H}" rx="10" fill="url(#g)"/>`;
    S.items.filter(it => typeOf(it).move && place(it.from) && place(it.to)).forEach(it => {
      const t = typeOf(it);
      const xy = [it.from, ...(it.via || []), it.to].map(place).filter(Boolean).map(P);
      s += `<polyline points="${xy.map(q => q.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${t.color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" ${t.dash ? 'stroke-dasharray="7 6"' : ''} opacity=".85"/>`;
    });
    pts.forEach(p => { const [x, y] = P(p); s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${p.major ? 6 : 3.5}" fill="${p.major ? '#0f766e' : '#7aa7a2'}" stroke="#fff" stroke-width="2"/>`; });
    pts.filter(p => p.label).forEach(p => {
      const [x, y] = P(p); const right = x < W * 0.75; const txt = esc(p.short || p.name);
      s += `<text x="${(x + (right ? 10 : -10)).toFixed(1)}" y="${(y + 4).toFixed(1)}" font-family="Be Vietnam Pro, sans-serif" font-size="13" font-weight="700" fill="#1c2626" text-anchor="${right ? 'start' : 'end'}" paint-order="stroke" stroke="#f4f8f6" stroke-width="4">${txt}</text>`;
    });
    s += `<text x="${W - 12}" y="${H - 12}" text-anchor="end" font-family="Be Vietnam Pro, sans-serif" font-size="10" fill="#8a9595">✈ dashed = flight · solid = road</text></svg>`;
    return s;
  }
  function buildReport() {
    const days = tripDays(), tot = totalNTD(), n = S.people.length || 1, cats = catTotals(), b = balances(), st = settle(b);
    const est = totalNTD(S.items.filter(i => i.estimate));
    let h = `<div class="r-page">
  <header class="r-cover"><div class="r-kicker">Travel itinerary · ${days.length} days · ${Math.max(0, days.length - 1)} nights</div>
    <h1>${esc(S.title)}</h1><p class="r-sub">${esc(S.subtitle)}</p>
    <div class="r-meta"><span>📅 ${fmtLong(S.startDate)} – ${fmtLong(S.endDate)}</span><span>👥 ${S.people.map(p => esc(p.name)).join(', ')}</span></div></header>
  <div class="r-strip">${routeStrip()}</div>
  <div class="r-overview"><div class="r-map">${routeSVG(560, 430)}</div>
    <div class="r-tiles">
      <div class="r-tile"><small>Trip total</small><b>${fmtMoney(tot, 'NTD')}</b></div>
      <div class="r-tile"><small>Per person</small><b>${fmtMoney(tot / n, 'NTD')}</b></div>
      <div class="r-tile"><small>In VND</small><b style="font-size:15px">${fmtMoney(tot * S.rates.vndPerNtd, 'VND')}</b></div>
      <div class="r-tile"><small>Still estimated</small><b style="font-size:15px">${fmtMoney(est, 'NTD')}</b></div>
      <div class="r-mini">${days.map(d => `<div><b>Day ${dayNo(d)}</b><span style="width:72px;color:#667272">${fmtDay(d)}</span><span>${esc(di(d).title)}</span></div>`).join('')}</div>
    </div></div>
  <h2 class="r-h2">Day by day</h2>`;
    days.forEach(d => {
      const its = itemsOn(d), info = di(d), t = totalNTD(its);
      h += `<section class="r-day"><div class="r-dayhead"><div class="r-badge"><small>DAY</small>${dayNo(d)}</div>
    <div><div class="r-date">${fmtDay(d)}</div><div class="r-dtitle">${esc(info.title)}</div></div>
    <div class="r-dcost">${t ? fmtMoney(t, 'NTD') : ''}</div></div>`;
      if (info.note) h += `<p class="r-note">${esc(info.note)}</p>`;
      staysOn(d).forEach(s => h += `<p class="r-stay">🏨 Staying at ${esc(s.title)}</p>`);
      its.forEach(it => {
        const ty = typeOf(it), tt = timeText(it), c = it.cost || {};
        h += `<div class="r-item"><div class="r-time">${esc(tt.start)}<small>${esc(tt.end)}</small></div>
      <div class="r-ico" style="background:${ty.color}22">${ty.icon}</div>
      <div class="r-body"><b>${esc(it.title)}</b>${routeText(it) ? `<div class="r-route">${esc(routeText(it))}</div>` : ''}${it.note ? `<div class="r-n">${esc(it.note)}</div>` : ''}${it.booking ? `<div class="r-n">🎫 ${esc(it.booking)}</div>` : ''}</div>
      <div class="r-cost">${+c.amount ? `${fmtMoney(c.amount, c.currency)}${c.per === 'person' ? ' /pp' : ''}${it.estimate ? '<small>estimate</small>' : ''}` : ''}</div></div>`;
      });
      h += `</section>`;
    });
    h += `<h2 class="r-h2">Budget</h2><div class="r-budget">
  <div class="r-box"><h4>By category</h4><table class="r-tbl"><tbody>${Object.entries(CATS).map(([k, c]) => `<tr><td><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${c.color};margin-right:6px"></span>${c.label}</td><td style="text-align:right">${fmtMoney(cats[k], 'NTD')}</td><td style="text-align:right;color:#667272">${tot ? Math.round(cats[k] / tot * 100) : 0}%</td></tr>`).join('')}
    <tr><td><b>Total</b></td><td style="text-align:right"><b>${fmtMoney(tot, 'NTD')}</b></td><td></td></tr></tbody></table></div>
  <div class="r-box"><h4>Per person</h4><table class="r-tbl"><thead><tr><th>Name</th><th style="text-align:right">Share</th><th style="text-align:right">Paid</th></tr></thead><tbody>${S.people.map(p => `<tr><td>${esc(p.name)}</td><td style="text-align:right">${fmtMoney((b[p.id] || {}).share, 'NTD')}</td><td style="text-align:right">${fmtMoney((b[p.id] || {}).paid, 'NTD')}</td></tr>`).join('')}</tbody></table>
    ${st.length ? `<h4 style="margin-top:10px">Settle up</h4>${st.map(s => `<div style="font-size:12px;padding:2px 0">${esc(person(s.from).name)} → ${esc(person(s.to).name)}: <b>${fmtMoney(s.amt, 'NTD')}</b></div>`).join('')}` : ''}</div>
    </div>
    <div class="r-foot">Rate used: 1 NTD = ${nf.format(S.rates.vndPerNtd)} VND · Generated ${fmtLong(ds(new Date()))}</div></div>`;
    return h;
  }
  function exportPrint() { $('#report').innerHTML = buildReport(); setTimeout(() => window.print(), 80); }
  async function exportPNG() {
    if (!window.html2canvas) { alert('PNG export needs an internet connection to load html2canvas. Use Print → Save as PDF instead.'); return; }
    const r = $('#report'); r.innerHTML = buildReport(); r.classList.add('capture');
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const canvas = await html2canvas(r.firstElementChild, { scale: 2, backgroundColor: '#fbf8f2', useCORS: true, logging: false });
      canvas.toBlob(b => download(slug() + '-itinerary.png', b), 'image/png');
    } catch (e) { alert('Could not create the image: ' + e.message); }
    finally { r.classList.remove('capture'); }
  }
  function icsEsc(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function icsFold(line) { const out = []; let s = line; while (s.length > 73) { out.push(s.slice(0, 73)); s = ' ' + s.slice(73); } out.push(s); return out.join('\r\n'); }
  function icsDT(date, time) { return date.replace(/-/g, '') + 'T' + time.replace(':', '') + '00'; }
  function exportICS() {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Trip Planner//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + icsEsc(S.title)];
    S.items.slice().sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1).forEach(it => {
      const t = typeOf(it), c = it.cost || {};
      L.push('BEGIN:VEVENT', 'UID:' + it.id + '@trip-planner', 'DTSTAMP:' + stamp);
      if (it.time) {
        const tz1 = tzOf(t.move ? it.from : it.place);
        let ed = it.endDate || it.date, et = it.endTime;
        if (!et) { const [hh, mm] = it.time.split(':').map(Number); const dd = pd(it.date); dd.setHours(hh + 1, mm); ed = ds(dd); et = String(dd.getHours()).padStart(2, '0') + ':' + String(dd.getMinutes()).padStart(2, '0'); }
        const tz2 = t.move ? tzOf(it.to) : tz1;
        L.push(`DTSTART;TZID=${tz1}:${icsDT(it.date, it.time)}`, `DTEND;TZID=${tz2}:${icsDT(ed, et)}`);
      } else {
        const end = it.endDate && it.endDate > it.date ? it.endDate : addDays(it.date, 1);
        L.push('DTSTART;VALUE=DATE:' + it.date.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + end.replace(/-/g, ''));
      }
      L.push('SUMMARY:' + icsEsc(t.icon + ' ' + it.title));
      const loc = routeText(it); if (loc) L.push('LOCATION:' + icsEsc(loc));
      const desc = [it.note, it.booking ? 'Booking: ' + it.booking : '', +c.amount ? `Cost: ${fmtMoney(c.amount, c.currency)} ${c.per === 'person' ? 'per person' : 'total'}${it.estimate ? ' (estimate)' : ''}` : ''].filter(Boolean).join('\n');
      if (desc) L.push('DESCRIPTION:' + icsEsc(desc));
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    download(slug() + '.ics', L.map(icsFold).join('\r\n'), 'text/calendar');
  }
  function csvCell(v) { v = String(v ?? ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function exportCSV() {
    const rows = [['Date', 'Day', 'Time', 'Type', 'Category', 'Title', 'Route / place', 'Price', 'Currency', 'Price is', 'People', 'Total (orig.)', 'Total NTD', 'Total VND', 'Paid by', 'For', 'Status', 'Booking', 'Notes']];
    S.items.slice().sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1).forEach(it => {
      const c = it.cost || {}, t = typeOf(it), sp = splitOf(it), ntd = itemTotalNTD(it);
      rows.push([it.date, dayNo(it.date), it.time, t.label, CATS[t.cat].label, it.title, routeText(it), +c.amount || 0, c.currency, c.per === 'person' ? 'per person' : 'group total', sp.length,
      Math.round(itemTotal(it)), Math.round(ntd), Math.round(ntd * S.rates.vndPerNtd), (person(c.payer) || S.people[0] || {}).name || '',
      sp.length === S.people.length ? 'everyone' : sp.map(id => (person(id) || {}).name).join(' + '), it.estimate ? 'estimate' : 'confirmed', it.booking, it.note]);
    });
    const b = balances();
    rows.push([], ['Person', 'Share NTD', 'Paid NTD', 'Balance NTD']);
    S.people.forEach(p => { const v = b[p.id]; rows.push([p.name, Math.round(v.share), Math.round(v.paid), Math.round(v.paid - v.share)]); });
    rows.push([], ['Total NTD', Math.round(totalNTD())], ['Rate', `1 NTD = ${S.rates.vndPerNtd} VND`]);
    download(slug() + '-fees.csv', '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
  }
  async function exportJSON() {
    const clone = stripCloud(S);
    for (const it of clone.items || []) {
      for (const a of it.attachments || []) {
        try {
          const rec = await fileGet(a.id);
          if (rec && rec.blob && rec.blob.size < 2_000_000) a.dataUrl = await blobToDataUrl(rec.blob);
        } catch (e) { }
      }
    }
    download(slug() + '-backup.json', JSON.stringify(clone, null, 2), 'application/json');
  }
  async function restoreAttachmentBlobs(state) {
    for (const it of state.items || []) {
      for (const a of it.attachments || []) {
        if (!a.dataUrl) continue;
        try {
          const res = await fetch(a.dataUrl);
          const blob = await res.blob();
          await filePut(a.id, { blob, meta: a });
        } catch (e) { }
        delete a.dataUrl;
      }
    }
  }
  $('#importFile').addEventListener('change', e => {
    const file = e.target.files[0]; if (!file) return;
    const rd = new FileReader();
    rd.onload = async () => {
      try {
        const s = JSON.parse(rd.result);
        if (!s.items || !s.people || !s.places) throw new Error('not a trip backup');
        await restoreAttachmentBlobs(s);
        S = normalizeState(Object.assign(sample(), s)); ui.day = S.startDate; lastFitDay = null; save(); renderAll(); fitAll();
        alert('Plan restored ✔');
      } catch (err) { alert('Could not read this file: ' + err.message); }
      e.target.value = '';
    };
    rd.readAsText(file);
  });
  function parseFbConfig(text) {
    const t = (text || '').trim();
    if (!t) throw new Error('Paste your Firebase web config');
    try { return JSON.parse(t); } catch (e) { }
    const get = key => {
      const m = t.match(new RegExp(key + `\\s*:\\s*['"]([^'"]+)`));
      return m && m[1];
    };
    const cfg = {
      apiKey: get('apiKey'), authDomain: get('authDomain'), projectId: get('projectId'),
      storageBucket: get('storageBucket'), messagingSenderId: get('messagingSenderId'), appId: get('appId')
    };
    if (!cfg.apiKey || !cfg.projectId) throw new Error('Could not parse firebaseConfig — paste JSON or the config object');
    return cfg;
  }

  /* =========================================================
     Events
     ========================================================= */
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-action]'); if (!a) return;
    const act = a.dataset.action, id = a.dataset.id;
    if (act.startsWith('export') || act === 'import-json') $('#exportMenu').removeAttribute('open');
    if (act.startsWith('tr-') || act === 'settings-save-gemini') {
      if (translate.handleAction(act, a)) return;
    }
    switch (act) {
      case 'tab':
        if (ui.tab === 'translate' && a.dataset.tab !== 'translate') translate.stop();
        ui.tab = a.dataset.tab;
        ui.tripOpen = false;
        if (ui.tab === 'map') lastFitDay = null;
        renderAll();
        if ((ui.tab === 'plan' || ui.tab === 'map') && map) setTimeout(() => { map.invalidateSize(); renderMap(); }, 80);
        break;
      case 'toggle-map-view':
        ui.tab = ui.tab === 'map' ? 'plan' : 'map';
        if (ui.tab === 'map') { ui.mapFilter = 'day'; lastFitDay = null; }
        renderAll();
        if (map) setTimeout(() => { map.invalidateSize(); renderMap(); }, 80);
        break;
      case 'toggle-plan-map':
        setPlanMapOpen(!layout.mapOpen);
        break;
      case 'toggle-trip-summary': ui.tripOpen = !ui.tripOpen; renderAll(); break;
      case 'cal-mode': ui.calMode = a.dataset.mode || 'grid'; renderAll(); break;
      case 'fees-sub': ui.feesSub = a.dataset.sub; renderAll(); break;
      case 'settings-sub': ui.settingsSub = a.dataset.sub; renderAll(); break;
      case 'map-style': setMapStyle(a.dataset.style); break;
      case 'map-day':
        if (a.dataset.date === 'all') { ui.mapFilter = 'all'; }
        else { ui.mapFilter = 'day'; ui.day = a.dataset.date; }
        closeMapSheet();
        lastFitDay = null;
        renderMap();
        break;
      case 'map-locate': locateMe(); break;
      case 'map-fit': ui.mapFilter = 'all'; closeMapSheet(); renderMapDaysBar(); lastFitDay = 'ALL'; fitAll(); break;
      case 'close-map-sheet': closeMapSheet(); break;
      case 'select-day': ui.day = a.dataset.date; ui.mapFilter = 'day'; renderAll(); break;
      case 'go-day': if (a.dataset.date) { ui.day = a.dataset.date; ui.mapFilter = 'day'; renderAll(); } break;
      case 'open-day': ui.day = a.dataset.date; ui.tab = 'plan'; ui.mapFilter = 'day'; closeMapSheet(); lastFitDay = null; renderAll(); if (map) setTimeout(() => { map.invalidateSize(); lastFitDay = null; renderMap(); }, 80); break;
      case 'edit-item': openEditor(id); break;
      case 'add-item': openEditor(null, { date: a.dataset.date, type: a.dataset.type }); break;
      case 'close-editor': discardEmptyDraft(); $('#editor').close(); renderAll(); break;
      case 'delete-item':
        if (confirm('Delete this item?')) { S.items = S.items.filter(i => i.id !== editingId); save(); $('#editForm').dataset.draft = ''; $('#editor').close(); renderAll(); }
        break;
      case 'fab-add': openEditor(null, { date: ui.day, type: 'activity' }); break;
      case 'pick-ticket': {
        ui.attachItemId = id || editingId;
        const pk = $('#ticketPicker');
        if (pk && ui.attachItemId) {
          pk.value = '';
          pk.click();
        }
        break;
      }
      case 'view-tickets': openVault(id); break;
      case 'all-tickets':
        if ($('#vault').open) { cleanupVaultUrls(); openVaultItemId = null; $('#vault').close(); }
        ui.tab = 'tickets'; renderAll();
        break;
      case 'check-update': checkForAppUpdate(true); break;
      case 'open-sync': ui.tab = 'settings'; ui.settingsSub = 'sync'; renderAll(); setTimeout(() => $('#syncCard')?.scrollIntoView({ behavior: 'smooth' }), 50); break;
      case 'install-pwa': {
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          deferredInstallPrompt.userChoice.then(() => {
            deferredInstallPrompt = null;
            const b = $('#installBtn'); if (b) b.hidden = true;
            if (ui.tab === 'settings') renderAll();
          });
        }
        break;
      }
      case 'open-ticket': {
        const it = S.items.find(i => i.id === a.dataset.item);
        const att = it && attOf(it).find(x => x.id === a.dataset.file);
        if (att) openTicketBlob(att);
        break;
      }
      case 'del-ticket': removeTicket(a.dataset.item, a.dataset.file); break;
      case 'close-vault': cleanupVaultUrls(); openVaultItemId = null; $('#vault').close(); break;
      case 'edit-from-vault': cleanupVaultUrls(); openVaultItemId = null; $('#vault').close(); openEditor(id); break;
      case 'sync-connect': {
        (async () => {
          try {
            const parsed = parseFbConfig(($('#fbConfig') || {}).value || '');
            parsed.pin = ($('#tripPin') || {}).value || '';
            parsed.raw = ($('#fbConfig') || {}).value || '';
            await connectSync(parsed, { manual: true });
            toast('Live sync is on ✔ Tap "Copy phone setup link" to pair your phone.', 3500);
          } catch (err) { setSyncStatus('error', err.message); alert(err.message); }
        })();
        break;
      }
      case 'copy-pair-link': copyPairingLink(); break;
      case 'sync-push': pushCloud().then(() => { syncPendingAttachments().catch(() => { }); toast('Pushed local plan to cloud ✔'); }); break;
      case 'sync-pull': pullCloudNow(); break;
      case 'sync-disconnect': disconnectSync(); break;
      case 'cache-maps': cacheOfflineMaps(); break;
      case 'clear-maps': clearOfflineMaps(); break;
      case 'dup-item': {
        const src = S.items.find(i => i.id === editingId); if (!src) break;
        const cp = JSON.parse(JSON.stringify(src)); cp.id = uid(); cp.title += ' (copy)'; S.items.push(cp); save();
        $('#editor').close(); renderAll(); openEditor(cp.id); break;
      }
      case 'focus-item': {
        const it = S.items.find(i => i.id === id); if (!it) break;
        const isMobile = window.innerWidth <= 760;
        if (isMobile) { ui.tab = 'map'; ui.mapFilter = 'day'; renderAll(); }
        else if (ui.tab === 'plan' && !layout.mapOpen) { setPlanMapOpen(true); }
        const p = destPlace(it);
        setTimeout(() => {
          if (!isMapVisible()) return;
          map.invalidateSize();
          const pts = itemPoints(it);
          try {
            if (pts.length > 1) map.flyToBounds(pts, { padding: safeMapPad(60), maxZoom: 12, duration: .8 });
            else if (pts.length) map.flyTo(pts[0], 13, { duration: .8 });
          } catch (e) { }
          if (p) { const pid = Object.keys(S.places).find(k => S.places[k] === p); if (pid) openMapSheet(pid); }
        }, isMobile ? 90 : 80);
        break;
      }
      case 'add-person': { const n = S.people.length; S.people.push({ id: 'p' + uid(), name: 'Traveler ' + (n + 1), color: PALETTE[n % PALETTE.length] }); save(); renderAll(); break; }
      case 'del-person':
        if (S.people.length <= 1) { alert('Keep at least one person.'); break; }
        if (confirm('Remove this person? Their shares are re-split among the others.')) {
          S.people = S.people.filter(p => p.id !== id);
          S.items.forEach(i => { if (i.cost) { i.cost.split = (i.cost.split || []).filter(x => x !== id); if (i.cost.payer === id) i.cost.payer = S.people[0].id; } });
          save(); renderAll();
        }
        break;
      case 'add-place': { const pid = 'x' + uid(); S.places[pid] = { name: 'New place', short: '', lat: 21.03, lng: 105.85 }; save(); renderAll(); break; }
      case 'del-place': {
        const usedBy = S.items.filter(i => [i.place, i.from, i.to, ...(i.via || [])].includes(id)).length;
        if (confirm(usedBy ? `This place is used by ${usedBy} item(s). Remove it anyway?` : 'Remove this place?')) {
          delete S.places[id];
          S.items.forEach(i => { ['place', 'from', 'to'].forEach(k => { if (i[k] === id) i[k] = ''; }); i.via = (i.via || []).filter(v => v !== id); });
          save(); renderAll();
        }
        break;
      }
      case 'add-check': S.checklist.push({ id: uid(), text: '', done: false }); save(); renderAll(); { const ins = document.querySelectorAll('[data-bind="check-text"]'); ins[ins.length - 1]?.focus(); } break;
      case 'del-check': S.checklist = S.checklist.filter(c => c.id !== id); save(); renderAll(); break;
      case 'reset': if (confirm('Replace everything with the original sample plan? (Make a backup first if unsure.)')) { S = sample(); ui.day = S.startDate; lastFitDay = null; save(); renderAll(); fitAll(); } break;
      case 'apply-loop': {
        const start = a.dataset.start || ($('#loopStart') || {}).value || '2026-12-22';
        const dates = [0, 1, 2, 3, 4].map(n => addDays(start, n));
        const old = S.items.filter(i => dates.includes(i.date)).sort((x, y) => sortKey(x) < sortKey(y) ? -1 : 1);
        const list = old.length ? `\n\nThese ${old.length} item(s) on those days will be replaced:\n` + old.map(i => '• ' + fmtShort(i.date) + ' ' + i.title).join('\n') : '';
        if (!confirm(`Apply the 5-day Hà Giang loop on ${fmtDay(dates[0])} – ${fmtDay(dates[4])}?${list}\n\nA backup is kept — undo it in People & Settings.`)) break;
        try { localStorage.setItem(STORE_KEY + '-undo', JSON.stringify(S)); } catch (e) { }
        applyHaGiangLoop(S, start);
        ui.day = start; lastFitDay = null; save(); renderAll();
        break;
      }
      case 'undo-loop': {
        let raw = null; try { raw = localStorage.getItem(STORE_KEY + '-undo'); } catch (e) { }
        if (raw && confirm('Restore the plan exactly as it was before the loop was applied?')) {
          S = JSON.parse(raw); try { localStorage.removeItem(STORE_KEY + '-undo'); } catch (e) { }
          ui.day = S.startDate; lastFitDay = null; save(); renderAll();
        }
        break;
      }
      case 'dismiss-loop': S.flags = Object.assign({}, S.flags, { hgLoop: 'dismissed' }); save(); renderAll(); break;
      case 'export-print': exportPrint(); break;
      case 'export-png': exportPNG(); break;
      case 'export-ics': exportICS(); break;
      case 'export-csv': exportCSV(); break;
      case 'export-json': exportJSON(); break;
      case 'import-json': $('#importFile').click(); break;
    }
  });
  document.addEventListener('click', e => { const m = $('#exportMenu'); if (m.open && !m.contains(e.target)) m.removeAttribute('open'); });

  function applyBind(el) {
    const k = el.dataset.bind, id = el.dataset.id, v = el.type === 'checkbox' ? el.checked : el.value;
    const pl = S.places[id], pe = person(id), ck = S.checklist.find(c => c.id === id);
    switch (k) {
      case 'day-title': di(el.dataset.date).title = v; break;
      case 'day-note': di(el.dataset.date).note = v; break;
      case 'trip-title': S.title = v; break;
      case 'trip-subtitle': S.subtitle = v; break;
      case 'start': if (v && v <= S.endDate) S.startDate = v; break;
      case 'end': if (v && v >= S.startDate) S.endDate = v; break;
      case 'vnd': if (+v > 0) S.rates.vndPerNtd = +v; break;
      case 'usd': if (+v > 0) S.rates.ntdPerUsd = +v; break;
      case 'person-name': if (pe) pe.name = v; break;
      case 'person-color': if (pe) pe.color = v; break;
      case 'place-name': if (pl) pl.name = v; break;
      case 'place-short': if (pl) pl.short = v; break;
      case 'place-lat': if (pl && v !== '') pl.lat = +v; break;
      case 'place-lng': if (pl && v !== '') pl.lng = +v; break;
      case 'check-done': if (ck) ck.done = v; break;
      case 'check-text': if (ck) ck.text = v; break;
      case 'theme': applyTheme(v); return;
    }
    save();
  }
  document.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.bind) applyBind(e.target); });
  $('#ticketPicker').addEventListener('change', async e => {
    const itemId = ui.attachItemId || editingId;
    const files = [...(e.target.files || [])];
    if (itemId && files.length) {
      await addTicketFiles(itemId, files);
    }
    e.target.value = '';
  });
  document.addEventListener('change', e => {
    if (!(e.target.dataset && e.target.dataset.bind)) return;
    applyBind(e.target);
    const region = e.target.closest('#sidebar, #detail, .view');
    // re-render everything except the region being typed in (keeps focus), but the checklist progress needs a refresh
    renderAll(e.target.dataset.bind === 'check-done' ? null : region);
  });
  $('#editor').addEventListener('cancel', () => discardEmptyDraft());
  $('#vault').addEventListener('close', () => { cleanupVaultUrls(); openVaultItemId = null; });

  window.addEventListener('beforeinstallprompt', ev => {
    ev.preventDefault();
    deferredInstallPrompt = ev;
    const b = $('#installBtn'); if (b) b.hidden = false;
    if (ui.tab === 'settings') renderAll();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    const b = $('#installBtn'); if (b) b.hidden = true;
    toast('App installed ✔');
  });

  let swReg = null, swReloading = false;
  async function checkForAppUpdate(manual = false) {
    if (!('serviceWorker' in navigator)) { if (manual) toast('Offline app updates need HTTPS'); return; }
    try {
      const reg = swReg || await navigator.serviceWorker.getRegistration();
      if (!reg) { if (manual) toast('App is already on the latest version (' + APP_BUILD + ')'); return; }
      await reg.update();
      if (manual) {
        if (reg.installing || reg.waiting) toast('Downloading latest update…');
        else toast('Already up to date (' + APP_BUILD + ') ✔');
      }
    } catch (e) { if (manual) toast('Could not check updates offline'); }
  }
  if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || swReloading) return;
      swReloading = true;
      toast('Updated to latest version — refreshing…', 1800);
      setTimeout(() => location.reload(), 350);
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
        swReg = reg;
        reg.update().catch(() => { });
        setTimeout(queryTileCacheStatus, 400);
      }).catch(() => { });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') translate.stop();
      if (document.visibilityState === 'visible' && navigator.onLine) checkForAppUpdate(false);
    });
    navigator.serviceWorker.addEventListener('message', ev => {
      const d = ev.data || {};
      if (d.type === 'TILE_CACHE_STATUS') {
        tileState.count = d.count;
        updateTileUI();
      }
      if (d.type === 'CACHE_TILES_PROGRESS') {
        tileState.busy = true;
        tileState.done = (d.ok || 0) + (d.skipped || 0) + (d.fail || 0);
        tileState.total = d.total || 0;
        tileState.fail = d.fail || 0;
        updateTileUI();
      }
      if (d.type === 'CACHE_TILES_DONE') {
        tileState.busy = false;
        tileState.count = d.cachedCount ?? ((d.ok || 0) + (d.skipped || 0));
        updateTileUI();
        toast(`Offline maps ready: ${tileState.count} tiles cached ✔`, 3500);
      }
    });
  }
  window.addEventListener('online', () => {
    checkForAppUpdate(false);
    const cfg = syncState.cfg || loadSyncCfg();
    if (cfg && cfg.apiKey && cfg.pin) {
      if (syncState.fb) {
        setSyncStatus('live');
        if (isDirty()) pushCloud();
        syncPendingAttachments().catch(() => { });
      } else {
        connectSync(cfg).catch(err => setSyncStatus('error', err.message));
      }
    } else {
      setSyncStatus('local');
    }
  });
  window.addEventListener('offline', () => setSyncStatus('offline'));

  /* boot */
  let hashPairedGemini = false;
  function handleStartupHash() {
    const h = (location.hash || '').replace(/^#/, '');
    if (!h) return null;
    if (h.startsWith('sync=')) {
      try {
        const payload = decodeSyncPayload(h.slice(5));
        history.replaceState(null, '', location.pathname + location.search);
        if (payload && payload.geminiKey) {
          translate.setKey(payload.geminiKey);
          hashPairedGemini = true;
        }
        if (payload && payload.apiKey && payload.projectId && payload.pin) return payload;
        if (hashPairedGemini) ui.tab = 'translate';
      } catch (e) { }
    }
    if (h.startsWith('tab=')) {
      const t = h.slice(4);
      if (['plan', 'tickets', 'map', 'calendar', 'fees', 'checklist', 'translate', 'settings'].includes(t)) ui.tab = t;
    }
    if (h === 'tickets=all') {
      ui.tab = 'tickets';
    }
    return null;
  }
  const hashSyncCfg = handleStartupHash();
  applyPanelLayout();
  initPanelResizers();
  setSyncStatus(navigator.onLine ? 'local' : 'offline');
  renderAll();
  initMap();
  lastFitDay = ui.day;
  renderMap();
  fitAll();
  const bootCfg = hashSyncCfg || loadSyncCfg();
  if (bootCfg && bootCfg.apiKey && bootCfg.pin) {
    connectSync(bootCfg).then(() => {
      if (hashSyncCfg) toast(hashPairedGemini ? 'Paired Cloud Sync + Gemini Translate key ✔' : 'Paired & connected to live trip sync ✔', 3800);
    }).catch(err => setSyncStatus('error', err.message));
  } else if (hashPairedGemini) {
    toast('Gemini Translate key paired ✔ Auto-Detect is ready!', 3800);
  }

  return { translate };
}
