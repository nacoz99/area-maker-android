package id.areamaker;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.location.Address;
import android.location.Geocoder;
import android.os.Environment;
import android.util.Base64;
import java.util.List;
import java.util.Locale;
import android.os.Bundle;
import android.location.LocationManager;
import android.location.LocationListener;
import android.location.Location;
import android.hardware.SensorManager;
import android.hardware.SensorEventListener;
import android.hardware.SensorEvent;
import android.hardware.Sensor;
import java.io.InputStream;
import android.content.pm.PackageInstaller;
import android.app.ProgressDialog;
import android.app.PendingIntent;
import org.json.JSONObject;
import java.util.Scanner;
import java.net.URL;
import java.net.HttpURLConnection;
import android.provider.Settings;
import android.content.IntentFilter;
import android.content.Context;
import android.content.BroadcastReceiver;
import android.app.AlertDialog;
import android.provider.MediaStore;
import android.webkit.*;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;

public class MainActivity extends Activity implements SensorEventListener, LocationListener {
    private long gpsTerakhir;
    private long arahTerkirim;
    private volatile boolean modeKamera;
    private static final String HOST = "areamaker.local";
    private static final int PILIH = 1, SIMPAN = 2, KAMERA = 3;
    private WebView web;
    private ValueCallback<Uri[]> pilihFile;
    private String isiCadangan;
    private Uri fotoKamera;
    private static final String REPO_APK = "nacoz99/area-maker-apk";

    private static final String AKSI_PASANG = "id.areamaker.PASANG";

    private final BroadcastReceiver hasilPasang = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                startActivity((Intent) i.getParcelableExtra(Intent.EXTRA_INTENT));
            } else if (status != PackageInstaller.STATUS_SUCCESS) {
                info("Pemasangan gagal: " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            }
        }
    };

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        setContentView(web);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(this, "Android");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                if (!HOST.equals(r.getUrl().getHost())) return null;
                String nama = r.getUrl().getPath().substring(1);
                String tipe = nama.endsWith(".js") ? "text/javascript"
                        : nama.endsWith(".css") ? "text/css" : "text/html";
                try {
                    return new WebResourceResponse(tipe, "UTF-8", getAssets().open(nama));
                } catch (IOException e) {
                    return null;
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl()));
                } catch (Exception e) {
                    pesan("Tidak ada aplikasi untuk membuka tautan");
                }
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest r) {
                // Hanya halaman aplikasi sendiri yang boleh memakai kamera, tanpa mikrofon
                if (HOST.equals(r.getOrigin().getHost()) && diizinkan(Manifest.permission.CAMERA)) {
                    r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                } else {
                    r.deny();
                }
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> c, FileChooserParams p) {
                if (pilihFile != null) pilihFile.onReceiveValue(null);
                pilihFile = c;
                hapusFotoSementara();
                Intent i;
                if (p.isCaptureEnabled() && !diizinkan(Manifest.permission.CAMERA)) {
                    pilihFile.onReceiveValue(null);
                    pilihFile = null;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, 1);
                    pesan("Izinkan kamera, lalu tekan Ambil foto lagi");
                    return true;
                }
                if (p.isCaptureEnabled()) {
                    ContentValues isi = new ContentValues();
                    isi.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                    fotoKamera = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, isi);
                    i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    i.putExtra(MediaStore.EXTRA_OUTPUT, fotoKamera);
                    i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                } else {
                    i = new Intent(Intent.ACTION_GET_CONTENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    boolean gambar = String.join(",", p.getAcceptTypes()).contains("image");
                    i.setType(gambar ? "image/*" : "*/*");
                    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                }
                try {
                    startActivityForResult(i, PILIH);
                } catch (Exception e) {
                    pilihFile.onReceiveValue(null);
                    pilihFile = null;
                    pesan("Kamera atau galeri tidak bisa dibuka");
                }
                return true;
            }
        });

        web.loadUrl("https://" + HOST + "/index.html");

        getWindow().setStatusBarColor(0xFFC8102E);
        registerReceiver(hasilPasang, new IntentFilter(AKSI_PASANG), Context.RECEIVER_NOT_EXPORTED);
        cekUpdate();
        if (!diizinkan(Manifest.permission.ACCESS_FINE_LOCATION)) {
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION}, 1);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        SensorManager sm = getSystemService(SensorManager.class);
        Sensor kompas = sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        if (kompas != null) sm.registerListener(this, kompas, SensorManager.SENSOR_DELAY_GAME);
        mulaiGps();
    }

    @Override
    protected void onPause() {
        getSystemService(SensorManager.class).unregisterListener(this);
        getSystemService(LocationManager.class).removeUpdates(this);
        super.onPause();
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        long kini = System.currentTimeMillis();
        if (kini - arahTerkirim < 50) return;
        arahTerkirim = kini;
        float[] matriks = new float[9];
        float[] hasil = new float[3];
        SensorManager.getRotationMatrixFromVector(matriks, e.values);
        SensorManager.getOrientation(matriks, hasil);
        // Peta memakai arah ujung atas HP, kamera memakai arah lensa belakang (HP dipegang tegak)
        double radian = modeKamera ? Math.atan2(-matriks[2], -matriks[5]) : hasil[0];
        int derajat = (int) (Math.toDegrees(radian) + 360) % 360;
        String fungsi = modeKamera ? "arahKamera" : "arah";
        web.evaluateJavascript("window." + fungsi + " && " + fungsi + "(" + derajat + ")", null);
    }

    @Override
    public void onAccuracyChanged(Sensor s, int akurasi) { }

    @Override
    protected void onDestroy() {
        unregisterReceiver(hasilPasang);
        super.onDestroy();
    }

    private void cekUpdate() {
        new Thread(() -> {
            try {
                HttpURLConnection k = (HttpURLConnection) new URL(
                        "https://api.github.com/repos/" + REPO_APK + "/releases/latest").openConnection();
                k.setConnectTimeout(10000);
                k.setReadTimeout(10000);
                JSONObject rilis;
                try (Scanner s = new Scanner(k.getInputStream(), "UTF-8").useDelimiter("\\A")) {
                    rilis = new JSONObject(s.next());
                }
                long baru = Long.parseLong(rilis.getString("tag_name").substring(1));
                long ini = getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode();
                if (baru <= ini) return;
                String url = rilis.getJSONArray("assets").getJSONObject(0).getString("browser_download_url");
                runOnUiThread(() -> {
                    if (isFinishing()) return;
                    new AlertDialog.Builder(this)
                            .setTitle("Versi baru tersedia")
                            .setMessage("Unduh dan pasang sekarang?")
                            .setPositiveButton("Update", (d, w) -> unduh(url, baru))
                            .setNegativeButton("Nanti", null)
                            .show();
                });
            } catch (Exception e) {
                // Tidak ada sinyal atau belum ada rilis: coba lagi saat dibuka berikutnya
            }
        }).start();
    }

    private void info(String teks) {
        if (isFinishing()) return;
        new AlertDialog.Builder(this).setMessage(teks).setPositiveButton("OK", null).show();
    }

    private void unduh(String url, long versi) {
        if (!getPackageManager().canRequestPackageInstalls()) {
            pesan("Aktifkan izin ini, kembali, lalu buka ulang Area Maker");
            startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getPackageName())));
            return;
        }
        ProgressDialog proses = new ProgressDialog(this);
        proses.setMessage("Mengunduh update...");
        proses.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        proses.setCancelable(false);
        proses.show();

        new Thread(() -> {
            PackageInstaller pemasang = getPackageManager().getPackageInstaller();
            try {
                HttpURLConnection k = (HttpURLConnection) new URL(url).openConnection();
                k.setConnectTimeout(15000);
                k.setReadTimeout(30000);
                long total = k.getContentLengthLong();
                int id = pemasang.createSession(new PackageInstaller.SessionParams(
                        PackageInstaller.SessionParams.MODE_FULL_INSTALL));
                try (PackageInstaller.Session sesi = pemasang.openSession(id)) {
                    try (InputStream masuk = k.getInputStream();
                         OutputStream keluar = sesi.openWrite("apk", 0, total)) {
                        byte[] buf = new byte[65536];
                        long sudah = 0;
                        int n;
                        while ((n = masuk.read(buf)) > 0) {
                            keluar.write(buf, 0, n);
                            sudah += n;
                            if (total > 0) proses.setProgress((int) (sudah * 100 / total));
                        }
                        sesi.fsync(keluar);
                    }
                    PendingIntent kabar = PendingIntent.getBroadcast(this, id,
                            new Intent(AKSI_PASANG).setPackage(getPackageName()),
                            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
                    sesi.commit(kabar.getIntentSender());
                } catch (Exception e) {
                    pemasang.abandonSession(id);
                    throw e;
                }
                runOnUiThread(proses::dismiss);
            } catch (Exception e) {
                runOnUiThread(() -> {
                    proses.dismiss();
                    info("Update gagal: " + e.getMessage());
                });
            }
        }).start();
    }

    // STAGE 11 - Perluas link pendek Google Maps
    @JavascriptInterface
    public String perluasLinkMaps(String link) {
        HttpURLConnection koneksi = null;
        try {
            Uri uri = Uri.parse(link);
            String host = uri.getHost();
            if (host == null ||
                !(host.equals("maps.app.goo.gl") ||
                  host.equals("goo.gl") ||
                  host.equals("www.google.com") ||
                  host.equals("google.com") ||
                  host.equals("maps.google.com"))) {
                return "";
            }

            URL url = new URL(link);
            for (int i = 0; i < 8; i++) {
                koneksi = (HttpURLConnection) url.openConnection();
                koneksi.setInstanceFollowRedirects(false);
                koneksi.setConnectTimeout(10000);
                koneksi.setReadTimeout(10000);
                koneksi.setRequestMethod("GET");
                koneksi.setRequestProperty("User-Agent",
                    "Mozilla/5.0 (Linux; Android) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36");
                koneksi.setRequestProperty("Range", "bytes=0-0");

                int status = koneksi.getResponseCode();
                String lokasi = koneksi.getHeaderField("Location");

                if (status >= 300 && status < 400 && lokasi != null) {
                    url = new URL(url, lokasi);
                    koneksi.disconnect();
                    koneksi = null;
                    continue;
                }

                String hasil = koneksi.getURL().toString();
                koneksi.disconnect();
                koneksi = null;
                return hasil;
            }
        } catch (Exception e) {
            android.util.Log.w("AreaMaker", "Gagal membuka link Maps", e);
        } finally {
            if (koneksi != null) koneksi.disconnect();
        }
        return "";
    }

    // Pemindai bawaan Google Play, tidak perlu izin kamera
    @JavascriptInterface
    public void pindaiResi() {
        runOnUiThread(() -> {
            GmsBarcodeScannerOptions opsi = new GmsBarcodeScannerOptions.Builder()
                    .setBarcodeFormats(Barcode.FORMAT_CODE_128, Barcode.FORMAT_QR_CODE)
                    .enableAutoZoom()
                    .build();
            GmsBarcodeScanning.getClient(this, opsi).startScan()
                    .addOnSuccessListener(k -> web.evaluateJavascript(
                            "window.resi && resi(" + JSONObject.quote(k.getRawValue()) + ")", null))
                    .addOnFailureListener(e -> pesan("Pemindai belum siap. Cek internet, lalu coba lagi."));
        });
    }

    @JavascriptInterface
    public void mintaKamera() {
        runOnUiThread(() -> {
            if (diizinkan(Manifest.permission.CAMERA)) web.evaluateJavascript("kameraSiap()", null);
            else requestPermissions(new String[]{Manifest.permission.CAMERA}, KAMERA);
        });
    }

    @JavascriptInterface
    public void modeKamera(boolean aktif) {
        modeKamera = aktif;
    }

    @JavascriptInterface
    public void cariAlamatFoto(double lat, double lng) {
        new Thread(() -> {
            try {
                List<Address> hasil = new Geocoder(this, new Locale("id", "ID")).getFromLocation(lat, lng, 1);
                if (hasil == null || hasil.isEmpty()) return;
                String alamat = JSONObject.quote(hasil.get(0).getAddressLine(0));
                runOnUiThread(() -> web.evaluateJavascript(
                        "alamatFoto(" + alamat + "," + lat + "," + lng + ")", null));
            } catch (IOException e) {
                // Tidak ada internet: foto tetap bisa diambil tanpa alamat
            }
        }).start();
    }

    // Disimpan ke Galeri, folder Pictures/AreaMaker
    @JavascriptInterface
    public boolean simpanFoto(String base64, String nama) {
        ContentValues isi = new ContentValues();
        isi.put(MediaStore.Images.Media.DISPLAY_NAME, nama);
        isi.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
        isi.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/AreaMaker");
        Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, isi);
        if (uri == null) return false;
        try (OutputStream o = getContentResolver().openOutputStream(uri)) {
            o.write(Base64.decode(base64, Base64.DEFAULT));
            return true;
        } catch (Exception e) {
            getContentResolver().delete(uri, null, null);
            return false;
        }
    }

    @JavascriptInterface
    public void layarNyala(boolean nyala) {
        runOnUiThread(() -> web.setKeepScreenOn(nyala));
    }

    @JavascriptInterface
    public void bukaWa(String nomor, String paket) {
        runOnUiThread(() -> {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/" + nomor));
            i.setPackage(paket);
            try {
                startActivity(i);
            } catch (Exception e) {
                pesan("Aplikasi WhatsApp tersebut belum terpasang");
            }
        });
    }

    @JavascriptInterface
    public void hapusFotoSementara() {
        if (fotoKamera == null) return;
        getContentResolver().delete(fotoKamera, null, null);
        fotoKamera = null;
    }

    @JavascriptInterface
    public void simpanCadangan(String isi, String nama) {
        isiCadangan = isi;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("application/json");
        i.putExtra(Intent.EXTRA_TITLE, nama);
        startActivityForResult(i, SIMPAN);
    }

    @Override
    protected void onActivityResult(int kode, int hasil, Intent d) {
        Uri uri = hasil == RESULT_OK && d != null ? d.getData() : null;
        if (kode == PILIH && hasil == RESULT_OK && uri == null) uri = fotoKamera;
        if (kode == PILIH && pilihFile != null) {
            Uri[] semua = uri == null ? null : new Uri[]{uri};
            if (hasil == RESULT_OK && d != null && d.getClipData() != null) {
                semua = new Uri[d.getClipData().getItemCount()];
                for (int n = 0; n < semua.length; n++) semua[n] = d.getClipData().getItemAt(n).getUri();
            }
            pilihFile.onReceiveValue(semua);
            pilihFile = null;
        } else if (kode == SIMPAN && uri != null && isiCadangan != null) {
            try (OutputStream o = getContentResolver().openOutputStream(uri)) {
                o.write(isiCadangan.getBytes("UTF-8"));
                pesan("Cadangan tersimpan");
            } catch (Exception e) {
                pesan("Gagal menyimpan cadangan");
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int kode, String[] p, int[] hasil) {
        if (kode == KAMERA) {
            if (diizinkan(Manifest.permission.CAMERA)) web.evaluateJavascript("kameraSiap()", null);
            else pesan("Izin kamera ditolak. Aktifkan di pengaturan aplikasi.");
        }
        mulaiGps();
    }

    private boolean diizinkan(String izin) {
        return checkSelfPermission(izin) == PackageManager.PERMISSION_GRANTED;
    }

    private void mulaiGps() {
        if (!diizinkan(Manifest.permission.ACCESS_FINE_LOCATION)) {
            if (diizinkan(Manifest.permission.ACCESS_COARSE_LOCATION)) {
                pesan("Aktifkan 'Lokasi akurat' di izin aplikasi");
            }
            return;
        }
        LocationManager lm = getSystemService(LocationManager.class);
        for (String sumber : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
            if (lm.getAllProviders().contains(sumber)) lm.requestLocationUpdates(sumber, 1000, 0, this);
        }
    }

    @Override
    public void onLocationChanged(Location l) {
        long kini = System.currentTimeMillis();
        if (LocationManager.GPS_PROVIDER.equals(l.getProvider())) gpsTerakhir = kini;
        else if (kini - gpsTerakhir < 15000) return;
        web.evaluateJavascript("window.lokasi && lokasi(" + l.getLatitude() + "," + l.getLongitude() + ","
                + l.getAccuracy() + "," + l.getSpeed() + ","
                + (l.hasAltitude() ? String.valueOf(l.getAltitude()) : "null") + ")", null);
    }

    @Override
    public void onStatusChanged(String s, int status, Bundle b) { }

    @Override
    public void onProviderEnabled(String s) { }

    @Override
    public void onProviderDisabled(String s) {
        if (LocationManager.GPS_PROVIDER.equals(s)) pesan("Nyalakan GPS");
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');if(d){d.close();return true}return false})()",
                r -> { if (!"true".equals(r)) finish(); });
    }

    private void pesan(String t) {
        Toast.makeText(this, t, Toast.LENGTH_SHORT).show();
    }
}
