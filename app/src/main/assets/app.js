const KUNCI = 'areamaker';
const $ = s => document.querySelector(s);
let data = [];
try { data = JSON.parse(localStorage.getItem(KUNCI)) || []; }
catch { alert('Data tersimpan tidak bisa dibaca.'); }

const map = L.map('map', { zoomControl: false }).setView([-0.95, 100.42], 12);
const lapis = {
  satelit: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 20, maxNativeZoom: 18, attribution: 'Tiles © Esri' }),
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
let fotoBaru, nomorWa;
function lihat(img, src) { img.hidden = !src; if (src) img.src = src; }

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
  return (!a || b.area === a) && [b.nama, b.hp, b.area, b.catatan].join(' ').toLowerCase().includes(q);
}
function kartu(b) {
  const k = el('div', '', { className: 'kartu' });
  k.append(el('strong', b.nama), el('p', [b.hp, b.area, b.catatan].filter(Boolean).join('\n')));
  const gbr = el('img', '', { className: 'foto', alt: 'Foto rumah', hidden: true });
  gbr.onclick = () => { $('#fotoBesar').src = gbr.src; $('#dFoto').showModal(); };
  foto('get', b.id).then(src => lihat(gbr, src));
  k.append(gbr);
  const aksi = el('div', '', { className: 'aksi' });
  aksi.append(el('a', 'Rute', { target: '_blank', href: `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}` }));
  let hp = (b.hp || '').replace(/\D/g, '');
  if (hp) {
    hp = hp.replace(/^0/, '62');
    aksi.append(el('button', 'WhatsApp', { onclick: () => { nomorWa = hp; $('#dWa').showModal(); } }));
  }
  aksi.append(el('button', 'Ubah', { onclick: () => bukaForm(b) }));
  aksi.append(el('button', 'Hapus', { onclick: () => {
    if (!confirm(`Hapus ${b.nama}?`)) return;
    data = data.filter(x => x !== b); foto('delete', b.id); simpan(); gambar();
  }}));
  k.append(aksi);
  return k;
}
function gambar() {
  const areas = [...new Set(data.map(b => b.area).filter(Boolean))].sort();
  const dipilih = $('#pilihArea').value;
  $('#pilihArea').replaceChildren(el('option', 'Semua area', { value: '' }), ...areas.map(a => el('option', a, { value: a })));
  $('#pilihArea').value = areas.includes(dipilih) ? dipilih : '';
  $('#areas').replaceChildren(...areas.map(a => el('option', '', { value: a })));
  grup.clearLayers();
  const hasil = data.filter(cocok);
  hasil.forEach(b => {
    pin[b.id] = L.circleMarker([b.lat, b.lng], { radius: 10, color: '#fff', weight: 3, fillColor: '#c8102e', fillOpacity: 1 })
      .bindTooltip(el('span', b.nama), { permanent: true, direction: 'right' })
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
  if (!hasil.length) $('#daftar').append(el('li', 'Belum ada rumah. Tekan "+ Tandai rumah".'));
  $('#info').textContent = `${data.length} rumah tersimpan di HP ini.`;
}
function bukaForm(b, titik) {
  edit = b; titikBaru = titik;
  const f = $('#form');
  f.reset();
  fotoBaru = null;
  lihat($('#pratinjau'), null);
  if (b) foto('get', b.id).then(src => { if (edit === b && !fotoBaru) lihat($('#pratinjau'), src); });
  if (b) ['nama', 'hp', 'area', 'catatan'].forEach(n => f.elements[n].value = b[n] || '');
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
  if (fotoBaru) foto('put', fotoBaru, b.id).catch(() => alert('Foto gagal disimpan.'));
  simpan(); gambar();
};
document.querySelectorAll('.fFoto').forEach(input => input.onchange = async () => {
  const file = input.files[0];
  if (!file) return;
  try {
    const gbr = await createImageBitmap(file);
    const skala = Math.min(1, 1280 / Math.max(gbr.width, gbr.height));
    const c = el('canvas', '', { width: gbr.width * skala, height: gbr.height * skala });
    c.getContext('2d').drawImage(gbr, 0, 0, c.width, c.height);
    fotoBaru = c.toDataURL('image/jpeg', 0.75);
    lihat($('#pratinjau'), fotoBaru);
  } catch { alert('Foto tidak bisa dibaca.'); }
  Android.hapusFotoSementara();
  input.value = '';
});
$('#bWa').onclick = () => { Android.bukaWa(nomorWa, 'com.whatsapp'); $('#dWa').close(); };
$('#bWaBisnis').onclick = () => { Android.bukaWa(nomorWa, 'com.whatsapp.w4b'); $('#dWa').close(); };
$('#bBatal').onclick = () => $('#dForm').close();
document.querySelectorAll('[data-tutup]').forEach(b => b.onclick = () => b.closest('dialog').close());
map.on('contextmenu', e => bukaForm(null, e.latlng));

let ikuti = true;
navigator.geolocation?.watchPosition(p => {
  posisi = L.latLng(p.coords.latitude, p.coords.longitude);
  if (!titikSaya) titikSaya = L.circleMarker(posisi, { radius: 8, color: '#fff', fillColor: '#1a73e8', fillOpacity: 1 }).addTo(map);
  titikSaya.setLatLng(posisi);
  if (ikuti) { map.setView(posisi, 17); ikuti = false; }
}, e => console.warn(e.message), { enableHighAccuracy: true });

$('#bLokasi').onclick = () => posisi ? map.setView(posisi, 18) : alert('Lokasi belum didapat. Nyalakan GPS dan izinkan lokasi di browser.');
$('#bTambah').onclick = () => {
  if (posisi && confirm('Tandai di lokasi Anda sekarang?\nPilih Batal untuk memakai titik tengah peta.')) bukaForm(null, posisi);
  else bukaForm(null, map.getCenter());
};
$('#bDaftar').onclick = () => { gambar(); $('#dDaftar').showModal(); };
$('#bMenu').onclick = () => $('#dMenu').showModal();
$('#cari').oninput = gambar;
$('#cari').onkeydown = e => { if (e.key === 'Enter') $('#bDaftar').click(); };
$('#pilihArea').onchange = gambar;
$('#bJenis').onclick = () => {
  map.removeLayer(lapis[jenis]);
  jenis = jenis === 'satelit' ? 'jalan' : 'satelit';
  lapis[jenis].addTo(map);
  $('#dMenu').close();
};
$('#bCadang').onclick = async () => {
  const lengkap = await Promise.all(data.map(async b => ({ ...b, foto: await foto('get', b.id) })));
  Android.simpanCadangan(JSON.stringify(lengkap), `cadangan-areamaker-${new Date().toISOString().slice(0, 10)}.json`);
};
$('#fPulih').onchange = async e => {
  try {
    const masuk = JSON.parse(await e.target.files[0].text())
      .filter(b => b.id && b.nama && Number.isFinite(b.lat) && Number.isFinite(b.lng));
    for (const b of masuk) {
      if (b.foto) await foto('put', b.foto, b.id);
      delete b.foto;
    }
    const gabung = new Map([...data, ...masuk].map(b => [b.id, b]));
    data = [...gabung.values()]; simpan(); gambar();
    alert(`${masuk.length} rumah dipulihkan.`);
  } catch { alert('File cadangan tidak valid.'); }
  e.target.value = '';
};

gambar();
if (data.length) map.fitBounds(data.map(b => [b.lat, b.lng]), { maxZoom: 16 });
navigator.storage?.persist?.();
