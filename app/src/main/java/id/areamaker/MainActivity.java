package id.areamaker;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import org.json.JSONObject;
import java.util.Scanner;
import java.net.URL;
import java.net.HttpURLConnection;
import android.provider.Settings;
import android.os.Environment;
import android.content.IntentFilter;
import android.content.Context;
import android.content.BroadcastReceiver;
import android.app.DownloadManager;
import android.app.AlertDialog;
import android.provider.MediaStore;
import android.webkit.*;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;

public class MainActivity extends Activity {
    private static final String HOST = "areamaker.local";
    private static final int PILIH = 1, SIMPAN = 2;
    private WebView web;
    private ValueCallback<Uri[]> pilihFile;
    private GeolocationPermissions.Callback izinLokasi;
    private String asal, isiCadangan;
    private Uri fotoKamera;
    private long idUnduhan = -1;
    private static final String REPO_APK = "nacoz99/area-maker-apk";

    private final BroadcastReceiver selesaiUnduh = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            if (i.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -2) == idUnduhan) pasang();
        }
    };

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        setContentView(web);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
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
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback c) {
                if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                    c.invoke(origin, true, false);
                } else {
                    asal = origin;
                    izinLokasi = c;
                    requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION}, 1);
                }
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> c, FileChooserParams p) {
                if (pilihFile != null) pilihFile.onReceiveValue(null);
                pilihFile = c;
                hapusFotoSementara();
                Intent i;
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

        registerReceiver(selesaiUnduh, new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE),
                Context.RECEIVER_EXPORTED);
        cekUpdate();
    }

    @Override
    protected void onDestroy() {
        unregisterReceiver(selesaiUnduh);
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

    private void unduh(String url, long versi) {
        DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
        r.setTitle("Update Area Maker");
        r.setMimeType("application/vnd.android.package-archive");
        r.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS,
                "AreaMaker-" + versi + "-" + System.currentTimeMillis() + ".apk");
        idUnduhan = getSystemService(DownloadManager.class).enqueue(r);
        pesan("Mengunduh update...");
    }

    private void pasang() {
        Uri apk = getSystemService(DownloadManager.class).getUriForDownloadedFile(idUnduhan);
        if (apk == null) {
            pesan("Unduhan update gagal");
            return;
        }
        if (!getPackageManager().canRequestPackageInstalls()) {
            pesan("Izinkan pemasangan, lalu buka ulang Area Maker");
            startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getPackageName())));
            return;
        }
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(apk, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivity(i);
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
        if (izinLokasi == null) return;
        boolean boleh = checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        izinLokasi.invoke(asal, boleh, false);
        izinLokasi = null;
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
