# Pindah Respons

Pindah Respons adalah ekstensi Chrome dan Microsoft Edge untuk memulihkan respons Google Forms dari file Excel `.xlsx`. Ekstensi membaca kolom di perangkatmu, menampilkan pratinjau, dan mengirim satu respons per baris setelah kamu menekan **Kirim respons**.

## Pasang di Windows

1. Ekstrak `Pindah-Respons.zip` bila kamu memakai file ZIP.
2. Di Chrome, buka `chrome://extensions`. Di Edge, buka `edge://extensions`.
3. Aktifkan **Mode developer** lalu pilih **Muat ekstensi yang tidak dipaketkan** atau **Load unpacked**.
4. Pilih folder `form-pindah` yang berisi `manifest.json`.

## Pulihkan respons

1. Buka tautan pengisian Google Form tujuan dan klik **Pindah Respons** di menu ekstensi browser. Biarkan tab formulir dan tab ekstensi terbuka selama proses.
2. Pilih file `.xlsx` dan lembar respons. Letakkan judul kolom di baris pertama yang terisi. Judul kolom yang cocok akan dipilih otomatis dan bisa diubah.
3. Periksa nama formulir, pemetaan, dan pratinjau. Jika formulir memakai pesan konfirmasi khusus, masukkan teks yang muncul setelah respons berhasil. Untuk contoh survei FTMM, pesannya adalah `Terima kasih atas partisipasi Anda dalam penelitian ini.`
4. Klik **Kirim respons**. Setiap baris yang dikonfirmasi akan tercatat. Google Forms menggunakan waktu pengiriman baru.

Saat menjeda atau membuka ulang ekstensi, pilih file dan pemetaan yang sama agar catatan pengiriman bisa dilanjutkan. Jika status suatu baris tidak pasti, cek tab **Respons** di editor Google Forms sebelum memilih **Tandai sudah diterima** atau **Tandai belum diterima**. Gunakan urutan baris dan jawaban yang sama ketika melanjutkan.

Versi ini menangani formulir satu halaman untuk jawaban singkat, paragraf, dan pilihan ganda. Batas ukuran file Excel adalah 25 MB. File dibaca di browser dan jawaban dikirim ke tab Google Form tujuan. Browser menyimpan sidik jari impor, indeks baris yang dikonfirmasi, dan status baris terakhir untuk melanjutkan proses.
