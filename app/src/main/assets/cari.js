// Saran penerima yang muncul sambil mengetik di kotak pencarian
const angkaHp = t => String(t || '').replace(/\D/g, '').replace(/^(62|0)/, '');

function cariPenerima(q) {
  const kata = q.toLowerCase().split(/[\s,]+/).filter(Boolean);
  // Nomor HP boleh diketik 08..., +62..., atau beberapa angka belakang saja
  const nomor = /^[\d\s+-]{3,}$/.test(q) ? angkaHp(q) : '';
  const hasil = data.filter(b => {
    if (nomor && angkaHp(b.hp).includes(nomor)) return true;
    const isi = [b.nama, b.hp, b.alamat, b.area, b.catatan].join(' ').toLowerCase();
    return kata.every(k => isi.includes(k));
  });
  const jarak = b => posisi ? map.distance(posisi, [b.lat, b.lng]) : 0;
  // Nama yang cocok didahulukan, lalu yang paling dekat
  const skor = b => kata.every(k => (b.nama || '').toLowerCase().includes(k)) ? 0 : 1;
  return hasil.sort((a, b) => skor(a) - skor(b) || jarak(a) - jarak(b));
}

function lihatPenerima(b) {
  $('#saran').hidden = true;
  $('#cari').value = '';
  $('#cari').blur();
  $('#pilihArea').value = '';
  gambar();
  if (mode) aturMode(0);
  map.setView([b.lat, b.lng], 18);
  pin[b.id].openPopup();
}

function tampilSaran() {
  const q = $('#cari').value.trim();
  const w = $('#saran');
  // Link dan koordinat ditangani tombol Enter, bukan saran
  if (q.length < 2 || /^(https?:|maps\.|goo\.gl)|-?\d+\.\d{3,}/i.test(q)) { w.hidden = true; return; }
  w.replaceChildren(...cariPenerima(q).slice(0, 8).map(b => {
    const li = el('li');
    const tombol = el('button', b.nama, { type: 'button', className: 'pilih', onclick: () => lihatPenerima(b) });
    const jauh = posisi ? `${(map.distance(posisi, [b.lat, b.lng]) / 1000).toFixed(1)} km` : '';
    tombol.append(el('small', [jauh, b.area || b.alamat, b.hp].filter(Boolean).join(' | ')));
    li.append(tombol, el('a', 'Rute', { target: '_blank', href: `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}` }));
    return li;
  }));
  const lain = el('li');
  lain.append(el('button', `Cari alamat "${q}" di internet`, { type: 'button', className: 'pilih',
    onclick: () => { w.hidden = true; cariAlamat(); } }));
  w.append(lain);
  w.hidden = false;
}

$('#cari').addEventListener('input', tampilSaran);
$('#cari').addEventListener('focus', tampilSaran);
$('#cari').addEventListener('keydown', e => { if (e.key === 'Enter') $('#saran').hidden = true; });
map.on('click dragstart', () => { $('#saran').hidden = true; $('#cari').blur(); });
