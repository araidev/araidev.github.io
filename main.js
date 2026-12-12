import { showModal, closeModal, toggleMainMenu } from './ui.js';
import { db, masukSistem, keluarSistem, auth } from './firebase.js';
import { generateName } from './randomName.js';
import { formatRupiah, openShopeeModal, saveShopee, deleteShopee, copyShopeeLink, togglePinShopee } from './shopee.js';
import { changeSmsServer, executeBuySms, copyPhoneNumber, actSms } from './sms.js';
import { openNoteModal, saveNote, editNote, deleteNote, copyNoteContent } from './notes.js';
import { initTools } from './tools.js';

window.showModal = showModal; window.closeModal = closeModal; window.toggleMainMenu = toggleMainMenu;
window.keluarSistem = keluarSistem; window.generateName = generateName;
window.formatRupiah = formatRupiah; window.openShopeeModal = openShopeeModal;
window.saveShopee = saveShopee; window.deleteShopee = deleteShopee; window.copyShopeeLink = copyShopeeLink;
window.openNoteModal = openNoteModal; window.saveNote = saveNote; window.editNote = editNote; window.deleteNote = deleteNote;
window.copyNoteContent = copyNoteContent; window.changeSmsServer = changeSmsServer;
window.executeBuySms = executeBuySms; window.copyPhoneNumber = copyPhoneNumber; window.actSms = actSms;
window.togglePinShopee = togglePinShopee;

// ==========================================
// HELPER CLIPBOARD
// ==========================================
function silentCopyToClipboard(text) {
    if (!text) return;
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).catch(e => console.error(e));
    } else {
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.left = "-999999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try { document.execCommand('copy'); } catch (err) {}
        document.body.removeChild(textArea);
    }
}

// ==========================================
// SISTEM ROUTING TAB
// ==========================================
window.switchTab = function(tabName) {
    document.querySelectorAll('.view-section').forEach(el => el.classList.remove('active-view'));
    const view = document.getElementById(`view-${tabName}`);
    if (view) view.classList.add('active-view');
    
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active-tab'));
    const btn = document.getElementById(`tab-btn-${tabName}`);
    if (btn) btn.classList.add('active-tab');

    const drawerWrapper = document.getElementById('drawer-container-global');
    if (drawerWrapper) drawerWrapper.style.display = (tabName === 'home') ? 'flex' : 'none';
};

document.addEventListener("DOMContentLoaded", () => {
    initTools(); 
});

// ==========================================
// KONTROL LOGIN & POPUP MENU
// ==========================================
window.masukSistem = function() {
    const email = document.getElementById("global-email").value;
    const pass = document.getElementById("global-pass").value;
    const rememberSwitch = document.getElementById("remember-me-switch").checked;
    if (rememberSwitch) {
        localStorage.setItem("xurel_remember_email", email);
        localStorage.setItem("xurel_remember_pass", pass);
    } else {
        localStorage.removeItem("xurel_remember_email");
        localStorage.removeItem("xurel_remember_pass");
    }
    masukSistem();
};

function closeMainMenuPopup() {
    const popup = document.getElementById('main-menu-popup');
    if (popup) {
        popup.classList.remove('active');
        popup.style.display = "none";
    }
}

document.addEventListener("DOMContentLoaded", () => {
    const savedEmail = localStorage.getItem("xurel_remember_email");
    const savedPass = localStorage.getItem("xurel_remember_pass");
    const rememberSwitch = document.getElementById("remember-me-switch");
    if (savedEmail && savedPass) {
        document.getElementById("global-email").value = savedEmail;
        document.getElementById("global-pass").value = savedPass;
        if (rememberSwitch) rememberSwitch.checked = true;
    }

    // Mencegah klik di dalam popup menutup popup saat DOM tombol diperbarui
    const popup = document.getElementById('main-menu-popup');
    if (popup) {
        popup.addEventListener('click', (e) => e.stopPropagation());
    }
});

auth.onAuthStateChanged(user => {
    const isAdmin = !!user;
    const loginForm = document.getElementById('login-form');
    const logoutForm = document.getElementById('logout-form');
    if (loginForm && logoutForm) {
        loginForm.classList.toggle('hidden', isAdmin);
        logoutForm.classList.toggle('hidden', !isAdmin);
    }
    window.dispatchEvent(new CustomEvent('authStateChanged', { detail: user }));
});

document.addEventListener('click', function(e) {
    const popup = document.getElementById('main-menu-popup');
    const btn = document.querySelector('.menu-btn');
    if (popup && popup.classList.contains('active') && !popup.contains(e.target) && (!btn || !btn.contains(e.target))) {
        closeMainMenuPopup();
    }
});

window.toggleMainMenu = function() {
    const popup = document.getElementById("main-menu-popup");
    if (popup) {
        if (popup.style.display === "block" || popup.classList.contains('active')) {
            closeMainMenuPopup();
        } else {
            popup.style.display = "block";
            popup.classList.add('active');
        }
    }
};

window.toggleTopDrawer = function() {
    const drawer = document.getElementById('top-drawer');
    const icon = document.getElementById('drawer-icon');
    const isOpen = drawer.classList.toggle('active');
    icon.style.transform = isOpen ? "rotate(180deg)" : "rotate(0deg)";
    icon.style.color = isOpen ? "var(--fb-blue)" : "var(--fb-muted)";
};

// ==========================================
// QUICK NOTE DINAMIS (CLOUD FIREBASE, MULAI BERSIH)
// ==========================================
let quickNotesList = [""];
let quickNotesSaveTimeout = null;
const QUICK_NOTES_REF = 'admin_settings/quick_notes_list';

function normalizeQuickNotes(val) {
    if (Array.isArray(val) && val.length > 0) {
        return val.map(v => (v === null || v === undefined) ? "" : String(v));
    }
    if (val && typeof val === 'object') {
        const keys = Object.keys(val).sort((a, b) => Number(a) - Number(b));
        if (keys.length > 0) {
            return keys.map(k => (val[k] === null || val[k] === undefined) ? "" : String(val[k]));
        }
    }
    return [""];
}

function setQuickNoteStatus(msg, autoClearMs = 0) {
    const statusText = document.getElementById('cloud-note-status');
    if (!statusText) return;
    statusText.innerText = msg;
    if (autoClearMs > 0) {
        setTimeout(() => {
            if (statusText.innerText === msg) statusText.innerText = "";
        }, autoClearMs);
    }
}

function updateQuickNoteRemoveButtonState() {
    const btnRemove = document.getElementById('btn-qn-remove');
    if (!btnRemove) return;
    const hasEmptyRow = quickNotesList.some(v => !v || v.trim() === "");
    // Nonaktif jika semua kolom terisi atau hanya tersisa 1 baris
    btnRemove.disabled = !hasEmptyRow || quickNotesList.length <= 1;
}

function styleQuickNoteInput(inputEl) {
    if (!inputEl) return;
    inputEl.style.backgroundColor = (inputEl.value && inputEl.value.trim() !== "") ? "#ffffff" : "#f8f9fa";
}

function saveQuickNotesToCloud(doneText = "Tersimpan ✓") {
    setQuickNoteStatus("Menyimpan...");
    return db.ref(QUICK_NOTES_REF).set(quickNotesList)
        .then(() => setQuickNoteStatus(doneText, 1800))
        .catch(() => setQuickNoteStatus("Gagal menyimpan!", 2500));
}

function renderQuickNotesUI(forceRebuild = false) {
    const container = document.getElementById('quick-notes-container');
    if (!container) return;

    const existingRows = container.querySelectorAll('.qn-row');
    const activeEl = document.activeElement;

    if (!forceRebuild && existingRows.length === quickNotesList.length) {
        existingRows.forEach((row, idx) => {
            const inp = row.querySelector('.qn-input');
            if (inp && inp !== activeEl && inp.value !== quickNotesList[idx]) {
                inp.value = quickNotesList[idx];
                styleQuickNoteInput(inp);
            }
        });
        updateQuickNoteRemoveButtonState();
        return;
    }

    container.innerHTML = "";

    quickNotesList.forEach((val, idx) => {
        const row = document.createElement('div');
        row.className = 'qn-row';

        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'qn-input';
        inp.value = val;
        inp.dataset.index = String(idx);
        styleQuickNoteInput(inp);

        inp.addEventListener('input', function() {
            quickNotesList[idx] = this.value;
            styleQuickNoteInput(this);
            updateQuickNoteRemoveButtonState();
            setQuickNoteStatus("Mengetik...");
            clearTimeout(quickNotesSaveTimeout);
            quickNotesSaveTimeout = setTimeout(() => {
                quickNotesList[idx] = this.value.trim();
                saveQuickNotesToCloud("Tersimpan ✓");
            }, 700);
        });

        const btnCopy = document.createElement('button');
        btnCopy.type = 'button';
        btnCopy.className = 'qn-btn qn-btn-copy';
        btnCopy.title = 'Salin';
        btnCopy.innerHTML = '<i class="fa-solid fa-copy"></i>';
        btnCopy.addEventListener('click', (e) => {
            e.stopPropagation();
            const textVal = quickNotesList[idx] || "";
            if (textVal.trim() !== "") {
                silentCopyToClipboard(textVal);
                setQuickNoteStatus("Disalin ✓", 1500);
            }
        });

        const btnClear = document.createElement('button');
        btnClear.type = 'button';
        btnClear.className = 'qn-btn qn-btn-del';
        btnClear.title = 'Hapus Isi';
        btnClear.innerHTML = '<i class="fa-solid fa-trash"></i>';
        btnClear.addEventListener('click', (e) => {
            e.stopPropagation();
            quickNotesList[idx] = "";
            inp.value = "";
            styleQuickNoteInput(inp);
            updateQuickNoteRemoveButtonState();
            clearTimeout(quickNotesSaveTimeout);
            saveQuickNotesToCloud("Dihapus ✓");
        });

        row.appendChild(inp);
        row.appendChild(btnCopy);
        row.appendChild(btnClear);
        container.appendChild(row);
    });

    updateQuickNoteRemoveButtonState();
}

window.addQuickNoteRow = function() {
    clearTimeout(quickNotesSaveTimeout);
    quickNotesList.push("");
    renderQuickNotesUI(true);
    const container = document.getElementById('quick-notes-container');
    if (container) container.scrollTop = container.scrollHeight;
    saveQuickNotesToCloud("Ditambahkan ✓");
};

window.removeQuickNoteRow = function() {
    if (quickNotesList.length <= 1) return;
    let emptyIdx = -1;
    for (let i = quickNotesList.length - 1; i >= 0; i--) {
        if (!quickNotesList[i] || quickNotesList[i].trim() === "") {
            emptyIdx = i;
            break;
        }
    }
    if (emptyIdx === -1) {
        updateQuickNoteRemoveButtonState();
        return;
    }

    clearTimeout(quickNotesSaveTimeout);
    quickNotesList.splice(emptyIdx, 1);
    if (quickNotesList.length === 0) quickNotesList = [""];
    renderQuickNotesUI(true);
    saveQuickNotesToCloud("Dikurangi ✓");
};

// ==========================================
// PENGATURAN GERIGI: FILTER WILAYAH & EMAIL CLOUD
// ==========================================
const REGION_FILTER_REF = 'app_settings/region_filter';
const CLOUD_EMAIL_REF = 'admin_settings/cloud_email_config';
const STORAGE_EMAIL_MODE = 'xurel_email_mode';

let regionFilterCache = { include: "", exclude: "" };
let cloudEmailCache = { baseEmail: "", start: 1, end: 100, currentIndex: 0 };

function isCloudEmailMode() {
    return localStorage.getItem(STORAGE_EMAIL_MODE) === 'cloud';
}

function updateEmailModeLabel() {
    const isCloud = isCloudEmailMode();
    const sw = document.getElementById('cfg-email-cloud-switch');
    const lbl = document.getElementById('email-mode-label');
    if (sw) sw.checked = isCloud;
    if (lbl) {
        lbl.textContent = isCloud ? 'Aktif: Email Cloud (Firebase)' : 'Aktif: Email Lokal';
        lbl.style.color = isCloud ? 'var(--fb-green)' : '#65676b';
    }
}

window.openAdminSettings = function() {
    closeMainMenuPopup();

    const inpFilter = document.getElementById('cfg-region-filter');
    const inpExclude = document.getElementById('cfg-region-exclude');
    if (inpFilter) inpFilter.value = regionFilterCache.include || "";
    if (inpExclude) inpExclude.value = regionFilterCache.exclude || "";

    const inpCloudEmail = document.getElementById('cfg-cloud-email');
    const inpCloudStart = document.getElementById('cfg-cloud-start');
    const inpCloudEnd = document.getElementById('cfg-cloud-end');
    const inpCloudIndex = document.getElementById('cfg-cloud-index');

    if (inpCloudEmail) inpCloudEmail.value = cloudEmailCache.baseEmail || "";
    if (inpCloudStart) inpCloudStart.value = cloudEmailCache.start !== undefined ? cloudEmailCache.start : 1;
    if (inpCloudEnd) inpCloudEnd.value = cloudEmailCache.end !== undefined ? cloudEmailCache.end : 100;
    if (inpCloudIndex) inpCloudIndex.value = cloudEmailCache.currentIndex !== undefined ? cloudEmailCache.currentIndex : 0;

    updateEmailModeLabel();

    const stRegion = document.getElementById('region-filter-status');
    const stEmail = document.getElementById('cloud-email-status');
    if (stRegion) stRegion.textContent = "";
    if (stEmail) stEmail.textContent = "";

    const modal = document.getElementById('modal-admin-settings');
    if (modal) modal.classList.add('active');
};

window.closeAdminSettings = function() {
    closeModal('modal-admin-settings');
};

window.toggleEmailModeSwitch = function(checked) {
    localStorage.setItem(STORAGE_EMAIL_MODE, checked ? 'cloud' : 'local');
    updateEmailModeLabel();
};

window.saveRegionFilter = async function() {
    const inpFilter = document.getElementById('cfg-region-filter');
    const inpExclude = document.getElementById('cfg-region-exclude');
    const statusEl = document.getElementById('region-filter-status');

    const payload = {
        include: inpFilter ? inpFilter.value.trim().toUpperCase() : "",
        exclude: inpExclude ? inpExclude.value.trim().toUpperCase() : "",
        updatedAt: Date.now()
    };

    if (statusEl) {
        statusEl.style.color = '#65676b';
        statusEl.textContent = 'Menyimpan...';
    }

    try {
        await db.ref(REGION_FILTER_REF).set(payload);
        regionFilterCache = payload;
        if (statusEl) {
            statusEl.style.color = 'var(--fb-green)';
            statusEl.textContent = 'Filter wilayah tersimpan ✓';
            setTimeout(() => { if (statusEl.textContent === 'Filter wilayah tersimpan ✓') statusEl.textContent = ''; }, 2500);
        }
    } catch (e) {
        if (statusEl) {
            statusEl.style.color = 'var(--fb-red)';
            statusEl.textContent = 'Gagal menyimpan filter!';
        }
    }
};

window.saveCloudEmailConfig = async function() {
    const baseEmail = (document.getElementById('cfg-cloud-email')?.value || "").trim();
    const startVal = parseInt(document.getElementById('cfg-cloud-start')?.value, 10);
    const endVal = parseInt(document.getElementById('cfg-cloud-end')?.value, 10);
    const rawIdx = document.getElementById('cfg-cloud-index')?.value;
    const statusEl = document.getElementById('cloud-email-status');

    const start = !isNaN(startVal) ? startVal : 1;
    const end = !isNaN(endVal) ? endVal : 100;
    let currentIndex = (rawIdx !== undefined && rawIdx !== "" && !isNaN(parseInt(rawIdx, 10)))
        ? parseInt(rawIdx, 10)
        : (start - 1);

    if (currentIndex < start - 1 || currentIndex > end) {
        currentIndex = start - 1;
    }

    const payload = {
        baseEmail,
        start,
        end,
        currentIndex,
        updatedAt: Date.now()
    };

    if (statusEl) {
        statusEl.style.color = '#65676b';
        statusEl.textContent = 'Menyimpan...';
    }

    try {
        await db.ref(CLOUD_EMAIL_REF).set(payload);
        cloudEmailCache = payload;
        const idxInput = document.getElementById('cfg-cloud-index');
        if (idxInput) idxInput.value = currentIndex;
        if (statusEl) {
            statusEl.style.color = 'var(--fb-green)';
            statusEl.textContent = 'Email Cloud tersimpan ✓';
            setTimeout(() => { if (statusEl.textContent === 'Email Cloud tersimpan ✓') statusEl.textContent = ''; }, 2500);
        }
    } catch (e) {
        if (statusEl) {
            statusEl.style.color = 'var(--fb-red)';
            statusEl.textContent = 'Gagal menyimpan Email Cloud!';
        }
    }
};

// ==========================================
// EMAIL (LOKAL & CLOUD) & IP LOGIC
// ==========================================
window.openEmailConfig = function() {
    document.getElementById('cfg-email').value = localStorage.getItem('xurel_base_email') || "";
    document.getElementById('cfg-start').value = localStorage.getItem('xurel_email_start') || "1";
    document.getElementById('cfg-end').value = localStorage.getItem('xurel_email_end') || "100";
    document.getElementById('modal-email-config').classList.add('active');
};

window.saveEmailConfig = function() {
    localStorage.setItem('xurel_base_email', document.getElementById('cfg-email').value.trim());
    localStorage.setItem('xurel_email_start', document.getElementById('cfg-start').value);
    localStorage.setItem('xurel_email_end', document.getElementById('cfg-end').value);
    let startVal = parseInt(document.getElementById('cfg-start').value, 10) || 1;
    let endVal = parseInt(document.getElementById('cfg-end').value, 10) || 100;
    let currentIndexStr = localStorage.getItem('xurel_email_index');
    if (!currentIndexStr || parseInt(currentIndexStr, 10) < (startVal - 1) || parseInt(currentIndexStr, 10) > endVal) {
        localStorage.setItem('xurel_email_index', (startVal - 1).toString());
    }
    closeModal('modal-email-config');
};

document.addEventListener('DOMContentLoaded', () => {
    // Sinkronisasi realtime Quick Notes, Filter Wilayah, dan Email Cloud
    renderQuickNotesUI(true);

    db.ref(QUICK_NOTES_REF).on('value', (snap) => {
        quickNotesList = normalizeQuickNotes(snap.val());
        renderQuickNotesUI(false);
    });

    db.ref(REGION_FILTER_REF).on('value', (snap) => {
        const val = snap.val();
        regionFilterCache = {
            include: (val && typeof val.include === 'string') ? val.include : "",
            exclude: (val && typeof val.exclude === 'string') ? val.exclude : ""
        };
    });

    db.ref(CLOUD_EMAIL_REF).on('value', (snap) => {
        const val = snap.val();
        if (val && typeof val === 'object') {
            cloudEmailCache = {
                baseEmail: val.baseEmail || "",
                start: (typeof val.start === 'number' && !isNaN(val.start)) ? val.start : 1,
                end: (typeof val.end === 'number' && !isNaN(val.end)) ? val.end : 100,
                currentIndex: (typeof val.currentIndex === 'number' && !isNaN(val.currentIndex)) ? val.currentIndex : 0
            };
        }
    });

    const btnNext = document.getElementById('btn-next-email');
    const btnPrev = document.getElementById('btn-prev-email');
    const ipInput = document.getElementById('ip-result');

    async function handleEmailCount(direction, btnElement) {
        const useCloud = isCloudEmailMode();

        let base = "";
        let startCount = 1;
        let endCount = 100;
        let index = 0;

        if (useCloud) {
            base = (cloudEmailCache.baseEmail || "").trim();
            if (!base) {
                return showModal("Peringatan", "Email Cloud belum diatur. Silakan buka Pengaturan (ikon gerigi) untuk mengisi Base Email Cloud.", "alert");
            }
            startCount = Number(cloudEmailCache.start) || 1;
            endCount = Number(cloudEmailCache.end) || 100;
            index = (typeof cloudEmailCache.currentIndex === 'number' && !isNaN(cloudEmailCache.currentIndex))
                ? cloudEmailCache.currentIndex
                : (startCount - 1);
        } else {
            base = localStorage.getItem('xurel_base_email') || "";
            if (!base) {
                return showModal("Peringatan", "Silakan setting Base Email (Edit) terlebih dahulu.", "alert");
            }
            endCount = parseInt(localStorage.getItem('xurel_email_end') || "100", 10);
            startCount = parseInt(localStorage.getItem('xurel_email_start') || "1", 10);
            let indexStr = localStorage.getItem('xurel_email_index');
            index = indexStr ? parseInt(indexStr, 10) : (startCount - 1);
        }

        if (direction === 1) {
            if (index >= endCount) return showModal("Batas Maksimal", "Batas akhir count email telah tercapai!", "alert");
            index++;
        } else if (direction === -1) {
            if (index <= startCount) return showModal("Batas Awal", "Anda sudah di batas awal!", "alert");
            index--;
        }

        if (useCloud) {
            cloudEmailCache.currentIndex = index;
            db.ref(CLOUD_EMAIL_REF).update({ currentIndex: index, updatedAt: Date.now() })
                .catch(err => console.error("Gagal simpan posisi Email Cloud:", err));
        } else {
            localStorage.setItem('xurel_email_index', index.toString());
        }

        const parts = base.split('@');
        const newEmail = parts.length === 2 ? `${parts[0]}${index}@${parts[1]}` : `${base}${index}`;
        silentCopyToClipboard(newEmail);

        if (ipInput) {
            ipInput.value = newEmail;
            ipInput.style.color = useCloud ? "var(--fb-green)" : "var(--fb-blue)";
        }

        const originalHTML = btnElement.innerHTML;
        btnElement.innerHTML = '<i class="fa-solid fa-check"></i>';
        setTimeout(() => { btnElement.innerHTML = originalHTML; }, 1000);
    }

    if (btnNext) btnNext.addEventListener('click', function() { handleEmailCount(1, this); });
    if (btnPrev) btnPrev.addEventListener('click', function() { handleEmailCount(-1, this); });
});

let currentFetchedIP = "";
window.checkMyIP = async function() {
    const ipInput = document.getElementById('ip-result');
    const btnCek = document.getElementById('btn-cek-ip');
    const btnSave = document.getElementById('btn-save-ip');
    if (btnCek.disabled) return;
    ipInput.value = "Mengecek..."; ipInput.style.color = "var(--fb-text)";
    btnCek.disabled = true; btnCek.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>'; btnSave.style.display = "none"; currentFetchedIP = "";
    try {
        let myIP = "";
        try {
            const res = await fetch('https://api.ipify.org?format=json', { cache: "no-store" });
            myIP = (await res.json()).ip;
        } catch (e1) {
            const res2 = await fetch('https://freeipapi.com/api/json', { cache: "no-store" });
            myIP = (await res2.json()).ipAddress;
        }
        currentFetchedIP = myIP;
        let isUsed = false;
        try {
            const snap = await db.ref('ip_logs').once('value');
            if (snap.exists()) {
                snap.forEach(child => {
                    if (Date.now() - child.val().timestamp > 7 * 24 * 60 * 60 * 1000) db.ref('ip_logs/' + child.key).remove();
                    else if (child.val().ip === myIP) isUsed = true;
                });
            }
        } catch (dbError) {}
        if (isUsed) { ipInput.value = `${myIP} - TERPAKAI`; ipInput.style.color = "var(--fb-red)"; }
        else { ipInput.value = `${myIP} - BERSIH`; ipInput.style.color = "var(--fb-green)"; btnSave.style.display = "block"; }
    } catch (error) {
        ipInput.value = "Gagal memuat IP"; ipInput.style.color = "var(--fb-red)";
    } finally {
        btnCek.disabled = false; btnCek.innerHTML = 'IP';
    }
};

window.saveMyIP = async function() {
    if (!currentFetchedIP) return;
    const btnSave = document.getElementById('btn-save-ip');
    const ipInput = document.getElementById('ip-result');
    btnSave.disabled = true; btnSave.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    try {
        await db.ref('ip_logs').push({ ip: currentFetchedIP, timestamp: Date.now() });
        ipInput.value = `${currentFetchedIP} - TERCATAT`; ipInput.style.color = "var(--fb-blue)";
        setTimeout(() => { btnSave.style.display = "none"; btnSave.disabled = false; btnSave.innerHTML = '<i class="fa-solid fa-floppy-disk"></i>'; }, 1000);
    } catch (e) {
        showModal("Gagal", "Gagal menyimpan. Pastikan Login Admin.", "alert");
        btnSave.disabled = false; btnSave.innerHTML = '<i class="fa-solid fa-floppy-disk"></i>';
    }
};

// ==========================================
// OFFLINE-FIRST (LOCALSTORAGE) UNTUK LINK ACAK (TOMBOL DADU)
// ==========================================
window.actionRandomLink = async function(event, key, action = 'open', btnElement = null) {
    event.preventDefault(); event.stopPropagation();
    const cachedLink = localStorage.getItem('xurel_random_link_cache');

    if (!cachedLink) {
        showModal("Harap Tunggu", "Data link masih disiapkan di latar belakang. Silakan coba sebentar lagi.", "alert");
        syncRandomLinkBackground();
        return;
    }

    if (action === 'copy' && btnElement) {
        silentCopyToClipboard(cachedLink);
        const originalIcon = btnElement.innerHTML;
        btnElement.innerHTML = '<i class="fa-solid fa-check" style="color:white;"></i>';
        setTimeout(() => { btnElement.innerHTML = originalIcon; }, 1200);
        syncRandomLinkBackground();
    } else if (action === 'open') {
        if (await showModal("Buka Link", "Apakah kamu ingin menuju link acak ini?", "info")) {
            window.open(cachedLink, '_blank');
            syncRandomLinkBackground();
        }
    }
};

window.syncRandomLinkBackground = function() {
    db.ref('linkshopee/ID_RANDOM_LOCKED').once('value').then((snapshot) => {
        if (snapshot.exists()) {
            const cardData = snapshot.val();
            if (cardData && cardData.url) {
                let links = cardData.url.split('\n').map(l => l.trim()).filter(l => l.startsWith('http'));
                if (links.length > 0) {
                    let randomLink = links[Math.floor(Math.random() * links.length)];
                    localStorage.setItem('xurel_random_link_cache', randomLink);
                }
            }
        }
    }).catch(err => console.error("Gagal sync link acak:", err));
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        syncRandomLinkBackground();
    }, 1000);
});
