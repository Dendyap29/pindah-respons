# Pindah Respons

Pindah Respons adalah ekstensi Chrome dan Microsoft Edge untuk memulihkan respons Google Forms dari file Excel `.xlsx`. Ekstensi membaca kolom di perangkatmu, menampilkan pratinjau, dan mengirim satu respons per baris setelah kamu menekan **Kirim respons**.

## Pasang di Windows

1. Unduh dan ekstrak ZIP dari [rilis terbaru](https://github.com/Dendyap29/pindah-respons/releases/latest).
2. Di Chrome, buka `chrome://extensions`. Di Edge, buka `edge://extensions`.
3. Aktifkan **Mode developer** lalu pilih **Muat ekstensi yang tidak dipaketkan** atau **Load unpacked**.
4. Pilih folder `form-pindah` yang berisi `manifest.json`.

## Pulihkan respons

1. Klik **Pindah Respons** di menu ekstensi browser. Tempel tautan pengisian Google Form, klik **Hubungkan formulir**, lalu izinkan akses `docs.google.com` jika diminta. Formulir terbuka di tab latar belakang.
2. Di kotak **Input**, pilih file `.xlsx` dan lembar respons. Letakkan judul kolom di baris pertama yang terisi. Judul kolom yang cocok akan dipilih otomatis dan bisa diubah.
3. Periksa nama formulir, pemetaan, dan pratinjau. Sesuaikan **Mulai dari baris Excel** jika beberapa baris sudah dikirim. Jika formulir memakai pesan konfirmasi khusus, masukkan teks yang muncul setelah respons berhasil.
4. Pilih **Kirim semua** atau **Kirim sejumlah respons**, lalu klik tombol **Kirim** sekali. Biarkan tab Pindah Respons terbuka. Ekstensi membuka kembali formulir untuk respons berikutnya secara otomatis, dan setiap konfirmasi muncul di tabel **Sudah dikirim**. Google Forms menggunakan waktu pengiriman baru.

Saat menjeda atau membuka ulang ekstensi, pilih file dan pemetaan yang sama agar catatan pengiriman bisa dilanjutkan. Jika status suatu baris tidak pasti, cek tab **Respons** di editor Google Forms sebelum memilih **Tandai sudah diterima** atau **Tandai belum diterima**. Gunakan urutan baris dan jawaban yang sama ketika melanjutkan.

Versi ini menangani formulir satu halaman untuk jawaban singkat, paragraf, dan pilihan ganda. Batas ukuran file Excel adalah 25 MB. File dibaca di browser dan jawaban dikirim ke tab Google Form tujuan. Browser menyimpan sidik jari impor, indeks baris yang dikonfirmasi, dan status baris terakhir untuk melanjutkan proses.
