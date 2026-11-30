# Pindah Respons

Pindah Respons adalah ekstensi Chrome dan Microsoft Edge untuk mengisi Google Forms dari file Excel `.xlsx`. Pilih file, cocokkan kolomnya dengan pertanyaan, lalu periksa pratinjau. Setelah kamu klik **Kirim respons**, ekstensi mengirim satu respons per baris dan menghitung respons yang dikonfirmasi oleh Google Forms.

## Persyaratan

- Google Chrome 115 atau lebih baru, atau Microsoft Edge berbasis Chromium yang mendukung ekstensi Manifest V3.
- Google Form yang menerima respons dan bisa kamu buka melalui tautan pengisiannya.
- File Excel `.xlsx` hingga 25 MB. Versi ini mendukung formulir satu halaman dengan jawaban singkat, paragraf, dan pilihan ganda.

## Instal dari GitHub

1. Klik **Code → Download ZIP** di repositori ini, lalu ekstrak ZIP.
2. Di Chrome, buka `chrome://extensions`. Di Edge, buka `edge://extensions`.
3. Aktifkan **Developer mode**, lalu klik **Load unpacked** atau **Muat ekstensi yang tidak dipaketkan**.
4. Pilih folder hasil ekstrak yang berisi `manifest.json`. **Pindah Respons** akan muncul di menu ekstensi browser. Kamu bisa menyematkannya ke bilah alat.

[Panduan Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) · [Panduan Microsoft Edge](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading)

## Siapkan Excel

Gunakan baris pertama yang terisi sebagai judul kolom, lalu tempatkan satu respons di setiap baris berikutnya. Nama kolom yang cocok dengan judul pertanyaan dipilih otomatis dan bisa diubah.

| Nama lengkap | Kode peserta | Kepuasan |
| --- | --- | --- |
| Ayu Contoh | `000123` | Puas |
| Bima Contoh | `000124` | Netral |

Isi jawaban pilihan ganda dengan teks opsi yang tersedia di formulir. Simpan nomor atau kode yang diawali nol sebagai teks di Excel. Kolom tambahan, seperti waktu pengiriman lama, bisa dibiarkan tanpa pemetaan.

## Cara pakai

1. Buka tautan pengisian Google Form tujuan. Dari menu ekstensi browser, klik **Pindah Respons** saat tab formulir aktif.
2. Pilih file Excel dan lembar yang berisi respons.
3. Periksa formulir tujuan, pemetaan kolom, dan pratinjau. Lengkapi kolom wajib dan perbaiki pilihan yang tidak cocok.
4. Jika pemilik formulir mengatur pesan konfirmasi sendiri, salin pesan yang muncul setelah respons dikirim ke kolom **Pesan konfirmasi khusus**.
5. Klik **Kirim respons** dan biarkan tab formulir serta tab ekstensi terbuka. Tunggu sampai jumlah respons yang dikonfirmasi mencapai jumlah baris. Google Forms mencatat waktu pengiriman baru untuk setiap respons.

## Jeda dan lanjutkan

- Klik **Jeda setelah respons ini** untuk berhenti setelah respons yang sedang diproses selesai. Untuk melanjutkan, gunakan tujuan, pemetaan, jawaban, dan urutan baris yang sama.
- Jika status suatu baris belum pasti, periksa tab **Respons** di editor Google Forms. Setelah tahu hasilnya, pilih **Tandai sudah diterima** atau **Tandai belum diterima**. Pilihan kedua mengizinkan baris tersebut dicoba kembali saat pengiriman dilanjutkan.
- Catatan pengiriman hanya mencakup impor yang dijalankan melalui ekstensi di profil browser tersebut. Periksa respons yang sudah ada di formulir sebelum menjalankan impor baru agar tidak terjadi duplikasi.

## Data dan izin browser

Excel dibaca di perangkat pengguna. Jawaban dikirim melalui tab Google Form tujuan. Penyimpanan lokal browser menyimpan sidik jari impor dan status baris untuk melanjutkan pengiriman. Ekstensi memakai akses sementara ke tab saat pengguna mengeklik ikonnya. [Dokumentasi izin `activeTab`](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)
