# Area Maker (Android)

## Unggah dari Termux dan buat APK
    pkg update && pkg install git gh unzip
    termux-setup-storage
    cd ~ && unzip ~/storage/downloads/area-maker-android.zip
    cd area-maker-android
    gh auth login
    git config --global user.name "NamaAnda"
    git config --global user.email "email@anda.com"
    git init -b main && git add . && git commit -m "Area Maker"
    gh repo create area-maker-android --private --source=. --push

## Unduh APK (setelah proses selesai)
    gh run watch
    gh run download -n AreaMaker -D ~/storage/downloads/AreaMaker

Buka folder Download/AreaMaker, ketuk app-debug.apk, lalu izinkan pemasangan.

## Setelah mengubah kode
    git add . && git commit -m "ubah" && git push

Repo harus tetap private karena berisi kunci tanda tangan APK.
