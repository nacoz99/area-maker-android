// Kamera dengan cap lokasi: arah, ketinggian, koordinat, peta mini, waktu, alamat
let tinggi = null, arahFoto = null, alamat = '', titikAlamat = null, waktuAlamat = 0;
let aliran = null, petaMini = null, titikPeta = null, pewaktu = null;

const lokasiPeta = window.lokasi;
window.lokasi = (lat, lng, teliti, laju, alt) => {
  if (alt !== null && alt !== undefined) tinggi = alt;
  lokasiPeta(lat, lng, teliti, laju);
};
window.arahKamera = d => arahFoto = d;
window.alamatFoto = (teks, lat, lng) => { alamat = teks; titikAlamat = L.latLng(lat, lng); };

const mata = d => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d / 45) % 8];
const koordinat = p => `${Math.abs(p.lat).toFixed(6)}°${p.lat < 0 ? 'S' : 'N'}, ${Math.abs(p.lng).toFixed(6)}°${p.lng < 0 ? 'W' : 'E'}`;

// Peta mini dirangkai dari ubin satelit Esri, titik lokasi tepat di tengah
function buatPeta(p) {
  titikPeta = p;
  const z = 17, U = 256, n = 2 ** z, S = 440;
  const x = (p.lng + 180) / 360 * n * U;
  const r = p.lat * Math.PI / 180;
  const y = (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n * U;
  const c = el('canvas', '', { width: S, height: S });
  const g = c.getContext('2d');
  const ubin = [];
  for (let tx = Math.floor((x - S / 2) / U); tx <= Math.floor((x + S / 2) / U); tx++) {
    for (let ty = Math.floor((y - S / 2) / U); ty <= Math.floor((y + S / 2) / U); ty++) {
      ubin.push(new Promise((ok, gagal) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => { g.drawImage(img, tx * U - x + S / 2, ty * U - y + S / 2); ok(); };
        img.onerror = gagal;
        img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;
      }));
    }
  }
  Promise.all(ubin).then(() => { if (titikPeta === p) petaMini = c; })
    .catch(() => { if (titikPeta === p) titikPeta = null; });
}

function bungkus(g, teks, lebar) {
  const baris = [''];
  for (const kata of teks.split(' ')) {
    const coba = baris.at(-1) ? `${baris.at(-1)} ${kata}` : kata;
    if (g.measureText(coba).width > lebar && baris.at(-1)) baris.push(kata);
    else baris[baris.length - 1] = coba;
  }
  return baris;
}

// Semua ukuran memakai patokan sisi pendek 1560, lalu diskalakan ke ukuran foto
function gambarCap(g, lebar, tinggiFoto) {
  const s = Math.min(lebar, tinggiFoto) / 1560;
  const W = lebar / s, H = tinggiFoto / s;
  g.save();
  g.scale(s, s);
  g.textBaseline = 'middle';
  const huruf = (ukuran, tebal = 400) => g.font = `${tebal} ${ukuran}px Roboto, sans-serif`;
  const kotak = (x, y, teks, warna) => {
    huruf(50);
    const w = g.measureText(teks).width + 48;
    g.fillStyle = warna;
    g.beginPath(); g.roundRect(x, y, w, 84, 14); g.fill();
    g.fillStyle = '#fff';
    g.fillText(teks, x + 24, y + 44);
    return w;
  };
  const w = kotak(32, 32, arahFoto === null ? 'Arah -' : `${arahFoto}°${mata(arahFoto)}`, '#f4511e');
  kotak(64 + w, 32, tinggi === null ? '▲ -' : `▲ ${tinggi.toFixed(1)} m`, '#0008');
  kotak(32, 140, posisi ? koordinat(posisi) : 'Menunggu GPS', '#0008');

  // Peta mini di kanan atas, di bawah koordinat kalau layar sempit
  const S = 440, px = W - S - 40, py = W < 1400 ? 250 : 40;
  if (petaMini) {
    g.drawImage(petaMini, px, py, S, S);
    const cx = px + S / 2, cy = py + S / 2;
    if (arahFoto !== null) {
      const a = (arahFoto - 90) * Math.PI / 180;
      g.fillStyle = '#2ee68ab0';
      g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 130, a - 0.5, a + 0.5); g.fill();
    }
    g.fillStyle = '#1a73e8'; g.strokeStyle = '#fff'; g.lineWidth = 8;
    g.beginPath(); g.arc(cx, cy, 20, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#fff'; huruf(24);
    g.shadowColor = '#000'; g.shadowBlur = 6;
    g.fillText('© Esri', px + 14, py + S - 22);
    g.shadowBlur = 0;
    g.lineWidth = 6;
    g.strokeRect(px, py, S, S);
  }

  g.shadowColor = '#000c'; g.shadowBlur = 10 * s;
  g.fillStyle = '#fff';
  huruf(52);
  const isiAlamat = alamat ? bungkus(g, alamat, Math.min(W - 420, 1100)) : ['Alamat belum tersedia'];
  const kini = new Date();
  const waktu = `${kini.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} ` +
    `${String(kini.getHours()).padStart(2, '0')}:${String(kini.getMinutes()).padStart(2, '0')}`;
  const atas = H - 60 - isiAlamat.length * 70 - 100;
  huruf(56); g.fillText(waktu, 80, atas + 30);
  huruf(52); isiAlamat.forEach((t, i) => g.fillText(t, 80, atas + 130 + i * 70));
  g.fillStyle = '#c8102e';
  g.fillRect(40, atas, 8, H - 50 - atas);
  g.fillStyle = '#fff';
  g.textAlign = 'right';
  huruf(56, 700); g.fillText('Area Maker', W - 32, H - 70);
  g.restore();
}

function perbarui() {
  const v = $('#video'), c = $('#cap');
  if (posisi) {
    if (!titikPeta || map.distance(titikPeta, posisi) > 8) buatPeta(posisi);
    if ((!titikAlamat || map.distance(titikAlamat, posisi) > 15) && Date.now() - waktuAlamat > 5000) {
      waktuAlamat = Date.now();
      window.Android?.cariAlamatFoto?.(posisi.lat, posisi.lng);
    }
    // Alamat lama jangan menempel di foto lokasi lain
    if (titikAlamat && map.distance(titikAlamat, posisi) > 40) alamat = '';
  }
  const basi = posisi && Date.now() - waktuFix > 30000;
  $('#statusKamera').textContent = !posisi ? 'Menunggu GPS...'
    : basi ? 'Lokasi lama, tunggu GPS diperbarui' : $('#akurasi').textContent;
  if (!v.videoWidth) return;
  if (c.width !== v.videoWidth || c.height !== v.videoHeight) {
    c.width = v.videoWidth; c.height = v.videoHeight;
  }
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  gambarCap(g, c.width, c.height);
}

function tutupKamera() {
  clearInterval(pewaktu);
  aliran?.getTracks().forEach(t => t.stop());
  aliran = null;
  window.Android?.modeKamera?.(false);
  if ($('#dKamera').open) $('#dKamera').close();
}

// Dipanggil Android setelah izin kamera diberikan
window.kameraSiap = async () => {
  if ($('#dKamera').open) return;
  arahFoto = null;
  fotoGrid = [];
  perbaruiGrid();
  $('#dKamera').showModal();
  $('#bJepret').disabled = true;
  try {
    const baru = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: 'environment', width: { ideal: 2560 }, height: { ideal: 1920 } }
    });
    // Sudah ditutup saat kamera masih disiapkan
    if (!$('#dKamera').open) { baru.getTracks().forEach(t => t.stop()); return; }
    aliran = baru;
    $('#video').srcObject = aliran;
    window.Android?.modeKamera?.(true);
    clearInterval(pewaktu);
    pewaktu = setInterval(perbarui, 200);
    $('#bJepret').disabled = false;
  } catch (e) {
    tutupKamera();
    alert(`Kamera tidak bisa dibuka: ${e.message}`);
  }
};


// STAGE 9: Grid foto bukti lokasi 2, 4, atau 6 foto.
let jumlahGrid = 1;
let fotoGrid = [];

function perbaruiGrid() {
  const pilih = document.getElementById('pilihGrid');
  const status = document.getElementById('statusGrid');
  const tombol = document.getElementById('bJepret');
  const reset = document.getElementById('bResetGrid');

  if (!pilih || !status || !tombol || !reset) return;

  jumlahGrid = Number(pilih.value);
  if (![1, 2, 4, 6].includes(jumlahGrid)) jumlahGrid = 1;

  status.textContent = jumlahGrid === 1 ? '1 foto, langsung tersimpan'
    : `Grid ${jumlahGrid} foto · ${fotoGrid.length}/${jumlahGrid} terisi`;
  reset.disabled = fotoGrid.length === 0;
  tombol.textContent = fotoGrid.length === jumlahGrid ? 'Grid penuh' : 'Ambil foto';
  tombol.disabled = fotoGrid.length >= jumlahGrid || !$('#video').videoWidth;
}

function resetGrid() {
  if (fotoGrid.length && !confirm('Hapus foto grid yang sudah diambil?')) return;
  fotoGrid = [];
  perbaruiGrid();
}

function simpanGrid() {
  if (fotoGrid.length !== jumlahGrid || !fotoGrid.length) return;

  const kolom = 2;
  const baris = jumlahGrid / 2;
  const selW = fotoGrid[0].width;
  const selH = fotoGrid[0].height;
  const jarak = 12;

  const hasil = document.createElement('canvas');
  hasil.width = selW * kolom + jarak * (kolom + 1);
  hasil.height = selH * baris + jarak * (baris + 1);

  const g = hasil.getContext('2d', { alpha: false });
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, hasil.width, hasil.height);

  fotoGrid.forEach((foto, i) => {
    const x = jarak + (i % kolom) * (selW + jarak);
    const y = jarak + Math.floor(i / kolom) * (selH + jarak);
    g.drawImage(foto, x, y, selW, selH);
  });

  try {
    const data = hasil.toDataURL('image/jpeg', 0.92).split(',')[1];
    const nama = `AreaMaker_Grid${jumlahGrid}_${Date.now()}.jpg`;
    const ok = window.Android?.simpanFoto?.(data, nama);

    if (ok) {
      fotoGrid = [];
      perbaruiGrid();
      $('#statusKamera').textContent = `Grid ${jumlahGrid} foto berhasil disimpan ke Galeri`;
    } else {
      $('#statusKamera').textContent = 'Gagal menyimpan grid. Periksa izin penyimpanan.';
    }
  } catch (e) {
    $('#statusKamera').textContent = `Gagal membuat kolase: ${e.message}`;
  } finally {
    hasil.width = 1;
    hasil.height = 1;
  }
}

function jepret() {
  const v = $('#video');
  if (!v.videoWidth || fotoGrid.length >= jumlahGrid) return;

  if (!posisi && !confirm('GPS belum siap. Ambil foto tanpa lokasi?')) return;

  // Panel grid dibatasi agar kolase tidak terlalu besar untuk memori HP. Foto tunggal ukuran penuh.
  const rasio = jumlahGrid === 1 ? 1 : Math.min(1, 1200 / v.videoWidth);
  const w = Math.round(v.videoWidth * rasio);
  const h = Math.round(v.videoHeight * rasio);

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;

  const g = c.getContext('2d');
  g.drawImage(v, 0, 0, w, h);
  gambarCap(g, w, h);

  if (jumlahGrid === 1) {
    const ok = window.Android?.simpanFoto?.(c.toDataURL('image/jpeg', 0.92).split(',')[1], `AreaMaker_${Date.now()}.jpg`);
    $('#statusGrid').textContent = ok ? 'Foto tersimpan di Galeri' : 'Gagal menyimpan foto';
    return;
  }

  fotoGrid.push(c);
  perbaruiGrid();

  if (fotoGrid.length === jumlahGrid) {
    $('#statusKamera').textContent = 'Menyusun kolase foto...';
    setTimeout(simpanGrid, 100);
  } else {
    $('#statusKamera').textContent = `Foto ${fotoGrid.length} dari ${jumlahGrid} berhasil diambil`;
  }
}

$('#bKamera').onclick = () => window.Android?.mintaKamera ? Android.mintaKamera() : window.kameraSiap();
$('#pilihGrid').onchange = () => {
  if (fotoGrid.length && !confirm('Ganti mode grid dan hapus foto yang sudah diambil?')) {
    $('#pilihGrid').value = String(jumlahGrid);
    return;
  }
  fotoGrid = [];
  jumlahGrid = Number($('#pilihGrid').value);
  perbaruiGrid();
};
$('#bResetGrid').onclick = resetGrid;
$('#bJepret').onclick = jepret;
perbaruiGrid();
$('#bTutupKamera').onclick = tutupKamera;
$('#dKamera').addEventListener('close', tutupKamera);
document.addEventListener('visibilitychange', () => { if (document.hidden && aliran) tutupKamera(); });
