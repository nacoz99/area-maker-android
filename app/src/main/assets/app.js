const KUNCI = 'areamaker';
const $ = s => document.querySelector(s);
let data = [];
try { data = JSON.parse(localStorage.getItem(KUNCI)) || []; }
catch { alert('Data tersimpan tidak bisa dibaca.'); }

const map = L.map('map', { zoomControl: false, rotate: true, touchRotate: true, rotateControl: false }).setView([-0.95, 100.42], 12);
const lapis = {
  satelit: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 21, maxNativeZoom: 17, detectRetina: true, zIndex: 1, keepBuffer: 4, updateWhenIdle: false, attribution: 'Tiles © Esri, nama jalan © OpenStreetMap' }),
  jalan: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    { maxZoom: 20, maxNativeZoom: 19, attribution: '© OpenStreetMap' })
};
let jenis = 'satelit';
lapis[jenis].addTo(map);
const grup = L.layerGroup().addTo(map);
const pin = {};
let posisi, titikSaya, edit, titikBaru;

// Foto disimpan di IndexedDB karena localStorage terlalu kecil
const bukaDb = new Promise((ok, gagal) => {
  const r = indexedDB.open('areamaker', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('foto');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => gagal(r.error);
});
async function foto(aksi, ...arg) {
  const db = await bukaDb;
  return new Promise((ok, gagal) => {
    const t = db.transaction('foto', aksi === 'get' ? 'readonly' : 'readwrite');
    const r = t.objectStore('foto')[aksi](...arg);
    t.oncomplete = () => ok(r.result);
    t.onabort = () => gagal(t.error);
  });
}
let sesi, nomorWa;
const daftarFoto = v => [].concat(v || []);

function isiGeser(wadah, list, tambahan) {
  wadah.replaceChildren(...list.map((src, i) => {
    const s = el('div', '', { className: 'slide' });
    const img = el('img', '', { className: 'foto', src, alt: `Foto rumah ${i + 1}` });
    s.append(img);
    tambahan?.(s, img, i);
    return s;
  }));
  wadah.hidden = !list.length;
}
function bukaFoto(list, mulai) {
  const w = $('#fotoBesar');
  isiGeser(w, list);
  const nomor = i => $('#nomorFoto').textContent = `${i + 1} / ${list.length}`;
  $('#dFoto').showModal();
  w.scrollLeft = mulai * (w.clientWidth + 8);
  nomor(mulai);
  w.onscroll = () => nomor(Math.round(w.scrollLeft / (w.clientWidth + 8)));
}
function tampilForm(s) {
  if (s !== sesi) return;
  isiGeser($('#pratinjau'), s.foto, (slide, img, i) => slide.append(el('button', 'Hapus foto', {
    type: 'button', className: 'buang', onclick: () => { s.foto.splice(i, 1); tampilForm(s); }
  })));
}

function el(tag, teks, attr = {}) {
  const e = Object.assign(document.createElement(tag), attr);
  if (teks) e.textContent = teks;
  return e;
}
function simpan() {
  try { localStorage.setItem(KUNCI, JSON.stringify(data)); }
  catch { alert('Gagal menyimpan. Penyimpanan HP mungkin penuh.'); }
}
function cocok(b) {
  const q = $('#cari').value.toLowerCase();
  const a = $('#pilihArea').value;
  return (!a || b.area === a) && [b.nama, b.hp, b.alamat, b.area, b.catatan].join(' ').toLowerCase().includes(q);
}
function kartu(b) {
  const k = el('div', '', { className: 'kartu' });
  k.append(el('strong', b.nama), el('p', [b.hp, b.alamat, b.area, b.catatan].filter(Boolean).join('\n')));
  const geser = el('div', '', { className: 'geser', hidden: true });
  const jumlah = el('p');
  foto('get', b.id).then(v => {
    const list = daftarFoto(v);
    isiGeser(geser, list, (slide, img, i) => img.onclick = () => bukaFoto(list, i));
    if (list.length > 1) jumlah.textContent = `${list.length} foto, geser untuk melihat`;
  });
  k.append(geser, jumlah);
  const aksi = el('div', '', { className: 'aksi' });
  aksi.append(el('a', 'Rute', { target: '_blank', href: `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}` }));
  let hp = (b.hp || '').replace(/\D/g, '');
  if (hp) {
    hp = hp.replace(/^0/, '62');
    aksi.append(el('button', 'Asisten WA', { onclick: () => bukaAsistenWA(b.id) }));
  }
  aksi.append(el('button', 'Ubah', { onclick: () => bukaForm(b) }));
  aksi.append(el('button', 'Hapus', { onclick: () => {
    if (!confirm(`Hapus ${b.nama}?`)) return;
    data = data.filter(x => x !== b); foto('delete', b.id); simpan(); gambar();
  }}));
  k.append(aksi);
  return k;
}
// Data buyer untuk peta dan WhatsApp.
const buyer = id => data.find(b => b.id === id);
function labelPin(b) {
  return b.nama;
}

// Asisten WhatsApp untuk menghubungi buyer.
let targetWA = null;
function susunPesanWA() {
  const b = buyer(targetWA);
  if (!b) return;

  const jenis = $('#templateWA').value;
  const pesan = {
    menuju: `Halo ${b.nama}, saya kurir J&T Express. Saya sedang menuju alamat Anda${b.alamat ? ' (' + b.alamat + ')' : ''}. Mohon bersiap menerima paket. Terima kasih.`,
    lokasi: `Halo ${b.nama}, saya kurir J&T Express. Mohon bantu kirim patokan lokasi atau share location agar saya lebih mudah menemukan alamat Anda. Terima kasih.`
  };

  $('#pesanWA').value = pesan[jenis] || pesan.menuju;
  $('#infoWA').textContent = `${b.nama} · ${b.hp || 'Nomor HP tidak tersedia'}`;
}

function bukaAsistenWA(id) {
  const b = buyer(id);
  if (!b) return;

  const hp = (b.hp || '').replace(/\D/g, '').replace(/^0/, '62');
  if (!hp) return alert('Nomor HP buyer belum diisi.');

  targetWA = id;
  nomorWa = hp;
  $('#templateWA').value = 'menuju';
  susunPesanWA();
  $('#dAsistenWA').showModal();
}

$('#templateWA').onchange = susunPesanWA;

$('#salinPesanWA').onclick = async () => {
  const pesan = $('#pesanWA').value;
  try {
    await navigator.clipboard.writeText(pesan);
  } catch {
    const area = $('#pesanWA');
    area.focus();
    area.select();
    if (!document.execCommand('copy')) {
      alert('Gagal menyalin. Silakan salin teks secara manual.');
      return;
    }
  }
  alert('Pesan berhasil disalin. Buka WhatsApp dan tempel pesan.');
};

$('#kirimWA').onclick = () => {
  if (!nomorWa) return;
  $('#dAsistenWA').close();
  Android.bukaWa(nomorWa, 'com.whatsapp');
};

$('#kirimWABisnis').onclick = () => {
  if (!nomorWa) return;
  $('#dAsistenWA').close();
  Android.bukaWa(nomorWa, 'com.whatsapp.w4b');
};

// Hapus data pengantaran lama; data buyer dan foto rumah tetap disimpan.
localStorage.removeItem('areamaker-antar');
localStorage.removeItem('areamaker-pod');

// Pin runcing, ujung bawahnya tepat di titik rumah
const ikonPin = (kelas = '') => L.divIcon({
  className: `pin ${kelas}`, iconSize: [30, 58], iconAnchor: [15, 57], popupAnchor: [0, -54], tooltipAnchor: [12, -8],
  html: '<svg viewBox="0 0 30 58"><path class="badan" d="M15 1C7.3 1 1 7.3 1 15c0 10 11 17 14 42 3-25 14-32 14-42C29 7.3 22.7 1 15 1Z"/><circle class="cincin" cx="15" cy="15" r="9.5"/><circle cx="15" cy="15" r="4.5"/></svg>'
});
function gambar() {
  const areas = [...new Set(data.map(b => b.area).filter(Boolean))].sort();
  const dipilih = $('#pilihArea').value;
  $('#pilihArea').replaceChildren(el('option', 'Semua area', { value: '' }), ...areas.map(a => el('option', a, { value: a })));
  $('#pilihArea').value = areas.includes(dipilih) ? dipilih : '';
  $('#areas').replaceChildren(...areas.map(a => el('option', '', { value: a })));
  grup.clearLayers();
  const hasil = data.filter(cocok);
  hasil.forEach(b => {
    pin[b.id] = L.marker([b.lat, b.lng], { icon: ikonPin() })
      .bindTooltip(el('span', labelPin(b)), { permanent: true, direction: 'right', className: 'nama', opacity: 1 })
      .bindPopup(() => kartu(b)).addTo(grup);
  });
  $('#daftar').replaceChildren(...hasil.map(b => {
    const li = el('li');
    const jarak = posisi ? ` (${(map.distance(posisi, [b.lat, b.lng]) / 1000).toFixed(1)} km)` : '';
    li.append(el('button', b.nama + jarak, { onclick: () => {
      $('#dDaftar').close(); map.setView([b.lat, b.lng], 18); pin[b.id].openPopup();
    }}), el('div', b.area || ''));
    return li;
  }));
  if (!hasil.length) $('#daftar').append(el('li', 'Belum ada rumah. Tekan "Tandai".'));
  $('#info').textContent = `${data.length} rumah tersimpan di HP ini.`;
}
function bukaForm(b, titik) {
  edit = b; titikBaru = titik;
  const f = $('#form');
  f.reset();
  const s = sesi = { foto: [] };
  tampilForm(s);
  s.siap = b ? foto('get', b.id).then(v => { s.foto = daftarFoto(v); tampilForm(s); }) : Promise.resolve();
  $('#bSimpan').disabled = false;
  if (b) ['nama', 'hp', 'alamat', 'area', 'catatan'].forEach(n => f.elements[n].value = b[n] || '');
  $('#judul').textContent = b ? 'Ubah data buyer' : 'Tandai rumah buyer';
  map.closePopup();
  $('#dForm').showModal();
}
$('#form').onsubmit = () => {
  const isi = Object.fromEntries(new FormData($('#form')).entries());
  Object.keys(isi).forEach(k => { if (typeof isi[k] !== 'string') delete isi[k]; });
  const b = edit || { id: Date.now().toString(36), lat: titikBaru.lat, lng: titikBaru.lng };
  Object.assign(b, isi);
  if (!edit) data.push(b);
  const s = sesi;
  s.siap.then(() => s.foto.length ? foto('put', s.foto, b.id) : foto('delete', b.id))
    .catch(() => alert('Foto gagal disimpan.'));
  simpan(); gambar();
};
document.querySelectorAll('.fFoto').forEach(input => input.onchange = async () => {
  const s = sesi;
  const files = [...input.files];
  if (!files.length) return;
  $('#bSimpan').disabled = true;
  let gagal = 0;
  await s.siap;
  for (const file of files) {
    try {
      const gbr = await createImageBitmap(file);
      const skala = Math.min(1, 1280 / Math.max(gbr.width, gbr.height));
      const c = el('canvas', '', { width: gbr.width * skala, height: gbr.height * skala });
      c.getContext('2d').drawImage(gbr, 0, 0, c.width, c.height);
      s.foto.push(c.toDataURL('image/jpeg', 0.75));
      gbr.close();
    } catch { gagal++; }
  }
  tampilForm(s);
  if (gagal) alert(`${gagal} foto tidak bisa dibaca.`);
  Android.hapusFotoSementara();
  input.value = '';
  $('#bSimpan').disabled = false;
});
$('#bWa').onclick = () => { Android.bukaWa(nomorWa, 'com.whatsapp'); $('#dWa').close(); };
$('#bWaBisnis').onclick = () => { Android.bukaWa(nomorWa, 'com.whatsapp.w4b'); $('#dWa').close(); };
$('#bBatal').onclick = () => $('#dForm').close();
document.querySelectorAll('[data-tutup]').forEach(b => b.onclick = () => b.closest('dialog').close());
map.on('contextmenu', e => bukaForm(null, e.latlng));

let ikuti = true;
let sudut = null;
function putar() {
  const svg = titikSaya?.getElement()?.querySelector('svg');
  if (!svg) return;
  svg.querySelector('.panah').style.display = sudut === null ? 'none' : '';
  svg.querySelector('.titik').style.display = sudut === null ? '' : 'none';
  svg.style.transform = `rotate(${(sudutTampil ?? sudut ?? 0) + map.getBearing()}deg)`;
}
map.on('rotate', () => {
  const b = ((map.getBearing() % 360) + 360) % 360;
  $('#bUtara').hidden = b < 1 || b > 359;
  putar();
});
$('#bUtara').onclick = () => map.setBearing(0);
// Mode ikuti: 0 mati, 1 peta mengikuti titik biru, 2 peta juga berputar searah HP
let mode = 0, disentuh = false;
function aturMode(m) {
  mode = m;
  $('#bIkuti').textContent = ['Ikuti', 'Mengikuti', 'Searah HP'][m];
  $('#bIkuti').className = m ? 'utama' : '';
  window.Android?.layarNyala?.(m > 0);
}
$('#bIkuti').onclick = () => {
  if (!posisi) { alert('Tunggu GPS mendapat lokasi Anda dulu.'); return; }
  const m = (mode + 1) % 3;
  aturMode(m);
  if (m === 1) map.setView(posisi, Math.max(map.getZoom(), 18));
  if (m === 2 && sudut !== null) map.setBearing(-sudut);
  if (m === 0) map.setBearing(0);
};
map.on('dragstart popupopen', () => { if (mode) aturMode(0); });
map.getContainer().addEventListener('touchstart', () => disentuh = true, { passive: true });
['touchend', 'touchcancel'].forEach(n => document.addEventListener(n, e => disentuh = e.touches.length > 0, { passive: true, capture: true }));
// Gerak halus: tiap frame titik, panah, dan peta mendekati target sedikit demi sedikit
let tampil, sudutTampil = null, waktuFrame = performance.now();
const selisih = (dari, ke) => ((ke - dari) % 360 + 540) % 360 - 180;
function animasi(kini) {
  requestAnimationFrame(animasi);
  const dt = Math.min(0.1, Math.max(0, (kini - waktuFrame) / 1000));
  waktuFrame = kini;
  if (sudut !== null) {
    if (sudutTampil === null) sudutTampil = sudut;
    const d = sudut - sudutTampil;
    if (Math.abs(d) > 0.3) { sudutTampil += d * (1 - Math.exp(-dt / 0.2)); putar(); }
    if (mode === 2 && !disentuh) {
      const b = selisih(map.getBearing(), -sudutTampil);
      if (Math.abs(b) > 0.3) map.setBearing(map.getBearing() + b);
    }
  }
  if (!posisi || !titikSaya) return;
  if (!tampil || map.distance(tampil, posisi) > 100) tampil = posisi;
  const k = 1 - Math.exp(-dt / 0.6);
  tampil = L.latLng(tampil.lat + (posisi.lat - tampil.lat) * k, tampil.lng + (posisi.lng - tampil.lng) * k);
  if (map.distance(titikSaya.getLatLng(), tampil) > 0.05) {
    titikSaya.setLatLng(tampil);
    lingkaran.setLatLng(tampil);
  }
  if (mode && !disentuh && !map._animatingZoom &&
      map.latLngToContainerPoint(tampil).distanceTo(map.getSize().divideBy(2)) > 1.5) {
    map.panTo(tampil, { animate: false });
  }
}
requestAnimationFrame(animasi);
// Dipanggil Android dengan arah kompas 0-359 derajat
window.arah = derajat => {
  // putar lewat jalan terpendek supaya panah tidak berputar penuh di sekitar utara
  sudut = sudut === null ? derajat : sudut + ((derajat - sudut) % 360 + 540) % 360 - 180;
  putar();
};
let ragam, waktuFix, lingkaran;
// Dipanggil Android setiap ada data GPS
window.lokasi = (lat, lng, teliti, laju) => {
  const baru = L.latLng(lat, lng);
  const kini = Date.now();
  if (!posisi || map.distance(posisi, baru) > 100 || kini - waktuFix > 30000) {
    posisi = baru;
    ragam = teliti * teliti;
  } else {
    // Rata-rata berbobot: data yang kurang teliti pengaruhnya kecil, apalagi saat diam
    ragam += (kini - waktuFix) / 1000 * (laju > 1 ? laju * laju * 4 : 0.3);
    const bobot = ragam / (ragam + teliti * teliti);
    posisi = L.latLng(posisi.lat + bobot * (lat - posisi.lat), posisi.lng + bobot * (lng - posisi.lng));
    ragam *= 1 - bobot;
  }
  waktuFix = kini;
  if (!titikSaya) {
    lingkaran = L.circle(posisi, { radius: teliti, interactive: false, weight: 1, color: '#1a73e8', fillOpacity: 0.12 }).addTo(map);
    titikSaya = L.marker(posisi, { interactive: false, keyboard: false, icon: L.divIcon({
      className: 'saya', iconSize: [56, 56], iconAnchor: [28, 28],
      html: '<svg viewBox="0 0 56 56"><path class="panah" d="M28 6 45 47 28 38 11 47Z"/><circle class="titik" cx="28" cy="28" r="9"/></svg>'
    }) }).addTo(map);
    putar();
  }
  lingkaran.setRadius(teliti);
  $('#akurasi').hidden = false;
  $('#akurasi').textContent = `Akurasi GPS ±${Math.round(teliti)} m`;
  if (ikuti) { map.setView(posisi, 18); ikuti = false; }
};

$('#bLokasi').onclick = () => posisi ? map.setView(posisi, 18) : alert('Lokasi belum didapat. Nyalakan GPS dan izinkan lokasi di browser.');
// STAGE 10 - MARKER MANUAL PRESISI
let markerManual = null;

function tampilKoordinatManual() {
  if (!markerManual) return;
  const p = markerManual.getLatLng();
  $('#koordinatManual').textContent =
    `Lat: ${p.lat.toFixed(7)} | Lng: ${p.lng.toFixed(7)}`;
}

function mulaiMarkerManual() {
  markerManual?.remove();

  const awal = map.getCenter();
  markerManual = L.marker(awal, {
    icon: ikonPin(),
    draggable: true,
    autoPan: true,
    title: 'Geser pin ke posisi rumah'
  }).addTo(map);

  map.setView(awal, Math.max(map.getZoom(), 20));
  markerManual.on('drag dragend', tampilKoordinatManual);
  tampilKoordinatManual();

  $('#panelMarkerManual').hidden = false;
  $('#petunjukMarkerManual').textContent =
    'Tekan dan tahan pin, lalu geser ke titik rumah yang tepat.';
}

function tutupMarkerManual() {
  markerManual?.remove();
  markerManual = null;
  $('#panelMarkerManual').hidden = true;
}

$('#bTambah').onclick = mulaiMarkerManual;
$('#bBatalMarker').onclick = tutupMarkerManual;

$('#bPakaiMarker').onclick = () => {
  if (!markerManual) return;
  const p = markerManual.getLatLng();
  const titik = L.latLng(p.lat, p.lng);
  tutupMarkerManual();
  bukaForm(null, titik);
};

$('#bDaftar').onclick = () => { gambar(); $('#dDaftar').showModal(); };
$('#bMenu').onclick = () => $('#dMenu').showModal();
$('#cari').oninput = gambar;
// Pencarian: buyer tersimpan, koordinat/link lokasi, lalu alamat online
let pinCari;
function keTitik(lat, lng, nama) {
  $('#dCari').close();
  $('#cari').value = ''; gambar();
  pinCari?.remove();
  const isi = el('div', '', { className: 'kartu' });
  isi.append(el('p', nama), el('button', 'Tandai rumah di sini', { onclick: () => {
    bukaForm(null, L.latLng(lat, lng)); pinCari.remove();
  }}));
  map.setView([lat, lng], 18);
  pinCari = L.marker([lat, lng], { icon: ikonPin('cari') })
    .addTo(map).bindPopup(isi).openPopup();
}
function baris(teks, aksi) {
  const li = el('li');
  li.append(el('button', teks, { onclick: aksi }));
  $('#hasilCari').append(li);
}
let nomorCari = 0;
// STAGE 11 - Baca koordinat dari link Google Maps
function koordinatDariLink(teks) {
  let isi = String(teks || '');
  try { isi = decodeURIComponent(isi); } catch {}
  const pola = [
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|center|destination|daddr)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /!2d(-?\d+(?:\.\d+)?)!3d(-?\d+(?:\.\d+)?)/
  ];
  for (let i = 0; i < pola.length; i++) {
    const m = isi.match(pola[i]);
    if (!m) continue;
    let lat = Number(m[1]), lng = Number(m[2]);
    if (i === 3) [lat, lng] = [lng, lat];
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0)) return {lat, lng};
  }
  return null;
}

async function cariAlamat() {
  const q = $('#cari').value.trim();
  if (!q) return;
  const nomor = ++nomorCari;
  $('#cari').blur();

  // Link Google Maps: dukung URL panjang dan link pendek maps.app.goo.gl
  if (/^(https?:\/\/)?(maps\.app\.goo\.gl|goo\.gl|www\.google\.com|google\.com|maps\.google\.com)\//i.test(q)) {
    let link = q.startsWith("http") ? q : "https://" + q;
    let titikLink = koordinatDariLink(link);

    if (!titikLink && window.Android?.perluasLinkMaps) {
      try {
        const hasilLink = Android.perluasLinkMaps(link);
        if (hasilLink) {
          link = hasilLink;
          titikLink = koordinatDariLink(hasilLink);
        }
      } catch (e) {
        console.warn("Link Maps tidak berhasil diperluas", e);
      }
    }

    if (nomor !== nomorCari) return;
    if (titikLink) {
      keTitik(titikLink.lat, titikLink.lng, 'Lokasi presisi dari link Google Maps');
      return;
    }

    alert('Koordinat tidak ditemukan di link ini. Coba salin link lokasi langsung dari Google Maps, bukan link petunjuk arah.');
    return;
  }

  const k = q.match(/(-?\d{1,2}\.\d{3,})\s*(?:,|%2C)\s*(-?\d{2,3}\.\d{3,})/i);
  if (k) { keTitik(+k[1], +k[2], 'Lokasi dari koordinat'); return; }
  $('#hasilCari').replaceChildren();
  const kata = q.toLowerCase().split(/[\s,.]+/).filter(Boolean);
  data.filter(b => {
    const isi = [b.nama, b.hp, b.alamat, b.area, b.catatan].join(' ').toLowerCase();
    return kata.every(x => isi.includes(x));
  }).forEach(b => baris(`Tersimpan: ${b.nama} ${b.alamat || b.area || ''}`, () => {
    $('#dCari').close(); $('#cari').value = ''; gambar();
    map.setView([b.lat, b.lng], 18); pin[b.id].openPopup();
  }));
  const li = el('li');
  li.append(el('a', 'Cari di Google Maps', { target: '_blank',
    href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` }));
  const status = el('li', 'Mencari alamat online...');
  $('#hasilCari').append(li, status);
  $('#dCari').showModal();
  try {
    const u = new URL('https://nominatim.openstreetmap.org/search');
    u.search = new URLSearchParams({ q, format: 'jsonv2', limit: 5, countrycodes: 'id', 'accept-language': 'id' });
    if (posisi) u.searchParams.set('viewbox', [posisi.lng - 0.5, posisi.lat + 0.5, posisi.lng + 0.5, posisi.lat - 0.5].join(','));
    const r = await fetch(u);
    if (!r.ok) throw new Error(r.status);
    const hasil = await r.json();
    if (nomor !== nomorCari) return;
    status.textContent = hasil.length ? 'Perkiraan dari OpenStreetMap, cek lagi di lapangan:' : 'Alamat tidak ditemukan online.';
    hasil.forEach(x => baris(x.display_name, () => keTitik(+x.lat, +x.lon, x.display_name)));
  } catch {
    if (nomor === nomorCari) status.textContent = 'Pencarian online gagal. Cek internet.';
  }
}
$('#cari').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); cariAlamat(); } };
$('#pilihArea').onchange = gambar;
$('#bJenis').onclick = () => {
  map.removeLayer(lapis[jenis]);
  jenis = jenis === 'satelit' ? 'jalan' : 'satelit';
  lapis[jenis].addTo(map);
  aturNama();
  $('#dMenu').close();
};
// Satelit Google resmi (Map Tiles API), dipakai kalau kunci API sudah diisi
const KUNCI_G = 'areamaker-google';
async function pakaiGoogle(key) {
  let s;
  try { s = JSON.parse(localStorage.getItem(KUNCI_G + '-sesi')); } catch {}
  if (!s || s.key !== key || s.expiry * 1000 < Date.now() + 86400000) {
    const r = await fetch(`https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapType: 'satellite', language: 'id-ID', region: 'ID',
        layerTypes: ['layerRoadmap'], scale: 'scaleFactor2x', highDpi: true })
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || r.status);
    s = { key, session: j.session, expiry: Number(j.expiry) };
    localStorage.setItem(KUNCI_G + '-sesi', JSON.stringify(s));
  }
  const dipakai = map.hasLayer(lapis.satelit);
  if (dipakai) map.removeLayer(lapis.satelit);
  lapis.satelit = L.tileLayer(
    `https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${s.session}&key=${encodeURIComponent(key)}`,
    { maxZoom: 21, maxNativeZoom: 20, zIndex: 1, attribution: 'Google Maps' });
  lapis.satelit.punyaNama = true;
  if (dipakai) lapis.satelit.addTo(map);
  aturNama();
}
$('#bGoogle').onclick = async () => {
  const key = prompt('Tempel kunci API Google Maps. Kosongkan untuk kembali ke Esri.', localStorage.getItem(KUNCI_G) || '');
  if (key === null) return;
  if (!key.trim()) { localStorage.removeItem(KUNCI_G); location.reload(); return; }
  try {
    await pakaiGoogle(key.trim());
    localStorage.setItem(KUNCI_G, key.trim());
    alert('Peta Google aktif.');
  } catch (e) { alert(`Peta Google gagal: ${e.message}`); }
};
if (localStorage.getItem(KUNCI_G)) pakaiGoogle(localStorage.getItem(KUNCI_G)).catch(e => console.warn(e.message));

// Lapisan dasar buram di bawah satelit, supaya tidak ada kotak kosong saat gambar tajam belum turun
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  { maxZoom: 21, maxNativeZoom: 11, zIndex: 0, keepBuffer: 4 }).addTo(map);

// Nama jalan dari OpenStreetMap, ditulis tegak seperti di Google Maps
const namaPeta = L.layerGroup();
let tampilNama = localStorage.getItem('areamaker-nama') !== 'tidak';
let jalan = [], pusatUnduh, pusatGambar, zoomGambar, sedangUnduh = false, cobaLagi = 0;
function namaAktif() {
  return tampilNama && jenis === 'satelit' && !lapis.satelit.punyaNama && map.getZoom() >= 16;
}
function gambarNama() {
  const c = map.getCenter();
  pusatGambar = c; zoomGambar = map.getZoom();
  namaPeta.clearLayers();
  const dekat = {};
  jalan.forEach(w => w.geometry?.forEach(p => {
    const jauh = map.distance(c, [p.lat, p.lon]);
    if (jauh < 500 && (!dekat[w.tags.name] || jauh < dekat[w.tags.name].jauh)) dekat[w.tags.name] = { jauh, p };
  }));
  Object.entries(dekat).forEach(([nama, x]) => L.marker([x.p.lat, x.p.lon], {
    interactive: false, keyboard: false, zIndexOffset: -1000,
    icon: L.divIcon({ className: 'jalan', iconSize: [0, 0], html: el('span', nama) })
  }).addTo(namaPeta));
}
async function aturNama() {
  if (!namaAktif()) { namaPeta.remove(); pusatGambar = null; return; }
  namaPeta.addTo(map);
  const c = map.getCenter();
  if (!pusatGambar || zoomGambar !== map.getZoom() || map.distance(c, pusatGambar) > 60) gambarNama();
  if (sedangUnduh || Date.now() < cobaLagi || (pusatUnduh && map.distance(c, pusatUnduh) < 600)) return;
  sedangUnduh = true;
  try {
    const q = `[out:json][timeout:20];way(around:1200,${c.lat},${c.lng})[highway][name];out tags geom;`;
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: q }) });
    if (!r.ok) throw new Error(r.status);
    jalan = (await r.json()).elements;
    pusatUnduh = c;
    if (namaAktif()) gambarNama();
  } catch { cobaLagi = Date.now() + 20000; }
  sedangUnduh = false;
}
map.on('moveend zoomend', aturNama);
$('#bNama').onclick = () => {
  tampilNama = !tampilNama;
  localStorage.setItem('areamaker-nama', tampilNama ? 'ya' : 'tidak');
  aturNama();
  $('#dMenu').close();
};
aturNama();


// Backup dan pemulihan data buyer serta foto rumah.
$('#bCadang').onclick = async () => {
  try {
    const fotoRumah = {};
    for (const b of data) {
      const gambarRumah = await foto('get', b.id);
      if (gambarRumah) fotoRumah[b.id] = gambarRumah;
    }

    const cadangan = {
      aplikasi: 'Area Maker',
      versiCadangan: 3,
      dibuatPada: new Date().toISOString(),
      data,
      fotoRumah
    };

    Android.simpanCadangan(
      JSON.stringify(cadangan),
      `cadangan-areamaker-buyer-${new Date().toISOString().slice(0, 10)}.json`
    );
  } catch (err) {
    alert('Gagal membuat cadangan: ' + (err.message || err));
  }
};

$('#fPulih').onchange = async e => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;

  try {
    const isi = JSON.parse(await file.text());
    const versiLama = Array.isArray(isi);
    const rumahMasuk = versiLama ? isi : isi.data;

    if (!Array.isArray(rumahMasuk)) {
      throw new Error('Format data buyer tidak ditemukan.');
    }

    const valid = rumahMasuk.filter(b =>
      b && b.id && b.nama &&
      Number.isFinite(Number(b.lat)) &&
      Number.isFinite(Number(b.lng)) &&
      Math.abs(Number(b.lat)) <= 90 &&
      Math.abs(Number(b.lng)) <= 180
    );

    if (!valid.length && rumahMasuk.length) {
      throw new Error('Data buyer tidak valid.');
    }

    if (!confirm(
      `Pulihkan ${valid.length} data buyer? Data dengan ID sama akan diperbarui.`
    )) return;

    for (const b of valid) {
      const gambarRumah = !versiLama ? isi.fotoRumah?.[b.id] : b.foto;
      if (gambarRumah) await foto('put', gambarRumah, b.id);
      delete b.foto;
    }

    const gabung = new Map(data.map(b => [b.id, b]));
    valid.forEach(b => gabung.set(b.id, b));
    data = [...gabung.values()];
    simpan();
    gambar();

    alert(`Pemulihan selesai. ${valid.length} data buyer diproses.`);
  } catch (err) {
    alert('File cadangan gagal dipulihkan: ' + (err.message || err));
  } finally {
    e.target.value = '';
  }
};

gambar();
if (data.length) map.fitBounds(data.map(b => [b.lat, b.lng]), { maxZoom: 16 });
navigator.storage?.persist?.();
