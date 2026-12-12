import { db } from './firebase.js';

const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const REGION_FILTER_REF = 'app_settings/region_filter';
const USED_NAMES_REF = 'used_names';

const CONFIG = {
    JSON_URL: "./kota.json",
    GRUP_WILAYAH: {
        "MADURA": ["BANGKALAN", "SAMPANG", "PAMEKASAN", "SUMENEP"],
        "JAWA": ["JAWA TIMUR", "JAWA TENGAH", "JAWA BARAT", "JAKARTA", "BANTEN", "YOGYAKARTA"],
        "JABODETABEK": ["JAKARTA", "BOGOR", "DEPOK", "TANGERANG", "TANGERANG SELATAN", "BEKASI"]
    },
    HP_PREFIX: ['0811','0812','0813','0821','0822','0852','0815','0816','0857','0858','0817','0818','0819','0859','0877','0878','0895','0896','0897','0898'],
    BIG_CITIES: ["JAKARTA", "SURABAYA", "BANDUNG", "MEDAN", "SEMARANG", "MAKASSAR", "PALEMBANG", "DENPASAR", "BOGOR", "DEPOK", "TANGERANG", "BEKASI", "SIDOARJO", "MALANG", "SURAKARTA", "YOGYAKARTA"],
    HEROES: ["Soekarno", "Hatta", "Sudirman", "Diponegoro", "Pattimura", "Imam Bonjol", "Teuku Umar", "Cut Nyak Dien", "Kartini", "Ki Hajar Dewantara", "Ahmad Yani", "Bung Tomo", "Sisingamangaraja", "Hasanuddin", "Antasari", "Agus Salim", "Hayam Wuruk", "Gajah Mada", "Raden Fatah", "Mulawarman", "Purnawarman", "Hasyim Asyari", "Wahid Hasyim", "Ahmad Dahlan", "Samanhudi", "Nuku", "Sultan Ageng Tirtayasa", "Sultan Syahrir", "Tan Malaka", "Mohammad Natsir", "Tjokroaminoto", "Sam Ratulangi", "Soetomo", "Cipto Mangunkusumo", "Dewi Sartika", "Nyi Ageng Serang", "Rasuna Said", "Fatmawati", "Yos Sudarso", "R.E. Martadinata", "Suprapto", "M.T. Haryono", "S. Parman", "D.I. Panjaitan", "Sutoyo Siswomiharjo", "Pierre Tendean", "Katamso", "Halim Perdanakusuma", "Iswahyudi", "Abdul Muis", "Ir. Juanda", "Slamet Riyadi", "Urip Sumohardjo", "Teuku Cik Ditiro", "Mahmud Badaruddin", "Raden Intan", "Sultan Thaha", "Iskandar Muda", "Teuku Nyak Arif", "Frans Kaisiepo", "Silas Papare", "Marthen Indey", "Johannes Dimara", "Opo Daeng Risaju", "Maria Walanda Maramis", "W.R. Supratman", "Ismail Marzuki", "Chairil Anwar", "Raden Saleh", "Affandi", "Zainal Mustofa", "Mas Mansyur", "Tirtayasa", "Nuruddin Ar-Raniry", "Hamzah Fansuri", "Syaikh Abdurrauf", "Syaikh Yusuf", "Syaikh Nawawi", "Ranggawarsita", "Suriyadi", "Dirgantara", "Soepeno", "Sutomo", "Suharto", "Gatot Subroto", "Veteran", "Pemuda", "Perintis Kemerdekaan", "Bahari", "Angkasa", "Bumi", "Nusantara"],
    PATOKAN: ["Dekat Pos Kamling", "Pagar Hitam", "Cat Putih Pagar Hijau", "Depan Masjid", "Samping Indomaret", "Sebelah Warung Madura", "Depan SD", "Samping Bengkel Motor", "Ada Pohon Mangga di depan", "Pagar Biru", "Dekat Lapangan Voli", "Samping Bidan Desa", "Pintu Gerbang Coklat", "Dekat Gardu Listrik", "Depan Konter Pulsa", "Samping Cucian Motor", "Cat Rumah Kuning", "Pagar Kayu", "Sebelah Warung Kopi", "Depan TK", "Dekat Puskesmas", "Samping Toko Bangunan", "Pagar Stainless", "Depan Warung Makan", "Dekat Pertamini", "Ada Pohon Rambutan", "Cat Rumah Hijau", "Samping Alfamart", "Depan Apotek", "Dekat Jembatan", "Pagar Merah", "Samping Warnet", "Depan Fotokopi", "Dekat Kantor Desa", "Samping Kios Sayur", "Cat Rumah Abu-abu", "Pagar Bata Expose", "Sebelah Rumah Pak RT", "Depan Klinik", "Dekat Perempatan", "Samping Tukang Jahit", "Ada Warung Sembako", "Cat Rumah Biru", "Pagar Bambu", "Sebelah Kios Buah", "Depan Posyandu", "Dekat Pertigaan", "Samping Toko Plastik", "Rumah Tingkat Cat Putih", "Pagar Tembok Tinggi", "Sebelah Tukang Cukur", "Depan Lapangan Futsal", "Dekat Tower Telkomsel", "Samping Toko Elektronik", "Cat Rumah Pink", "Pagar Besi Bunga", "Sebelah Kios Galon", "Depan Bakso Budi", "Dekat Balai RT", "Samping Toko Roti", "Ada Kanopi Hitam", "Pagar Hijau Tua", "Sebelah Laundry", "Depan Toko Perabot", "Dekat Pangkalan Ojek", "Samping Grosir Beras", "Rumah Cat Cream", "Pagar Kuning", "Sebelah Kios Burung", "Depan Tukang Gigi", "Dekat Gudang", "Samping Toko Besi", "Ada Spanduk Jual Pulsa", "Pagar Coklat Tua", "Sebelah Toko Cat", "Depan Warung Sate", "Dekat Gapura Masuk", "Samping Toko Obat", "Cat Rumah Orange", "Pagar Kawat Harmonika", "Sebelah Toko Kosmetik", "Depan Rumah Bidan", "Dekat Lapangan Bola", "Samping Toko Ban", "Ada Jemuran Baju", "Pagar Besi Minimalis", "Sebelah Kios Ikan", "Depan Toko Sepatu", "Dekat Pos Ronda", "Samping Toko Baju", "Cat Rumah Ungu", "Pagar Batu Alam", "Sebelah Toko Oleh-oleh", "Depan Warung Pecel", "Dekat Halte", "Samping Kios Es", "Ada Rak Kayu di Depan", "Pagar Lisplang", "Sebelah Toko Kasur", "Depan Gudang Beras"]
};

let dbWilayah = [];
let dbWilayahFiltered = [];
let activeRegionFilter = { include: "", exclude: "" };
let filterLoaded = false;

let usedNamesSet = new Set();
let usedAddressesSet = new Set();

function toTitleCase(str) {
    if (!str) return "";
    return str.toLowerCase().replace(/(?:^|\s|-)\w/g, match => match.toUpperCase());
}

function normalisasiWilayah(teks = "") {
    return teks
        .toString()
        .trim()
        .toUpperCase()
        .replace(/,\s*(KABUPATEN|KOTA\s+ADM\.?|KOTA)$/i, "")
        .replace(/^(KABUPATEN|KAB\.?|KOTA\s+ADM\.?|KOTA|PROVINSI|PROV\.?|DAERAH\s+ISTIMEWA|D\.?I\.?|D\.?K\.?I\.?)\s+/i, "")
        .replace(/\s+/g, " ")
        .trim();
}

function uraikanDaftarWilayah(teks = "") {
    const hasil = new Set();
    for (const item of String(teks || "").split(",")) {
        const nama = normalisasiWilayah(item);
        if (!nama) continue;
        const grup = CONFIG.GRUP_WILAYAH[nama];
        if (grup) {
            grup.forEach(w => hasil.add(normalisasiWilayah(w)));
        } else {
            hasil.add(nama);
        }
    }
    return hasil;
}

function perbaruiFilterWilayah() {
    if (dbWilayah.length === 0) {
        dbWilayahFiltered = [];
        return;
    }

    const daftarFilter = uraikanDaftarWilayah(activeRegionFilter.include);
    const daftarKecuali = uraikanDaftarWilayah(activeRegionFilter.exclude);

    // Tanpa aturan bawaan: jika kedua kolom kosong, gunakan seluruh wilayah dari kota.json
    if (daftarFilter.size === 0 && daftarKecuali.size === 0) {
        dbWilayahFiltered = dbWilayah;
        return;
    }

    const hasil = dbWilayah.filter(w => {
        const kandidat = [
            normalisasiWilayah(w.provinsi),
            normalisasiWilayah(w.kota),
            (w.provinsi || "").trim().toUpperCase(),
            (w.kota || "").trim().toUpperCase()
        ].filter(Boolean);

        const lolosFilter = daftarFilter.size === 0 || kandidat.some(k => daftarFilter.has(k));
        const kenaKecuali = kandidat.some(k => daftarKecuali.has(k));
        return lolosFilter && !kenaKecuali;
    });

    dbWilayahFiltered = hasil.length > 0 ? hasil : dbWilayah;
}

function buildAddressKey(w) {
    return `${w.provinsi || ""}|${w.kota || ""}|${w.kecamatan || ""}|${w.desa || ""}`.toUpperCase();
}

// Listener realtime filter wilayah dari Firebase
db.ref(REGION_FILTER_REF).on('value', (snap) => {
    const val = snap.val();
    activeRegionFilter = {
        include: (val && typeof val.include === 'string') ? val.include : "",
        exclude: (val && typeof val.exclude === 'string') ? val.exclude : ""
    };
    filterLoaded = true;
    perbaruiFilterWilayah();
});

// Listener realtime anti-duplikat 12 jam (Nama & Alamat) dari Firebase
db.ref(USED_NAMES_REF).on('value', (snap) => {
    const nextNames = new Set();
    const nextAddresses = new Set();
    const now = Date.now();
    const updates = {};
    let needsCleanup = false;

    if (snap.exists()) {
        snap.forEach(child => {
            const data = child.val();
            if (!data || !data.timestamp || (now - data.timestamp > TWELVE_HOURS)) {
                updates[child.key] = null;
                needsCleanup = true;
            } else {
                if (data.name) nextNames.add(String(data.name).toUpperCase());
                if (data.address) nextAddresses.add(String(data.address).toUpperCase());
            }
        });
        if (needsCleanup) {
            db.ref(USED_NAMES_REF).update(updates).catch(() => {});
        }
    }

    usedNamesSet = nextNames;
    usedAddressesSet = nextAddresses;
});

async function copyToClipboard(text) {
    if (!text) return;
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
        } else {
            throw new Error("Fallback");
        }
    } catch (err) {
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.left = "-9999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
    }
}

export async function generateName() {
    try {
        // Pastikan filter Firebase sudah dibaca minimal sekali
        if (!filterLoaded) {
            try {
                const snap = await db.ref(REGION_FILTER_REF).once('value');
                const val = snap.val();
                activeRegionFilter = {
                    include: (val && typeof val.include === 'string') ? val.include : "",
                    exclude: (val && typeof val.exclude === 'string') ? val.exclude : ""
                };
            } catch (e) {}
            filterLoaded = true;
        }

        // Muat seluruh kota.json tanpa filter bawaan
        if (dbWilayah.length === 0) {
            try {
                const response = await fetch(CONFIG.JSON_URL);
                if (!response.ok) throw new Error("JSON tidak ditemukan");
                const data = await response.json();

                let flatData = [];
                for (const prov in data) {
                    for (const kota in data[prov]) {
                        for (const kec in data[prov][kota]) {
                            for (const desa in data[prov][kota][kec]) {
                                flatData.push({
                                    provinsi: prov,
                                    kota: kota,
                                    kecamatan: kec,
                                    desa: desa,
                                    kodepos: data[prov][kota][kec][desa]
                                });
                            }
                        }
                    }
                }
                dbWilayah = flatData;
            } catch (e) {
                console.error("Gagal memuat kota.json:", e);
                dbWilayah = [{ provinsi: "Jawa Timur", kota: "Surabaya", kecamatan: "Krembangan", desa: "Kemayoran", kodepos: "60111" }];
            }
            perbaruiFilterWilayah();
        }

        const fakerObj = window.faker;
        if (!fakerObj) {
            alert("Faker.js gagal dimuat.");
            return;
        }
        fakerObj.locale = "id_ID";

        // 1. Pilih Nama anti-duplikat 12 jam (sinkron Firebase)
        let namaRaw = "";
        let batas = 0;
        do {
            namaRaw = fakerObj.name.findName();
            batas++;
        } while (usedNamesSet.has(namaRaw.toUpperCase()) && batas < 150);

        // 2. Pilih Wilayah anti-duplikat 12 jam (sinkron Firebase)
        const baseWilayah = dbWilayahFiltered.length > 0 ? dbWilayahFiltered : dbWilayah;
        let wTarget = [];
        if (Math.random() < 0.30) {
            wTarget = baseWilayah.filter(w => CONFIG.BIG_CITIES.some(kb => (w.kota || "").toUpperCase().includes(kb)));
            if (wTarget.length === 0) wTarget = baseWilayah;
        } else {
            wTarget = baseWilayah.filter(w => !CONFIG.BIG_CITIES.some(kb => (w.kota || "").toUpperCase().includes(kb)));
            if (wTarget.length === 0) wTarget = baseWilayah;
        }

        let dataW = wTarget[Math.floor(Math.random() * wTarget.length)];
        let addrLoop = 0;
        while (usedAddressesSet.has(buildAddressKey(dataW)) && addrLoop < 100) {
            dataW = wTarget[Math.floor(Math.random() * wTarget.length)];
            addrLoop++;
        }

        const addrKey = buildAddressKey(dataW);
        usedNamesSet.add(namaRaw.toUpperCase());
        usedAddressesSet.add(addrKey);

        db.ref(USED_NAMES_REF).push({
            name: namaRaw,
            address: addrKey,
            timestamp: Date.now()
        }).catch(() => {});

        // 3. Susun Data Lengkap
        const prx = CONFIG.HP_PREFIX[Math.floor(Math.random() * CONFIG.HP_PREFIX.length)];
        const noHp = prx + Math.floor(Math.random() * 100000000).toString().padStart(8, '0');

        let jalanRaw = "";
        if (Math.random() < 0.5) {
            const hero = CONFIG.HEROES[Math.floor(Math.random() * CONFIG.HEROES.length)];
            jalanRaw = `Jl. ${hero} No. ${Math.floor(Math.random() * 150) + 1}`;
        } else {
            jalanRaw = dataW.jalan ? dataW.jalan : `Desa ${dataW.desa || dataW.kecamatan}`;
        }

        let patokan = "";
        if (Math.random() < 0.4) {
            patokan = ` (${CONFIG.PATOKAN[Math.floor(Math.random() * CONFIG.PATOKAN.length)]})`;
        }

        const nama = toTitleCase(namaRaw);
        const prov = toTitleCase(dataW.provinsi || "");
        const kota = toTitleCase(dataW.kota || "").replace(/,\s*Kabupaten/gi, "").replace(/Kota Adm\.\s*/gi, "").replace(/Kota\s+/gi, "").replace(/Kabupaten\s+/gi, "Kab. ");
        const kec = toTitleCase(dataW.kecamatan || "");
        const jalan = toTitleCase(jalanRaw).replace(/Jl\./gi, "Jl.").replace(/No\./gi, "No.") + patokan;

        const hasilLengkap = `${nama}, ${noHp}, ${prov}, ${kota}, ${dataW.kodepos || "60111"}, ${jalan}, Kec. ${kec}`;

        const inputTarget = document.getElementById('ip-result');
        if (inputTarget) {
            inputTarget.value = hasilLengkap;
        }

        await copyToClipboard(hasilLengkap);

        const btnGen = document.getElementById('btn-gen');
        if (btnGen) {
            const old = btnGen.innerHTML;
            btnGen.innerHTML = '<i class="fa-solid fa-check"></i> Disalin';
            setTimeout(() => { btnGen.innerHTML = old; }, 1000);
        }

        const toolbarBtnGen = document.getElementById('toolbar-btn-gen');
        if (toolbarBtnGen) {
            const oldToolbar = toolbarBtnGen.innerHTML;
            toolbarBtnGen.innerHTML = '<i class="fa-solid fa-check"></i>';
            setTimeout(() => { toolbarBtnGen.innerHTML = oldToolbar; }, 1000);
        }
    } catch (err) {
        console.error(err);
    }
}
