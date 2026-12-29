// Pilihan desain cap foto. Ukuran memakai patokan sisi pendek 1560, lalu diskalakan ke ukuran foto
const TEMPLAT = {
  inspeksi: 'Inspeksi', waktu: 'Waktu & Lokasi', ekspres: 'Ekspres', selesai: 'Selesai',
  tabel: 'Catatan Antar', kartu: 'Kartu Lokasi', peta: 'Peta', judul: 'Judul Sendiri', polos: 'Tanpa Cap'
};
let templat = 'inspeksi', judulCap = '';
try {
  if (TEMPLAT[localStorage.getItem('areamaker-templat')]) templat = localStorage.getItem('areamaker-templat');
  judulCap = localStorage.getItem('areamaker-judul') || '';
} catch {}

function gambarCap(g, lebar, tinggiFoto, pilihan = templat) {
  if (pilihan === 'polos') return;
  const s = Math.min(lebar, tinggiFoto) / 1560;
  const W = lebar / s, H = tinggiFoto / s;
  g.save();
  g.scale(s, s);
  g.textBaseline = 'middle';
  const huruf = (ukuran, tebal = 400) => g.font = `${tebal} ${ukuran}px Roboto, sans-serif`;
  const tulis = (teks, x, y, ukuran, tebal, warna = '#fff', maks) => {
    huruf(ukuran, tebal); g.fillStyle = warna; g.fillText(teks, x, y, maks);
  };
  const bidang = (x, y, w, h, warna, sudut = 14) => {
    g.fillStyle = warna; g.beginPath(); g.roundRect(x, y, w, h, sudut); g.fill();
  };
  const lencana = (x, y, teks, warna, ukuran = 50, warnaTeks = '#fff') => {
    huruf(ukuran, 600);
    const w = g.measureText(teks).width + 48;
    bidang(x, y, w, ukuran + 34, warna);
    g.fillStyle = warnaTeks; g.fillText(teks, x + 24, y + (ukuran + 34) / 2 + 2);
    return w;
  };
  const bayang = aktif => { g.shadowColor = aktif ? '#000c' : 'transparent'; g.shadowBlur = aktif ? 10 * s : 0; };

  const kini = new Date();
  const jam = `${String(kini.getHours()).padStart(2, '0')}:${String(kini.getMinutes()).padStart(2, '0')}`;
  const tanggal = kini.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const arah = arahFoto === null ? 'Arah -' : `${arahFoto}°${mata(arahFoto)}`;
  const naik = tinggi === null ? '▲ -' : `▲ ${tinggi.toFixed(1)} m`;
  const titik = posisi ? koordinat(posisi) : 'Menunggu GPS';
  const barisAlamat = maks => { huruf(52); return bungkus(g, alamat || 'Alamat belum tersedia', maks); };

  const peta = (px, py, S) => {
    if (!petaMini) return;
    g.drawImage(petaMini, px, py, S, S);
    const cx = px + S / 2, cy = py + S / 2;
    if (arahFoto !== null) {
      const a = (arahFoto - 90) * Math.PI / 180;
      g.fillStyle = '#2ee68ab0';
      g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, S * 0.3, a - 0.5, a + 0.5); g.fill();
    }
    g.fillStyle = '#1a73e8'; g.strokeStyle = '#fff'; g.lineWidth = 8;
    g.beginPath(); g.arc(cx, cy, 20, 0, 7); g.fill(); g.stroke();
    bayang(true); tulis('© Esri', px + 14, py + S - 22, 24); bayang(false);
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(px, py, S, S);
  };

  // Blok kiri bawah: baris kepala, lalu alamat, dengan garis warna di samping
  const blokBawah = (kepala, warna, maks = Math.min(W - 420, 1100)) => {
    const isi = barisAlamat(maks);
    const atas = H - 60 - isi.length * 70 - 100;
    bayang(true);
    tulis(kepala, 80, atas + 30, 56);
    isi.forEach((t, i) => tulis(t, 80, atas + 130 + i * 70, 52));
    bayang(false);
    g.fillStyle = warna; g.fillRect(40, atas, 8, H - 50 - atas);
    return atas;
  };

  if (pilihan === 'inspeksi') {
    const w = lencana(32, 32, arah, '#f4511e');
    lencana(64 + w, 32, naik, '#0008');
    lencana(32, 140, titik, '#0008');
    peta(W - 480, W < 1400 ? 250 : 40, 440);
    blokBawah(`${tanggal} ${jam}`, '#c8102e');
  } else if (pilihan === 'waktu') {
    const isi = barisAlamat(W - 420);
    const y = H - 90 - isi.length * 70;
    bayang(true);
    huruf(190, 700);
    const w = g.measureText(jam).width;
    tulis(jam, 48, y - 110, 190, 700);
    const [hari, ...tgl] = tanggal.split(', ');
    tulis(tgl.join(', '), w + 110, y - 150, 52, 600);
    tulis(hari, w + 110, y - 75, 52);
    isi.forEach((t, i) => tulis(t, 48, y + 40 + i * 70, 52));
    bayang(false);
    g.fillStyle = '#f9b233'; g.fillRect(w + 75, y - 185, 8, 150);
  } else if (pilihan === 'ekspres' || pilihan === 'selesai') {
    const antar = pilihan === 'ekspres';
    const warna = antar ? '#d7141f' : '#3b1d10';
    const atas = blokBawah(tanggal, antar ? warna : '#f9b233');
    lencana(40, atas - 290, antar ? 'PAKET DIANTAR' : 'SELESAI ✓', antar ? '#fff' : '#f9b233', 50, warna);
    lencana(40, atas - 180, jam, warna, 100);
  } else if (pilihan === 'tabel') {
    const w = Math.min(1150, W - 80);
    const baris = [['Waktu', [`${tanggal} ${jam}`]], ['Lokasi', barisAlamat(w - 310)], ['Titik', [titik]]];
    const h = 130 + baris.reduce((t, b) => t + b[1].length * 66 + 34, 0);
    let y = H - h - 50;
    bidang(40, y, w, h, '#eef0f2e6');
    bidang(40, y, w, 110, '#2f3f9e', [14, 14, 0, 0]);
    tulis(judulCap || 'Catatan Pengantaran', 76, y + 58, 56, 700, '#fff', w - 72);
    y += 130;
    for (const [nama, isi] of baris) {
      tulis(nama, 76, y + 40, 48, 600, '#1c1f23');
      isi.forEach((t, i) => tulis(t, 310, y + 40 + i * 66, 48, 400, '#1c1f23', w - 300));
      y += isi.length * 66 + 34;
    }
  } else if (pilihan === 'kartu') {
    const w = Math.min(1250, W - 80), isi = barisAlamat(w - 80);
    const h = isi.length * 70 + 250;
    const y = H - h - 50;
    bidang(40, y, w, h, '#22262bd9');
    g.fillStyle = '#f9b233'; g.fillRect(40, y + h - 12, w, 12);
    isi.forEach((t, i) => tulis(t, 80, y + 65 + i * 70, 52, 600));
    const bawah = y + isi.length * 70 + 75;
    tulis(titik, 80, bawah, 46, 400, '#fff', w - 80);
    tulis(`${tanggal} ${jam}  |  ${arah}  |  ${naik}`, 80, bawah + 75, 46, 400, '#fff', w - 80);
  } else if (pilihan === 'peta') {
    peta(W - 560, H - 640, 520);
    blokBawah(`${jam} | ${kini.toLocaleDateString('id-ID')}`, '#f9b233', Math.max(500, W - 700));
  } else {
    lencana(32, 32, judulCap || 'Area Maker', '#c8102e', 64);
    blokBawah(`${tanggal} ${jam}`, '#c8102e');
  }

  // Penanda aplikasi di kanan bawah, hanya untuk templat yang sudutnya kosong
  if (['inspeksi', 'waktu', 'ekspres', 'selesai', 'judul'].includes(pilihan)) {
    g.textAlign = 'right'; bayang(true);
    tulis('Area Maker', W - 32, H - 70, 56, 700);
  }
  g.restore();
}

// Pratinjau memakai gambar cap yang asli, jadi sama persis dengan hasil foto
function tampilTemplat() {
  $('#daftarTemplat').replaceChildren(...Object.entries(TEMPLAT).map(([id, nama]) => {
    const c = el('canvas', '', { width: 390, height: 390 });
    const g = c.getContext('2d');
    g.fillStyle = '#7b848f'; g.fillRect(0, 0, 390, 390);
    gambarCap(g, 390, 390, id);
    const b = el('button', '', { type: 'button', className: id === templat ? 'dipilih' : '', onclick: () => {
      templat = id;
      try { localStorage.setItem('areamaker-templat', id); } catch {}
      tampilTemplat();
    }});
    b.append(c, nama);
    return b;
  }));
}

$('#bTemplat').onclick = () => {
  const panel = $('#panelTemplat');
  panel.hidden = !panel.hidden;
  if (!panel.hidden) { $('#judulCap').value = judulCap; tampilTemplat(); }
};
$('#bTutupTemplat').onclick = () => $('#panelTemplat').hidden = true;
$('#judulCap').oninput = e => {
  judulCap = e.target.value.trim();
  try { localStorage.setItem('areamaker-judul', judulCap); } catch {}
  tampilTemplat();
};
$('#dKamera').addEventListener('close', () => $('#panelTemplat').hidden = true);
