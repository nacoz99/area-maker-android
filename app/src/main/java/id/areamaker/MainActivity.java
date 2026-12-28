package id.areamaker;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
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
            pilihFile.onReceiveValue(uri == null ? null : new Uri[]{uri});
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
